using System.Data;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;

namespace Connector;

/// <summary>
/// Masters, users and permissions through SQL Server Change Tracking (contract section 7).
/// Positions: "snap:{v}:{last key}" while copying the initial snapshot that starts at version v, then "ct:{v}".
/// The snapshot is paged by key in separate transactions; that stays correct because v is fixed before the first page,
/// so anything changed while paging is delivered again, newer, by the incremental read from v.
/// </summary>
public sealed class ChangeTrackingSource(string connectionString, TrackedTablePlan plan, string siteId, string sourceEpoch) : IChangeSource
{
    public string Stream => "ct:" + plan.EntityType;
    public string SourceEpoch => sourceEpoch;

    private const string Upsert = "master.upsert";
    private const string Delete = "master.delete";

    public async Task<SourceBatch> ReadAsync(string? after, int limit, CancellationToken ct)
    {
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.Snapshot, ct);
        var batch = after switch
        {
            null => await SnapshotAsync(conn, tx, after, await CurrentVersionAsync(conn, tx, ct), null, limit, ct),
            _ when after.StartsWith("snap:", StringComparison.Ordinal) => await ContinueSnapshotAsync(conn, tx, after, limit, ct),
            _ when after.StartsWith("ct:", StringComparison.Ordinal) => await ChangesAsync(conn, tx, after, ParseVersion(after, after[3..]), limit, ct),
            _ => throw new ArgumentException($"not a Change Tracking position: {after}", nameof(after)),
        };
        await tx.CommitAsync(ct);
        return batch;
    }

    private async Task<SourceBatch> ContinueSnapshotAsync(SqlConnection conn, SqlTransaction tx, string after, int limit, CancellationToken ct)
    {
        var parts = after.Split(':', 3);
        if (parts.Length != 3)
        {
            throw new ArgumentException($"not a Change Tracking position: {after}", nameof(after));
        }
        var version = ParseVersion(after, parts[1]);
        if (version < await MinValidVersionAsync(conn, tx, ct))
        {
            return await RebuildAsync(conn, tx, after, ct);  // the snapshot took so long that its start version expired
        }
        string[]? lastKey = parts[2].Length == 0 ? null : JsonSerializer.Deserialize<string[]>(parts[2]);
        return await SnapshotAsync(conn, tx, after, version, lastKey, limit, ct);
    }

    private async Task<SourceBatch> SnapshotAsync(
        SqlConnection conn, SqlTransaction tx, string? after, long version, string[]? lastKey, int limit, CancellationToken ct)
    {
        var keys = plan.KeyColumns;
        var where = "";
        await using var cmd = new SqlCommand { Connection = conn, Transaction = tx };
        if (lastKey is not null)
        {
            if (lastKey.Length != keys.Count)
            {
                throw new ArgumentException("snapshot position does not match the table's key", nameof(after));
            }
            // (k1, k2, ...) > (@k0, @k1, ...) spelled out, since T-SQL has no row-value comparison.
            var ors = new List<string>();
            for (var i = 0; i < keys.Count; i++)
            {
                var ands = Enumerable.Range(0, i).Select(j => $"t.{Q(keys[j])} = @k{j}").Append($"t.{Q(keys[i])} > @k{i}");
                ors.Add("(" + string.Join(" AND ", ands) + ")");
                cmd.Parameters.AddWithValue($"@k{i}", lastKey[i]);  // shortcut: compared as text converted to the key type; fine for int, uniqueidentifier, (n)varchar keys
            }
            where = "WHERE " + string.Join(" OR ", ors);
        }
        cmd.CommandText = $"SELECT TOP (@n) {Select("t")} FROM {plan.Table} AS t {where} ORDER BY {string.Join(", ", keys.Select(k => "t." + Q(k)))}";
        cmd.Parameters.Add("@n", SqlDbType.Int).Value = limit;

        var rows = await ReadRowsAsync(cmd, ct);
        var position = $"snap:{version}";
        var events = rows.Select(r => Event(position, Upsert, version, r)).ToList();
        var to = rows.Count < limit
            ? $"ct:{version}"
            : $"snap:{version}:{JsonSerializer.Serialize(KeyValues(rows[^1]))}";
        return Batch(after, to, events);
    }

    private async Task<SourceBatch> ChangesAsync(SqlConnection conn, SqlTransaction tx, string after, long version, int limit, CancellationToken ct)
    {
        if (version < await MinValidVersionAsync(conn, tx, ct))
        {
            return await RebuildAsync(conn, tx, after, ct);
        }
        var rows = await ChangeRowsAsync(conn, tx, $"TOP (@n)", "", version, limit, ct);
        if (rows.Count == limit)
        {
            // Never end a batch in the middle of a version: the next read starts after the watermark version and would
            // skip the rest of it. Take every row of the last version, even past the limit.
            var last = rows[^1].Version;
            rows = [.. rows.Where(r => r.Version < last), .. await ChangeRowsAsync(conn, tx, "", "WHERE ct.SYS_CHANGE_VERSION = @last", version, last, ct)];
        }
        var events = rows.Select(r => Event($"ct:{r.Version}", r.Operation == "D" ? Delete : Upsert, r.Version, r.Values, r.Operation == "D")).ToList();
        var to = rows.Count == 0 ? after : $"ct:{rows[^1].Version}";
        return Batch(after, to, events);
    }

    private sealed record Change(long Version, string Operation, Dictionary<string, object> Values);

    private async Task<List<Change>> ChangeRowsAsync(
        SqlConnection conn, SqlTransaction tx, string top, string filter, long version, long limitOrLast, CancellationToken ct)
    {
        var keys = plan.KeyColumns;
        var join = string.Join(" AND ", keys.Select(k => $"t.{Q(k)} = ct.{Q(k)}"));
        var keySelect = string.Join(", ", keys.Select(k => $"ct.{Q(k)}"));
        var columns = string.Concat(plan.Columns.Select(c => $", t.{Q(c)}"));
        await using var cmd = new SqlCommand(
            $"SELECT {top} ct.SYS_CHANGE_VERSION, ct.SYS_CHANGE_OPERATION, {keySelect}{columns} " +
            $"FROM CHANGETABLE(CHANGES {plan.Table}, @v) AS ct LEFT JOIN {plan.Table} AS t ON {join} {filter} " +
            $"ORDER BY ct.SYS_CHANGE_VERSION, {keySelect}", conn, tx);
        cmd.Parameters.Add("@v", SqlDbType.BigInt).Value = version;
        cmd.Parameters.Add(top.Length > 0 ? "@n" : "@last", SqlDbType.BigInt).Value = limitOrLast;
        var result = new List<Change>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            var values = new Dictionary<string, object>();
            for (var i = 0; i < keys.Count; i++)
            {
                values[keys[i]] = r[2 + i];
            }
            for (var i = 0; i < plan.Columns.Count; i++)
            {
                values[plan.Columns[i]] = r[2 + keys.Count + i];
            }
            result.Add(new Change(r.GetInt64(0), r.GetString(1), values));
        }
        return result;
    }

    private async Task<SourceBatch> RebuildAsync(SqlConnection conn, SqlTransaction tx, string? after, CancellationToken ct)
    {
        // Contract section 7: an invalid cursor is never skipped silently. Tell the cloud, then copy a fresh snapshot.
        var current = await CurrentVersionAsync(conn, tx, ct);
        var position = $"snap:{current}";
        var rebuild = new SourceEvent(
            Ids.Event(siteId, sourceEpoch, Stream, position, "", "stream.rebuild", current),
            siteId, sourceEpoch, Stream, position, null, plan.EntityType, "", "stream.rebuild", current, plan.SchemaVersion, null,
            new JsonObject { ["reason"] = "change tracking cursor expired", ["expired_position"] = after }, null);
        return Batch(after, $"snap:{current}:", [rebuild]);
    }

    private string Select(string alias) =>
        string.Join(", ", plan.KeyColumns.Concat(plan.Columns).Select(c => $"{alias}.{Q(c)}"));

    private async Task<List<Dictionary<string, object>>> ReadRowsAsync(SqlCommand cmd, CancellationToken ct)
    {
        var names = plan.KeyColumns.Concat(plan.Columns).ToList();
        var rows = new List<Dictionary<string, object>>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            rows.Add(names.Select((n, i) => (n, r[i])).ToDictionary(x => x.n, x => x.Item2));
        }
        return rows;
    }

    private string[] KeyValues(Dictionary<string, object> row) => [.. plan.KeyColumns.Select(k => SqlValues.ToText(row[k]))];

    private SourceEvent Event(string position, string eventType, long version, Dictionary<string, object> row, bool keysOnly = false)
    {
        var keys = KeyValues(row);
        var entityId = keys.Length == 1 ? keys[0] : JsonSerializer.Serialize(keys);
        var payload = new JsonObject();
        foreach (var (name, value) in row)
        {
            if (!keysOnly || plan.KeyColumns.Contains(name))
            {
                payload[name] = SqlValues.ToJson(value);
            }
        }
        return new SourceEvent(
            Ids.Event(siteId, sourceEpoch, Stream, position, entityId, eventType, version),
            siteId, sourceEpoch, Stream, position, null, plan.EntityType, entityId, eventType, version, plan.SchemaVersion, null, payload, null);
    }

    private SourceBatch Batch(string? after, string to, IReadOnlyList<SourceEvent> events) =>
        new(Ids.Batch(siteId, sourceEpoch, Stream, after, to), siteId, sourceEpoch, Stream, after, to, events);

    private static async Task<long> CurrentVersionAsync(SqlConnection conn, SqlTransaction tx, CancellationToken ct) =>
        Convert.ToInt64(await new SqlCommand("SELECT CHANGE_TRACKING_CURRENT_VERSION()", conn, tx).ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);

    private async Task<long> MinValidVersionAsync(SqlConnection conn, SqlTransaction tx, CancellationToken ct)
    {
        await using var cmd = new SqlCommand("SELECT CHANGE_TRACKING_MIN_VALID_VERSION(OBJECT_ID(@t))", conn, tx);
        cmd.Parameters.AddWithValue("@t", plan.Table);
        var value = await cmd.ExecuteScalarAsync(ct);
        return value is DBNull or null
            ? throw new InvalidOperationException($"Change Tracking is no longer enabled on {plan.Table}")
            : Convert.ToInt64(value, CultureInfo.InvariantCulture);
    }

    private static long ParseVersion(string position, string text) =>
        long.TryParse(text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var v)
            ? v
            : throw new ArgumentException($"not a Change Tracking position: {position}", nameof(position));

    private static string Q(string name) => SourceCatalog.Quote(name);
}
