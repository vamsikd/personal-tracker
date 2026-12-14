using Google.Apis.Auth.OAuth2;
using Google.Cloud.Firestore;

namespace NotificationService.Infrastructure.Firestore;

public sealed class FirestoreDbFactory(FirestoreOptions options)
{
    private readonly Lazy<FirestoreDb> _db = new(() =>
    {
        if (string.IsNullOrWhiteSpace(options.ProjectId))
        {
            throw new InvalidOperationException("FIREBASE_PROJECT_ID must be configured to access Firestore.");
        }

        var builder = new FirestoreDbBuilder
        {
            ProjectId = options.ProjectId,
        };

        if (!string.IsNullOrWhiteSpace(options.ServiceAccountJson))
        {
            builder.GoogleCredential = CredentialFactory
                .FromJson<ServiceAccountCredential>(options.ServiceAccountJson)
                .ToGoogleCredential();
        }

        return builder.Build();
    });

    public FirestoreDb GetDb() => _db.Value;
}
