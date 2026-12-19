namespace Connector;

/// <summary>
/// One step of one stream. The connector keeps no watermark of its own: it asks the cloud where it is, reads the next
/// batch from there, and the cloud's acknowledgement is the only thing that moves the position. A batch that was not
/// acknowledged is simply read and sent again, with the same batch and event ids.
/// </summary>
public static class Pump
{
    /// <returns>Events sent (0 when the stream had nothing new).</returns>
    public static async Task<int> RunOnceAsync(IChangeSource source, ICloudIngest cloud, int limit, CancellationToken ct)
    {
        var checkpoint = await cloud.GetCheckpointAsync(source.Stream, ct);
        // A position is only meaningful inside the database it came from: after a restore, start the stream again.
        var after = checkpoint is not null && checkpoint.SourceEpoch == source.SourceEpoch ? checkpoint.Position : null;
        var batch = await source.ReadAsync(after, limit, ct);
        if (batch.Events.Count == 0 && batch.To == after)
        {
            return 0;
        }
        var ack = await cloud.SendAsync(batch, ct);
        if (ack.Position != batch.To)
        {
            throw new CloudProtocolException($"cloud acknowledged {ack.Position} for a batch ending at {batch.To}");
        }
        return batch.Events.Count;
    }
}

public static class ConnectorSources
{
    public static IReadOnlyList<IChangeSource> Create(string connectionString, ValidatedSource source, string siteId)
    {
        var list = new List<IChangeSource>();
        if (source.Outbox is { } outbox)
        {
            list.Add(new OutboxSource(connectionString, outbox, siteId, source.SourceEpoch));
        }
        list.AddRange(source.Tables.Select(t => new ChangeTrackingSource(connectionString, t, siteId, source.SourceEpoch)));
        return list;
    }
}
