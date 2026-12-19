namespace Connector.Tests;

// Rows 1 and 2: every configured name is checked against the live catalog; the connector refuses to start on a mismatch.
public sealed class CatalogTests
{
    private static async Task<ConnectorConfigException> Refused(FakeErp erp, ConnectorSettings settings) =>
        await Assert.ThrowsAsync<ConnectorConfigException>(() => SourceCatalog.ValidateAsync(erp.ConnectionString, settings));

    [Fact]
    public async Task Valid_settings_resolve_keys_from_the_primary_key()
    {
        await using var erp = await FakeErp.CreateAsync();
        var uc = new TrackedTableSettings { Table = "dbo.UserCompany", EntityType = "UserCompany", Columns = ["CanView"] };
        var source = await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A(Settings.Party(), uc));
        Assert.NotNull(source.Outbox);
        Assert.Equal(["PartyId"], source.Tables[0].KeyColumns);
        Assert.Equal(["UserId", "CompanyCode"], source.Tables[1].KeyColumns);  // key order, not column order
        Assert.Matches("^[0-9a-f]{64}$", source.SourceEpoch);
    }

    [Theory]
    [InlineData("dbo.Missing", "Name", "dbo.Missing")]
    [InlineData("dbo.Party", "Nmae", "Nmae")]
    [InlineData("dbo.NoKey", "Name", "primary key")]
    [InlineData("dbo.Untracked", "Name", "Change Tracking")]
    [InlineData("Party", "Name", "schema.table")]
    public async Task Bad_tracked_table_is_refused(string table, string column, string expected)
    {
        await using var erp = await FakeErp.CreateAsync();
        var bad = new TrackedTableSettings { Table = table, EntityType = "X", Columns = [column] };
        var error = await Refused(erp, Settings.A(bad));
        Assert.Contains(error.Problems, p => p.Contains(expected, StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    [InlineData("PasswordHash")]
    [InlineData("password_hash")]
    [InlineData("ApiToken")]
    [InlineData("SECRET")]
    public async Task Secret_looking_columns_are_refused_even_if_allowlisted(string column)
    {
        await using var erp = await FakeErp.CreateAsync();
        await erp.ExecAsync($"ALTER TABLE dbo.AppUser ADD [{column}x] int NULL");  // a real column, so only the name rule can refuse it
        var user = new TrackedTableSettings { Table = "dbo.AppUser", EntityType = "User", Columns = ["LoginName", column + "x"] };
        var error = await Refused(erp, Settings.A(user));
        Assert.Contains(error.Problems, p => p.Contains("secret", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Indian_pin_code_is_not_mistaken_for_a_secret()
    {
        await using var erp = await FakeErp.CreateAsync();
        var source = await SourceCatalog.ValidateAsync(erp.ConnectionString, Settings.A());
        Assert.Contains("PinCode", source.Tables[0].Columns);
    }

    [Fact]
    public async Task Outbox_column_that_is_not_rowversion_is_refused()
    {
        await using var erp = await FakeErp.CreateAsync();
        var settings = Settings.A();
        settings = new ConnectorSettings
        {
            SiteId = settings.SiteId,
            Outbox = new OutboxSettings { RowVersion = "Seq" },
            TrackedTables = settings.TrackedTables,
        };
        var error = await Refused(erp, settings);
        Assert.Contains(error.Problems, p => p.Contains("rowversion", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task All_problems_are_reported_together()
    {
        await using var erp = await FakeErp.CreateAsync();
        var settings = new ConnectorSettings
        {
            SiteId = "site-demo-01",
            Outbox = new OutboxSettings { Payload = "Body" },
            TrackedTables = [new() { Table = "dbo.Party", EntityType = "Party", Columns = ["Nope"] }],
        };
        var error = await Refused(erp, settings);
        Assert.True(error.Problems.Count >= 2);
    }

    [Theory]
    [InlineData("", "site id")]
    [InlineData("site demo", "site id")]
    public async Task Bad_site_id_is_refused(string siteId, string expected)
    {
        await using var erp = await FakeErp.CreateAsync();
        var settings = new ConnectorSettings { SiteId = siteId, Outbox = new OutboxSettings() };
        var error = await Refused(erp, settings);
        Assert.Contains(error.Problems, p => p.Contains(expected, StringComparison.OrdinalIgnoreCase));
    }
}
