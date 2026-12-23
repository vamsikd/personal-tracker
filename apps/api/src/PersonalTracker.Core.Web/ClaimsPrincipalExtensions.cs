using System.Security.Claims;
using PersonalTracker.Auth.Abstractions;

namespace PersonalTracker.Core.Web;

public static class ClaimsPrincipalExtensions
{
    public static string GetUserId(this ClaimsPrincipal user) =>
        user.FindFirst("sub")?.Value
        ?? user.FindFirst("user_id")?.Value
        ?? string.Empty;

    public static bool IsEmailVerified(this ClaimsPrincipal user) =>
        string.Equals(
            user.FindFirst("email_verified")?.Value,
            "true",
            StringComparison.OrdinalIgnoreCase);

    public static CallerContext ToCallerContext(this ClaimsPrincipal user) =>
        new(user.GetUserId(), user.IsEmailVerified());
}
