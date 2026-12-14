using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using NotificationService.Application.Options;

namespace NotificationService.Infrastructure.Auth;

public sealed class InternalSweepRequirement : IAuthorizationRequirement;

public sealed class InternalSweepAuthorizationHandler(
    InternalAuthOptions internalOptions)
    : AuthorizationHandler<InternalSweepRequirement>
{
    public const string SharedSecretHeaderName = "X-Internal-Auth";

    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        InternalSweepRequirement requirement)
    {
        if (context.Resource is HttpContext httpContext
            && !string.IsNullOrWhiteSpace(internalOptions.SharedSecret)
            && httpContext.Request.Headers.TryGetValue(SharedSecretHeaderName, out var headerValues))
        {
            var suppliedSecret = headerValues.FirstOrDefault();
            if (!string.IsNullOrEmpty(suppliedSecret)
                && FixedTimeEquals(suppliedSecret, internalOptions.SharedSecret))
            {
                context.Succeed(requirement);
                return Task.CompletedTask;
            }
        }

        if (context.User.Identity?.IsAuthenticated == true
            && !string.IsNullOrWhiteSpace(internalOptions.AllowedServiceAccountEmail))
        {
            var emailVerified = context.User.FindFirst("email_verified")?.Value;
            var email = context.User.FindFirst("email")?.Value;

            if (string.Equals(emailVerified, "true", StringComparison.OrdinalIgnoreCase)
                && string.Equals(email, internalOptions.AllowedServiceAccountEmail, StringComparison.OrdinalIgnoreCase))
            {
                context.Succeed(requirement);
            }
        }

        return Task.CompletedTask;
    }

    private static bool FixedTimeEquals(string left, string right)
    {
        var leftBytes = Encoding.UTF8.GetBytes(left);
        var rightBytes = Encoding.UTF8.GetBytes(right);
        return CryptographicOperations.FixedTimeEquals(leftBytes, rightBytes);
    }
}
