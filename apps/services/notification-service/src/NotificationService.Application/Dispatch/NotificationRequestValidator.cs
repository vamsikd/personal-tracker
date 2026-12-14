using NotificationService.Domain.Entities;

namespace NotificationService.Application.Dispatch;

public static class NotificationRequestValidator
{
    private const int MaxIdempotencyKeyLength = 200;
    private const int MaxModuleKeyLength = 40;
    private const int MaxEventTypeLength = 80;
    private const int MaxTitleLength = 120;
    private const int MaxBodyLength = 300;
    private const int MaxDeepLinkLength = 200;

    public static IReadOnlyDictionary<string, string[]> Validate(NotificationRequest? request)
    {
        if (request is null)
        {
            return new Dictionary<string, string[]>
            {
                ["request"] = ["Request body is required."],
            };
        }

        var errors = new Dictionary<string, string[]>(StringComparer.Ordinal);

        if (string.IsNullOrWhiteSpace(request.IdempotencyKey))
        {
            errors["idempotencyKey"] = ["idempotencyKey is required."];
        }
        else if (request.IdempotencyKey.Trim().Length > MaxIdempotencyKeyLength)
        {
            errors["idempotencyKey"] = [$"idempotencyKey must be <= {MaxIdempotencyKeyLength} characters."];
        }

        if (string.IsNullOrWhiteSpace(request.ModuleKey))
        {
            errors["moduleKey"] = ["moduleKey is required."];
        }
        else if (request.ModuleKey.Trim().Length > MaxModuleKeyLength)
        {
            errors["moduleKey"] = [$"moduleKey must be <= {MaxModuleKeyLength} characters."];
        }

        if (string.IsNullOrWhiteSpace(request.EventType))
        {
            errors["eventType"] = ["eventType is required."];
        }
        else if (request.EventType.Trim().Length > MaxEventTypeLength)
        {
            errors["eventType"] = [$"eventType must be <= {MaxEventTypeLength} characters."];
        }

        if (request.Target is null)
        {
            errors["target"] = ["target is required."];
        }

        if (request.Notification is null)
        {
            errors["notification"] = ["notification is required."];
        }
        else
        {
            if (string.IsNullOrWhiteSpace(request.Notification.Title))
            {
                errors["notification.title"] = ["notification.title is required."];
            }
            else if (request.Notification.Title.Trim().Length > MaxTitleLength)
            {
                errors["notification.title"] = [$"notification.title must be <= {MaxTitleLength} characters."];
            }

            if (string.IsNullOrWhiteSpace(request.Notification.Body))
            {
                errors["notification.body"] = ["notification.body is required."];
            }
            else if (request.Notification.Body.Trim().Length > MaxBodyLength)
            {
                errors["notification.body"] = [$"notification.body must be <= {MaxBodyLength} characters."];
            }

            if (!string.IsNullOrWhiteSpace(request.Notification.DeepLink))
            {
                var deepLink = request.Notification.DeepLink.Trim();
                if (deepLink.Length > MaxDeepLinkLength)
                {
                    errors["notification.deepLink"] = [$"notification.deepLink must be <= {MaxDeepLinkLength} characters."];
                }
                else if (!deepLink.StartsWith("personaltracker://", StringComparison.Ordinal))
                {
                    errors["notification.deepLink"] = ["notification.deepLink must use the personaltracker:// scheme."];
                }
            }
        }

        return errors;
    }
}
