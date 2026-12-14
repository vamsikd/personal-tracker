using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using NotificationService.Infrastructure.Firestore;

namespace NotificationService.Infrastructure.Messaging;

public sealed class FirebaseMessagingFactory(FirestoreOptions options)
{
    private static readonly Lock InitLock = new();

    private readonly Lazy<FirebaseMessaging> _messaging = new(() =>
    {
        if (string.IsNullOrWhiteSpace(options.ProjectId))
        {
            throw new InvalidOperationException("FIREBASE_PROJECT_ID must be configured to send FCM messages.");
        }

        var appName = $"notification-service-{options.ProjectId}";
        FirebaseApp app;
        lock (InitLock)
        {
            app = FirebaseApp.GetInstance(appName)
                ?? FirebaseApp.Create(
                    new AppOptions
                    {
                        ProjectId = options.ProjectId,
                        Credential = string.IsNullOrWhiteSpace(options.ServiceAccountJson)
                            ? GoogleCredential.GetApplicationDefault()
                            : CredentialFactory
                                .FromJson<ServiceAccountCredential>(options.ServiceAccountJson)
                                .ToGoogleCredential(),
                    },
                    appName);
        }

        return FirebaseMessaging.GetMessaging(app);
    });

    public FirebaseMessaging GetMessaging() => _messaging.Value;
}
