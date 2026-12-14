using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using NotificationService.Application.Options;

namespace NotificationService.Infrastructure.Auth;

public static class FirebaseJwtAuthenticationExtensions
{
    public const string ActiveMemberPolicyName = "ActiveMember";

    public static IServiceCollection AddFirebaseJwtAuth(this IServiceCollection services)
    {
        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer();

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

        services.AddScoped<IAuthorizationHandler, ActiveMemberAuthorizationHandler>();

        services.AddAuthorizationBuilder()
            .AddPolicy(ActiveMemberPolicyName, policy =>
            {
                policy.RequireAuthenticatedUser();
                policy.AddRequirements(new ActiveMemberRequirement());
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
