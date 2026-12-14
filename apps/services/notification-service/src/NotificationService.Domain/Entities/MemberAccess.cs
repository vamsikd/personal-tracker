namespace NotificationService.Domain.Entities;

public enum MemberStatus
{
    Active,
    Revoked,
}

public sealed record MemberRecord(string Uid, MemberStatus Status);

public sealed record ModuleGrantRecord(
    string SpaceOwnerUid,
    string GranteeUid,
    IReadOnlyDictionary<string, string> Modules);
