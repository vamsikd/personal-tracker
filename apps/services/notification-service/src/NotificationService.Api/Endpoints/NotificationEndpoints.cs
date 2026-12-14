using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using NotificationService.Application.Authorization;
using NotificationService.Application.Dispatch;
using NotificationService.Domain.Entities;
using NotificationService.Infrastructure.Auth;

namespace NotificationService.Api.Endpoints;

public static class NotificationEndpoints
{
    public static WebApplication MapNotificationEndpoints(this WebApplication app)
    {
        var notificationsGroup = app.MapGroup("/api/v1/notifications");
        notificationsGroup.MapPost("/send", SendAsync);

        var internalGroup = app.MapGroup("/internal/notifications")
            .RequireAuthorization(FirebaseJwtAuthenticationExtensions.InternalSweepPolicyName);
        internalGroup.MapPost("/sweep", SweepAsync);

        return app;
    }

    private static async Task<Results<Ok<SendNotificationResult>, ValidationProblem, ProblemHttpResult>> SendAsync(
        NotificationRequest request,
        ClaimsPrincipal user,
        ITargetAuthorizationService authorizationService,
        INotificationDispatchService dispatchService,
        CancellationToken cancellationToken)
    {
        var validationErrors = NotificationRequestValidator.Validate(request);
        if (validationErrors.Count > 0)
        {
            return TypedResults.ValidationProblem(validationErrors);
        }

        var uid = user.FindFirst("sub")?.Value
            ?? user.FindFirst("user_id")?.Value
            ?? string.Empty;
        var emailVerified = string.Equals(
            user.FindFirst("email_verified")?.Value,
            "true",
            StringComparison.OrdinalIgnoreCase);

        var caller = new CallerContext(uid, emailVerified);
        var authResult = await authorizationService.AuthorizeTargetAsync(
            caller,
            request.Target,
            cancellationToken);

        if (!authResult.IsAllowed)
        {
            if (authResult.ReasonCode is "invalid_target" or "invalid_target_type")
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["target"] = [authResult.Message ?? "Invalid notification target."],
                });
            }

            return TypedResults.Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: "Forbidden",
                detail: authResult.Message ?? "Caller is not authorized to notify this target.");
        }

        var result = await dispatchService.SendAsync(caller, request, cancellationToken);
        return TypedResults.Ok(result);
    }

    private static async Task<Ok<SweepNotificationsResult>> SweepAsync(
        INotificationDispatchService dispatchService,
        CancellationToken cancellationToken)
    {
        var result = await dispatchService.SweepAsync(cancellationToken);
        return TypedResults.Ok(result);
    }
}
