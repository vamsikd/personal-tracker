using System.Collections.Concurrent;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Ports;

namespace NotificationService.Tests.Support;

public sealed class FakeDeviceTokenStore : IDeviceTokenStore
{
    private readonly ConcurrentDictionary<(string Uid, string DeviceId), DeviceTokenRecord> _tokens = new();
    private readonly List<DeviceTokenRecord> _deletedTokens = [];

    public IReadOnlyList<DeviceTokenRecord> DeletedTokens => _deletedTokens;

    public void AddToken(string uid, string deviceId, string token, string platform = "android") =>
        _tokens[(uid, deviceId)] = new DeviceTokenRecord(uid, deviceId, token, platform);

    public IReadOnlyList<DeviceTokenRecord> AllTokens => _tokens.Values.ToArray();

    public void Clear()
    {
        _tokens.Clear();
        _deletedTokens.Clear();
    }

    public Task<IReadOnlyList<DeviceTokenRecord>> GetTokensForUsersAsync(
        IReadOnlyCollection<string> uids,
        CancellationToken cancellationToken = default)
    {
        var uidSet = uids.ToHashSet(StringComparer.Ordinal);
        IReadOnlyList<DeviceTokenRecord> result = _tokens.Values
            .Where(t => uidSet.Contains(t.Uid))
            .ToArray();
        return Task.FromResult(result);
    }

    public Task DeleteTokensAsync(
        IReadOnlyCollection<DeviceTokenRecord> staleTokens,
        CancellationToken cancellationToken = default)
    {
        foreach (var token in staleTokens)
        {
            _tokens.TryRemove((token.Uid, token.DeviceId), out _);
            _deletedTokens.Add(token);
        }

        return Task.CompletedTask;
    }
}
