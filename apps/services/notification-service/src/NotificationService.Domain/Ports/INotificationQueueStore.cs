using NotificationService.Domain.Entities;

namespace NotificationService.Domain.Ports;

public sealed record OutboxClaimResult(bool Claimed, NotificationOutboxEntry Entry);

public interface INotificationQueueStore
{
    Task<OutboxClaimResult> TryClaimAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken = default);

    Task UpdateAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<NotificationOutboxEntry>> GetPendingEntriesAsync(
        int maxCount,
        CancellationToken cancellationToken = default);
}
