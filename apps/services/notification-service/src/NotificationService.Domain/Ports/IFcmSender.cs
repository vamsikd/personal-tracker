using NotificationService.Domain.Entities;

namespace NotificationService.Domain.Ports;

public sealed record FcmMulticastResult(
    int SuccessCount,
    int TransientFailureCount,
    IReadOnlyList<DeviceTokenRecord> StaleTokens,
    string? LastError);

public interface IFcmSender
{
    Task<FcmMulticastResult> SendMulticastAsync(
        IReadOnlyList<DeviceTokenRecord> tokens,
        NotificationMessage message,
        IReadOnlyDictionary<string, string> data,
        CancellationToken cancellationToken = default);
}
