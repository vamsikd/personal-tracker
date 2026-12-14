namespace NotificationService.Infrastructure.Firestore;

public sealed class FirestoreOptions
{
    public string ProjectId { get; init; } = string.Empty;

    public string ServiceAccountJson { get; init; } = string.Empty;
}
