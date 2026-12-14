using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NotificationService.Application.Authorization;
using NotificationService.Application.Dispatch;
using NotificationService.Application.Options;
using NotificationService.Domain.Ports;
using NotificationService.Infrastructure.Auth;
using NotificationService.Infrastructure.Firestore;
using NotificationService.Infrastructure.Messaging;

namespace NotificationService.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddNotificationServiceInfrastructure(
        this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);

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

        services.AddSingleton(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            return new InternalAuthOptions
            {
                OidcAudience = FirstNonEmpty(
                    config["INTERNAL_SWEEP_OIDC_AUDIENCE"],
                    config[$"{InternalAuthOptions.SectionName}:OidcAudience"]),
                AllowedServiceAccountEmail = FirstNonEmpty(
                    config["INTERNAL_SWEEP_SERVICE_ACCOUNT_EMAIL"],
                    config[$"{InternalAuthOptions.SectionName}:AllowedServiceAccountEmail"]),
                SharedSecret = FirstNonEmpty(
                    config["INTERNAL_SWEEP_SHARED_SECRET"],
                    config[$"{InternalAuthOptions.SectionName}:SharedSecret"]),
            };
        });

        services.AddSingleton(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            return new NotificationDispatchOptions
            {
                MaxAttempts = ParsePositiveInt(
                    config["NOTIFICATION_MAX_ATTEMPTS"]
                    ?? config[$"{NotificationDispatchOptions.SectionName}:MaxAttempts"],
                    defaultValue: 5),
                SweepBatchSize = ParsePositiveInt(
                    config["NOTIFICATION_SWEEP_BATCH_SIZE"]
                    ?? config[$"{NotificationDispatchOptions.SectionName}:SweepBatchSize"],
                    defaultValue: 50),
            };
        });

        services.AddSingleton<FirestoreDbFactory>();
        services.AddSingleton<FirebaseMessagingFactory>();
        services.AddSingleton<IMembershipStore, FirestoreMembershipStore>();
        services.AddSingleton<IDeviceTokenStore, FirestoreDeviceTokenStore>();
        services.AddSingleton<INotificationQueueStore, FirestoreNotificationQueueStore>();
        services.AddSingleton<IFcmSender, FirebaseFcmSender>();

        services.AddScoped<ITargetAuthorizationService, TargetAuthorizationService>();
        services.AddScoped<INotificationDispatchService, NotificationDispatchService>();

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

    private static int ParsePositiveInt(string? raw, int defaultValue) =>
        int.TryParse(raw, out var parsed) && parsed > 0 ? parsed : defaultValue;
}
