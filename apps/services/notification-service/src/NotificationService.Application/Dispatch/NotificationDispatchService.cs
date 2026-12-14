using NotificationService.Application.Authorization;
using NotificationService.Application.Options;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Application.Dispatch;

public interface INotificationDispatchService
{
    Task<SendNotificationResult> SendAsync(
        CallerContext caller,
        NotificationRequest request,
        CancellationToken cancellationToken = default);

    Task<SweepNotificationsResult> SweepAsync(CancellationToken cancellationToken = default);
}

public sealed class NotificationDispatchService(
    INotificationQueueStore queueStore,
    IMembershipStore membershipStore,
    IDeviceTokenStore deviceTokenStore,
    IFcmSender fcmSender,
    ITargetAuthorizationService authorizationService,
    NotificationDispatchOptions dispatchOptions,
    TimeProvider timeProvider) : INotificationDispatchService
{
    public async Task<SendNotificationResult> SendAsync(
        CallerContext caller,
        NotificationRequest request,
        CancellationToken cancellationToken = default)
    {
        var nowUtc = timeProvider.GetUtcNow();
        var initialEntry = NotificationOutboxEntry.CreateInitial(request, caller.Uid, nowUtc);
        var claim = await queueStore.TryClaimAsync(initialEntry, cancellationToken);

        if (!claim.Claimed)
        {
            return new SendNotificationResult(
                NotificationId: claim.Entry.Id,
                Status: claim.Entry.Status,
                Deduplicated: true,
                RecipientCount: claim.Entry.RecipientCount,
                SentCount: claim.Entry.SentCount,
                StaleTokensRemoved: 0,
                LastError: claim.Entry.LastError);
        }

        if (claim.Entry.ScheduledAt is not null && claim.Entry.ScheduledAt > nowUtc)
        {
            return new SendNotificationResult(
                NotificationId: claim.Entry.Id,
                Status: claim.Entry.Status,
                Deduplicated: false,
                RecipientCount: 0,
                SentCount: 0,
                StaleTokensRemoved: 0);
        }

        var outcome = await DispatchEntryAsync(claim.Entry, cancellationToken);
        return new SendNotificationResult(
            NotificationId: outcome.Entry.Id,
            Status: outcome.Entry.Status,
            Deduplicated: false,
            RecipientCount: outcome.Entry.RecipientCount,
            SentCount: outcome.Entry.SentCount,
            StaleTokensRemoved: outcome.StaleTokensRemoved,
            LastError: outcome.Entry.LastError);
    }

    public async Task<SweepNotificationsResult> SweepAsync(CancellationToken cancellationToken = default)
    {
        var nowUtc = timeProvider.GetUtcNow();
        var batchSize = Math.Max(1, dispatchOptions.SweepBatchSize);
        var candidates = await queueStore.GetPendingEntriesAsync(batchSize * 2, cancellationToken);

        var dueEntries = candidates
            .Where(entry =>
                entry.Status == NotificationOutboxStatus.Pending
                && (entry.ScheduledAt is null || entry.ScheduledAt <= nowUtc)
                && entry.Attempts < dispatchOptions.MaxAttempts)
            .OrderBy(entry => entry.CreatedAt)
            .Take(batchSize)
            .ToArray();

        int sentCount = 0;
        int pendingCount = 0;
        int failedCount = 0;
        int skippedCount = 0;
        int staleTokensRemoved = 0;

        foreach (var entry in dueEntries)
        {
            var outcome = await DispatchEntryAsync(entry, cancellationToken);
            staleTokensRemoved += outcome.StaleTokensRemoved;

            switch (outcome.Entry.Status)
            {
                case NotificationOutboxStatus.Sent:
                    sentCount++;
                    break;
                case NotificationOutboxStatus.Pending:
                    pendingCount++;
                    break;
                case NotificationOutboxStatus.Failed:
                    failedCount++;
                    break;
                case NotificationOutboxStatus.Skipped:
                    skippedCount++;
                    break;
            }
        }

        return new SweepNotificationsResult(
            ProcessedCount: dueEntries.Length,
            SentCount: sentCount,
            PendingCount: pendingCount,
            FailedCount: failedCount,
            SkippedCount: skippedCount,
            StaleTokensRemoved: staleTokensRemoved);
    }

    private async Task<(NotificationOutboxEntry Entry, int StaleTokensRemoved)> DispatchEntryAsync(
        NotificationOutboxEntry entry,
        CancellationToken cancellationToken)
    {
        var nowUtc = timeProvider.GetUtcNow();
        var recipients = await ResolveActiveRecipientsAsync(entry.Target, cancellationToken);

        if (recipients.Count == 0)
        {
            var skipped = entry.MarkSkipped(0, "no_recipients", nowUtc);
            await queueStore.UpdateAsync(skipped, cancellationToken);
            return (skipped, 0);
        }

        var tokens = await deviceTokenStore.GetTokensForUsersAsync(recipients, cancellationToken);
        if (tokens.Count == 0)
        {
            var skipped = entry.MarkSkipped(recipients.Count, "no_device_tokens", nowUtc);
            await queueStore.UpdateAsync(skipped, cancellationToken);
            return (skipped, 0);
        }

        var data = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["notificationId"] = entry.Id,
            ["moduleKey"] = entry.ModuleKey,
            ["eventType"] = entry.EventType,
        };
        if (!string.IsNullOrWhiteSpace(entry.Notification.DeepLink))
        {
            data["deepLink"] = entry.Notification.DeepLink.Trim();
        }

        FcmMulticastResult sendResult;
        try
        {
            sendResult = await fcmSender.SendMulticastAsync(
                tokens,
                entry.Notification,
                data,
                cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            var failed = entry.RecordTransientFailure(
                recipients.Count,
                $"fcm_exception:{ex.GetType().Name}",
                timeProvider.GetUtcNow(),
                dispatchOptions.MaxAttempts);
            await queueStore.UpdateAsync(failed, cancellationToken);
            return (failed, 0);
        }

        var staleTokensRemoved = 0;
        if (sendResult.StaleTokens.Count > 0)
        {
            try
            {
                await deviceTokenStore.DeleteTokensAsync(sendResult.StaleTokens, cancellationToken);
                staleTokensRemoved = sendResult.StaleTokens.Count;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch
            {
                // Best-effort token cleanup must not block outbox status update.
            }
        }

        var updatedAt = timeProvider.GetUtcNow();
        NotificationOutboxEntry updatedEntry;
        if (sendResult.SuccessCount > 0)
        {
            updatedEntry = entry.MarkSent(recipients.Count, sendResult.SuccessCount, updatedAt);
        }
        else if (sendResult.TransientFailureCount > 0)
        {
            updatedEntry = entry.RecordTransientFailure(
                recipients.Count,
                string.IsNullOrWhiteSpace(sendResult.LastError) ? "fcm_transient_failure" : sendResult.LastError,
                updatedAt,
                dispatchOptions.MaxAttempts);
        }
        else
        {
            updatedEntry = entry.MarkSkipped(recipients.Count, "all_tokens_stale", updatedAt);
        }

        await queueStore.UpdateAsync(updatedEntry, cancellationToken);
        return (updatedEntry, staleTokensRemoved);
    }

    private async Task<IReadOnlyList<string>> ResolveActiveRecipientsAsync(
        NotificationTarget target,
        CancellationToken cancellationToken)
    {
        var excludeUid = string.IsNullOrWhiteSpace(target.ExcludeUid)
            ? null
            : target.ExcludeUid.Trim();

        var recipients = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        if (string.Equals(target.Type, NotificationTargetType.ModuleSpace, StringComparison.Ordinal))
        {
            var roles = target.Roles is { Count: > 0 }
                ? target.Roles
                : ["owner", "editor"];
            var roleSet = new HashSet<string>(roles, StringComparer.Ordinal);
            var spaceOwnerUid = target.SpaceOwnerUid?.Trim() ?? string.Empty;
            var moduleKey = target.ModuleKey?.Trim() ?? string.Empty;

            if (roleSet.Contains("owner")
                && !string.IsNullOrEmpty(spaceOwnerUid)
                && !string.Equals(spaceOwnerUid, excludeUid, StringComparison.Ordinal)
                && await authorizationService.IsActiveMemberAsync(spaceOwnerUid, cancellationToken)
                && seen.Add(spaceOwnerUid))
            {
                recipients.Add(spaceOwnerUid);
            }

            if ((roleSet.Contains("editor") || roleSet.Contains("viewer"))
                && !string.IsNullOrEmpty(spaceOwnerUid)
                && !string.IsNullOrEmpty(moduleKey))
            {
                var grants = await membershipStore.ListModuleGrantsAsync(spaceOwnerUid, cancellationToken);
                foreach (var grant in grants)
                {
                    if (string.Equals(grant.GranteeUid, excludeUid, StringComparison.Ordinal))
                    {
                        continue;
                    }

                    if (!grant.Modules.TryGetValue(moduleKey, out var grantedRole)
                        || !roleSet.Contains(grantedRole))
                    {
                        continue;
                    }

                    if (await authorizationService.IsActiveMemberAsync(grant.GranteeUid, cancellationToken)
                        && seen.Add(grant.GranteeUid))
                    {
                        recipients.Add(grant.GranteeUid);
                    }
                }
            }

            return recipients;
        }

        if (string.Equals(target.Type, NotificationTargetType.Users, StringComparison.Ordinal)
            && target.Uids is not null)
        {
            foreach (var rawUid in target.Uids)
            {
                var uid = rawUid.Trim();
                if (string.IsNullOrEmpty(uid)
                    || string.Equals(uid, excludeUid, StringComparison.Ordinal))
                {
                    continue;
                }

                if (await authorizationService.IsActiveMemberAsync(uid, cancellationToken)
                    && seen.Add(uid))
                {
                    recipients.Add(uid);
                }
            }
        }

        return recipients;
    }
}
