import { useColorScheme, useWindowDimensions } from 'react-native';

export interface AppTheme {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  border: string;
  borderLight: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  navy: string;
  tabBg: string;
}

export const LIGHT_THEME: AppTheme = {
  isDark: false,
  bg: '#F4F6FA',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2F7',
  surfaceElevated: '#FFFFFF',
  border: '#D7DFEA',
  borderLight: '#E8EDF5',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#0F4C81',
  primarySoft: '#E6F0FA',
  primaryText: '#FFFFFF',
  accent: '#0D9488',
  accentSoft: '#E6FAF7',
  success: '#059669',
  successSoft: '#E6F7F0',
  warning: '#D97706',
  warningSoft: '#FEF3DC',
  danger: '#DC2626',
  dangerSoft: '#FDEAEA',
  navy: '#0B192C',
  tabBg: '#FFFFFF',
};

export const DARK_THEME: AppTheme = {
  isDark: true,
  bg: '#090F1A',
  surface: '#111A2B',
  surfaceAlt: '#18243A',
  surfaceElevated: '#162135',
  border: '#253552',
  borderLight: '#1D2B45',
  text: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#8FA2BE',
  primary: '#3B82F6',
  primarySoft: '#162947',
  primaryText: '#FFFFFF',
  accent: '#14B8A6',
  accentSoft: '#0F2E2D',
  success: '#10B981',
  successSoft: '#0E2D24',
  warning: '#F59E0B',
  warningSoft: '#32240B',
  danger: '#EF4444',
  dangerSoft: '#361619',
  navy: '#050A12',
  tabBg: '#0E1626',
};

export const SUBJECT_COLORS = [
  '#0F4C81', // royal blue
  '#0D9488', // teal
  '#7C3AED', // violet
  '#EA580C', // orange
  '#DB2777', // rose
  '#059669', // emerald
  '#2563EB', // bright blue
  '#B45309', // amber
  '#4F46E5', // indigo
  '#DC2626', // crimson
];

export function useAppTheme(preference: 'light' | 'dark' | 'system'): AppTheme {
  const sys = useColorScheme();
  if (preference === 'dark') return DARK_THEME;
  if (preference === 'light') return LIGHT_THEME;
  return sys === 'dark' ? DARK_THEME : LIGHT_THEME;
}

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isWide = width >= 1024;
  return { width, height, isTablet, isWide };
}
