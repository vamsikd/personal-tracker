using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using NotificationService.Domain.Entities;
using NotificationService.Infrastructure.Auth;
using Xunit;

namespace NotificationService.Tests.Api;

public sealed class NotificationEndpointsTests(TestWebApplicationFactory factory)
    : IClassFixture<TestWebApplicationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    private static NotificationRequest MakeRequest(
        string idempotencyKey = "sms_draft:owner-uid-1:hash-api-1",
        string deepLink = "personaltracker://transactions?tab=review") =>
        new(
            IdempotencyKey: idempotencyKey,
            ModuleKey: "expenses",
            EventType: "sms_draft.created",
            Target: new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: TestWebApplicationFactory.TestOwnerUid,
                ModuleKey: "expenses",
                Roles: ["owner", "editor"],
                ExcludeUid: "alice-uid-1"),
            Notification: new NotificationMessage(
                Title: "New transaction to review",
                Body: "New expense Rs. 450 at Swiggy to review",
                DeepLink: deepLink));

    [Fact]
    public async Task Send_WithoutToken_ReturnsUnauthorized()
    {
        factory.ResetState();
        var response = await _client.PostAsJsonAsync("/api/v1/notifications/send", MakeRequest());

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Send_WithInvalidDeepLink_ReturnsBadRequestValidationProblem()
    {
        factory.ResetState();
        var token = TestWebApplicationFactory.CreateJwt(TestWebApplicationFactory.TestOwnerUid);

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/notifications/send")
        {
            Content = JsonContent.Create(MakeRequest(deepLink: "https://evil.example/phish")),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Send_ByUnauthorizedSpaceMember_ReturnsForbidden()
    {
        factory.ResetState();
        factory.MembershipStore.SetMember("charlie-uid-1", MemberStatus.Active);
        var token = TestWebApplicationFactory.CreateJwt("charlie-uid-1");

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/notifications/send")
        {
            Content = JsonContent.Create(MakeRequest()),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Send_ByAuthorizedMember_SendsFcmAndDeduplicatesReplay()
    {
        factory.ResetState();
        factory.MembershipStore.SetMember("alice-uid-1", MemberStatus.Active);
        factory.MembershipStore.SetModuleGrant(
            TestWebApplicationFactory.TestOwnerUid,
            "alice-uid-1",
            new Dictionary<string, string> { ["expenses"] = "viewer" });
        factory.DeviceTokenStore.AddToken(TestWebApplicationFactory.TestOwnerUid, "dev-1", "fcm-owner-token");

        var token = TestWebApplicationFactory.CreateJwt("alice-uid-1");
        var payload = MakeRequest(idempotencyKey: "sms_draft:owner-uid-1:api-happy");

        using var firstReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/notifications/send")
        {
            Content = JsonContent.Create(payload),
        };
        firstReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var firstRes = await _client.SendAsync(firstReq);
        Assert.Equal(HttpStatusCode.OK, firstRes.StatusCode);

        var firstJson = await firstRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("sent", firstJson.GetProperty("status").GetString());
        Assert.False(firstJson.GetProperty("deduplicated").GetBoolean());
        Assert.Equal(1, firstJson.GetProperty("sentCount").GetInt32());

        using var replayReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/notifications/send")
        {
            Content = JsonContent.Create(payload),
        };
        replayReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var replayRes = await _client.SendAsync(replayReq);
        Assert.Equal(HttpStatusCode.OK, replayRes.StatusCode);

        var replayJson = await replayRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("sent", replayJson.GetProperty("status").GetString());
        Assert.True(replayJson.GetProperty("deduplicated").GetBoolean());
        Assert.Single(factory.FcmSender.Calls);
    }

    [Fact]
    public async Task Sweep_EnforcesInternalOidcOrSharedSecretAuth()
    {
        factory.ResetState();

        // 1. Unauthenticated -> 401
        var unauthed = await _client.PostAsync("/internal/notifications/sweep", null);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthed.StatusCode);

        // 2. Regular Firebase user JWT -> 401 (wrong issuer/audience for InternalOidc)
        using var userJwtReq = new HttpRequestMessage(HttpMethod.Post, "/internal/notifications/sweep");
        userJwtReq.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestWebApplicationFactory.CreateJwt(TestWebApplicationFactory.TestOwnerUid));
        var userJwtRes = await _client.SendAsync(userJwtReq);
        Assert.Equal(HttpStatusCode.Unauthorized, userJwtRes.StatusCode);

        // 3. Valid OIDC token from unexpected service account email -> 403
        using var wrongEmailReq = new HttpRequestMessage(HttpMethod.Post, "/internal/notifications/sweep");
        wrongEmailReq.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestWebApplicationFactory.CreateInternalOidcJwt(email: "other@evil.iam.gserviceaccount.com"));
        var wrongEmailRes = await _client.SendAsync(wrongEmailReq);
        Assert.Equal(HttpStatusCode.Forbidden, wrongEmailRes.StatusCode);

        // 4. Valid OIDC token from configured scheduler service account -> 200
        factory.DeviceTokenStore.AddToken(TestWebApplicationFactory.TestOwnerUid, "dev-1", "fcm-owner-token");
        var pending = NotificationOutboxEntry.CreateInitial(
            MakeRequest(idempotencyKey: "sweep-api-1"),
            "alice-uid-1",
            factory.FixedTimeProvider.GetUtcNow().AddMinutes(-2));
        factory.QueueStore.Seed(pending);

        using var oidcReq = new HttpRequestMessage(HttpMethod.Post, "/internal/notifications/sweep");
        oidcReq.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestWebApplicationFactory.CreateInternalOidcJwt());
        var oidcRes = await _client.SendAsync(oidcReq);
        Assert.Equal(HttpStatusCode.OK, oidcRes.StatusCode);
        var oidcJson = await oidcRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, oidcJson.GetProperty("processedCount").GetInt32());
        Assert.Equal(1, oidcJson.GetProperty("sentCount").GetInt32());

        // 5. Valid X-Internal-Auth shared secret -> 200
        using var secretReq = new HttpRequestMessage(HttpMethod.Post, "/internal/notifications/sweep");
        secretReq.Headers.Add(
            InternalSweepAuthorizationHandler.SharedSecretHeaderName,
            TestWebApplicationFactory.TestInternalSharedSecret);
        var secretRes = await _client.SendAsync(secretReq);
        Assert.Equal(HttpStatusCode.OK, secretRes.StatusCode);
    }
}
