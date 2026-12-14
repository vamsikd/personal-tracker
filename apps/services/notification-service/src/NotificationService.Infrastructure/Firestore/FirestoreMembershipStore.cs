using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Infrastructure.Firestore;

public sealed class FirestoreMembershipStore(FirestoreDbFactory dbFactory) : IMembershipStore
{
    public async Task<MemberRecord?> GetMemberAsync(string uid, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(uid))
        {
            return null;
        }

        var snapshot = await dbFactory
            .GetDb()
            .Collection("members")
            .Document(uid)
            .GetSnapshotAsync(cancellationToken);

        if (!snapshot.Exists)
        {
            return null;
        }

        var statusText = snapshot.TryGetValue<string>("status", out var rawStatus)
            ? rawStatus
            : string.Empty;

        var status = string.Equals(statusText, "active", StringComparison.Ordinal)
            ? MemberStatus.Active
            : MemberStatus.Revoked;

        return new MemberRecord(uid, status);
    }

    public async Task<ModuleGrantRecord?> GetModuleGrantAsync(
        string spaceOwnerUid,
        string granteeUid,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(spaceOwnerUid) || string.IsNullOrWhiteSpace(granteeUid))
        {
            return null;
        }

        var snapshot = await dbFactory
            .GetDb()
            .Collection("users")
            .Document(spaceOwnerUid)
            .Collection("moduleGrants")
            .Document(granteeUid)
            .GetSnapshotAsync(cancellationToken);

        if (!snapshot.Exists)
        {
            return null;
        }

        return MapModuleGrant(spaceOwnerUid, snapshot);
    }

    public async Task<IReadOnlyList<ModuleGrantRecord>> ListModuleGrantsAsync(
        string spaceOwnerUid,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(spaceOwnerUid))
        {
            return [];
        }

        var querySnapshot = await dbFactory
            .GetDb()
            .Collection("users")
            .Document(spaceOwnerUid)
            .Collection("moduleGrants")
            .GetSnapshotAsync(cancellationToken);

        var grants = new List<ModuleGrantRecord>(querySnapshot.Documents.Count);
        foreach (var document in querySnapshot.Documents)
        {
            grants.Add(MapModuleGrant(spaceOwnerUid, document));
        }

        return grants;
    }

    private static ModuleGrantRecord MapModuleGrant(string spaceOwnerUid, Google.Cloud.Firestore.DocumentSnapshot snapshot)
    {
        var modules = new Dictionary<string, string>(StringComparer.Ordinal);
        if (snapshot.TryGetValue<Dictionary<string, object>>("modules", out var rawModules) && rawModules is not null)
        {
            foreach (var (key, value) in rawModules)
            {
                if (value is string role && !string.IsNullOrWhiteSpace(role))
                {
                    modules[key] = role;
                }
            }
        }

        return new ModuleGrantRecord(spaceOwnerUid, snapshot.Id, modules);
    }
}
