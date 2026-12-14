using NotificationService.Domain.Entities;

namespace NotificationService.Domain.Ports;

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
