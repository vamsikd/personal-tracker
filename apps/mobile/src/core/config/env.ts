import { z } from 'zod';

const envSchema = z.object({
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: z.string().trim().min(1, 'Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'),
  EXPO_PUBLIC_OWNER_UID: z.string().trim().min(1, 'Missing EXPO_PUBLIC_OWNER_UID'),
  EXPO_PUBLIC_OWNER_CONTACT_EMAIL: z.string().trim().optional(),
  EXPO_PUBLIC_NOTIFICATION_SERVICE_URL: z.string().trim().optional(),
});

export interface AppEnvConfig {
  googleWebClientId: string;
  ownerUid: string;
  ownerContactEmail?: string;
  notificationServiceUrl?: string;
}

export type EnvParseResult =
  | { ok: true; config: AppEnvConfig }
  | { ok: false; missingKeys: string[]; message: string };

export function parseEnvConfig(raw: Record<string, string | undefined>): EnvParseResult {
  const parsed = envSchema.safeParse({
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: raw.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    EXPO_PUBLIC_OWNER_UID: raw.EXPO_PUBLIC_OWNER_UID ?? '',
    EXPO_PUBLIC_OWNER_CONTACT_EMAIL: raw.EXPO_PUBLIC_OWNER_CONTACT_EMAIL,
    EXPO_PUBLIC_NOTIFICATION_SERVICE_URL: raw.EXPO_PUBLIC_NOTIFICATION_SERVICE_URL,
  });

  if (!parsed.success) {
    const missingKeys = parsed.error.issues
      .map((issue) => String(issue.path[0] ?? 'unknown'))
      .filter((key, index, arr) => arr.indexOf(key) === index);
    return {
      ok: false,
      missingKeys,
      message: `Missing required environment variables: ${missingKeys.join(', ')}. Copy apps/mobile/.env.example to apps/mobile/.env.`,
    };
  }

  const contactEmail = parsed.data.EXPO_PUBLIC_OWNER_CONTACT_EMAIL;
  const notificationServiceUrl = (parsed.data.EXPO_PUBLIC_NOTIFICATION_SERVICE_URL ?? '').replace(
    /\/+$/,
    '',
  );
  const config: AppEnvConfig = {
    googleWebClientId: parsed.data.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    ownerUid: parsed.data.EXPO_PUBLIC_OWNER_UID,
    ...(contactEmail ? { ownerContactEmail: contactEmail } : {}),
    ...(notificationServiceUrl ? { notificationServiceUrl } : {}),
  };

  return {
    ok: true,
    config,
  };
}

export function getEnvConfigResult(): EnvParseResult {
  return parseEnvConfig({
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    EXPO_PUBLIC_OWNER_UID: process.env.EXPO_PUBLIC_OWNER_UID,
    EXPO_PUBLIC_OWNER_CONTACT_EMAIL: process.env.EXPO_PUBLIC_OWNER_CONTACT_EMAIL,
    EXPO_PUBLIC_NOTIFICATION_SERVICE_URL: process.env.EXPO_PUBLIC_NOTIFICATION_SERVICE_URL,
  });
}

export function getEnvConfig(): AppEnvConfig {
  const result = getEnvConfigResult();
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.config;
}
