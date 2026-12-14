using NotificationService.Domain.Entities;

namespace NotificationService.Application.Dispatch;

public sealed record SendNotificationResult(
    string NotificationId,
    NotificationOutboxStatus Status,
    bool Deduplicated,
    int RecipientCount,
    int SentCount,
    int StaleTokensRemoved,
    string? LastError = null);

public sealed record SweepNotificationsResult(
    int ProcessedCount,
    int SentCount,
    int PendingCount,
    int FailedCount,
    int SkippedCount,
    int StaleTokensRemoved);
