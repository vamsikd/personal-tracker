using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using NotificationService.Application.Authorization;

namespace NotificationService.Infrastructure.Auth;

public sealed class ActiveMemberRequirement : IAuthorizationRequirement;

public sealed class ActiveMemberAuthorizationHandler(
    ITargetAuthorizationService authorizationService)
    : AuthorizationHandler<ActiveMemberRequirement>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        ActiveMemberRequirement requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true)
        {
            return;
        }

        var emailVerified = context.User.FindFirst("email_verified")?.Value;
        if (!string.Equals(emailVerified, "true", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var uid = context.User.FindFirst("sub")?.Value
            ?? context.User.FindFirst("user_id")?.Value;

        if (string.IsNullOrWhiteSpace(uid))
        {
            return;
        }

        var cancellationToken = context.Resource is HttpContext httpContext
            ? httpContext.RequestAborted
            : CancellationToken.None;

        if (await authorizationService.IsActiveMemberAsync(uid, cancellationToken))
        {
            context.Succeed(requirement);
        }
    }
}
