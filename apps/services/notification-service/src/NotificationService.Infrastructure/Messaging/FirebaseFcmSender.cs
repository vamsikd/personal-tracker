using FirebaseAdmin.Messaging;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Infrastructure.Messaging;

public sealed class FirebaseFcmSender(FirebaseMessagingFactory messagingFactory) : IFcmSender
{
    private const int FcmMulticastBatchLimit = 500;

    public async Task<FcmMulticastResult> SendMulticastAsync(
        IReadOnlyList<DeviceTokenRecord> tokens,
        NotificationMessage message,
        IReadOnlyDictionary<string, string> data,
        CancellationToken cancellationToken = default)
    {
        if (tokens.Count == 0)
        {
            return new FcmMulticastResult(0, 0, [], null);
        }

        var messaging = messagingFactory.GetMessaging();
        var successCount = 0;
        var transientFailureCount = 0;
        var staleTokens = new List<DeviceTokenRecord>();
        string? lastError = null;

        foreach (var batch in tokens.Chunk(FcmMulticastBatchLimit))
        {
            var multicast = new MulticastMessage
            {
                // Standard FCM registration tokens from @react-native-firebase/messaging getToken()
                // must be sent via Tokens (Fids targets Firebase Installation IDs only when FID opt-in is enabled).
#pragma warning disable CS0618
                Tokens = batch.Select(t => t.Token).ToList(),
#pragma warning restore CS0618
                Notification = new Notification
                {
                    Title = message.Title,
                    Body = message.Body,
                },
                Data = new Dictionary<string, string>(data, StringComparer.Ordinal),
                Android = new AndroidConfig
                {
                    Priority = Priority.High,
                },
            };

            var response = await messaging.SendEachForMulticastAsync(multicast, cancellationToken);
            for (var i = 0; i < response.Responses.Count && i < batch.Length; i++)
            {
                var item = response.Responses[i];
                if (item.IsSuccess)
                {
                    successCount++;
                    continue;
                }

                var code = item.Exception?.MessagingErrorCode;
                if (code is MessagingErrorCode.Unregistered or MessagingErrorCode.InvalidArgument)
                {
                    staleTokens.Add(batch[i]);
                    continue;
                }

                transientFailureCount++;
                lastError = code is not null
                    ? $"fcm:{code}"
                    : "fcm:send_failed";
            }
        }

        return new FcmMulticastResult(
            SuccessCount: successCount,
            TransientFailureCount: transientFailureCount,
            StaleTokens: staleTokens,
            LastError: lastError);
    }
}
