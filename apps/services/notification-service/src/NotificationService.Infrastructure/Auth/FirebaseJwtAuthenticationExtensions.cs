using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using NotificationService.Application.Options;

namespace NotificationService.Infrastructure.Auth;

public static class FirebaseJwtAuthenticationExtensions
{
    public const string ActiveMemberPolicyName = "ActiveMember";
    public const string InternalOidcSchemeName = "InternalOidc";
    public const string InternalSweepPolicyName = "InternalSweep";

    public static IServiceCollection AddFirebaseJwtAuth(this IServiceCollection services)
    {
        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer()
            .AddJwtBearer(InternalOidcSchemeName, _ => { });

        services
            .AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<FirebaseAuthOptions>((options, firebaseOptions) =>
            {
                options.MapInboundClaims = false;

                var hasProjectId = !string.IsNullOrWhiteSpace(firebaseOptions.ProjectId);
                if (hasProjectId)
                {
                    var issuer = $"https://securetoken.google.com/{firebaseOptions.ProjectId}";
                    options.Authority = issuer;
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuer = issuer,
                        ValidateAudience = true,
                        ValidAudience = firebaseOptions.ProjectId,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        NameClaimType = "sub",
                    };
                }
                else
                {
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidateAudience = true,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        NameClaimType = "sub",
                    };
                }
            });

        services
            .AddOptions<JwtBearerOptions>(InternalOidcSchemeName)
            .Configure<InternalAuthOptions>((options, internalOptions) =>
            {
                options.MapInboundClaims = false;

                if (!string.IsNullOrWhiteSpace(internalOptions.OidcAudience))
                {
                    options.Authority = "https://accounts.google.com";
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuers = ["https://accounts.google.com", "accounts.google.com"],
                        ValidateAudience = true,
                        ValidAudience = internalOptions.OidcAudience,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        NameClaimType = "email",
                    };
                }
                else
                {
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuers = ["https://accounts.google.com", "accounts.google.com"],
                        ValidateAudience = true,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        NameClaimType = "email",
                    };
                }
            });

        services.AddScoped<IAuthorizationHandler, ActiveMemberAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, InternalSweepAuthorizationHandler>();

        services.AddAuthorizationBuilder()
            .AddPolicy(ActiveMemberPolicyName, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.AddRequirements(new ActiveMemberRequirement());
            })
            .AddPolicy(InternalSweepPolicyName, policy =>
            {
                policy.AddAuthenticationSchemes(InternalOidcSchemeName);
                policy.AddRequirements(new InternalSweepRequirement());
            })
            .SetDefaultPolicy(new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new ActiveMemberRequirement())
                .Build())
            .SetFallbackPolicy(new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new ActiveMemberRequirement())
                .Build());

        return services;
    }
}
