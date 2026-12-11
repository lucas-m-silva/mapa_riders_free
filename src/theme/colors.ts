export type ThemeMode = 'dark' | 'light';

export interface AppColors {
  mode: ThemeMode;
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  border: string;
  accent: string;
  accentSoft: string;
  success: string;
  warning: string;
  purple: string;
  blue: string;
  danger: string;
  tabBar: string;
  inputBg: string;
}

export const DARK_COLORS: AppColors = {
  mode: 'dark',
  bg: '#0B1120',
  card: '#162033',
  cardAlt: '#1E293B',
  text: '#F8FAFC',
  textMuted: '#CBD5E1',
  textSubtle: '#94A3B8',
  border: '#2A374E',
  accent: '#3B82F6',
  accentSoft: 'rgba(59, 130, 246, 0.16)',
  success: '#0EA5E9',
  warning: '#F59E0B',
  purple: '#A855F7',
  blue: '#60A5FA',
  danger: '#DC2626',
  tabBar: '#0B1120',
  inputBg: '#0F172A',
};

export const LIGHT_COLORS: AppColors = {
  mode: 'light',
  bg: '#F1F5F9',
  card: '#FFFFFF',
  cardAlt: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#334155',
  textSubtle: '#64748B',
  border: '#CBD5E1',
  accent: '#2563EB',
  accentSoft: 'rgba(37, 99, 235, 0.12)',
  success: '#0284C7',
  warning: '#D97706',
  purple: '#9333EA',
  blue: '#3B82F6',
  danger: '#DC2626',
  tabBar: '#FFFFFF',
  inputBg: '#F8FAFC',
};
