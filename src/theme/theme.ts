import { useColorScheme, useWindowDimensions } from 'react-native';
import { ThemeId } from '../types/models';

export interface AppTheme {
  id: Exclude<ThemeId, 'system'>;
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
  navy: string; // Hero / dark chrome surface (adapts per theme!)
  heroAccent: string; // Crisp highlight accent inside hero/mentor/toast
  heroSoftText: string; // Light tinted text on heroBg
  heroBorder: string; // Subtle border around hero/mentor cards
  tabBg: string;
}

export const LIGHT_THEME: AppTheme = {
  id: 'light',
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
  heroAccent: '#38BDF8',
  heroSoftText: '#7DD3FC',
  heroBorder: 'rgba(125, 211, 252, 0.24)',
  tabBg: '#FFFFFF',
};

export const DARK_THEME: AppTheme = {
  id: 'dark',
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
  navy: '#0D1728',
  heroAccent: '#38BDF8',
  heroSoftText: '#7DD3FC',
  heroBorder: 'rgba(56, 189, 248, 0.28)',
  tabBg: '#0E1626',
};

// ✈️ Skyscanner Light-Blue Theme — airy cool ice blue, deep airline navy, bright azure!
export const SKYSCANNER_THEME: AppTheme = {
  id: 'skyscanner',
  isDark: false,
  bg: '#ECF4FC',
  surface: '#FFFFFF',
  surfaceAlt: '#E0EEFA',
  surfaceElevated: '#FFFFFF',
  border: '#BDD7F0',
  borderLight: '#D8E9F8',
  text: '#05203C',
  textSecondary: '#1E3F60',
  textMuted: '#537391',
  primary: '#0770E3',
  primarySoft: '#DBECFF',
  primaryText: '#FFFFFF',
  accent: '#00A698',
  accentSoft: '#DDF6F3',
  success: '#00875A',
  successSoft: '#E3FCEF',
  warning: '#C96A00',
  warningSoft: '#FFF0DC',
  danger: '#D1435B',
  dangerSoft: '#FDE8EC',
  navy: '#05203C',
  heroAccent: '#00B8FF',
  heroSoftText: '#8CE0FF',
  heroBorder: 'rgba(0, 184, 255, 0.30)',
  tabBg: '#FFFFFF',
};

// 🎬 Netflix Cinema Theme — true obsidian black, elevated charcoal, iconic crimson red!
export const NETFLIX_THEME: AppTheme = {
  id: 'netflix',
  isDark: true,
  bg: '#09090B',
  surface: '#141418',
  surfaceAlt: '#1F1F25',
  surfaceElevated: '#1B1B20',
  border: '#2E2E36',
  borderLight: '#23232A',
  text: '#FFFFFF',
  textSecondary: '#D4D4D8',
  textMuted: '#9999A1',
  primary: '#E50914',
  primarySoft: '#351014',
  primaryText: '#FFFFFF',
  accent: '#FF4D58',
  accentSoft: '#311417',
  success: '#22C55E',
  successSoft: '#10291A',
  warning: '#F59E0B',
  warningSoft: '#30220A',
  danger: '#F43F5E',
  dangerSoft: '#38121B',
  navy: '#170607',
  heroAccent: '#E50914',
  heroSoftText: '#FF8A90',
  heroBorder: 'rgba(229, 9, 20, 0.38)',
  tabBg: '#0E0E11',
};

// 🚄 Vande Bharat Sleeper (Dark) — refined warm matte saffron + sleek charcoal-black!
export const VANDE_BHARAT_THEME: AppTheme = {
  id: 'vande_bharat',
  isDark: true,
  bg: '#101318',
  surface: '#191E25',
  surfaceAlt: '#242A33',
  surfaceElevated: '#1F252E',
  border: '#343C47',
  borderLight: '#282F39',
  text: '#F7F4F0',
  textSecondary: '#D5DAE2',
  textMuted: '#98A1B0',
  primary: '#F28C38', // Softer warm saffron-orange (easy on eyes!)
  primarySoft: '#332214',
  primaryText: '#FFFFFF',
  accent: '#F7AE6A',
  accentSoft: '#2E2318',
  success: '#10B981',
  successSoft: '#0E2D24',
  warning: '#FBBF24',
  warningSoft: '#342608',
  danger: '#F43F5E',
  dangerSoft: '#36141C',
  navy: '#1B1510',
  heroAccent: '#F59E56',
  heroSoftText: '#FFD1A6',
  heroBorder: 'rgba(245, 158, 86, 0.36)',
  tabBg: '#13171D',
};

// 🚄 Vande Bharat Daylight (Light Inverted Livery!) — warm ivory + white cards + charcoal text + soft saffron!
export const VANDE_BHARAT_LIGHT_THEME: AppTheme = {
  id: 'vande_bharat_light',
  isDark: false,
  bg: '#FBF5EE', // Soft warm cream-white (zero harsh glare!)
  surface: '#FFFFFF',
  surfaceAlt: '#F4E8DC', // Delicate saffron-sand tint
  surfaceElevated: '#FFFFFF',
  border: '#E4CEB9',
  borderLight: '#EFE0D0',
  text: '#181B20', // Crisp sleek train-charcoal text
  textSecondary: '#393E47',
  textMuted: '#6D6862',
  primary: '#E07222', // Balanced warm saffron primary
  primarySoft: '#FCEADF',
  primaryText: '#FFFFFF',
  accent: '#1F242C', // Charcoal secondary accent (inverted!)
  accentSoft: '#EAECEE',
  success: '#059669',
  successSoft: '#E6F7F0',
  warning: '#C86A08',
  warningSoft: '#FFF1DE',
  danger: '#D13B4B',
  dangerSoft: '#FDECEF',
  navy: '#1C2026', // Sleek dark-graphite hero card contrasting warm light canvas!
  heroAccent: '#FFA55C',
  heroSoftText: '#FFD5B0',
  heroBorder: 'rgba(255, 165, 92, 0.38)',
  tabBg: '#FFFFFF',
};

// 🌲 Emerald Studio Theme — deep graphite-green + Spotify-style vibrant emerald!
export const EMERALD_THEME: AppTheme = {
  id: 'emerald',
  isDark: true,
  bg: '#08100C',
  surface: '#101B15',
  surfaceAlt: '#17271E',
  surfaceElevated: '#14221B',
  border: '#243B2E',
  borderLight: '#1B2E24',
  text: '#F0FDF4',
  textSecondary: '#C8E6D4',
  textMuted: '#86A995',
  primary: '#1DB954',
  primarySoft: '#0E2F1B',
  primaryText: '#FFFFFF',
  accent: '#2DD4BF',
  accentSoft: '#0E2D2A',
  success: '#22C55E',
  successSoft: '#102C1A',
  warning: '#F59E0B',
  warningSoft: '#32240A',
  danger: '#F43F5E',
  dangerSoft: '#35141C',
  navy: '#0B1F14',
  heroAccent: '#22D366',
  heroSoftText: '#86EFAC',
  heroBorder: 'rgba(34, 211, 102, 0.32)',
  tabBg: '#0B140F',
};

// 👑 Royal Twilight Theme — deep velvet indigo + electric Linear-style violet!
export const ROYAL_THEME: AppTheme = {
  id: 'royal',
  isDark: true,
  bg: '#0C0A17',
  surface: '#151226',
  surfaceAlt: '#1F1B36',
  surfaceElevated: '#1B1730',
  border: '#312A52',
  borderLight: '#241F3E',
  text: '#F5F3FF',
  textSecondary: '#D4CEF0',
  textMuted: '#9990C2',
  primary: '#8B5CF6',
  primarySoft: '#251B47',
  primaryText: '#FFFFFF',
  accent: '#EC4899',
  accentSoft: '#33152A',
  success: '#10B981',
  successSoft: '#0E2C22',
  warning: '#F59E0B',
  warningSoft: '#30220A',
  danger: '#FB7185',
  dangerSoft: '#35151E',
  navy: '#171130',
  heroAccent: '#A78BFA',
  heroSoftText: '#DDD6FE',
  heroBorder: 'rgba(167, 139, 250, 0.34)',
  tabBg: '#100D1F',
};

export interface ThemeOptionMeta {
  id: ThemeId;
  label: string;
  tagline: string;
  swatches: [string, string, string]; // [bg, surface, primary]
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  { id: 'system', label: 'Auto', tagline: 'Follows iOS', swatches: ['#F4F6FA', '#111A2B', '#0F4C81'] },
  { id: 'light', label: 'Light', tagline: 'Crisp classic', swatches: ['#F4F6FA', '#FFFFFF', '#0F4C81'] },
  { id: 'dark', label: 'Midnight', tagline: 'Slate & sky', swatches: ['#090F1A', '#111A2B', '#3B82F6'] },
  { id: 'skyscanner', label: 'Sky Blue', tagline: 'Skyscanner airy', swatches: ['#ECF4FC', '#FFFFFF', '#0770E3'] },
  { id: 'vande_bharat', label: 'Vande Bharat', tagline: 'Charcoal × Soft Saffron', swatches: ['#101318', '#191E25', '#F28C38'] },
  { id: 'vande_bharat_light', label: 'VB Daylight', tagline: 'Ivory × Saffron × Dark', swatches: ['#FBF5EE', '#1C2026', '#E07222'] },
  { id: 'netflix', label: 'Cinema', tagline: 'Netflix red/dark', swatches: ['#09090B', '#141418', '#E50914'] },
  { id: 'emerald', label: 'Emerald', tagline: 'Obsidian green', swatches: ['#08100C', '#101B15', '#1DB954'] },
  { id: 'royal', label: 'Twilight', tagline: 'Velvet violet', swatches: ['#0C0A17', '#151226', '#8B5CF6'] },
];

export const SUBJECT_COLORS = [
  '#0F4C81',
  '#0D9488',
  '#FF6B00',
  '#E50914',
  '#7C3AED',
  '#059669',
  '#0770E3',
  '#DB2777',
  '#B45309',
  '#4F46E5',
];

export function useAppTheme(preference: ThemeId): AppTheme {
  const sys = useColorScheme();
  switch (preference) {
    case 'light':
      return LIGHT_THEME;
    case 'dark':
      return DARK_THEME;
    case 'skyscanner':
      return SKYSCANNER_THEME;
    case 'netflix':
      return NETFLIX_THEME;
    case 'vande_bharat':
      return VANDE_BHARAT_THEME;
    case 'vande_bharat_light':
      return VANDE_BHARAT_LIGHT_THEME;
    case 'emerald':
      return EMERALD_THEME;
    case 'royal':
      return ROYAL_THEME;
    case 'system':
    default:
      return sys === 'dark' ? DARK_THEME : LIGHT_THEME;
  }
}

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isWide = width >= 1024;
  return { width, height, isTablet, isWide };
}
