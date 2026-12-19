using Microsoft.Extensions.Options;

namespace Connector;

/// <summary>
/// Validates the settings against the live catalog once, then pumps every stream in turn. Logs carry stream names,
/// counts and error types only, never business data (contract section 15).
/// </summary>
public sealed class Worker(
    IOptions<ConnectorSettings> options, IConfiguration configuration, ICloudIngest cloud, ILogger<Worker> logger,
    IHostApplicationLifetime lifetime) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var settings = options.Value;
        var connectionString = configuration.GetConnectionString("Erp")
            ?? throw new InvalidOperationException("ConnectionStrings:Erp is not set");
        IReadOnlyList<IChangeSource> sources;
        try
        {
            var plan = await SourceCatalog.ValidateAsync(connectionString, settings, stoppingToken);
            sources = ConnectorSources.Create(connectionString, plan, settings.SiteId);
        }
        catch (ConnectorConfigException ex)
        {
            foreach (var problem in ex.Problems)
            {
                logger.LogCritical("Connector settings refused: {Problem}", problem);
            }
            Environment.ExitCode = 2;
            lifetime.StopApplication();
            return;
        }

        var stopped = new HashSet<string>();
        while (!stoppingToken.IsCancellationRequested)
        {
            foreach (var source in sources.Where(s => !stopped.Contains(s.Stream)))
            {
                try
                {
                    int sent;
                    while ((sent = await Pump.RunOnceAsync(source, cloud, settings.BatchSize, stoppingToken)) > 0)
                    {
                        logger.LogInformation("Stream {Stream} sent {Count} events", source.Stream, sent);
                    }
                }
                catch (CloudRejectedException ex)
                {
                    // A refusal needs a person (new mapping, revoked site): stop this stream, keep the others running.
                    logger.LogError("Stream {Stream} stopped: cloud refused with {Status} {Code}", source.Stream, ex.Status, ex.Code);
                    stopped.Add(source.Stream);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogWarning("Stream {Stream} will retry: {Error}", source.Stream, ex.GetType().Name);
                }
            }
            await Task.Delay(TimeSpan.FromSeconds(settings.PollSeconds), stoppingToken);
        }
    }
}
