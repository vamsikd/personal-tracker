using System.Globalization;
using Google.Cloud.Firestore;
using Grpc.Core;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Infrastructure.Firestore;

public sealed class FirestoreNotificationQueueStore(FirestoreDbFactory dbFactory) : INotificationQueueStore
{
    private const string CollectionName = "notificationQueue";

    public async Task<OutboxClaimResult> TryClaimAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken = default)
    {
        var docRef = dbFactory.GetDb().Collection(CollectionName).Document(entry.Id);

        try
        {
            await docRef.CreateAsync(ToDocument(entry), cancellationToken);
            return new OutboxClaimResult(true, entry);
        }
        catch (RpcException ex) when (ex.StatusCode == StatusCode.AlreadyExists)
        {
            var existingSnapshot = await docRef.GetSnapshotAsync(cancellationToken);
            var existing = existingSnapshot.Exists ? FromSnapshot(existingSnapshot) : entry;
            return new OutboxClaimResult(false, existing);
        }
    }

    public async Task UpdateAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken = default)
    {
        var docRef = dbFactory.GetDb().Collection(CollectionName).Document(entry.Id);
        var updates = new Dictionary<string, object?>
        {
            ["status"] = StatusToString(entry.Status),
            ["scheduledAt"] = entry.ScheduledAt?.ToUniversalTime().ToString("O"),
            ["attempts"] = entry.Attempts,
            ["lastError"] = entry.LastError,
            ["recipientCount"] = entry.RecipientCount,
            ["sentCount"] = entry.SentCount,
            ["updatedAt"] = entry.UpdatedAt.ToUniversalTime().ToString("O"),
            ["sentAt"] = entry.SentAt?.ToUniversalTime().ToString("O"),
        };

        await docRef.SetAsync(updates, SetOptions.MergeAll, cancellationToken);
    }

    public async Task<IReadOnlyList<NotificationOutboxEntry>> GetPendingEntriesAsync(
        int maxCount,
        CancellationToken cancellationToken = default)
    {
        var snapshot = await dbFactory
            .GetDb()
            .Collection(CollectionName)
            .WhereEqualTo("status", "pending")
            .Limit(Math.Max(1, maxCount))
            .GetSnapshotAsync(cancellationToken);

        var entries = new List<NotificationOutboxEntry>(snapshot.Documents.Count);
        foreach (var doc in snapshot.Documents)
        {
            entries.Add(FromSnapshot(doc));
        }

        return entries;
    }

    private static Dictionary<string, object?> ToDocument(NotificationOutboxEntry entry)
    {
        var targetMap = new Dictionary<string, object?>
        {
            ["type"] = entry.Target.Type,
            ["spaceOwnerUid"] = entry.Target.SpaceOwnerUid,
            ["moduleKey"] = entry.Target.ModuleKey,
            ["roles"] = entry.Target.Roles?.ToArray(),
            ["excludeUid"] = entry.Target.ExcludeUid,
            ["uids"] = entry.Target.Uids?.ToArray(),
        };

        var notificationMap = new Dictionary<string, object?>
        {
            ["title"] = entry.Notification.Title,
            ["body"] = entry.Notification.Body,
            ["deepLink"] = entry.Notification.DeepLink,
        };

        return new Dictionary<string, object?>
        {
            ["id"] = entry.Id,
            ["idempotencyKey"] = entry.IdempotencyKey,
            ["moduleKey"] = entry.ModuleKey,
            ["eventType"] = entry.EventType,
            ["target"] = targetMap,
            ["notification"] = notificationMap,
            ["status"] = StatusToString(entry.Status),
            ["scheduledAt"] = entry.ScheduledAt?.ToUniversalTime().ToString("O"),
            ["attempts"] = entry.Attempts,
            ["lastError"] = entry.LastError,
            ["recipientCount"] = entry.RecipientCount,
            ["sentCount"] = entry.SentCount,
            ["createdByUid"] = entry.CreatedByUid,
            ["createdAt"] = entry.CreatedAt.ToUniversalTime().ToString("O"),
            ["updatedAt"] = entry.UpdatedAt.ToUniversalTime().ToString("O"),
            ["sentAt"] = entry.SentAt?.ToUniversalTime().ToString("O"),
        };
    }

    private static NotificationOutboxEntry FromSnapshot(DocumentSnapshot snapshot)
    {
        var targetDict = snapshot.TryGetValue<Dictionary<string, object>>("target", out var rawTarget) && rawTarget is not null
            ? rawTarget
            : new Dictionary<string, object>();

        var notificationDict = snapshot.TryGetValue<Dictionary<string, object>>("notification", out var rawNotif) && rawNotif is not null
            ? rawNotif
            : new Dictionary<string, object>();

        var target = new NotificationTarget(
            Type: GetString(targetDict, "type") ?? NotificationTargetType.ModuleSpace,
            SpaceOwnerUid: GetString(targetDict, "spaceOwnerUid"),
            ModuleKey: GetString(targetDict, "moduleKey"),
            Roles: GetStringList(targetDict, "roles"),
            ExcludeUid: GetString(targetDict, "excludeUid"),
            Uids: GetStringList(targetDict, "uids"));

        var notification = new NotificationMessage(
            Title: GetString(notificationDict, "title") ?? string.Empty,
            Body: GetString(notificationDict, "body") ?? string.Empty,
            DeepLink: GetString(notificationDict, "deepLink"));

        var statusString = snapshot.TryGetValue<string>("status", out var rawStatus) ? rawStatus : "pending";
        var status = ParseStatus(statusString);

        return new NotificationOutboxEntry(
            Id: snapshot.Id,
            IdempotencyKey: snapshot.TryGetValue<string>("idempotencyKey", out var key) ? key : snapshot.Id,
            ModuleKey: snapshot.TryGetValue<string>("moduleKey", out var moduleKey) ? moduleKey : string.Empty,
            EventType: snapshot.TryGetValue<string>("eventType", out var eventType) ? eventType : string.Empty,
            Target: target,
            Notification: notification,
            Status: status,
            ScheduledAt: GetOptionalDateTimeOffset(snapshot, "scheduledAt"),
            Attempts: snapshot.TryGetValue<long>("attempts", out var attempts) ? (int)attempts : 0,
            LastError: snapshot.TryGetValue<string>("lastError", out var lastError) ? lastError : null,
            RecipientCount: snapshot.TryGetValue<long>("recipientCount", out var recipients) ? (int)recipients : 0,
            SentCount: snapshot.TryGetValue<long>("sentCount", out var sentCount) ? (int)sentCount : 0,
            CreatedByUid: snapshot.TryGetValue<string>("createdByUid", out var createdBy) ? createdBy : string.Empty,
            CreatedAt: GetOptionalDateTimeOffset(snapshot, "createdAt") ?? DateTimeOffset.UtcNow,
            UpdatedAt: GetOptionalDateTimeOffset(snapshot, "updatedAt") ?? DateTimeOffset.UtcNow,
            SentAt: GetOptionalDateTimeOffset(snapshot, "sentAt"));
    }

    private static string StatusToString(NotificationOutboxStatus status) => status switch
    {
        NotificationOutboxStatus.Pending => "pending",
        NotificationOutboxStatus.Sent => "sent",
        NotificationOutboxStatus.Failed => "failed",
        NotificationOutboxStatus.Skipped => "skipped",
        _ => "pending",
    };

    private static NotificationOutboxStatus ParseStatus(string? value) => value?.ToLowerInvariant() switch
    {
        "pending" => NotificationOutboxStatus.Pending,
        "sent" => NotificationOutboxStatus.Sent,
        "failed" => NotificationOutboxStatus.Failed,
        "skipped" => NotificationOutboxStatus.Skipped,
        _ => NotificationOutboxStatus.Pending,
    };

    private static string? GetString(IReadOnlyDictionary<string, object> dict, string key) =>
        dict.TryGetValue(key, out var val) && val is string s ? s : null;

    private static IReadOnlyList<string>? GetStringList(IReadOnlyDictionary<string, object> dict, string key)
    {
        if (!dict.TryGetValue(key, out var val) || val is not IEnumerable<object> items)
        {
            return null;
        }

        return items.OfType<string>().ToArray();
    }

    private static DateTimeOffset? GetOptionalDateTimeOffset(DocumentSnapshot snapshot, string field)
    {
        if (!snapshot.ContainsField(field))
        {
            return null;
        }

        var raw = snapshot.GetValue<object?>(field);
        return raw switch
        {
            Timestamp ts => ts.ToDateTimeOffset(),
            string str when DateTimeOffset.TryParse(
                str,
                CultureInfo.InvariantCulture,
                DateTimeStyles.RoundtripKind,
                out var parsed) => parsed,
            _ => null,
        };
    }
}
