using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using NotificationService.Domain.Ports;
using NotificationService.Infrastructure.Auth;
using NotificationService.Tests.Support;

namespace NotificationService.Tests.Api;

public sealed class TestWebApplicationFactory : WebApplicationFactory<Program>
{
    public const string TestProjectId = "test-firebase-project";
    public const string TestOwnerUid = "owner-uid-1";
    public const string TestInternalAudience = "https://notification-service.test/internal/notifications/sweep";
    public const string TestSchedulerEmail = "scheduler@test-project.iam.gserviceaccount.com";
    public const string TestInternalSharedSecret = "test-internal-shared-secret-value";

    private static readonly SymmetricSecurityKey TestSigningKey =
        new(Encoding.UTF8.GetBytes("personal-tracker-test-signing-key-32bytes!"));

    private static readonly SymmetricSecurityKey TestInternalSigningKey =
        new(Encoding.UTF8.GetBytes("personal-tracker-internal-oidc-key-32bytes!"));

    public FakeMembershipStore MembershipStore { get; } = new();
    public FakeDeviceTokenStore DeviceTokenStore { get; } = new();
    public FakeNotificationQueueStore QueueStore { get; } = new();
    public FakeFcmSender FcmSender { get; } = new();
    public FixedTimeProvider FixedTimeProvider { get; } = new(new DateTimeOffset(2026, 12, 14, 12, 0, 0, TimeSpan.Zero));

    public void ResetState()
    {
        MembershipStore.Clear();
        DeviceTokenStore.Clear();
        QueueStore.Clear();
        FcmSender.Reset();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("FIREBASE_PROJECT_ID", TestProjectId);
        builder.UseSetting("OWNER_UID", TestOwnerUid);
        builder.UseSetting("FIREBASE_SERVICE_ACCOUNT_JSON", string.Empty);
        builder.UseSetting("INTERNAL_SWEEP_OIDC_AUDIENCE", TestInternalAudience);
        builder.UseSetting("INTERNAL_SWEEP_SERVICE_ACCOUNT_EMAIL", TestSchedulerEmail);
        builder.UseSetting("INTERNAL_SWEEP_SHARED_SECRET", TestInternalSharedSecret);

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IMembershipStore>();
            services.RemoveAll<IDeviceTokenStore>();
            services.RemoveAll<INotificationQueueStore>();
            services.RemoveAll<IFcmSender>();
            services.RemoveAll<TimeProvider>();

            services.AddSingleton<IMembershipStore>(MembershipStore);
            services.AddSingleton<IDeviceTokenStore>(DeviceTokenStore);
            services.AddSingleton<INotificationQueueStore>(QueueStore);
            services.AddSingleton<IFcmSender>(FcmSender);
            services.AddSingleton<TimeProvider>(FixedTimeProvider);

            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                options.Authority = null;
                options.ConfigurationManager = null;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = $"https://securetoken.google.com/{TestProjectId}",
                    ValidateAudience = true,
                    ValidAudience = TestProjectId,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = TestSigningKey,
                    ClockSkew = TimeSpan.Zero,
                    NameClaimType = "sub",
                };
            });

            services.PostConfigure<JwtBearerOptions>(FirebaseJwtAuthenticationExtensions.InternalOidcSchemeName, options =>
            {
                options.Authority = null;
                options.ConfigurationManager = null;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuers = ["https://accounts.google.com", "accounts.google.com"],
                    ValidateAudience = true,
                    ValidAudience = TestInternalAudience,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = TestInternalSigningKey,
                    ClockSkew = TimeSpan.Zero,
                    NameClaimType = "email",
                };
            });
        });
    }

    public static string CreateJwt(
        string uid,
        bool emailVerified = true,
        string? issuer = null,
        string? audience = null,
        DateTime? expiresUtc = null)
    {
        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = issuer ?? $"https://securetoken.google.com/{TestProjectId}",
            Audience = audience ?? TestProjectId,
            Subject = new ClaimsIdentity(
            [
                new Claim("sub", uid),
                new Claim("user_id", uid),
                new Claim("email_verified", emailVerified ? "true" : "false"),
            ]),
            NotBefore = now.AddMinutes(-5),
            Expires = expiresUtc ?? now.AddMinutes(30),
            SigningCredentials = new SigningCredentials(TestSigningKey, SecurityAlgorithms.HmacSha256),
        };

        var handler = new JsonWebTokenHandler();
        return handler.CreateToken(descriptor);
    }

    public static string CreateInternalOidcJwt(
        string email = TestSchedulerEmail,
        bool emailVerified = true,
        string? audience = null)
    {
        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = "https://accounts.google.com",
            Audience = audience ?? TestInternalAudience,
            Subject = new ClaimsIdentity(
            [
                new Claim("sub", "1000000000001"),
                new Claim("email", email),
                new Claim("email_verified", emailVerified ? "true" : "false"),
            ]),
            NotBefore = now.AddMinutes(-5),
            Expires = now.AddMinutes(15),
            SigningCredentials = new SigningCredentials(TestInternalSigningKey, SecurityAlgorithms.HmacSha256),
        };

        var handler = new JsonWebTokenHandler();
        return handler.CreateToken(descriptor);
    }
}
