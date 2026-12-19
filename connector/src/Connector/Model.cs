using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Connector;

/// <summary>One change in the contract's event envelope (contract section 5). The cloud derives the tenant from the site.</summary>
public sealed record SourceEvent(
    string EventId,
    string SiteId,
    string SourceEpoch,
    string Stream,
    string Position,
    long? Seq,
    string EntityType,
    string EntityId,
    string EventType,
    long DocVersion,
    int SchemaVersion,
    string? OccurredAt,
    JsonNode? Payload,
    string? PayloadError);

/// <summary>Events read after position From up to and including To. To becomes the cloud's checkpoint once acknowledged.</summary>
public sealed record SourceBatch(
    string BatchId,
    string SiteId,
    string SourceEpoch,
    string Stream,
    string? From,
    string To,
    IReadOnlyList<SourceEvent> Events);

public sealed record Checkpoint(string SourceEpoch, string Position);

public sealed record Ack(string Position);

public interface IChangeSource
{
    string Stream { get; }
    string SourceEpoch { get; }
    Task<SourceBatch> ReadAsync(string? after, int limit, CancellationToken ct);
}

public interface ICloudIngest
{
    Task<Checkpoint?> GetCheckpointAsync(string stream, CancellationToken ct);
    Task<Ack> SendAsync(SourceBatch batch, CancellationToken ct);
}

/// <summary>A control command from the cloud (T14). Control and read class only: nothing here writes to the ERP.</summary>
public sealed record ControlCommand(string CommandId, string Kind, JsonObject? Args);

/// <summary>Status is "done" or "rejected"; Detail is at most 200 characters and never carries row data.</summary>
public sealed record CommandAck(string Status, string? Detail, JsonObject? Result);

public delegate Task<CommandAck> CommandHandler(ControlCommand command, CancellationToken ct);

public interface ICloudControl
{
    Task<IReadOnlyList<ControlCommand>> GetCommandsAsync(CancellationToken ct);
    Task AckAsync(string commandId, CommandAck ack, CancellationToken ct);
}

public sealed class ConnectorConfigException(IReadOnlyList<string> problems)
    : Exception("connector settings refused: " + string.Join("; ", problems))
{
    public IReadOnlyList<string> Problems { get; } = problems;
}

public sealed class CloudUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

public sealed class CloudRejectedException(int status, string? code)
    : Exception($"cloud rejected the request: HTTP {status} {code}")
{
    public int Status { get; } = status;
    public string? Code { get; } = code;
}

public sealed class CloudProtocolException(string message) : Exception(message);

internal static class Ids
{
    /// <summary>Same inputs, same id: a resent batch or event is recognised by the cloud.</summary>
    public static string Deterministic(params string[] parts)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\u001f', parts)));
        hash[6] = (byte)((hash[6] & 0x0F) | 0x80);  // UUID version 8 (custom), RFC 9562
        hash[8] = (byte)((hash[8] & 0x3F) | 0x80);
        return new Guid(hash.AsSpan(0, 16), bigEndian: true).ToString();
    }

    public static string Batch(string site, string epoch, string stream, string? from, string to) =>
        Deterministic("batch", site, epoch, stream, from ?? "", to);

    public static string Event(string site, string epoch, string stream, string position, string entityId, string eventType, long version) =>
        Deterministic("event", site, epoch, stream, position, entityId, eventType, version.ToString(System.Globalization.CultureInfo.InvariantCulture));
}
