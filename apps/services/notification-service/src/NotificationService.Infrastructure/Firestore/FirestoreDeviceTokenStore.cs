using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Infrastructure.Firestore;

public sealed class FirestoreDeviceTokenStore(FirestoreDbFactory dbFactory) : IDeviceTokenStore
{
    private const int DeleteBatchLimit = 400;

    public async Task<IReadOnlyList<DeviceTokenRecord>> GetTokensForUsersAsync(
        IReadOnlyCollection<string> uids,
        CancellationToken cancellationToken = default)
    {
        if (uids.Count == 0)
        {
            return [];
        }

        var db = dbFactory.GetDb();
        var tasks = uids
            .Where(uid => !string.IsNullOrWhiteSpace(uid))
            .Distinct(StringComparer.Ordinal)
            .Select(async uid =>
            {
                var snapshot = await db
                    .Collection("users")
                    .Document(uid)
                    .Collection("deviceTokens")
                    .GetSnapshotAsync(cancellationToken);

                var records = new List<DeviceTokenRecord>(snapshot.Documents.Count);
                foreach (var doc in snapshot.Documents)
                {
                    if (doc.TryGetValue<string>("token", out var token) && !string.IsNullOrWhiteSpace(token))
                    {
                        var platform = doc.TryGetValue<string>("platform", out var rawPlatform)
                            && !string.IsNullOrWhiteSpace(rawPlatform)
                            ? rawPlatform
                            : "unknown";

                        records.Add(new DeviceTokenRecord(uid, doc.Id, token, platform));
                    }
                }

                return records;
            });

        var results = await Task.WhenAll(tasks);
        return results.SelectMany(list => list).ToArray();
    }

    public async Task DeleteTokensAsync(
        IReadOnlyCollection<DeviceTokenRecord> staleTokens,
        CancellationToken cancellationToken = default)
    {
        if (staleTokens.Count == 0)
        {
            return;
        }

        var db = dbFactory.GetDb();
        foreach (var chunk in staleTokens.Chunk(DeleteBatchLimit))
        {
            var batch = db.StartBatch();
            foreach (var token in chunk)
            {
                var docRef = db
                    .Collection("users")
                    .Document(token.Uid)
                    .Collection("deviceTokens")
                    .Document(token.DeviceId);
                batch.Delete(docRef);
            }

            await batch.CommitAsync(cancellationToken);
        }
    }
}
