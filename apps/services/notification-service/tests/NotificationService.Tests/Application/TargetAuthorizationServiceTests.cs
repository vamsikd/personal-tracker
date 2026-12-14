using NotificationService.Application.Authorization;
using NotificationService.Application.Options;
using NotificationService.Domain.Entities;
using NotificationService.Tests.Support;
using Xunit;

namespace NotificationService.Tests.Application;

public sealed class TargetAuthorizationServiceTests
{
    private const string OwnerUid = "owner-uid-1";
    private const string AliceUid = "alice-uid-1";
    private const string BobUid = "bob-uid-1";
    private const string RevokedUid = "revoked-uid-1";

    private readonly FakeMembershipStore _store = new();
    private readonly TargetAuthorizationService _sut;

    public TargetAuthorizationServiceTests()
    {
        _store.SetMember(AliceUid, MemberStatus.Active);
        _store.SetMember(BobUid, MemberStatus.Active);
        _store.SetMember(RevokedUid, MemberStatus.Revoked);

        _sut = new TargetAuthorizationService(
            _store,
            new FirebaseAuthOptions
            {
                ProjectId = "test-firebase-project",
                OwnerUid = OwnerUid,
            });
    }

    [Fact]
    public async Task IsActiveMemberAsync_AllowsConfiguredOwnerAndActiveMembers_DeniesMissingOrRevoked()
    {
        Assert.True(await _sut.IsActiveMemberAsync(OwnerUid));
        Assert.True(await _sut.IsActiveMemberAsync(AliceUid));
        Assert.False(await _sut.IsActiveMemberAsync(RevokedUid));
        Assert.False(await _sut.IsActiveMemberAsync("unknown-uid"));
        Assert.False(await _sut.IsActiveMemberAsync(" "));
    }

    [Fact]
    public async Task AuthorizeTargetAsync_AllowsSpaceOwnerTargetingOwnSpace()
    {
        var result = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses",
                Roles: ["owner", "editor"]));

        Assert.True(result.IsAllowed);
    }

    [Theory]
    [InlineData("editor")]
    [InlineData("viewer")]
    public async Task AuthorizeTargetAsync_AllowsGrantedEditorAndViewerOnModuleSpace(string role)
    {
        _store.SetModuleGrant(
            AliceUid,
            BobUid,
            new Dictionary<string, string> { ["expenses"] = role });

        var result = await _sut.AuthorizeTargetAsync(
            new CallerContext(BobUid, EmailVerified: true),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses",
                Roles: ["owner", "editor"],
                ExcludeUid: BobUid));

        Assert.True(result.IsAllowed);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_DeniesActiveMemberWithoutMatchingModuleGrant()
    {
        _store.SetModuleGrant(
            AliceUid,
            BobUid,
            new Dictionary<string, string> { ["mutual-funds"] = "editor" });

        var result = await _sut.AuthorizeTargetAsync(
            new CallerContext(BobUid, EmailVerified: true),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses"));

        Assert.False(result.IsAllowed);
        Assert.Equal("space_forbidden", result.ReasonCode);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_DeniesRevokedMemberEvenWhenStaleGrantExists()
    {
        _store.SetModuleGrant(
            AliceUid,
            RevokedUid,
            new Dictionary<string, string> { ["expenses"] = "editor" });

        var result = await _sut.AuthorizeTargetAsync(
            new CallerContext(RevokedUid, EmailVerified: true),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses"));

        Assert.False(result.IsAllowed);
        Assert.Equal("member_inactive", result.ReasonCode);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_DeniesUnverifiedCaller()
    {
        var result = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: false),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses"));

        Assert.False(result.IsAllowed);
        Assert.Equal("unauthenticated", result.ReasonCode);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_DeniesInvalidModuleSpaceRolesOrMissingFields()
    {
        var missingFields = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(Type: NotificationTargetType.ModuleSpace, SpaceOwnerUid: AliceUid));

        Assert.False(missingFields.IsAllowed);
        Assert.Equal("invalid_target", missingFields.ReasonCode);

        var badRole = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(
                Type: NotificationTargetType.ModuleSpace,
                SpaceOwnerUid: AliceUid,
                ModuleKey: "expenses",
                Roles: ["superadmin"]));

        Assert.False(badRole.IsAllowed);
        Assert.Equal("invalid_target", badRole.ReasonCode);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_UsersTarget_AllowsSelfAndOwner_DeniesCrossUserByNonOwner()
    {
        var selfResult = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(Type: NotificationTargetType.Users, Uids: [AliceUid]));

        Assert.True(selfResult.IsAllowed);

        var crossUserByAlice = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(Type: NotificationTargetType.Users, Uids: [BobUid]));

        Assert.False(crossUserByAlice.IsAllowed);
        Assert.Equal("users_target_forbidden", crossUserByAlice.ReasonCode);

        var crossUserByOwner = await _sut.AuthorizeTargetAsync(
            new CallerContext(OwnerUid, EmailVerified: true),
            new NotificationTarget(Type: NotificationTargetType.Users, Uids: [AliceUid, BobUid]));

        Assert.True(crossUserByOwner.IsAllowed);
    }

    [Fact]
    public async Task AuthorizeTargetAsync_DeniesUnknownTargetTypeAndOversizedUsersTarget()
    {
        var unknownType = await _sut.AuthorizeTargetAsync(
            new CallerContext(AliceUid, EmailVerified: true),
            new NotificationTarget(Type: "broadcast"));

        Assert.False(unknownType.IsAllowed);
        Assert.Equal("invalid_target_type", unknownType.ReasonCode);

        var tooManyUids = Enumerable.Range(1, 51).Select(i => $"uid-{i}").ToArray();
        var oversized = await _sut.AuthorizeTargetAsync(
            new CallerContext(OwnerUid, EmailVerified: true),
            new NotificationTarget(Type: NotificationTargetType.Users, Uids: tooManyUids));

        Assert.False(oversized.IsAllowed);
        Assert.Equal("invalid_target", oversized.ReasonCode);
    }
}
