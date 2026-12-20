namespace Connector;

/// <summary>
/// Everything the connector knows about the ERP's tables comes from here, so the real ERP plugs in by settings.
/// Every name is checked against the live catalog at start-up (SourceCatalog); nothing is trusted blindly.
/// </summary>
public sealed class ConnectorSettings
{
    public string SiteId { get; init; } = "";
    public string CloudBaseUrl { get; init; } = "";
    public int BatchSize { get; init; } = 500;
    public int PollSeconds { get; init; } = 5;
    public OutboxSettings? Outbox { get; init; }
    public List<TrackedTableSettings> TrackedTables { get; init; } = [];
}

/// <summary>Outbox table and column names. Defaults follow V1-ARCHITECTURE-LOCK-PACK section 1.5.</summary>
public sealed class OutboxSettings
{
    public string Table { get; init; } = "sync.Outbox";
    public string RowVersion { get; init; } = "RV";
    public string Sequence { get; init; } = "Seq";
    public string EntityType { get; init; } = "EntityType";
    public string EntityId { get; init; } = "DocKey";
    public string DocVersion { get; init; } = "DocVersion";
    public string EventType { get; init; } = "EventType";
    public string SchemaVersion { get; init; } = "SchemaVer";
    public string Payload { get; init; } = "PayloadJson";
    public string OccurredAt { get; init; } = "CreatedUtc";
}

/// <summary>A Change Tracking table. Key columns come from its primary key; only Columns are ever read besides keys.</summary>
public sealed class TrackedTableSettings
{
    public string Table { get; init; } = "";
    public string EntityType { get; init; } = "";
    public List<string> Columns { get; init; } = [];
    public int SchemaVersion { get; init; } = 1;
}
