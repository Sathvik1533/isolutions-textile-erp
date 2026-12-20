using System.Net;
using System.Text.Json.Nodes;

namespace Connector.Tests;

// Row 9: transient failures retried with backoff and Retry-After; rejections stop the stream.
public sealed class HttpCloudTests
{
    private sealed class Script(params Func<HttpRequestMessage, HttpResponseMessage>[] steps) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];
        public List<string> Bodies { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            Bodies.Add(request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct));
            return steps[Math.Min(Requests.Count, steps.Length) - 1](request);
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode code, string body) =>
        new(code) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

    private static SourceBatch Batch() => new(
        "batch-1", "site-demo-01", "epoch-1", "outbox", null, "rv:0000000000000002",
        [new SourceEvent("ev-1", "site-demo-01", "epoch-1", "outbox", "rv:0000000000000002", 1, "SalesInvoice", "DOC-1",
            "posted", 1, 1, "2026-12-19T00:00:00.000Z", new JsonObject { ["amount"] = "1.50" }, null)]);

    private static (HttpCloudIngest Cloud, List<TimeSpan> Waits) Make(Script script, int maxAttempts = 4)
    {
        var waits = new List<TimeSpan>();
        var http = new HttpClient(script) { BaseAddress = new Uri("https://ingest.invalid/") };
        var cloud = new HttpCloudIngest(http, new RetryOptions { MaxAttempts = maxAttempts }, (d, _) => { waits.Add(d); return Task.CompletedTask; }, new Random(1));
        return (cloud, waits);
    }

    [Fact]
    public async Task Sends_snake_case_batch_and_reads_the_acknowledged_position()
    {
        var script = new Script(_ => Json(HttpStatusCode.OK, "{\"status\":\"received\",\"position\":\"rv:0000000000000002\"}"));
        var (cloud, _) = Make(script);
        var ack = await cloud.SendAsync(Batch(), default);
        Assert.Equal("rv:0000000000000002", ack.Position);
        Assert.Equal(HttpMethod.Post, script.Requests[0].Method);
        Assert.Equal("/ingest/v1/batches", script.Requests[0].RequestUri!.AbsolutePath);
        var body = JsonNode.Parse(script.Bodies[0])!;
        Assert.Equal("batch-1", body["batch_id"]!.GetValue<string>());
        Assert.Equal("DOC-1", body["events"]![0]!["entity_id"]!.GetValue<string>());
        Assert.Equal("1.50", body["events"]![0]!["payload"]!["amount"]!.GetValue<string>());
    }

    // T14 row 22: the cloud refuses an incompatible connector (426), so every request says which version it is.
    [Fact]
    public async Task Every_request_carries_the_connector_version()
    {
        var script = new Script(
            _ => Json(HttpStatusCode.OK, "{\"source_epoch\":\"epoch-1\",\"position\":\"rv:1\"}"),
            _ => Json(HttpStatusCode.OK, "{\"position\":\"rv:0000000000000002\"}"),
            _ => Json(HttpStatusCode.OK, "{\"commands\":[]}"),
            _ => Json(HttpStatusCode.OK, "{\"status\":\"acknowledged\"}"));
        var (cloud, _) = Make(script);
        await cloud.GetCheckpointAsync("outbox", default);
        await cloud.SendAsync(Batch(), default);
        await cloud.GetCommandsAsync(default);
        await cloud.AckAsync("6f1c2a7e-3b4d-4c5e-8f90-1a2b3c4d5e6f", new CommandAck("done", "pong", null), default);
        Assert.Equal(4, script.Requests.Count);
        Assert.All(script.Requests, r => Assert.Equal([ConnectorCommands.Version], r.Headers.GetValues("X-Connector-Version")));
        Assert.Equal("1.0.0", ConnectorCommands.Version);
    }

    [Fact]
    public async Task Retries_503_and_429_honouring_retry_after()
    {
        var script = new Script(
            _ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable),
            _ => new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new(TimeSpan.FromSeconds(7)) } },
            _ => Json(HttpStatusCode.OK, "{\"position\":\"rv:0000000000000002\"}"));
        var (cloud, waits) = Make(script);
        await cloud.SendAsync(Batch(), default);
        Assert.Equal(3, script.Requests.Count);
        Assert.Equal(TimeSpan.FromSeconds(7), waits[1]);
        Assert.True(waits[0] <= TimeSpan.FromSeconds(1));
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "E_UNSUPPORTED_SCHEMA")]
    [InlineData(HttpStatusCode.UnprocessableEntity, "E_VALIDATION")]
    [InlineData(HttpStatusCode.Unauthorized, "E_UNAUTHENTICATED")]
    public async Task Rejections_are_not_retried(HttpStatusCode status, string code)
    {
        var script = new Script(_ => Json(status, $"{{\"code\":\"{code}\"}}"));
        var (cloud, _) = Make(script);
        var error = await Assert.ThrowsAsync<CloudRejectedException>(() => cloud.SendAsync(Batch(), default));
        Assert.Equal((int)status, error.Status);
        Assert.Equal(code, error.Code);
        Assert.Single(script.Requests);
    }

    [Fact]
    public async Task Gives_up_after_the_attempt_cap()
    {
        var script = new Script(_ => throw new HttpRequestException("network down"));
        var (cloud, waits) = Make(script, maxAttempts: 3);
        await Assert.ThrowsAsync<CloudUnavailableException>(() => cloud.SendAsync(Batch(), default));
        Assert.Equal(3, script.Requests.Count);
        Assert.Equal(2, waits.Count);
    }

    [Fact]
    public async Task Reads_checkpoint_or_none()
    {
        var script = new Script(
            _ => Json(HttpStatusCode.OK, "{\"source_epoch\":\"e1\",\"position\":\"ct:42\"}"),
            _ => new HttpResponseMessage(HttpStatusCode.NotFound));
        var (cloud, _) = Make(script);
        Assert.Equal(new Checkpoint("e1", "ct:42"), await cloud.GetCheckpointAsync("ct:Party", default));
        Assert.Null(await cloud.GetCheckpointAsync("ct:Party", default));
        Assert.Equal("/ingest/v1/checkpoint", script.Requests[0].RequestUri!.AbsolutePath);
        Assert.Equal("?stream=ct%3AParty", script.Requests[0].RequestUri!.Query);
    }

    [Fact]
    public async Task Acknowledgement_without_a_position_is_a_protocol_error()
    {
        var script = new Script(_ => Json(HttpStatusCode.OK, "{\"status\":\"received\"}"));
        var (cloud, _) = Make(script);
        await Assert.ThrowsAsync<CloudProtocolException>(() => cloud.SendAsync(Batch(), default));
    }
}
