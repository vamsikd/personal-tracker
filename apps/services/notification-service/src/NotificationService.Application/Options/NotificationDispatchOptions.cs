namespace NotificationService.Application.Options;

public sealed class NotificationDispatchOptions
{
    public const string SectionName = "NotificationDispatch";

    public int MaxAttempts { get; init; } = 5;

    public int SweepBatchSize { get; init; } = 50;
}
