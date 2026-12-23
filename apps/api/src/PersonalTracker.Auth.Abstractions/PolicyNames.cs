namespace PersonalTracker.Auth.Abstractions;

public static class PolicyNames
{
    public const string ActiveMember = "ActiveMember";
    public const string InternalOidcScheme = "InternalOidc";
    public const string InternalSweep = "InternalSweep";
    public const string SharedSecretHeader = "X-Internal-Auth";
}
