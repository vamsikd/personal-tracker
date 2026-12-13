import {
  ArrowLeftRight,
  Briefcase,
  Building2,
  Car,
  CreditCard,
  Film,
  Fuel,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  Plane,
  Repeat,
  RotateCcw,
  ShieldPlus,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { type ResolvedTheme, type ThemePalette, useTheme } from '@/core/theme';

import type { BudgetStatus, CategoryColorToken, CategoryIconKey } from '../domain';

export type CategoryLucideIcon = React.ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

export const CATEGORY_ICON_MAP: Record<CategoryIconKey, CategoryLucideIcon> = {
  'shopping-cart': ShoppingCart,
  utensils: Utensils,
  'shopping-bag': ShoppingBag,
  car: Car,
  zap: Zap,
  'heart-pulse': HeartPulse,
  home: Home,
  'graduation-cap': GraduationCap,
  film: Film,
  plane: Plane,
  sparkles: Sparkles,
  'arrow-left-right': ArrowLeftRight,
  tag: Tag,
  briefcase: Briefcase,
  landmark: Landmark,
  'trending-up': TrendingUp,
  'building-2': Building2,
  'rotate-ccw': RotateCcw,
  wallet: Wallet,
  fuel: Fuel,
  smartphone: Smartphone,
  gift: Gift,
  'credit-card': CreditCard,
  users: Users,
  shirt: Shirt,
  wrench: Wrench,
  'heart-handshake': HeartHandshake,
  'shield-plus': ShieldPlus,
  repeat: Repeat,
};

interface CategoryVisualSwatch {
  fg: string;
  bg: string;
}

const SWATCHES: Record<ResolvedTheme, Record<CategoryColorToken, CategoryVisualSwatch>> = {
  dark: {
    blue: { fg: '#60A5FA', bg: '#1E3A5F' },
    emerald: { fg: '#34D399', bg: '#13382C' },
    amber: { fg: '#FBBF24', bg: '#3B2D14' },
    rose: { fg: '#FB7185', bg: '#3E1C26' },
    violet: { fg: '#A78BFA', bg: '#2B2248' },
    cyan: { fg: '#22D3EE', bg: '#133540' },
    orange: { fg: '#FB923C', bg: '#3D2516' },
    teal: { fg: '#2DD4BF', bg: '#133836' },
    indigo: { fg: '#818CF8', bg: '#22274D' },
    slate: { fg: '#94A3B8', bg: '#1E2736' },
  },
  light: {
    blue: { fg: '#2563EB', bg: '#DBEAFE' },
    emerald: { fg: '#059669', bg: '#D1FAE5' },
    amber: { fg: '#D97706', bg: '#FEF3C7' },
    rose: { fg: '#E11D48', bg: '#FFE4E6' },
    violet: { fg: '#7C3AED', bg: '#EDE9FE' },
    cyan: { fg: '#0891B2', bg: '#CFFAFE' },
    orange: { fg: '#EA580C', bg: '#FFEDD5' },
    teal: { fg: '#0D9488', bg: '#CCFBF1' },
    indigo: { fg: '#4F46E5', bg: '#E0E7FF' },
    slate: { fg: '#475569', bg: '#E2E8F0' },
  },
};

export function getCategorySwatch(
  colorToken: CategoryColorToken,
  resolvedTheme: ResolvedTheme,
): CategoryVisualSwatch {
  return SWATCHES[resolvedTheme][colorToken] ?? SWATCHES[resolvedTheme].blue;
}

export function getBudgetStatusColor(status: BudgetStatus, palette: ThemePalette): string {
  switch (status) {
    case 'exceeded':
      return palette.destructive;
    case 'warning':
      return palette.warning;
    case 'ok':
      return palette.success;
    default:
      return palette.primary;
  }
}

export interface CategoryBadgeProps {
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  size?: 'sm' | 'md';
}

export function CategoryBadge({ icon, colorToken, size = 'md' }: CategoryBadgeProps) {
  const { resolvedTheme } = useTheme();
  const Icon = CATEGORY_ICON_MAP[icon] ?? Tag;
  const swatch = getCategorySwatch(colorToken, resolvedTheme);
  const boxPx = size === 'sm' ? 32 : 38;
  const iconSize = size === 'sm' ? 15 : 18;

  return (
    <View
      style={{
        width: boxPx,
        height: boxPx,
        borderRadius: 10,
        backgroundColor: swatch.bg,
      }}
      className="items-center justify-center"
    >
      <Icon size={iconSize} color={swatch.fg} strokeWidth={2} />
    </View>
  );
}
