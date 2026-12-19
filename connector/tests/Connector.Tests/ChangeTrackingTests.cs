namespace Connector.Tests;

// Rows 5 to 7: Change Tracking for masters, users and permissions.
public sealed class ChangeTrackingTests
{
    private static async Task<ChangeTrackingSource> Open(FakeErp erp, TrackedTableSettings? table = null)
    {
        var plan = await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A(table ?? Settings.Party()));
        return new ChangeTrackingSource(erp.ConnectionString, plan.Tables[0], "site-demo-01", plan.SourceEpoch);
    }

    private static Task AddParty(FakeErp erp, Guid id, string name, decimal? limit = 1000.50m) => erp.ExecAsync(
        "INSERT INTO dbo.Party (PartyId, Name, City, PinCode, CreditLimit, IsActive) VALUES (@id, @n, 'Surat', '395003', @l, 1)",
        ("@id", id), ("@n", name), ("@l", limit));

    private static async Task<List<SourceEvent>> Drain(ChangeTrackingSource source, FakeCloud cloud, int limit = 2)
    {
        while (await Pump.RunOnceAsync(source, cloud, limit, default) > 0)
        {
        }
        return cloud.Events(source.Stream).ToList();
    }

    [Fact]
    public async Task Snapshot_then_changes_deliver_every_row_once_at_its_latest_state()
    {
        await using var erp = await FakeErp.CreateAsync();
        var ids = Enumerable.Range(0, 5).Select(_ => Guid.NewGuid()).OrderBy(g => g).ToList();
        foreach (var (id, n) in ids.Select((id, n) => (id, n)))
        {
            await AddParty(erp, id, $"Party {n}");
        }
        var source = await Open(erp);
        var cloud = new FakeCloud();
        var snapshot = await Drain(source, cloud);
        Assert.Equal(5, snapshot.Count);
        Assert.All(snapshot, e => Assert.Equal("master.upsert", e.EventType));
        Assert.True(cloud.Received.Count >= 3);  // bounded pages of 2

        await erp.ExecAsync("UPDATE dbo.Party SET Name = 'Renamed' WHERE PartyId = @id", ("@id", ids[1]));
        await erp.ExecAsync("DELETE FROM dbo.Party WHERE PartyId = @id", ("@id", ids[2]));
        var added = Guid.NewGuid();
        await AddParty(erp, added, "New", null);
        cloud.Received.Clear();
        var changes = await Drain(source, cloud);

        Assert.Equal(3, changes.Count);
        var renamed = changes.Single(e => e.EntityId == ids[1].ToString());
        Assert.Equal(("master.upsert", "Renamed"), (renamed.EventType, renamed.Payload!["Name"]!.GetValue<string>()));
        var deleted = changes.Single(e => e.EntityId == ids[2].ToString());
        Assert.Equal("master.delete", deleted.EventType);
        Assert.Equal(ids[2].ToString(), deleted.Payload!["PartyId"]!.GetValue<string>());
        Assert.Equal(["PartyId"], deleted.Payload.AsObject().Select(p => p.Key));  // a delete carries the key only
        var fresh = changes.Single(e => e.EntityId == added.ToString());
        Assert.Null(fresh.Payload!["CreditLimit"]);
        Assert.True(renamed.DocVersion > snapshot.Max(e => e.DocVersion));
    }

    [Fact]
    public async Task Payload_holds_allowlisted_columns_only_and_money_as_strings()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.ExecAsync(
            "INSERT INTO dbo.AppUser (UserId, LoginName, PasswordHash, CredentialVersion, IsActive) VALUES (7, 'ravi', 0x0102, 3, 1)");
        await AddParty(erp, Guid.NewGuid(), "Shree Textiles", 123456789012.34m);
        var user = new TrackedTableSettings { Table = "dbo.AppUser", EntityType = "User", Columns = ["LoginName", "CredentialVersion", "IsActive"] };
        var users = await Drain(await Open(erp, user), new FakeCloud());
        var parties = await Drain(await Open(erp), new FakeCloud());

        var keys = users.Single().Payload!.AsObject().Select(p => p.Key).Order();
        Assert.Equal(["CredentialVersion", "IsActive", "LoginName", "UserId"], keys);
        Assert.Equal("7", users.Single().EntityId);
        Assert.Equal("3", users.Single().Payload!["CredentialVersion"]!.GetValue<string>());
        Assert.True(users.Single().Payload!["IsActive"]!.GetValue<bool>());
        Assert.Equal("123456789012.34", parties.Single().Payload!["CreditLimit"]!.GetValue<string>());
    }

    [Fact]
    public async Task Composite_keys_become_a_json_array_id_and_survive_paging()
    {
        await using var erp = await FakeErp.CreateAsync();
        foreach (var (u, c) in new[] { (1, "B"), (1, "A"), (2, "A"), (1, "C") })
        {
            await erp.ExecAsync("INSERT INTO dbo.UserCompany VALUES (@u, @c, 1)", ("@u", u), ("@c", c));
        }
        var table = new TrackedTableSettings { Table = "dbo.UserCompany", EntityType = "UserCompany", Columns = ["CanView"] };
        var events = await Drain(await Open(erp, table), new FakeCloud(), limit: 1);
        Assert.Equal(["[\"1\",\"A\"]", "[\"1\",\"B\"]", "[\"1\",\"C\"]", "[\"2\",\"A\"]"], events.Select(e => e.EntityId));
    }

    [Fact]
    public async Task Many_changes_in_one_version_are_never_split_across_a_watermark()
    {
        await using var erp = await FakeErp.CreateAsync();
        var source = await Open(erp);
        var cloud = new FakeCloud();
        await Drain(source, cloud);  // empty snapshot, now incremental
        await erp.ExecAsync(
            "INSERT INTO dbo.Party (PartyId, Name, IsActive) SELECT NEWID(), CONCAT('Bulk ', value), 1 FROM GENERATE_SERIES(1, 7)");
        cloud.Received.Clear();
        var events = await Drain(source, cloud, limit: 3);
        Assert.Equal(7, events.Count);
        Assert.Single(events.Select(e => e.DocVersion).Distinct());
    }

    [Fact]
    public async Task Expired_cursor_asks_the_cloud_for_a_rebuild_then_snapshots_again()
    {
        await using var erp = await FakeErp.CreateAsync();
        await AddParty(erp, Guid.NewGuid(), "One");
        var source = await Open(erp);
        var cloud = new FakeCloud();
        await Drain(source, cloud);
        var epoch = cloud.Checkpoints[source.Stream].SourceEpoch;
        cloud.Checkpoints[source.Stream] = new Checkpoint(epoch, "ct:-1");  // older than the minimum valid version
        cloud.Received.Clear();
        var events = await Drain(source, cloud);
        Assert.Equal("stream.rebuild", events[0].EventType);
        Assert.Equal("master.upsert", events[1].EventType);
        Assert.Equal(2, events.Count);
    }

    [Fact]
    public async Task A_bad_position_is_refused()
    {
        await using var erp = await FakeErp.CreateAsync();
        var source = await Open(erp);
        await Assert.ThrowsAsync<ArgumentException>(() => source.ReadAsync("rv:0000000000000001", 10, default));
        await Assert.ThrowsAsync<ArgumentException>(() => source.ReadAsync("ct:abc", 10, default));
    }
}
