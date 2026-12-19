using Microsoft.Data.SqlClient;

namespace Connector.Tests;

// Row 8 and restores: the watermark lives in the cloud and moves only on an acknowledgement.
public sealed class PumpTests
{
    private static async Task<OutboxSource> Outbox(FakeErp erp)
    {
        var plan = await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A());
        return new OutboxSource(erp.ConnectionString, plan.Outbox!, "site-demo-01", plan.SourceEpoch);
    }

    [Fact]
    public async Task Unacknowledged_batch_is_resent_identically_and_the_watermark_waits()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        await erp.AddOutboxAsync("DOC-2", 1);
        var source = await Outbox(erp);
        var cloud = new FakeCloud { FailNextSends = 1 };

        await Assert.ThrowsAsync<CloudUnavailableException>(() => Pump.RunOnceAsync(source, cloud, 10, default));
        Assert.False(cloud.Checkpoints.ContainsKey("outbox"));
        Assert.Equal(2, await Pump.RunOnceAsync(source, cloud, 10, default));
        Assert.Equal(0, await Pump.RunOnceAsync(source, cloud, 10, default));

        Assert.Equal(2, cloud.Received.Count);
        Assert.Equal(cloud.Received[0].BatchId, cloud.Received[1].BatchId);
        Assert.Equal(cloud.Received[0].Events.Select(e => e.EventId), cloud.Received[1].Events.Select(e => e.EventId));
        Assert.Equal(cloud.Received[1].To, cloud.Checkpoints["outbox"].Position);
    }

    [Fact]
    public async Task An_acknowledgement_for_a_different_position_is_refused()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        var source = await Outbox(erp);
        var cloud = new LyingCloud();
        await Assert.ThrowsAsync<CloudProtocolException>(() => Pump.RunOnceAsync(source, cloud, 10, default));
    }

    [Fact]
    public async Task Checkpoint_from_another_source_epoch_restarts_the_stream_from_the_beginning()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        var source = await Outbox(erp);
        var cloud = new FakeCloud();
        cloud.Checkpoints["outbox"] = new Checkpoint("an-older-restore", "rv:00000000FFFFFFFF");
        Assert.Equal(1, await Pump.RunOnceAsync(source, cloud, 10, default));
        Assert.Null(cloud.Received[0].From);
    }

    [Fact]
    public async Task A_database_restore_changes_the_source_epoch()
    {
        await using var erp = await FakeErp.CreateAsync();
        var before = (await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A())).SourceEpoch;
        var again = (await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A())).SourceEpoch;
        Assert.Equal(before, again);

        var file = $"/var/opt/mssql/data/{erp.Name}.bak";  // path inside the SQL Server container
        SqlConnection.ClearAllPools();
        await using (var admin = new SqlConnection(FakeErp.AdminUrl))
        {
            await admin.OpenAsync();
            await new SqlCommand($"BACKUP DATABASE [{erp.Name}] TO DISK = '{file}' WITH INIT", admin) { CommandTimeout = 120 }.ExecuteNonQueryAsync();
            await new SqlCommand(
                $"ALTER DATABASE [{erp.Name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; " +
                $"RESTORE DATABASE [{erp.Name}] FROM DISK = '{file}' WITH REPLACE; " +
                $"ALTER DATABASE [{erp.Name}] SET MULTI_USER", admin) { CommandTimeout = 120 }.ExecuteNonQueryAsync();
        }
        SqlConnection.ClearAllPools();
        var after = (await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A())).SourceEpoch;
        Assert.NotEqual(before, after);
    }

    private sealed class LyingCloud : ICloudIngest
    {
        public Task<Checkpoint?> GetCheckpointAsync(string stream, CancellationToken ct) => Task.FromResult<Checkpoint?>(null);
        public Task<Ack> SendAsync(SourceBatch batch, CancellationToken ct) => Task.FromResult(new Ack("rv:00000000FFFFFFFF"));
    }
}
