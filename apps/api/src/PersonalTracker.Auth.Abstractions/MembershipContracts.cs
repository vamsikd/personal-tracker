namespace PersonalTracker.Auth.Abstractions;

public sealed record CallerContext(string Uid, bool EmailVerified);

public enum MemberStatus
{
    Active,
    Revoked,
}

public sealed record MemberRecord(string Uid, MemberStatus Status);

public sealed record ModuleGrantRecord(
    string SpaceOwnerUid,
    string GranteeUid,
    IReadOnlyDictionary<string, string> Modules);

public interface IMembershipStore
{
    Task<MemberRecord?> GetMemberAsync(string uid, CancellationToken cancellationToken = default);

    Task<ModuleGrantRecord?> GetModuleGrantAsync(
        string spaceOwnerUid,
        string granteeUid,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ModuleGrantRecord>> ListModuleGrantsAsync(
        string spaceOwnerUid,
        CancellationToken cancellationToken = default);
}

public interface IMembershipAuthorizationService
{
    bool IsOwner(string uid);

    Task<bool> IsActiveMemberAsync(string uid, CancellationToken cancellationToken = default);

    Task<bool> HasModuleSpaceAccessAsync(
        string callerUid,
        string spaceOwnerUid,
        string moduleKey,
        CancellationToken cancellationToken = default);
}
