export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export interface ThemePalette {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  muted: string;
  mutedForeground: string;
  secondary: string;
  secondaryForeground: string;
  border: string;
  input: string;
  primary: string;
  primaryForeground: string;
  primarySoft: string;
  primarySoftBorder: string;
  ring: string;
  success: string;
  successForeground: string;
  destructive: string;
  destructiveForeground: string;
  warning: string;
  warningForeground: string;
  tabActive: string;
  tabInactive: string;
}

/**
 * Canonical semantic palettes mirroring `docs/design/00-design-system.md`
 * and `apps/mobile/docs/arch/00-mobile-architecture.md` §5.
 * Screens and components must consume Tailwind semantic classes—not these hex values directly.
 */
export const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  dark: {
    background: '#0B0F14',
    foreground: '#F8FAFC',
    card: '#141A23',
    cardForeground: '#F8FAFC',
    muted: '#1C2430',
    mutedForeground: '#94A3B8',
    secondary: '#1C2430',
    secondaryForeground: '#F8FAFC',
    border: '#242E3D',
    input: '#242E3D',
    primary: '#3B82F6',
    primaryForeground: '#F8FAFC',
    primarySoft: '#1D3354',
    primarySoftBorder: '#3B66A8',
    ring: '#3B82F6',
    success: '#22C55E',
    successForeground: '#052E16',
    destructive: '#EF4444',
    destructiveForeground: '#FFFFFF',
    warning: '#F59E0B',
    warningForeground: '#0B0F14',
    tabActive: '#F5F3EE',
    tabInactive: '#64748B',
  },
  light: {
    background: '#F8FAFC',
    foreground: '#0F172A',
    card: '#FFFFFF',
    cardForeground: '#0F172A',
    muted: '#F1F5F9',
    mutedForeground: '#475569',
    secondary: '#F1F5F9',
    secondaryForeground: '#0F172A',
    border: '#E2E8F0',
    input: '#E2E8F0',
    primary: '#2563EB',
    primaryForeground: '#F8FAFC',
    primarySoft: '#DBEAFE',
    primarySoftBorder: '#93C5FD',
    ring: '#2563EB',
    success: '#16A34A',
    successForeground: '#FFFFFF',
    destructive: '#DC2626',
    destructiveForeground: '#FFFFFF',
    warning: '#D97706',
    warningForeground: '#FFFFFF',
    tabActive: '#0F172A',
    tabInactive: '#94A3B8',
  },
};

export function paletteToCssVars(palette: ThemePalette): Record<string, string> {
  return {
    '--background': palette.background,
    '--foreground': palette.foreground,
    '--card': palette.card,
    '--card-foreground': palette.cardForeground,
    '--muted': palette.muted,
    '--muted-foreground': palette.mutedForeground,
    '--secondary': palette.secondary,
    '--secondary-foreground': palette.secondaryForeground,
    '--border': palette.border,
    '--input': palette.input,
    '--primary': palette.primary,
    '--primary-foreground': palette.primaryForeground,
    '--primary-soft': palette.primarySoft,
    '--primary-soft-border': palette.primarySoftBorder,
    '--ring': palette.ring,
    '--success': palette.success,
    '--success-foreground': palette.successForeground,
    '--destructive': palette.destructive,
    '--destructive-foreground': palette.destructiveForeground,
    '--warning': palette.warning,
    '--warning-foreground': palette.warningForeground,
  };
}
