using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Connector.Tests;

/// <summary>In-memory command inbox: serves commands, records acknowledgements.</summary>
public sealed class FakeControl : ICloudControl
{
    public List<ControlCommand> Pending { get; } = [];
    public Dictionary<string, CommandAck> Acks { get; } = [];

    public Task<IReadOnlyList<ControlCommand>> GetCommandsAsync(CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ControlCommand>>([.. Pending.Where(c => !Acks.ContainsKey(c.CommandId))]);

    public Task AckAsync(string commandId, CommandAck ack, CancellationToken ct)
    {
        Acks[commandId] = ack;
        return Task.CompletedTask;
    }
}

// docs/briefs/T14.md rows 8 to 11.
public sealed class CommandTests
{
    private static ControlCommand Command(string kind) => new(Guid.NewGuid().ToString(), kind, new JsonObject());

    [Fact]
    public async Task Ping_is_acknowledged_with_the_connector_version()
    {
        var control = new FakeControl();
        var ping = Command("ping");
        control.Pending.Add(ping);
        var handled = await CommandRunner.RunOnceAsync(control, ConnectorCommands.Create("unused", Settings.A(), "9.9.9"), default);
        Assert.Equal(1, handled);
        var ack = control.Acks[ping.CommandId];
        Assert.Equal("done", ack.Status);
        Assert.Equal("9.9.9", ack.Result!["connector_version"]!.GetValue<string>());
    }

    [Fact]
    public async Task Unknown_kinds_are_rejected_without_running_anything()
    {
        var ran = new List<string>();
        var handlers = new Dictionary<string, CommandHandler>
        {
            ["ping"] = (_, _) => { ran.Add("ping"); return Task.FromResult(new CommandAck("done", null, null)); },
        };
        var control = new FakeControl();
        var write = Command("erp.write");
        control.Pending.Add(write);
        await CommandRunner.RunOnceAsync(control, handlers, default);
        Assert.Empty(ran);
        Assert.Equal("rejected", control.Acks[write.CommandId].Status);
        Assert.Equal("unsupported command", control.Acks[write.CommandId].Detail);
    }

    [Fact]
    public async Task A_failing_handler_is_rejected_with_the_error_type_only()
    {
        var handlers = new Dictionary<string, CommandHandler>
        {
            ["ping"] = (_, _) => throw new InvalidOperationException("secret row data must not leave"),
        };
        var control = new FakeControl();
        var ping = Command("ping");
        control.Pending.Add(ping);
        await CommandRunner.RunOnceAsync(control, handlers, default);
        var ack = control.Acks[ping.CommandId];
        Assert.Equal("rejected", ack.Status);
        Assert.Equal("InvalidOperationException", ack.Detail);
        Assert.DoesNotContain("secret", JsonSerializer.Serialize(ack));
    }

    [Fact]
    public async Task Source_verify_reports_ok_then_the_problem_after_a_column_is_dropped()
    {
        await using var erp = await FakeErp.CreateAsync();
        var handlers = ConnectorCommands.Create(erp.ConnectionString, Settings.A(), "1.0.0");
        var control = new FakeControl();
        var first = Command("source.verify");
        control.Pending.Add(first);
        await CommandRunner.RunOnceAsync(control, handlers, default);
        Assert.Equal("done", control.Acks[first.CommandId].Status);
        Assert.True(control.Acks[first.CommandId].Result!["ok"]!.GetValue<bool>());

        await erp.ExecAsync("ALTER TABLE dbo.Party DROP COLUMN City");
        var second = Command("source.verify");
        control.Pending.Add(second);
        await CommandRunner.RunOnceAsync(control, handlers, default);
        var ack = control.Acks[second.CommandId];
        Assert.Equal("rejected", ack.Status);
        Assert.False(ack.Result!["ok"]!.GetValue<bool>());
        Assert.Contains(ack.Result["problems"]!.AsArray(), p => p!.GetValue<string>().Contains("City", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(409, false)]
    [InlineData(401, true)]
    [InlineData(403, true)]
    [InlineData(400, true)]
    [InlineData(426, true)]  // connector too old for the cloud: a person installs the new version
    public void Only_a_checkpoint_mismatch_keeps_the_stream_running(int status, bool stops)
    {
        Assert.Equal(stops, Worker.StopsStream(new CloudRejectedException(status, null)));
    }

    [Fact]
    public async Task Http_control_reads_commands_and_posts_acks_in_the_contract_shape()
    {
        var golden = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Contract", "commands-v1.json")))!;
        var handler = new Recorder(golden["poll_response"]!.ToJsonString());
        var cloud = new HttpCloudIngest(new HttpClient(handler) { BaseAddress = new Uri("https://cloud.test/") });

        var served = await cloud.GetCommandsAsync(default);
        Assert.Equal(["ping", "source.verify"], served.Select(c => c.Kind));
        Assert.Equal("GET https://cloud.test/ingest/v1/commands", handler.Requests[0].Line);

        var ack = new CommandAck("rejected", "source settings refused",
            new JsonObject { ["ok"] = false, ["problems"] = new JsonArray("dbo.Party has no column City") });
        await cloud.AckAsync(served[1].CommandId, ack, default);
        Assert.Equal($"POST https://cloud.test/ingest/v1/commands/{served[1].CommandId}/ack", handler.Requests[1].Line);
        Assert.True(JsonNode.DeepEquals(golden["ack"], JsonNode.Parse(handler.Requests[1].Body!)), handler.Requests[1].Body);
    }

    private sealed class Recorder(string pollBody) : HttpMessageHandler
    {
        public List<(string Line, string? Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            Requests.Add(($"{request.Method} {request.RequestUri}", body));
            var json = request.Method == HttpMethod.Get ? pollBody : "{\"status\":\"acknowledged\",\"duplicate\":false}";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }
    }
}
