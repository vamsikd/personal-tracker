using NotificationService.Domain.Entities;

namespace NotificationService.Domain.Ports;

public interface IDeviceTokenStore
{
    Task<IReadOnlyList<DeviceTokenRecord>> GetTokensForUsersAsync(
        IReadOnlyCollection<string> uids,
        CancellationToken cancellationToken = default);

    Task DeleteTokensAsync(
        IReadOnlyCollection<DeviceTokenRecord> staleTokens,
        CancellationToken cancellationToken = default);
}
