using System.Collections.Concurrent;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Tests.Support;

public sealed class FakeMembershipStore : IMembershipStore
{
    private readonly ConcurrentDictionary<string, MemberRecord> _members = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<(string SpaceOwnerUid, string GranteeUid), ModuleGrantRecord> _grants = new();

    public void SetMember(string uid, MemberStatus status) =>
        _members[uid] = new MemberRecord(uid, status);

    public void SetModuleGrant(string spaceOwnerUid, string granteeUid, IReadOnlyDictionary<string, string> modules) =>
        _grants[(spaceOwnerUid, granteeUid)] = new ModuleGrantRecord(spaceOwnerUid, granteeUid, modules);

    public void Clear()
    {
        _members.Clear();
        _grants.Clear();
    }

    public Task<MemberRecord?> GetMemberAsync(string uid, CancellationToken cancellationToken = default)
    {
        _members.TryGetValue(uid, out var member);
        return Task.FromResult(member);
    }

    public Task<ModuleGrantRecord?> GetModuleGrantAsync(
        string spaceOwnerUid,
        string granteeUid,
        CancellationToken cancellationToken = default)
    {
        _grants.TryGetValue((spaceOwnerUid, granteeUid), out var grant);
        return Task.FromResult(grant);
    }

    public Task<IReadOnlyList<ModuleGrantRecord>> ListModuleGrantsAsync(
        string spaceOwnerUid,
        CancellationToken cancellationToken = default)
    {
        IReadOnlyList<ModuleGrantRecord> list = _grants.Values
            .Where(g => string.Equals(g.SpaceOwnerUid, spaceOwnerUid, StringComparison.Ordinal))
            .ToArray();
        return Task.FromResult(list);
    }
}
