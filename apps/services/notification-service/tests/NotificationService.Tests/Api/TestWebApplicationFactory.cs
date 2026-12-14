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
using NotificationService.Tests.Support;

namespace NotificationService.Tests.Api;

public sealed class TestWebApplicationFactory : WebApplicationFactory<Program>
{
    public const string TestProjectId = "test-firebase-project";
    public const string TestOwnerUid = "owner-uid-1";

    private static readonly SymmetricSecurityKey TestSigningKey =
        new(Encoding.UTF8.GetBytes("personal-tracker-test-signing-key-32bytes!"));

    public FakeMembershipStore MembershipStore { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("FIREBASE_PROJECT_ID", TestProjectId);
        builder.UseSetting("OWNER_UID", TestOwnerUid);
        builder.UseSetting("FIREBASE_SERVICE_ACCOUNT_JSON", string.Empty);

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IMembershipStore>();
            services.AddSingleton<IMembershipStore>(MembershipStore);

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
}
