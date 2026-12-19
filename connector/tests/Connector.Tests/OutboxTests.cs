using Microsoft.Data.SqlClient;

namespace Connector.Tests;

// Row 4 and the envelope: committed outbox rows in rowversion order, never past a still-open transaction.
public sealed class OutboxTests
{
    private static async Task<(OutboxSource Source, ValidatedSource Plan)> Open(FakeErp erp)
    {
        var plan = await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A());
        return (new OutboxSource(erp.ConnectionString, plan.Outbox!, "site-demo-01", plan.SourceEpoch), plan);
    }

    [Fact]
    public async Task Reads_in_order_in_bounded_batches_with_the_contract_envelope()
    {
        await using var erp = await FakeErp.CreateAsync();
        for (var n = 1; n <= 5; n++)
        {
            await erp.AddOutboxAsync($"INV|C1|FY26|{n}", 1, payload: $"{{\"amount\":\"{n}.50\"}}");
        }
        var (source, plan) = await Open(erp);
        var first = await source.ReadAsync(null, 3, default);
        var second = await source.ReadAsync(first.To, 3, default);
        var third = await source.ReadAsync(second.To, 3, default);

        Assert.Equal(["INV|C1|FY26|1", "INV|C1|FY26|2", "INV|C1|FY26|3"], first.Events.Select(e => e.EntityId));
        Assert.Equal(["INV|C1|FY26|4", "INV|C1|FY26|5"], second.Events.Select(e => e.EntityId));
        Assert.Empty(third.Events);
        Assert.Equal(second.To, third.To);

        var e = first.Events[0];
        Assert.Equal(("outbox", "site-demo-01", plan.SourceEpoch), (e.Stream, e.SiteId, e.SourceEpoch));
        Assert.Equal(("SalesInvoice", "posted", 1L, 1), (e.EntityType, e.EventType, e.DocVersion, e.SchemaVersion));
        Assert.Equal("1.50", e.Payload!["amount"]!.GetValue<string>());
        Assert.Equal(1L, e.Seq);
        Assert.NotNull(e.OccurredAt);
        Assert.Equal("outbox", first.Stream);
        Assert.Null(first.From);
    }

    [Fact]
    public async Task Stops_before_an_open_transaction_then_picks_it_up_without_a_gap()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        await using var writer = new SqlConnection(erp.ConnectionString);
        await writer.OpenAsync();
        var tx = (SqlTransaction)await writer.BeginTransactionAsync();
        await new SqlCommand(
            "INSERT INTO sync.Outbox (TenantId, EntityType, DocKey, DocVersion, EventType, SchemaVer, PayloadJson) " +
            "VALUES (NEWID(), 'SalesInvoice', 'DOC-2', 1, 'posted', 1, '{}')", writer, tx).ExecuteNonQueryAsync();
        await erp.AddOutboxAsync("DOC-3", 1);  // commits after DOC-2 started: a higher rowversion

        var (source, _) = await Open(erp);
        var before = await source.ReadAsync(null, 100, default);
        Assert.Equal(["DOC-1"], before.Events.Select(e => e.EntityId));  // DOC-3 must wait for DOC-2

        await tx.CommitAsync();
        var after = await source.ReadAsync(before.To, 100, default);
        Assert.Equal(["DOC-2", "DOC-3"], after.Events.Select(e => e.EntityId));
    }

    [Fact]
    public async Task Same_range_gives_the_same_batch_and_event_ids()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        await erp.AddOutboxAsync("DOC-1", 2, "revised");
        var (source, _) = await Open(erp);
        var a = await source.ReadAsync(null, 10, default);
        var b = await source.ReadAsync(null, 10, default);
        Assert.Equal(a.BatchId, b.BatchId);
        Assert.Equal(a.Events.Select(e => e.EventId), b.Events.Select(e => e.EventId));
        Assert.Equal(2, a.Events.Select(e => e.EventId).Distinct().Count());
    }

    [Fact]
    public async Task Invalid_payload_json_is_flagged_not_dropped()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1, payload: "{not json");
        await erp.AddOutboxAsync("DOC-2", 1);
        var (source, _) = await Open(erp);
        var batch = await source.ReadAsync(null, 10, default);
        Assert.Equal(2, batch.Events.Count);
        Assert.Null(batch.Events[0].Payload);
        Assert.Equal("invalid json", batch.Events[0].PayloadError);
        Assert.Null(batch.Events[1].PayloadError);
    }

    [Fact]
    public async Task A_position_from_another_stream_is_refused()
    {
        await using var erp = await FakeErp.CreateAsync();
        var (source, _) = await Open(erp);
        await Assert.ThrowsAsync<ArgumentException>(() => source.ReadAsync("ct:5", 10, default));
    }
}
