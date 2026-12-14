namespace NotificationService.Application.Authorization;

public sealed record CallerContext(string Uid, bool EmailVerified);

public sealed record AuthorizationResult(
    bool IsAllowed,
    string? ReasonCode = null,
    string? Message = null)
{
    public static AuthorizationResult Allow() => new(true);

    public static AuthorizationResult Deny(string reasonCode, string message) =>
        new(false, reasonCode, message);
}
