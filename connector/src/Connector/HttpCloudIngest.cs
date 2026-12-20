using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Connector;

public sealed class RetryOptions
{
    public int MaxAttempts { get; init; } = 6;
    public TimeSpan Base { get; init; } = TimeSpan.FromSeconds(1);
    public TimeSpan Cap { get; init; } = TimeSpan.FromMinutes(2);
}

/// <summary>
/// The cloud's ingestion API over outbound HTTPS (contract section 13): GET /ingest/v1/checkpoint, POST /ingest/v1/batches,
/// and the T14 control inbox: GET /ingest/v1/commands, POST /ingest/v1/commands/{id}/ack.
/// Transient failures (network, timeout, 408, 429, 5xx) are retried with full-jitter backoff, honouring Retry-After;
/// any other refusal stops the stream with the cloud's error code. The site credential is set on the HttpClient (Program).
/// </summary>
public sealed class HttpCloudIngest(
    HttpClient http, RetryOptions? options = null, Func<TimeSpan, CancellationToken, Task>? delay = null, Random? random = null) : ICloudIngest, ICloudControl
{
    /// <summary>The cloud refuses an incompatible connector with 426 (T14 slice 2), which stops the stream.</summary>
    public const string VersionHeader = "X-Connector-Version";
    public static readonly JsonSerializerOptions SerializerOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };
    private readonly RetryOptions options = options ?? new RetryOptions();
    private readonly Func<TimeSpan, CancellationToken, Task> delay = delay ?? Task.Delay;
    private readonly Random random = random ?? Random.Shared;

    public async Task<Checkpoint?> GetCheckpointAsync(string stream, CancellationToken ct)
    {
        using var response = await SendWithRetriesAsync(
            () => new HttpRequestMessage(HttpMethod.Get, "ingest/v1/checkpoint?stream=" + Uri.EscapeDataString(stream)), ct, notFoundIsAnswer: true);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }
        var body = await ReadObjectAsync(response, ct);
        return new Checkpoint(Text(body, "source_epoch"), Text(body, "position"));
    }

    public async Task<Ack> SendAsync(SourceBatch batch, CancellationToken ct)
    {
        using var response = await SendWithRetriesAsync(
            () => new HttpRequestMessage(HttpMethod.Post, "ingest/v1/batches") { Content = JsonContent.Create(batch, options: SerializerOptions) }, ct);
        return new Ack(Text(await ReadObjectAsync(response, ct), "position"));
    }

    public async Task<IReadOnlyList<ControlCommand>> GetCommandsAsync(CancellationToken ct)
    {
        using var response = await SendWithRetriesAsync(() => new HttpRequestMessage(HttpMethod.Get, "ingest/v1/commands"), ct);
        var commands = (await ReadObjectAsync(response, ct))["commands"] as JsonArray
            ?? throw new CloudProtocolException("the cloud's response has no commands");
        return [.. commands.Select(c => c as JsonObject ?? throw new CloudProtocolException("a command is not an object"))
            .Select(c => new ControlCommand(Text(c, "command_id"), Text(c, "kind"), c["args"] as JsonObject))];
    }

    public async Task AckAsync(string commandId, CommandAck ack, CancellationToken ct)
    {
        using var response = await SendWithRetriesAsync(
            () => new HttpRequestMessage(HttpMethod.Post, "ingest/v1/commands/" + Uri.EscapeDataString(commandId) + "/ack")
            {
                Content = JsonContent.Create(ack, options: SerializerOptions),
            }, ct);
    }

    private async Task<HttpResponseMessage> SendWithRetriesAsync(Func<HttpRequestMessage> request, CancellationToken ct, bool notFoundIsAnswer = false)
    {
        for (var attempt = 1; ; attempt++)
        {
            HttpResponseMessage? response = null;
            Exception? failure = null;
            try
            {
                using var message = request();
                message.Headers.Add(VersionHeader, ConnectorCommands.Version);
                response = await http.SendAsync(message, ct);
            }
            catch (HttpRequestException ex)
            {
                failure = ex;
            }
            catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
            {
                failure = ex;  // HttpClient timeout
            }

            if (response is not null)
            {
                if (response.IsSuccessStatusCode || (notFoundIsAnswer && response.StatusCode == HttpStatusCode.NotFound))
                {
                    return response;
                }
                var status = (int)response.StatusCode;
                if (status is not (408 or 429) && status < 500)
                {
                    var code = await ErrorCodeAsync(response, ct);
                    response.Dispose();
                    throw new CloudRejectedException(status, code);
                }
            }

            if (attempt >= options.MaxAttempts)
            {
                response?.Dispose();
                throw new CloudUnavailableException($"cloud unavailable after {attempt} attempts", failure);
            }
            var wait = RetryAfter(response) ?? Jitter(attempt);
            response?.Dispose();
            await delay(wait, ct);
        }
    }

    private TimeSpan Jitter(int attempt)
    {
        var ceiling = Math.Min(options.Cap.TotalMilliseconds, options.Base.TotalMilliseconds * Math.Pow(2, attempt - 1));
        return TimeSpan.FromMilliseconds(random.NextDouble() * ceiling);
    }

    private TimeSpan? RetryAfter(HttpResponseMessage? response)
    {
        var header = response?.Headers.RetryAfter;
        var wait = header?.Delta ?? (header?.Date is { } date ? date - DateTimeOffset.UtcNow : null);
        return wait is { } w ? TimeSpan.FromTicks(Math.Clamp(w.Ticks, 0, options.Cap.Ticks)) : null;
    }

    private static async Task<string?> ErrorCodeAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            return (await response.Content.ReadFromJsonAsync<JsonObject>(ct))?["code"]?.GetValue<string>();
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or NotSupportedException)
        {
            return null;
        }
    }

    private static async Task<JsonObject> ReadObjectAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            return await response.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new CloudProtocolException("empty response from the cloud");
        }
        catch (JsonException)
        {
            throw new CloudProtocolException("the cloud's response is not JSON");
        }
    }

    private static string Text(JsonObject body, string name) =>
        body[name] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0
            ? s
            : throw new CloudProtocolException($"the cloud's response has no {name}");
}
