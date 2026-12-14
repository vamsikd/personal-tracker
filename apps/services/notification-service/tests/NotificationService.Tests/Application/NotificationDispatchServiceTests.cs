using NotificationService.Application.Authorization;
using NotificationService.Application.Dispatch;
using NotificationService.Application.Options;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;
using NotificationService.Tests.Support;
using Xunit;

namespace NotificationService.Tests.Application;

public sealed class NotificationDispatchServiceTests
{
    private const string OwnerUid = "owner-uid-1";
    private const string AliceUid = "alice-uid-1";
    private const string BobUid = "bob-uid-1";
    private const string ViewerUid = "viewer-uid-1";
    private const string RevokedUid = "revoked-uid-1";

    private readonly FakeMembershipStore _membershipStore = new();
    private readonly FakeDeviceTokenStore _tokenStore = new();
    private readonly FakeNotificationQueueStore _queueStore = new();
    private readonly FakeFcmSender _fcmSender = new();
    private readonly FixedTimeProvider _timeProvider = new(new DateTimeOffset(2026, 12, 14, 12, 0, 0, TimeSpan.Zero));
    private readonly NotificationDispatchService _sut;

    public NotificationDispatchServiceTests()
    {
        _membershipStore.SetMember(AliceUid, MemberStatus.Active);
        _membershipStore.SetMember(BobUid, MemberStatus.Active);
        _membershipStore.SetMember(ViewerUid, MemberStatus.Active);
        _membershipStore.SetMember(RevokedUid, MemberStatus.Revoked);

        var authOptions = new FirebaseAuthOptions
        {
            ProjectId = "test-firebase-project",
            OwnerUid = OwnerUid,
        };

        var authService = new TargetAuthorizationService(_membershipStore, authOptions);
        _sut = new NotificationDispatchService(
            _queueStore,
            _membershipStore,
            _tokenStore,
            _fcmSender,
            authService,
            new NotificationDispatchOptions { MaxAttempts = 3, SweepBatchSize = 10 },
            _timeProvider);
    }

    private static NotificationRequest MakeSpaceRequest(
        string idempotencyKey = "sms_draft:owner-uid-1:hash-1",
        string excludeUid = ViewerUid,
        DateTimeOffset? scheduledAt = null) =>
        new(
            IdempotencyKey: idempotencyKey,
            ModuleKey: "expenses",
            EventType: "sms_draft.created",
            Target: new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: OwnerUid,
                ModuleKey: "expenses",
                Roles: ["owner", "editor"],
                ExcludeUid: excludeUid),
            Notification: new NotificationMessage(
                Title: "New transaction to review",
                Body: "New expense Rs. 450 at Swiggy to review",
                DeepLink: "personaltracker://transactions?tab=review"),
            ScheduledAt: scheduledAt);

    [Fact]
    public async Task SendAsync_ImmediateSuccess_ResolvesActiveOwnerAndEditors_ExcludesSenderViewerAndRevoked()
    {
        _membershipStore.SetModuleGrant(OwnerUid, AliceUid, new Dictionary<string, string> { ["expenses"] = "editor" });
        _membershipStore.SetModuleGrant(OwnerUid, BobUid, new Dictionary<string, string> { ["expenses"] = "viewer" });
        _membershipStore.SetModuleGrant(OwnerUid, RevokedUid, new Dictionary<string, string> { ["expenses"] = "editor" });

        _tokenStore.AddToken(OwnerUid, "dev-owner", "fcm-owner-token");
        _tokenStore.AddToken(AliceUid, "dev-alice", "fcm-alice-token");
        _tokenStore.AddToken(BobUid, "dev-bob", "fcm-bob-token");
        _tokenStore.AddToken(RevokedUid, "dev-revoked", "fcm-revoked-token");

        var result = await _sut.SendAsync(new CallerContext(AliceUid, true), MakeSpaceRequest(excludeUid: AliceUid));

        Assert.Equal(NotificationOutboxStatus.Sent, result.Status);
        Assert.False(result.Deduplicated);
        Assert.Equal(1, result.RecipientCount); // Only Owner (Alice excluded, Bob is viewer, Revoked is inactive)
        Assert.Equal(1, result.SentCount);
        Assert.Single(_fcmSender.Calls);
        Assert.Equal(["fcm-owner-token"], _fcmSender.Calls[0].Tokens.Select(t => t.Token));
        Assert.Equal("personaltracker://transactions?tab=review", _fcmSender.Calls[0].Data["deepLink"]);

        var stored = _queueStore.Get(result.NotificationId);
        Assert.NotNull(stored);
        Assert.Equal(NotificationOutboxStatus.Sent, stored.Status);
        Assert.NotNull(stored.SentAt);
    }

    [Fact]
    public async Task SendAsync_DuplicateIdempotencyKey_DeduplicatesWithoutCallingFcm()
    {
        _tokenStore.AddToken(OwnerUid, "dev-owner", "fcm-owner-token");
        var request = MakeSpaceRequest(idempotencyKey: "sms_draft:owner-uid-1:dup-hash");

        var first = await _sut.SendAsync(new CallerContext(ViewerUid, true), request);
        var second = await _sut.SendAsync(new CallerContext(ViewerUid, true), request);

        Assert.False(first.Deduplicated);
        Assert.True(second.Deduplicated);
        Assert.Equal(first.NotificationId, second.NotificationId);
        Assert.Equal(NotificationOutboxStatus.Sent, second.Status);
        Assert.Single(_fcmSender.Calls);
    }

    [Fact]
    public async Task SendAsync_TransientFcmFailureOrException_FallsBackToPendingWithNullScheduledAt()
    {
        _tokenStore.AddToken(OwnerUid, "dev-owner", "fcm-owner-token");
        _fcmSender.Handler = _ => new FcmMulticastResult(0, 1, [], "fcm:Unavailable");

        var first = await _sut.SendAsync(
            new CallerContext(ViewerUid, true),
            MakeSpaceRequest(idempotencyKey: "sms_draft:owner-uid-1:fail-1"));

        Assert.Equal(NotificationOutboxStatus.Pending, first.Status);
        Assert.Equal("fcm:Unavailable", first.LastError);
        var storedFirst = _queueStore.Get(first.NotificationId)!;
        Assert.Null(storedFirst.ScheduledAt);
        Assert.Equal(1, storedFirst.Attempts);

        _fcmSender.Handler = null;
        _fcmSender.ExceptionToThrow = new HttpRequestException("Network blip");

        var second = await _sut.SendAsync(
            new CallerContext(ViewerUid, true),
            MakeSpaceRequest(idempotencyKey: "sms_draft:owner-uid-1:fail-2"));

        Assert.Equal(NotificationOutboxStatus.Pending, second.Status);
        Assert.Equal("fcm_exception:HttpRequestException", second.LastError);
    }

    [Fact]
    public async Task SendAsync_CleansUpStaleTokensAndMarksSentOnPartialSuccess()
    {
        _membershipStore.SetModuleGrant(OwnerUid, AliceUid, new Dictionary<string, string> { ["expenses"] = "editor" });
        _tokenStore.AddToken(OwnerUid, "dev-owner-ok", "fcm-owner-ok");
        _tokenStore.AddToken(AliceUid, "dev-alice-stale", "fcm-alice-stale");

        _fcmSender.Handler = tokens => new FcmMulticastResult(
            SuccessCount: 1,
            TransientFailureCount: 0,
            StaleTokens: tokens.Where(t => t.DeviceId == "dev-alice-stale").ToArray(),
            LastError: null);

        var result = await _sut.SendAsync(new CallerContext(ViewerUid, true), MakeSpaceRequest());

        Assert.Equal(NotificationOutboxStatus.Sent, result.Status);
        Assert.Equal(1, result.SentCount);
        Assert.Equal(1, result.StaleTokensRemoved);
        Assert.Single(_tokenStore.DeletedTokens);
        Assert.Equal("dev-alice-stale", _tokenStore.DeletedTokens[0].DeviceId);
        Assert.Single(_tokenStore.AllTokens);
    }

    [Fact]
    public async Task SendAsync_ZeroRecipientsOrZeroTokens_MarksSkippedWithoutCallingFcm()
    {
        // Exclude owner when no other editors exist => zero recipients
        var noRecipients = await _sut.SendAsync(
            new CallerContext(OwnerUid, true),
            MakeSpaceRequest(idempotencyKey: "no-rec-1", excludeUid: OwnerUid));

        Assert.Equal(NotificationOutboxStatus.Skipped, noRecipients.Status);
        Assert.Equal(0, noRecipients.RecipientCount);
        Assert.Equal("no_recipients", noRecipients.LastError);

        // Owner exists but has no registered device tokens => zero tokens
        var noTokens = await _sut.SendAsync(
            new CallerContext(ViewerUid, true),
            MakeSpaceRequest(idempotencyKey: "no-tok-1", excludeUid: ViewerUid));

        Assert.Equal(NotificationOutboxStatus.Skipped, noTokens.Status);
        Assert.Equal(1, noTokens.RecipientCount);
        Assert.Equal("no_device_tokens", noTokens.LastError);
        Assert.Empty(_fcmSender.Calls);
    }

    [Fact]
    public async Task SweepAsync_ProcessesDueAndRetryableDocs_SkipsFutureAndExhaustedDocs()
    {
        _tokenStore.AddToken(OwnerUid, "dev-owner", "fcm-owner-token");
        var now = _timeProvider.GetUtcNow();

        // 1. Future scheduled entry via SendAsync -> stays pending, 0 FCM calls
        var futureRes = await _sut.SendAsync(
            new CallerContext(ViewerUid, true),
            MakeSpaceRequest(idempotencyKey: "future-1", scheduledAt: now.AddMinutes(10)));
        Assert.Equal(NotificationOutboxStatus.Pending, futureRes.Status);
        Assert.Empty(_fcmSender.Calls);

        // 2. Due scheduled entry (scheduledAt <= now)
        var dueEntry = NotificationOutboxEntry.CreateInitial(
            MakeSpaceRequest(idempotencyKey: "due-1", scheduledAt: now.AddMinutes(-1)),
            ViewerUid,
            now.AddMinutes(-5));
        _queueStore.Seed(dueEntry);

        // 3. Exhausted entry (attempts == MaxAttempts) -> must be skipped by sweep
        var exhausted = NotificationOutboxEntry.CreateInitial(
            MakeSpaceRequest(idempotencyKey: "exhausted-1"),
            ViewerUid,
            now.AddMinutes(-10)) with { Attempts = 3 };
        _queueStore.Seed(exhausted);

        // 4. Retryable entry with null scheduledAt that will fail permanently on 3rd attempt
        var failingEntry = NotificationOutboxEntry.CreateInitial(
            MakeSpaceRequest(idempotencyKey: "retry-fail-1"),
            ViewerUid,
            now.AddMinutes(-3)) with { Attempts = 2 };
        _queueStore.Seed(failingEntry);

        var callIndex = 0;
        _fcmSender.Handler = tokens =>
        {
            callIndex++;
            return callIndex == 1
                ? new FcmMulticastResult(tokens.Count, 0, [], null)
                : new FcmMulticastResult(0, 1, [], "fcm:Internal");
        };

        var sweep = await _sut.SweepAsync();

        Assert.Equal(2, sweep.ProcessedCount);
        Assert.Equal(1, sweep.SentCount);
        Assert.Equal(1, sweep.FailedCount);
        Assert.Equal(NotificationOutboxStatus.Sent, _queueStore.Get(dueEntry.Id)!.Status);
        Assert.Equal(NotificationOutboxStatus.Failed, _queueStore.Get(failingEntry.Id)!.Status);
        Assert.Equal(NotificationOutboxStatus.Pending, _queueStore.Get(futureRes.NotificationId)!.Status);
        Assert.Equal(NotificationOutboxStatus.Pending, _queueStore.Get(exhausted.Id)!.Status);
    }
}
