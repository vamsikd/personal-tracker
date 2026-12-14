using System.Collections.Concurrent;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Tests.Support;

public sealed class FakeNotificationQueueStore : INotificationQueueStore
{
    private readonly ConcurrentDictionary<string, NotificationOutboxEntry> _entries = new(StringComparer.Ordinal);

    public void Seed(NotificationOutboxEntry entry) => _entries[entry.Id] = entry;

    public NotificationOutboxEntry? Get(string id) =>
        _entries.TryGetValue(id, out var entry) ? entry : null;

    public void Clear() => _entries.Clear();

    public Task<OutboxClaimResult> TryClaimAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken = default)
    {
        if (_entries.TryAdd(entry.Id, entry))
        {
            return Task.FromResult(new OutboxClaimResult(true, entry));
        }

        return Task.FromResult(new OutboxClaimResult(false, _entries[entry.Id]));
    }

    public Task UpdateAsync(NotificationOutboxEntry entry, CancellationToken cancellationToken = default)
    {
        _entries[entry.Id] = entry;
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<NotificationOutboxEntry>> GetPendingEntriesAsync(
        int maxCount,
        CancellationToken cancellationToken = default)
    {
        IReadOnlyList<NotificationOutboxEntry> pending = _entries.Values
            .Where(e => e.Status == NotificationOutboxStatus.Pending)
            .Take(maxCount)
            .ToArray();
        return Task.FromResult(pending);
    }
}
