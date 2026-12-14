using NotificationService.Application.Options;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Application.Authorization;

public interface ITargetAuthorizationService
{
    Task<bool> IsActiveMemberAsync(string uid, CancellationToken cancellationToken = default);

    Task<AuthorizationResult> AuthorizeTargetAsync(
        CallerContext caller,
        NotificationTarget target,
        CancellationToken cancellationToken = default);
}

public sealed class TargetAuthorizationService(
    IMembershipStore membershipStore,
    FirebaseAuthOptions authOptions) : ITargetAuthorizationService
{
    private const int MaxExplicitUserTargets = 50;

    private static readonly HashSet<string> AllowedSpaceRoles = new(StringComparer.Ordinal)
    {
        "owner",
        "editor",
        "viewer",
    };

    private static readonly HashSet<string> AllowedGrantRoles = new(StringComparer.Ordinal)
    {
        "editor",
        "viewer",
    };

    public async Task<bool> IsActiveMemberAsync(string uid, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(uid))
        {
            return false;
        }

        if (IsOwner(uid))
        {
            return true;
        }

        var member = await membershipStore.GetMemberAsync(uid, cancellationToken);
        return member?.Status == MemberStatus.Active;
    }

    public async Task<AuthorizationResult> AuthorizeTargetAsync(
        CallerContext caller,
        NotificationTarget target,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(caller.Uid) || !caller.EmailVerified)
        {
            return AuthorizationResult.Deny(
                "unauthenticated",
                "Caller must have a verified Firebase account.");
        }

        if (!await IsActiveMemberAsync(caller.Uid, cancellationToken))
        {
            return AuthorizationResult.Deny(
                "member_inactive",
                "Caller is not an active member.");
        }

        if (string.Equals(target.Type, NotificationTargetType.ModuleSpace, StringComparison.Ordinal))
        {
            return await AuthorizeModuleSpaceAsync(caller.Uid, target, cancellationToken);
        }

        if (string.Equals(target.Type, NotificationTargetType.Users, StringComparison.Ordinal))
        {
            return AuthorizeUsersTarget(caller.Uid, target);
        }

        return AuthorizationResult.Deny(
            "invalid_target_type",
            "Unsupported notification target type.");
    }

    private async Task<AuthorizationResult> AuthorizeModuleSpaceAsync(
        string callerUid,
        NotificationTarget target,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(target.SpaceOwnerUid) || string.IsNullOrWhiteSpace(target.ModuleKey))
        {
            return AuthorizationResult.Deny(
                "invalid_target",
                "moduleSpace targets require spaceOwnerUid and moduleKey.");
        }

        if (target.Roles is not null)
        {
            if (target.Roles.Count == 0 || target.Roles.Any(role => !AllowedSpaceRoles.Contains(role)))
            {
                return AuthorizationResult.Deny(
                    "invalid_target",
                    "moduleSpace roles must be a non-empty subset of owner, editor, viewer.");
            }
        }

        if (string.Equals(callerUid, target.SpaceOwnerUid, StringComparison.Ordinal))
        {
            return AuthorizationResult.Allow();
        }

        var grant = await membershipStore.GetModuleGrantAsync(
            target.SpaceOwnerUid,
            callerUid,
            cancellationToken);

        if (grant is not null
            && grant.Modules.TryGetValue(target.ModuleKey, out var grantedRole)
            && AllowedGrantRoles.Contains(grantedRole))
        {
            return AuthorizationResult.Allow();
        }

        return AuthorizationResult.Deny(
            "space_forbidden",
            "Caller is not authorized for the target module space.");
    }

    private AuthorizationResult AuthorizeUsersTarget(string callerUid, NotificationTarget target)
    {
        if (target.Uids is null || target.Uids.Count == 0 || target.Uids.Any(string.IsNullOrWhiteSpace))
        {
            return AuthorizationResult.Deny(
                "invalid_target",
                "users targets require at least one non-empty uid.");
        }

        var distinctUids = target.Uids
            .Select(uid => uid.Trim())
            .Distinct(StringComparer.Ordinal)
            .ToArray();

        if (distinctUids.Length > MaxExplicitUserTargets)
        {
            return AuthorizationResult.Deny(
                "invalid_target",
                $"users targets cannot exceed {MaxExplicitUserTargets} recipients.");
        }

        if (IsOwner(callerUid) || distinctUids.All(uid => string.Equals(uid, callerUid, StringComparison.Ordinal)))
        {
            return AuthorizationResult.Allow();
        }

        return AuthorizationResult.Deny(
            "users_target_forbidden",
            "Only the owner may target other users directly.");
    }

    private bool IsOwner(string uid) =>
        !string.IsNullOrWhiteSpace(authOptions.OwnerUid)
        && string.Equals(uid, authOptions.OwnerUid, StringComparison.Ordinal);
}
