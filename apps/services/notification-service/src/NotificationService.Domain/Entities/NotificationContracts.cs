namespace NotificationService.Domain.Entities;

public static class NotificationTargetType
{
    public const string ModuleSpace = "moduleSpace";
    public const string Users = "users";
}

public sealed record NotificationTarget(
    string Type,
    string? SpaceOwnerUid = null,
    string? ModuleKey = null,
    IReadOnlyList<string>? Roles = null,
    string? ExcludeUid = null,
    IReadOnlyList<string>? Uids = null);

public sealed record NotificationMessage(
    string Title,
    string Body,
    string? DeepLink = null);

public sealed record NotificationRequest(
    string IdempotencyKey,
    string ModuleKey,
    string EventType,
    NotificationTarget Target,
    NotificationMessage Notification,
    DateTimeOffset? ScheduledAt = null);
