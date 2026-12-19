using Connector;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.Configure<ConnectorSettings>(builder.Configuration.GetSection("Connector"));

var cloudUrl = builder.Configuration["Connector:CloudBaseUrl"];
if (!Uri.TryCreate(cloudUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme != Uri.UriSchemeHttps)
{
    Console.Error.WriteLine("Connector:CloudBaseUrl must be an https:// address (outbound HTTPS only)");
    return 2;
}
// "<site_id>.<secret>" from `python -m aisync.sync.sites add`. Supplied by the environment or protected settings
// (Connector__SiteCredential), never by appsettings.json in the repo.
var siteId = builder.Configuration["Connector:SiteId"] ?? "";
var credential = builder.Configuration["Connector:SiteCredential"] ?? "";
if (siteId.Length == 0 || !credential.StartsWith(siteId + ".", StringComparison.Ordinal) || credential.Length <= siteId.Length + 1)
{
    Console.Error.WriteLine("Connector:SiteCredential must be set and belong to Connector:SiteId");
    return 2;
}
builder.Services.AddHttpClient<HttpCloudIngest>(http =>
{
    http.BaseAddress = baseUri;
    http.DefaultRequestHeaders.Authorization = new("Bearer", credential);
    http.Timeout = TimeSpan.FromSeconds(30);
});
builder.Services.AddTransient<ICloudIngest>(sp => sp.GetRequiredService<HttpCloudIngest>());
builder.Services.AddTransient<ICloudControl>(sp => sp.GetRequiredService<HttpCloudIngest>());
builder.Services.AddHostedService<Worker>();

await builder.Build().RunAsync();
return Environment.ExitCode;
