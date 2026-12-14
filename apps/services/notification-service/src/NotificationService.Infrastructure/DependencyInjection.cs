using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NotificationService.Application.Authorization;
using NotificationService.Application.Options;
using NotificationService.Domain.Ports;
using NotificationService.Infrastructure.Auth;
using NotificationService.Infrastructure.Firestore;

namespace NotificationService.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddNotificationServiceInfrastructure(
        this IServiceCollection services)
    {
        services.AddSingleton(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            return new FirebaseAuthOptions
            {
                ProjectId = FirstNonEmpty(
                    config["FIREBASE_PROJECT_ID"],
                    config[$"{FirebaseAuthOptions.SectionName}:ProjectId"]),
                OwnerUid = FirstNonEmpty(
                    config["OWNER_UID"],
                    config[$"{FirebaseAuthOptions.SectionName}:OwnerUid"]),
            };
        });

        services.AddSingleton(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            return new FirestoreOptions
            {
                ProjectId = FirstNonEmpty(
                    config["FIREBASE_PROJECT_ID"],
                    config[$"{FirebaseAuthOptions.SectionName}:ProjectId"]),
                ServiceAccountJson = FirstNonEmpty(
                    config["FIREBASE_SERVICE_ACCOUNT_JSON"],
                    config[$"{FirebaseAuthOptions.SectionName}:ServiceAccountJson"]),
            };
        });

        services.AddSingleton<FirestoreDbFactory>();
        services.AddSingleton<IMembershipStore, FirestoreMembershipStore>();
        services.AddScoped<ITargetAuthorizationService, TargetAuthorizationService>();

        services.AddFirebaseJwtAuth();

        return services;
    }

    private static string FirstNonEmpty(params string?[] candidates)
    {
        foreach (var candidate in candidates)
        {
            if (!string.IsNullOrWhiteSpace(candidate))
            {
                return candidate.Trim();
            }
        }

        return string.Empty;
    }
}
