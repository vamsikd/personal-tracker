using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using NotificationService.Domain.Entities;
using Xunit;

namespace NotificationService.Tests.Api;

public sealed class AuthAndHealthEndpointsTests(TestWebApplicationFactory factory)
    : IClassFixture<TestWebApplicationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    [Fact]
    public async Task Healthz_ReturnsOkWithoutAuthentication()
    {
        var response = await _client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("ok", payload.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Me_WithoutToken_ReturnsUnauthorized()
    {
        var response = await _client.GetAsync("/api/v1/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("https://securetoken.google.com/wrong-project", TestWebApplicationFactory.TestProjectId, false)]
    [InlineData($"https://securetoken.google.com/{TestWebApplicationFactory.TestProjectId}", "wrong-audience", false)]
    [InlineData($"https://securetoken.google.com/{TestWebApplicationFactory.TestProjectId}", TestWebApplicationFactory.TestProjectId, true)]
    public async Task Me_WithInvalidIssuerAudienceOrExpiredToken_ReturnsUnauthorized(
        string issuer,
        string audience,
        bool expired)
    {
        var token = TestWebApplicationFactory.CreateJwt(
            TestWebApplicationFactory.TestOwnerUid,
            emailVerified: true,
            issuer: issuer,
            audience: audience,
            expiresUtc: expired ? DateTime.UtcNow.AddMinutes(-1) : null);

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Me_WithUnverifiedEmail_ReturnsForbidden()
    {
        var token = TestWebApplicationFactory.CreateJwt(
            TestWebApplicationFactory.TestOwnerUid,
            emailVerified: false);

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData("unknown-uid", false)]
    [InlineData("revoked-uid", true)]
    public async Task Me_WithMissingOrRevokedMember_ReturnsForbidden(string uid, bool seedRevoked)
    {
        factory.MembershipStore.Clear();
        if (seedRevoked)
        {
            factory.MembershipStore.SetMember(uid, MemberStatus.Revoked);
        }

        var token = TestWebApplicationFactory.CreateJwt(uid, emailVerified: true);

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData(TestWebApplicationFactory.TestOwnerUid, false)]
    [InlineData("alice-uid-1", true)]
    public async Task Me_WithActiveMemberOrOwner_ReturnsOkWithUid(string uid, bool seedActiveMember)
    {
        factory.MembershipStore.Clear();
        if (seedActiveMember)
        {
            factory.MembershipStore.SetMember(uid, MemberStatus.Active);
        }

        var token = TestWebApplicationFactory.CreateJwt(uid, emailVerified: true);

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(uid, payload.GetProperty("uid").GetString());
    }
}
