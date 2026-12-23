namespace PersonalTracker.Core.Primitives;

public abstract record AuditableEntity(
    string Id,
    string CreatedByUid,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? DeletedAt = null,
    int SchemaVersion = 1);
