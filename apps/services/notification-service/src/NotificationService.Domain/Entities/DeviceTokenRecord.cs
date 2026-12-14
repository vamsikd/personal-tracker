namespace NotificationService.Domain.Entities;

public sealed record DeviceTokenRecord(
    string Uid,
    string DeviceId,
    string Token,
    string Platform);
