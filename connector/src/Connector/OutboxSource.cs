using System.Buffers.Binary;
using System.Data;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;

namespace Connector;

/// <summary>Values travel as strings (money, quantities, dates, ids), never as floats; only true/false stay booleans.</summary>
internal static class SqlValues
{
    public static JsonNode? ToJson(object value) => value switch
    {
        DBNull => null,
        bool b => JsonValue.Create(b),
        string s => JsonValue.Create(s),
        _ => JsonValue.Create(ToText(value)),
    };

    public static string ToText(object value) => value switch
    {
        string s => s,
        Guid g => g.ToString(),
        DateTime d => d.ToString("yyyy-MM-ddTHH:mm:ss.fffffff", CultureInfo.InvariantCulture),
        DateTimeOffset d => d.ToString("O", CultureInfo.InvariantCulture),
        byte[] bytes => Convert.ToBase64String(bytes),
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),  // decimal keeps its scale: 1000.50 stays "1000.50"
        _ => value.ToString() ?? "",
    };
}

/// <summary>
/// Documents from the ERP's transactional outbox (contract section 6), in rowversion order, never past a write that
/// is still in flight. Positions look like "rv:" + 16 hex digits.
/// </summary>
public sealed class OutboxSource(string connectionString, OutboxPlan plan, string siteId, string sourceEpoch) : IChangeSource
{
    public string Stream => "outbox";
    public string SourceEpoch => sourceEpoch;

    public static string Format(ulong rv) => "rv:" + rv.ToString("X16", CultureInfo.InvariantCulture);

    private static ulong Parse(string? position)
    {
        if (position is null)
        {
            return 0;
        }
        if (position.Length == 19 && position.StartsWith("rv:", StringComparison.Ordinal)
            && ulong.TryParse(position.AsSpan(3), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var rv))
        {
            return rv;
        }
        throw new ArgumentException($"not an outbox position: {position}", nameof(position));
    }

    public async Task<SourceBatch> ReadAsync(string? after, int limit, CancellationToken ct)
    {
        var last = Parse(after);
        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync(ct);

        // Read the upper bound BEFORE the snapshot starts. Every rowversion below it belongs to a transaction that has
        // already finished, so the snapshot sees all of them. Taken inside the snapshot, a transaction committing in
        // between would sit below the bound yet be invisible, and be skipped for good.
        var upper = (byte[])(await new SqlCommand("SELECT MIN_ACTIVE_ROWVERSION()", conn).ExecuteScalarAsync(ct))!;

        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.Snapshot, ct);
        var p = plan;
        await using var cmd = new SqlCommand(
            $"SELECT TOP (@n) o.{Q(p.RowVersion)}, o.{Q(p.Sequence)}, o.{Q(p.EntityType)}, o.{Q(p.EntityId)}, o.{Q(p.DocVersion)}, " +
            $"o.{Q(p.EventType)}, o.{Q(p.SchemaVersion)}, o.{Q(p.Payload)}, o.{Q(p.OccurredAt)} " +
            $"FROM {p.Table} AS o WHERE o.{Q(p.RowVersion)} > @last AND o.{Q(p.RowVersion)} < @upper ORDER BY o.{Q(p.RowVersion)}",
            conn, tx);
        cmd.Parameters.Add("@n", SqlDbType.Int).Value = limit;
        cmd.Parameters.Add("@last", SqlDbType.Binary, 8).Value = ToBytes(last);
        cmd.Parameters.Add("@upper", SqlDbType.Binary, 8).Value = upper;

        var events = new List<SourceEvent>();
        var to = last;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                to = BinaryPrimitives.ReadUInt64BigEndian((byte[])r[0]);
                var position = Format(to);
                var entityType = SqlValues.ToText(r[2]);
                var entityId = SqlValues.ToText(r[3]);
                var eventType = SqlValues.ToText(r[5]);
                var version = Convert.ToInt64(r[4], CultureInfo.InvariantCulture);
                var (payload, error) = ParsePayload(r[7]);
                events.Add(new SourceEvent(
                    Ids.Event(siteId, sourceEpoch, Stream, position, entityId, eventType, version),
                    siteId, sourceEpoch, Stream, position, Convert.ToInt64(r[1], CultureInfo.InvariantCulture),
                    entityType, entityId, eventType, version, Convert.ToInt32(r[6], CultureInfo.InvariantCulture),
                    r[8] switch
                    {
                        DateTime d => d.ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture) + "Z",  // the outbox stores UTC
                        DateTimeOffset d => d.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture) + "Z",
                        _ => null,
                    },
                    payload, error));
            }
        }
        await tx.CommitAsync(ct);
        var toPosition = Format(to);
        return new SourceBatch(Ids.Batch(siteId, sourceEpoch, Stream, after, toPosition), siteId, sourceEpoch, Stream, after, toPosition, events);
    }

    // A bad payload is the ERP's problem to fix, but the stream must not stall or drop it: flag it for the cloud's quarantine.
    private static (JsonNode? Payload, string? Error) ParsePayload(object value)
    {
        if (value is not string text)
        {
            return (null, "missing payload");
        }
        try
        {
            return (JsonNode.Parse(text), null);
        }
        catch (JsonException)
        {
            return (null, "invalid json");
        }
    }

    private static string Q(string name) => SourceCatalog.Quote(name);

    private static byte[] ToBytes(ulong value)
    {
        var bytes = new byte[8];
        BinaryPrimitives.WriteUInt64BigEndian(bytes, value);
        return bytes;
    }
}
