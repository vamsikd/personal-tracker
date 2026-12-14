using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Tests.Support;

public sealed record FcmSendCall(
    IReadOnlyList<DeviceTokenRecord> Tokens,
    NotificationMessage Message,
    IReadOnlyDictionary<string, string> Data);

public sealed class FakeFcmSender : IFcmSender
{
    public List<FcmSendCall> Calls { get; } = [];

    public Func<IReadOnlyList<DeviceTokenRecord>, FcmMulticastResult>? Handler { get; set; }

    public Exception? ExceptionToThrow { get; set; }

    public void Reset()
    {
        Calls.Clear();
        Handler = null;
        ExceptionToThrow = null;
    }

    public Task<FcmMulticastResult> SendMulticastAsync(
        IReadOnlyList<DeviceTokenRecord> tokens,
        NotificationMessage message,
        IReadOnlyDictionary<string, string> data,
        CancellationToken cancellationToken = default)
    {
        Calls.Add(new FcmSendCall(tokens, message, data));

        if (ExceptionToThrow is not null)
        {
            throw ExceptionToThrow;
        }

        if (Handler is not null)
        {
            return Task.FromResult(Handler(tokens));
        }

        return Task.FromResult(new FcmMulticastResult(
            SuccessCount: tokens.Count,
            TransientFailureCount: 0,
            StaleTokens: [],
            LastError: null));
    }
}
