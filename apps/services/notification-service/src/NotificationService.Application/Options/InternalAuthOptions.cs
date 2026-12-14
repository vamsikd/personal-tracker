namespace NotificationService.Application.Options;

public sealed class InternalAuthOptions
{
    public const string SectionName = "InternalAuth";

    public string OidcAudience { get; init; } = string.Empty;

    public string AllowedServiceAccountEmail { get; init; } = string.Empty;

    public string SharedSecret { get; init; } = string.Empty;
}
