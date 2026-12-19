using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace Connector;

/// <summary>Outbox resolved against the catalog: Table is bracket-quoted; column names are the catalog's own spelling.</summary>
public sealed record OutboxPlan(
    string Table, string RowVersion, string Sequence, string EntityType, string EntityId, string DocVersion,
    string EventType, string SchemaVersion, string Payload, string OccurredAt);

/// <summary>A tracked table resolved against the catalog: Table is bracket-quoted; column names are the catalog's own spelling.</summary>
public sealed record TrackedTablePlan(string Table, string EntityType, int SchemaVersion, IReadOnlyList<string> KeyColumns, IReadOnlyList<string> Columns);

public sealed record ValidatedSource(string SourceEpoch, OutboxPlan? Outbox, IReadOnlyList<TrackedTablePlan> Tables);

/// <summary>Start-up checks against the live catalog. Fails closed and reports every problem at once.</summary>
public static partial class SourceCatalog
{
    private const int RowVersionType = 189;  // sys.types: timestamp / rowversion

    [GeneratedRegex("^[A-Za-z0-9._-]{1,64}$")]
    private static partial Regex SiteIdPattern();

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9_]{0,63}$")]
    private static partial Regex EntityTypePattern();

    [GeneratedRegex("[A-Z]?[a-z]+|[A-Z]+(?![a-z])|[0-9]+")]
    private static partial Regex Words();

    // Whole-word hits only for short words: "PinCode" (Indian postal code) and "Hashtag"-like names must pass.
    private static readonly HashSet<string> SecretWords = ["password", "passwd", "pwd", "hash", "salt", "token", "secret", "otp", "apikey"];
    private static readonly string[] SecretFragments = ["password", "passwd", "secret", "token", "apikey"];

    public static bool LooksSecret(string column)
    {
        var lower = column.ToLowerInvariant();
        return SecretFragments.Any(lower.Contains) || Words().Matches(column).Any(m => SecretWords.Contains(m.Value.ToLowerInvariant()));
    }

    public static string Quote(string name) => "[" + name.Replace("]", "]]", StringComparison.Ordinal) + "]";

    public static async Task<ValidatedSource> ValidateAsync(string connectionString, ConnectorSettings settings, CancellationToken ct = default)
    {
        var problems = new List<string>();
        if (!SiteIdPattern().IsMatch(settings.SiteId))
        {
            problems.Add("site id must be 1 to 64 letters, digits, '.', '_' or '-'");
        }
        if (settings.BatchSize is < 1 or > 5000)
        {
            problems.Add("batch size must be between 1 and 5000");
        }
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync(ct);

        var snapshotAllowed = await ScalarAsync(conn, "SELECT snapshot_isolation_state FROM sys.databases WHERE database_id = DB_ID()", ct);
        if (snapshotAllowed is not (byte)1)
        {
            problems.Add("database must allow SNAPSHOT isolation (contract section 7)");
        }

        OutboxPlan? outbox = null;
        if (settings.Outbox is { } o)
        {
            outbox = await OutboxAsync(conn, o, problems, ct);
        }
        var tables = new List<TrackedTablePlan>();
        foreach (var t in settings.TrackedTables)
        {
            if (await TrackedAsync(conn, t, problems, ct) is { } plan)
            {
                tables.Add(plan);
            }
        }
        foreach (var dup in settings.TrackedTables.GroupBy(t => t.EntityType, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1))
        {
            problems.Add($"entity type {dup.Key} is configured twice");
        }
        if (settings.Outbox is null && settings.TrackedTables.Count == 0)
        {
            problems.Add("nothing to read: configure an outbox or at least one tracked table");
        }

        var epoch = await EpochAsync(conn, problems, ct);
        if (problems.Count > 0)
        {
            throw new ConnectorConfigException(problems);
        }
        return new ValidatedSource(epoch!, outbox, tables);
    }

    /// <summary>
    /// Changes when the database is restored: recovery_fork_guid gets a new value on RESTORE, while create_date and
    /// database_guid do not (checked on SQL Server 2022, 19 Dec 2026). A new epoch tells the cloud to rebuild.
    /// </summary>
    private static async Task<string?> EpochAsync(SqlConnection conn, List<string> problems, CancellationToken ct)
    {
        await using var cmd = new SqlCommand(
            "SELECT CONVERT(varchar(36), database_guid), CONVERT(varchar(36), recovery_fork_guid) " +
            "FROM sys.database_recovery_status WHERE database_id = DB_ID()", conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct) || reader.IsDBNull(0) || reader.IsDBNull(1))
        {
            problems.Add("cannot read the database restore marker (sys.database_recovery_status): grant VIEW DATABASE STATE");
            return null;
        }
        var marker = reader.GetString(0) + "|" + reader.GetString(1);
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(marker)));
    }

    private sealed record TableInfo(string QuotedName, int ObjectId, Dictionary<string, (string Name, int Type)> Columns, List<string> Key, bool Tracked);

    private static async Task<TableInfo?> TableAsync(SqlConnection conn, string name, List<string> problems, CancellationToken ct)
    {
        var parts = name.Split('.');
        if (parts.Length != 2 || parts.Any(string.IsNullOrWhiteSpace))
        {
            problems.Add($"table '{name}' must be written as schema.table");  // shortcut: names containing '.' are not supported
            return null;
        }
        await using var cmd = new SqlCommand(
            "SELECT t.object_id, s.name, t.name FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id " +
            "WHERE s.name = @s AND t.name = @t", conn);
        cmd.Parameters.AddWithValue("@s", parts[0]);
        cmd.Parameters.AddWithValue("@t", parts[1]);
        int id;
        string quoted;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            if (!await reader.ReadAsync(ct))
            {
                problems.Add($"table {name} does not exist or is not visible to the connector login");
                return null;
            }
            id = reader.GetInt32(0);
            quoted = Quote(reader.GetString(1)) + "." + Quote(reader.GetString(2));
        }

        var columns = new Dictionary<string, (string, int)>(StringComparer.OrdinalIgnoreCase);
        await using (var c = new SqlCommand("SELECT name, system_type_id FROM sys.columns WHERE object_id = @id", conn))
        {
            c.Parameters.AddWithValue("@id", id);
            await using var reader = await c.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                columns[reader.GetString(0)] = (reader.GetString(0), reader.GetByte(1));
            }
        }
        var key = new List<string>();
        await using (var k = new SqlCommand(
            "SELECT c.name FROM sys.indexes i JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id " +
            "JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id " +
            "WHERE i.object_id = @id AND i.is_primary_key = 1 ORDER BY ic.key_ordinal", conn))
        {
            k.Parameters.AddWithValue("@id", id);
            await using var reader = await k.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                key.Add(reader.GetString(0));
            }
        }
        var tracked = await ScalarAsync(conn, "SELECT COUNT(*) FROM sys.change_tracking_tables WHERE object_id = @id", ct, ("@id", id)) is int n && n > 0;
        return new TableInfo(quoted, id, columns, key, tracked);
    }

    private static async Task<OutboxPlan?> OutboxAsync(SqlConnection conn, OutboxSettings o, List<string> problems, CancellationToken ct)
    {
        var table = await TableAsync(conn, o.Table, problems, ct);
        if (table is null)
        {
            return null;
        }
        string? Col(string setting, string name)
        {
            if (table.Columns.TryGetValue(name, out var c))
            {
                return c.Name;
            }
            problems.Add($"outbox column {setting} = {name} does not exist in {o.Table}");
            return null;
        }
        var rv = Col("RowVersion", o.RowVersion);
        if (rv is not null && table.Columns[o.RowVersion].Type != RowVersionType)
        {
            problems.Add($"outbox column RowVersion = {o.RowVersion} must be a rowversion column");
        }
        var cols = new[]
        {
            rv, Col("Sequence", o.Sequence), Col("EntityType", o.EntityType), Col("EntityId", o.EntityId),
            Col("DocVersion", o.DocVersion), Col("EventType", o.EventType), Col("SchemaVersion", o.SchemaVersion),
            Col("Payload", o.Payload), Col("OccurredAt", o.OccurredAt),
        };
        return cols.Any(c => c is null)
            ? null
            : new OutboxPlan(table.QuotedName, cols[0]!, cols[1]!, cols[2]!, cols[3]!, cols[4]!, cols[5]!, cols[6]!, cols[7]!, cols[8]!);
    }

    private static async Task<TrackedTablePlan?> TrackedAsync(SqlConnection conn, TrackedTableSettings t, List<string> problems, CancellationToken ct)
    {
        if (!EntityTypePattern().IsMatch(t.EntityType))
        {
            problems.Add($"entity type '{t.EntityType}' for {t.Table} must be a letter then letters, digits or '_'");
        }
        var table = await TableAsync(conn, t.Table, problems, ct);
        if (table is null)
        {
            return null;
        }
        var before = problems.Count;
        if (table.Key.Count == 0)
        {
            problems.Add($"{t.Table} has no primary key (contract section 7)");
        }
        if (!table.Tracked)
        {
            problems.Add($"{t.Table} does not have Change Tracking enabled");
        }
        var columns = new List<string>();
        foreach (var name in t.Columns)
        {
            if (!table.Columns.TryGetValue(name, out var c))
            {
                problems.Add($"column {name} does not exist in {t.Table}");
            }
            else if (LooksSecret(c.Name))
            {
                problems.Add($"column {c.Name} in {t.Table} looks like a secret and is never read");
            }
            else if (!table.Key.Contains(c.Name, StringComparer.OrdinalIgnoreCase))
            {
                columns.Add(c.Name);
            }
        }
        if (problems.Count > before)
        {
            return null;
        }
        return new TrackedTablePlan(table.QuotedName, t.EntityType, t.SchemaVersion, table.Key, columns);
    }

    private static async Task<object?> ScalarAsync(SqlConnection conn, string sql, CancellationToken ct, params (string, object)[] parameters)
    {
        await using var cmd = new SqlCommand(sql, conn);
        foreach (var (name, value) in parameters)
        {
            cmd.Parameters.AddWithValue(name, value);
        }
        var result = await cmd.ExecuteScalarAsync(ct);
        return result is DBNull ? null : result;
    }
}
