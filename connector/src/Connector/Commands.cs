using System.Reflection;
using System.Text.Json.Nodes;

namespace Connector;

/// <summary>
/// Runs the cloud's control commands (docs/briefs/T14.md). Only the handlers given are ever run; any other kind is
/// acknowledged as rejected. A failing handler is acknowledged with the error type only, never its message.
/// </summary>
public static class CommandRunner
{
    public static async Task<int> RunOnceAsync(ICloudControl control, IReadOnlyDictionary<string, CommandHandler> handlers, CancellationToken ct)
    {
        var commands = await control.GetCommandsAsync(ct);
        foreach (var command in commands)
        {
            CommandAck ack;
            if (!handlers.TryGetValue(command.Kind, out var handler))
            {
                ack = new CommandAck("rejected", "unsupported command", null);
            }
            else
            {
                try
                {
                    ack = await handler(command, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    ack = new CommandAck("rejected", ex.GetType().Name, null);
                }
            }
            await control.AckAsync(command.CommandId, ack, ct);
        }
        return commands.Count;
    }
}

/// <summary>The V1 commands: ping and source.verify. Both only read; the ERP login is read-only as well.</summary>
public static class ConnectorCommands
{
    private const int MaxProblems = 20;

    public static string Version { get; } =
        typeof(ConnectorCommands).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0.0.0";

    public static IReadOnlyDictionary<string, CommandHandler> Create(string connectionString, ConnectorSettings settings, string version) =>
        new Dictionary<string, CommandHandler>
        {
            ["ping"] = (_, _) => Task.FromResult(new CommandAck("done", "pong", new JsonObject { ["connector_version"] = version })),
            ["source.verify"] = async (_, ct) =>
            {
                try
                {
                    await SourceCatalog.ValidateAsync(connectionString, settings, ct);
                    return new CommandAck("done", "source settings valid", new JsonObject { ["ok"] = true });
                }
                catch (ConnectorConfigException ex)
                {
                    var problems = new JsonArray([.. ex.Problems.Take(MaxProblems).Select(p => (JsonNode?)JsonValue.Create(p.Length > 200 ? p[..200] : p))]);
                    return new CommandAck("rejected", "source settings refused", new JsonObject { ["ok"] = false, ["problems"] = problems });
                }
            },
        };
}
