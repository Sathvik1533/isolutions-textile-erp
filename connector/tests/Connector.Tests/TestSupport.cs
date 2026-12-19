using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace Connector.Tests;

/// <summary>A throwaway database on the local SQL Server, built from a synthetic fixture. Dropped on dispose.</summary>
public sealed class FakeErp : IAsyncDisposable
{
    private readonly string adminUrl;
    public string Name { get; }
    public string ConnectionString { get; }

    private FakeErp(string adminUrl, string name)
    {
        this.adminUrl = adminUrl;
        Name = name;
        ConnectionString = new SqlConnectionStringBuilder(adminUrl) { InitialCatalog = name }.ConnectionString;
    }

    public static string AdminUrl =>
        Environment.GetEnvironmentVariable("ERP_SQLSERVER_URL") is { Length: > 0 } url
            ? url
            : throw new InvalidOperationException("ERP_SQLSERVER_URL is not set: these tests need a real SQL Server");

    public static async Task<FakeErp> CreateAsync(string fixture = "fake-erp-a.sql")
    {
        var erp = new FakeErp(AdminUrl, $"t13c_{Guid.NewGuid():N}");
        await using (var conn = new SqlConnection(erp.adminUrl))
        {
            await conn.OpenAsync();
            foreach (var sql in new[]
            {
                $"CREATE DATABASE [{erp.Name}]",
                $"ALTER DATABASE [{erp.Name}] SET ALLOW_SNAPSHOT_ISOLATION ON",
                $"ALTER DATABASE [{erp.Name}] SET CHANGE_TRACKING = ON (CHANGE_RETENTION = 2 DAYS, AUTO_CLEANUP = ON)",
            })
            {
                await new SqlCommand(sql, conn).ExecuteNonQueryAsync();
            }
        }
        var script = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", fixture));
        foreach (var batch in Regex.Split(script, @"^\s*GO\s*$", RegexOptions.Multiline))
        {
            await erp.ExecAsync(batch);
        }
        return erp;
    }

    public async Task ExecAsync(string sql, params (string Name, object? Value)[] parameters)
    {
        await using var conn = new SqlConnection(ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        foreach (var (name, value) in parameters)
        {
            cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
        }
        await cmd.ExecuteNonQueryAsync();
    }

    public async Task<object?> ScalarAsync(string sql)
    {
        await using var conn = new SqlConnection(ConnectionString);
        await conn.OpenAsync();
        var value = await new SqlCommand(sql, conn).ExecuteScalarAsync();
        return value is DBNull ? null : value;
    }

    public Task AddOutboxAsync(string docKey, int version, string eventType = "posted", string payload = "{\"lines\":[]}") =>
        ExecAsync(
            "INSERT INTO sync.Outbox (TenantId, EntityType, DocKey, DocVersion, EventType, SchemaVer, PayloadJson) " +
            "VALUES (NEWID(), 'SalesInvoice', @k, @v, @e, 1, @p)",
            ("@k", docKey), ("@v", version), ("@e", eventType), ("@p", payload));

    public async ValueTask DisposeAsync()
    {
        SqlConnection.ClearAllPools();
        await using var conn = new SqlConnection(adminUrl);
        await conn.OpenAsync();
        await new SqlCommand(
            $"ALTER DATABASE [{Name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{Name}]", conn)
            .ExecuteNonQueryAsync();
    }
}

/// <summary>In-memory cloud: stores the acknowledged checkpoint per stream; can refuse to acknowledge.</summary>
public sealed class FakeCloud : ICloudIngest
{
    public Dictionary<string, Checkpoint> Checkpoints { get; } = [];
    public List<SourceBatch> Received { get; } = [];
    public int FailNextSends { get; set; }

    public Task<Checkpoint?> GetCheckpointAsync(string stream, CancellationToken ct) =>
        Task.FromResult(Checkpoints.TryGetValue(stream, out var c) ? c : null);

    public Task<Ack> SendAsync(SourceBatch batch, CancellationToken ct)
    {
        Received.Add(batch);
        if (FailNextSends > 0)
        {
            FailNextSends--;
            throw new CloudUnavailableException("fake cloud did not acknowledge");
        }
        Checkpoints[batch.Stream] = new Checkpoint(batch.SourceEpoch, batch.To);
        return Task.FromResult(new Ack(batch.To));
    }

    public IEnumerable<SourceEvent> Events(string stream) => Received.Where(b => b.Stream == stream).SelectMany(b => b.Events);
}

public static class Settings
{
    public static ConnectorSettings A(params TrackedTableSettings[] tables) => new()
    {
        SiteId = "site-demo-01",
        Outbox = new OutboxSettings(),
        TrackedTables = tables.Length > 0 ? [.. tables] : [Party()],
    };

    public static TrackedTableSettings Party() => new()
    {
        Table = "dbo.Party",
        EntityType = "Party",
        Columns = ["Name", "City", "PinCode", "CreditLimit", "IsActive"],
    };
}
