using Connector;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.Configure<ConnectorSettings>(builder.Configuration.GetSection("Connector"));

var cloudUrl = builder.Configuration["Connector:CloudBaseUrl"];
if (!Uri.TryCreate(cloudUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme != Uri.UriSchemeHttps)
{
    Console.Error.WriteLine("Connector:CloudBaseUrl must be an https:// address (outbound HTTPS only)");
    return 2;
}
builder.Services.AddHttpClient<ICloudIngest, HttpCloudIngest>(http =>
{
    http.BaseAddress = baseUri;
    http.Timeout = TimeSpan.FromSeconds(30);
});
builder.Services.AddHostedService<Worker>();

await builder.Build().RunAsync();
return Environment.ExitCode;
