namespace NotificationService.Application.Options;

public sealed class FirebaseAuthOptions
{
    public const string SectionName = "Firebase";

    public string ProjectId { get; init; } = string.Empty;

    public string OwnerUid { get; init; } = string.Empty;
}
