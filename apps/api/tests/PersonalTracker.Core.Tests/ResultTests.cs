using PersonalTracker.Core.Primitives;
using Xunit;

namespace PersonalTracker.Core.Tests;

public sealed class ResultTests
{
    private sealed record SampleEntity(
        string Id,
        string CreatedByUid,
        DateTimeOffset CreatedAt,
        DateTimeOffset UpdatedAt,
        string Name) : AuditableEntity(Id, CreatedByUid, CreatedAt, UpdatedAt);

    [Fact]
    public void Success_HasNoError()
    {
        var result = Result.Success();

        Assert.True(result.IsSuccess);
        Assert.False(result.IsFailure);
        Assert.Equal(Error.None, result.Error);
    }

    [Fact]
    public void Failure_CarriesError()
    {
        var error = Error.Forbidden("space_forbidden", "Caller lacks access.");
        var result = Result.Failure(error);

        Assert.False(result.IsSuccess);
        Assert.True(result.IsFailure);
        Assert.Equal(error, result.Error);
    }

    [Fact]
    public void GenericResult_SupportsImplicitConversions()
    {
        Result<string> success = "ok-value";
        Result<string> failure = Error.NotFound("item_missing", "Not found.");

        Assert.True(success.IsSuccess);
        Assert.Equal("ok-value", success.Value);

        Assert.True(failure.IsFailure);
        Assert.Equal(ErrorType.NotFound, failure.Error.Type);
        Assert.Throws<InvalidOperationException>(() => _ = failure.Value);
    }

    [Fact]
    public void ValidationError_SingleFieldOverload_PopulatesDictionary()
    {
        var error = Error.Validation("target", "Target is required.");

        Assert.Equal(ErrorType.Validation, error.Type);
        Assert.Equal("validation_failed", error.Code);
        Assert.NotNull(error.ValidationErrors);
        Assert.Equal(["Target is required."], error.ValidationErrors["target"]);
    }

    [Fact]
    public void AuditableEntity_UsesDefaultsAndSupportsImmutableUpdates()
    {
        var now = DateTimeOffset.UtcNow;
        var entity = new SampleEntity("id-1", "uid-1", now, now, "Initial");
        var updated = entity with { Name = "Updated", DeletedAt = now.AddMinutes(5) };

        Assert.Null(entity.DeletedAt);
        Assert.Equal(1, entity.SchemaVersion);
        Assert.Equal("Initial", entity.Name);
        Assert.Equal("Updated", updated.Name);
        Assert.NotNull(updated.DeletedAt);
    }
}
