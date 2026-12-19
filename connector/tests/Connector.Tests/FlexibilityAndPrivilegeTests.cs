using Microsoft.Data.SqlClient;

namespace Connector.Tests;

public sealed class FlexibilityAndPrivilegeTests
{
    // Row 3: a different ERP's naming runs on the same code with only settings changed.
    [Fact]
    public async Task A_differently_named_erp_runs_with_settings_only()
    {
        await using var erp = await FakeErp.CreateAsync("fake-erp-b.sql");
        await erp.ExecAsync("INSERT INTO erp.EventQueue (Kind, DocRef, Rev, Action, Fmt, Body) VALUES ('Challan', 'CH-9', 2, 'revised', 3, '{\"metres\":\"534.25\"}')");
        await erp.ExecAsync("INSERT INTO erp.Customer VALUES ('CUST-1', 'Demo Mills', '0000000000')");
        var settings = new ConnectorSettings
        {
            SiteId = "site-b",
            Outbox = new OutboxSettings
            {
                Table = "erp.EventQueue", RowVersion = "RowVer", Sequence = "QueueNo", EntityType = "Kind", EntityId = "DocRef",
                DocVersion = "Rev", EventType = "Action", SchemaVersion = "Fmt", Payload = "Body", OccurredAt = "CreatedAt",
            },
            TrackedTables = [new() { Table = "erp.Customer", EntityType = "Party", Columns = ["CustName"] }],
        };
        var plan = await SourceCatalog.ValidateAsync(erp.ConnectionString, settings);
        var cloud = new FakeCloud();
        foreach (var source in ConnectorSources.Create(erp.ConnectionString, plan, settings.SiteId))
        {
            while (await Pump.RunOnceAsync(source, cloud, 100, default) > 0)
            {
            }
        }
        var doc = cloud.Events("outbox").Single();
        Assert.Equal(("Challan", "CH-9", 2L, "revised", 3), (doc.EntityType, doc.EntityId, doc.DocVersion, doc.EventType, doc.SchemaVersion));
        Assert.Equal("534.25", doc.Payload!["metres"]!.GetValue<string>());
        var party = cloud.Events("ct:Party").Single();
        Assert.Equal(("CUST-1", "Demo Mills"), (party.EntityId, party.Payload!["CustName"]!.GetValue<string>()));
        Assert.Null(party.Payload["Phone"]);  // not allowlisted
    }

    // Row 10: the connector needs only SELECT and VIEW CHANGE TRACKING; it cannot write business tables.
    [Fact]
    public async Task Runs_with_a_read_only_login_that_cannot_write()
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.AddOutboxAsync("DOC-1", 1);
        await erp.ExecAsync("INSERT INTO dbo.Party (PartyId, Name, IsActive) VALUES (NEWID(), 'P', 1)");
        var login = $"conn_{Guid.NewGuid():N}"[..20];
        var password = $"Aa1!{Guid.NewGuid():N}";
        await using (var admin = new SqlConnection(FakeErp.AdminUrl))
        {
            await admin.OpenAsync();
            await new SqlCommand($"CREATE LOGIN [{login}] WITH PASSWORD = '{password}', CHECK_POLICY = OFF", admin).ExecuteNonQueryAsync();
        }
        try
        {
            await erp.ExecAsync(
                $"CREATE USER [{login}] FOR LOGIN [{login}]; " +
                $"GRANT SELECT ON SCHEMA::sync TO [{login}]; " +
                $"GRANT SELECT, VIEW CHANGE TRACKING ON dbo.Party TO [{login}];");
            var url = new SqlConnectionStringBuilder(erp.ConnectionString) { UserID = login, Password = password }.ConnectionString;

            var plan = await SourceCatalog.ValidateAsync(url, Settings.A());
            var cloud = new FakeCloud();
            foreach (var source in ConnectorSources.Create(url, plan, "site-demo-01"))
            {
                while (await Pump.RunOnceAsync(source, cloud, 100, default) > 0)
                {
                }
            }
            Assert.Single(cloud.Events("outbox"));
            Assert.Single(cloud.Events("ct:Party"));

            await using var conn = new SqlConnection(url);
            await conn.OpenAsync();
            var write = new SqlCommand("UPDATE dbo.Party SET Name = 'x'", conn);
            var error = await Assert.ThrowsAsync<SqlException>(() => write.ExecuteNonQueryAsync());
            Assert.Equal(229, error.Number);  // permission denied
        }
        finally
        {
            SqlConnection.ClearAllPools();
            await erp.ExecAsync($"DROP USER IF EXISTS [{login}]");
            await using var admin = new SqlConnection(FakeErp.AdminUrl);
            await admin.OpenAsync();
            await new SqlCommand($"DROP LOGIN [{login}]", admin).ExecuteNonQueryAsync();
        }
    }
}
