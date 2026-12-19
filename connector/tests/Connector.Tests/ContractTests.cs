using System.Text.Json;
using System.Text.Json.Nodes;

namespace Connector.Tests;

// The exact JSON the connector sends. services/ai-sync/tests/test_ingest_db.py parses the same file with the cloud's
// model, so a field renamed on either side fails a test on both.
public sealed class ContractTests
{
    [Fact]
    public void Serialized_batch_matches_the_shared_golden_file()
    {
        const string epoch = "3f2a9c0d6b1e4a7f8c5d2e9b0a1f3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
        var batch = new SourceBatch(
            "8c1f0a52-6a0e-8d4b-9b7e-3c2d1e0f4a5b", "site-demo-01", epoch, "ct:Party", null, "ct:42",
            [
                new SourceEvent("0b0f7e0e-0000-8000-8000-000000000001", "site-demo-01", epoch, "ct:Party", "snap:42", null,
                    "Party", "p-1", "master.upsert", 42, 1, null,
                    new JsonObject { ["PartyId"] = "p-1", ["Name"] = "Demo Mills", ["IsActive"] = true }, null),
                new SourceEvent("0b0f7e0e-0000-8000-8000-000000000002", "site-demo-01", epoch, "ct:Party", "ct:42", null,
                    "Party", "p-2", "master.delete", 42, 1, null, new JsonObject { ["PartyId"] = "p-2" }, null),
            ]);
        var actual = JsonNode.Parse(JsonSerializer.Serialize(batch, HttpCloudIngest.SerializerOptions));
        var golden = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Contract", "batch-v1.json")));
        Assert.True(JsonNode.DeepEquals(golden, actual), actual!.ToJsonString());
    }
}
