using System.Security.Cryptography;
using System.Text;

namespace NotificationService.Domain.Entities;

public enum NotificationOutboxStatus
{
    Pending,
    Sent,
    Failed,
    Skipped,
}

public static class NotificationQueueId
{
    public static string FromIdempotencyKey(string idempotencyKey)
    {
        var normalized = idempotencyKey.Trim();
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(normalized));
        return Convert.ToHexStringLower(hash);
    }
}

public sealed record NotificationOutboxEntry(
    string Id,
    string IdempotencyKey,
    string ModuleKey,
    string EventType,
    NotificationTarget Target,
    NotificationMessage Notification,
    NotificationOutboxStatus Status,
    DateTimeOffset? ScheduledAt,
    int Attempts,
    string? LastError,
    int RecipientCount,
    int SentCount,
    string CreatedByUid,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? SentAt)
{
    public static NotificationOutboxEntry CreateInitial(
        NotificationRequest request,
        string createdByUid,
        DateTimeOffset nowUtc)
    {
        var trimmedKey = request.IdempotencyKey.Trim();
        return new NotificationOutboxEntry(
            Id: NotificationQueueId.FromIdempotencyKey(trimmedKey),
            IdempotencyKey: trimmedKey,
            ModuleKey: request.ModuleKey.Trim(),
            EventType: request.EventType.Trim(),
            Target: request.Target,
            Notification: request.Notification,
            Status: NotificationOutboxStatus.Pending,
            ScheduledAt: request.ScheduledAt?.ToUniversalTime(),
            Attempts: 0,
            LastError: null,
            RecipientCount: 0,
            SentCount: 0,
            CreatedByUid: createdByUid,
            CreatedAt: nowUtc,
            UpdatedAt: nowUtc,
            SentAt: null);
    }

    public NotificationOutboxEntry MarkSent(int recipientCount, int sentCount, DateTimeOffset nowUtc) =>
        this with
        {
            Status = NotificationOutboxStatus.Sent,
            RecipientCount = recipientCount,
            SentCount = sentCount,
            LastError = null,
            UpdatedAt = nowUtc,
            SentAt = nowUtc,
        };

    public NotificationOutboxEntry MarkSkipped(int recipientCount, string reason, DateTimeOffset nowUtc) =>
        this with
        {
            Status = NotificationOutboxStatus.Skipped,
            RecipientCount = recipientCount,
            SentCount = 0,
            LastError = reason,
            UpdatedAt = nowUtc,
        };

    public NotificationOutboxEntry RecordTransientFailure(
        int recipientCount,
        string sanitizedError,
        DateTimeOffset nowUtc,
        int maxAttempts)
    {
        var nextAttempts = Attempts + 1;
        var nextStatus = nextAttempts >= maxAttempts
            ? NotificationOutboxStatus.Failed
            : NotificationOutboxStatus.Pending;

        return this with
        {
            Status = nextStatus,
            ScheduledAt = null,
            Attempts = nextAttempts,
            RecipientCount = recipientCount,
            LastError = sanitizedError,
            UpdatedAt = nowUtc,
        };
    }
}
