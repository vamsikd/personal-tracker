import { parseEnvConfig } from '../env';

describe('parseEnvConfig', () => {
  it('returns parsed config when all required keys are present', () => {
    const result = parseEnvConfig({
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: ' 12345.apps.googleusercontent.com ',
      EXPO_PUBLIC_OWNER_UID: 'owner-uid-abc',
    });

    expect(result).toEqual({
      ok: true,
      config: {
        googleWebClientId: '12345.apps.googleusercontent.com',
        ownerUid: 'owner-uid-abc',
      },
    });
  });

  it('includes optional ownerContactEmail and strips trailing slashes from notificationServiceUrl', () => {
    const result = parseEnvConfig({
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '12345.apps.googleusercontent.com',
      EXPO_PUBLIC_OWNER_UID: 'owner-uid-abc',
      EXPO_PUBLIC_OWNER_CONTACT_EMAIL: ' owner@example.com ',
      EXPO_PUBLIC_NOTIFICATION_SERVICE_URL: ' https://notify.example.run.app/// ',
    });

    expect(result).toEqual({
      ok: true,
      config: {
        googleWebClientId: '12345.apps.googleusercontent.com',
        ownerUid: 'owner-uid-abc',
        ownerContactEmail: 'owner@example.com',
        notificationServiceUrl: 'https://notify.example.run.app',
      },
    });
  });

  it('omits notificationServiceUrl when blank or only slashes', () => {
    const result = parseEnvConfig({
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '12345.apps.googleusercontent.com',
      EXPO_PUBLIC_OWNER_UID: 'owner-uid-abc',
      EXPO_PUBLIC_NOTIFICATION_SERVICE_URL: '   ',
    });

    expect(result).toEqual({
      ok: true,
      config: {
        googleWebClientId: '12345.apps.googleusercontent.com',
        ownerUid: 'owner-uid-abc',
      },
    });
  });

  it('reports missing keys cleanly when env vars are unset or blank', () => {
    const result = parseEnvConfig({
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '   ',
      EXPO_PUBLIC_OWNER_UID: undefined,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missingKeys).toEqual([
        'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
        'EXPO_PUBLIC_OWNER_UID',
      ]);
      expect(result.message).toContain('.env.example');
    }
  });
});
