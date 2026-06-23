export interface ThemeColors {
  bg: string;
  bgSecondary: string;
  bgTertiary: string;
  bgElevated: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderSecondary: string;
  bubbleMine: string;
  bubbleOther: string;
  accentColor: string;
  accentHoverColor: string;
  categoryActiveColor: string;
  categoryActiveTextColor: string;
  categoryInactiveColor: string;
  categoryInactiveTextColor: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  nameKo: string;
  isDark: boolean;
  colors: ThemeColors;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'light',
    name: 'Light',
    nameKo: '라이트',
    isDark: false,
    colors: {
      bg: '#FFFFFF',
      bgSecondary: '#F5F5F5',
      bgTertiary: '#EEEEEE',
      bgElevated: '#FFFFFF',
      text: '#000000',
      textSecondary: '#666666',
      textTertiary: '#999999',
      border: '#DDDDDD',
      borderSecondary: '#EEEEEE',
      bubbleMine: '#000000',
      bubbleOther: '#F0F0F0',
      accentColor: '#4752c4',
      accentHoverColor: '#3a43a3',
      categoryActiveColor: '#4752c4',
      categoryActiveTextColor: '#ffffff',
      categoryInactiveColor: '#EEEEEE',
      categoryInactiveTextColor: '#666666',
    },
  },
  {
    id: 'dark',
    name: 'Dark',
    nameKo: '다크',
    isDark: true,
    colors: {
      bg: '#1e1f22',
      bgSecondary: '#2b2d31',
      bgTertiary: '#313338',
      bgElevated: '#383a40',
      text: '#f2f3f5',
      textSecondary: '#b5bac1',
      textTertiary: '#6d6f78',
      border: '#3f4147',
      borderSecondary: '#35373c',
      bubbleMine: '#5865f2',
      bubbleOther: '#2b2d31',
      accentColor: '#5865f2',
      accentHoverColor: '#4752c4',
      categoryActiveColor: '#5865f2',
      categoryActiveTextColor: '#ffffff',
      categoryInactiveColor: '#2b2d31',
      categoryInactiveTextColor: '#b5bac1',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    nameKo: '노드',
    isDark: true,
    colors: {
      bg: '#2E3440',
      bgSecondary: '#3B4252',
      bgTertiary: '#434C5E',
      bgElevated: '#4C566A',
      text: '#ECEFF4',
      textSecondary: '#D8DEE9',
      textTertiary: '#81A1C1',
      border: '#4C566A',
      borderSecondary: '#434C5E',
      bubbleMine: '#88C0D0',
      bubbleOther: '#3B4252',
      accentColor: '#88C0D0',
      accentHoverColor: '#6fb3c2',
      categoryActiveColor: '#88C0D0',
      categoryActiveTextColor: '#2E3440',
      categoryInactiveColor: '#3B4252',
      categoryInactiveTextColor: '#D8DEE9',
    },
  },
  {
    id: 'dracula',
    name: 'Dracula',
    nameKo: '드라큘라',
    isDark: true,
    colors: {
      bg: '#282A36',
      bgSecondary: '#343746',
      bgTertiary: '#3E4154',
      bgElevated: '#44475A',
      text: '#F8F8F2',
      textSecondary: '#BFBFBF',
      textTertiary: '#6272A4',
      border: '#44475A',
      borderSecondary: '#3E4154',
      bubbleMine: '#BD93F9',
      bubbleOther: '#343746',
      accentColor: '#BD93F9',
      accentHoverColor: '#a77de8',
      categoryActiveColor: '#BD93F9',
      categoryActiveTextColor: '#282A36',
      categoryInactiveColor: '#343746',
      categoryInactiveTextColor: '#BFBFBF',
    },
  },
  {
    id: 'monokai',
    name: 'Monokai',
    nameKo: '모노카이',
    isDark: true,
    colors: {
      bg: '#272822',
      bgSecondary: '#2F3029',
      bgTertiary: '#3B3C35',
      bgElevated: '#49483E',
      text: '#F8F8F2',
      textSecondary: '#CFCFC2',
      textTertiary: '#75715E',
      border: '#49483E',
      borderSecondary: '#3B3C35',
      bubbleMine: '#A6E22E',
      bubbleOther: '#2F3029',
      accentColor: '#A6E22E',
      accentHoverColor: '#8cc41e',
      categoryActiveColor: '#A6E22E',
      categoryActiveTextColor: '#272822',
      categoryInactiveColor: '#2F3029',
      categoryInactiveTextColor: '#CFCFC2',
    },
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    nameKo: '카푸치노',
    isDark: true,
    colors: {
      bg: '#1E1E2E',
      bgSecondary: '#28283D',
      bgTertiary: '#313244',
      bgElevated: '#3B3B52',
      text: '#CDD6F4',
      textSecondary: '#A6ADC8',
      textTertiary: '#6C7086',
      border: '#45475A',
      borderSecondary: '#313244',
      bubbleMine: '#CBA6F7',
      bubbleOther: '#28283D',
      accentColor: '#CBA6F7',
      accentHoverColor: '#b48de6',
      categoryActiveColor: '#CBA6F7',
      categoryActiveTextColor: '#1E1E2E',
      categoryInactiveColor: '#28283D',
      categoryInactiveTextColor: '#A6ADC8',
    },
  },
  {
    id: 'rosepine',
    name: 'Rosé Pine',
    nameKo: '로제파인',
    isDark: true,
    colors: {
      bg: '#191724',
      bgSecondary: '#1F1D2E',
      bgTertiary: '#26233A',
      bgElevated: '#2A2740',
      text: '#E0DEF4',
      textSecondary: '#908CAA',
      textTertiary: '#6E6A86',
      border: '#2A2740',
      borderSecondary: '#26233A',
      bubbleMine: '#C4A7E7',
      bubbleOther: '#1F1D2E',
      accentColor: '#C4A7E7',
      accentHoverColor: '#ad8dd6',
      categoryActiveColor: '#C4A7E7',
      categoryActiveTextColor: '#191724',
      categoryInactiveColor: '#1F1D2E',
      categoryInactiveTextColor: '#908CAA',
    },
  },
  {
    id: 'ocean',
    name: 'Ocean Blue',
    nameKo: '오션 블루',
    isDark: true,
    colors: {
      bg: '#0D1B2A',
      bgSecondary: '#1B2838',
      bgTertiary: '#243447',
      bgElevated: '#2C3E50',
      text: '#E8F1F8',
      textSecondary: '#8EAEC0',
      textTertiary: '#5B7A8E',
      border: '#2C3E50',
      borderSecondary: '#243447',
      bubbleMine: '#48C9B0',
      bubbleOther: '#1B2838',
      accentColor: '#48C9B0',
      accentHoverColor: '#3ab09a',
      categoryActiveColor: '#48C9B0',
      categoryActiveTextColor: '#0D1B2A',
      categoryInactiveColor: '#1B2838',
      categoryInactiveTextColor: '#8EAEC0',
    },
  },
  {
    id: 'solarized-light',
    name: 'Solarized',
    nameKo: '솔라라이즈드',
    isDark: false,
    colors: {
      bg: '#FDF6E3',
      bgSecondary: '#EEE8D5',
      bgTertiary: '#E8E2CE',
      bgElevated: '#FDF6E3',
      text: '#073642',
      textSecondary: '#586E75',
      textTertiary: '#93A1A1',
      border: '#D3CDB8',
      borderSecondary: '#EEE8D5',
      bubbleMine: '#268BD2',
      bubbleOther: '#EEE8D5',
      accentColor: '#268BD2',
      accentHoverColor: '#1e73b0',
      categoryActiveColor: '#268BD2',
      categoryActiveTextColor: '#FDF6E3',
      categoryInactiveColor: '#EEE8D5',
      categoryInactiveTextColor: '#586E75',
    },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    nameKo: '사쿠라',
    isDark: false,
    colors: {
      bg: '#FFF5F5',
      bgSecondary: '#FDE8E8',
      bgTertiary: '#F9D5D5',
      bgElevated: '#FFF5F5',
      text: '#4A2040',
      textSecondary: '#8B5E83',
      textTertiary: '#C09ABC',
      border: '#F0C0C0',
      borderSecondary: '#FDE8E8',
      bubbleMine: '#E8829D',
      bubbleOther: '#FDE8E8',
      accentColor: '#E8829D',
      accentHoverColor: '#d06a87',
      categoryActiveColor: '#E8829D',
      categoryActiveTextColor: '#FFF5F5',
      categoryInactiveColor: '#FDE8E8',
      categoryInactiveTextColor: '#8B5E83',
    },
  },
];

export const CSS_VAR_MAP: Record<keyof ThemeColors, string> = {
  bg: '--color-bg',
  bgSecondary: '--color-bg-secondary',
  bgTertiary: '--color-bg-tertiary',
  bgElevated: '--color-bg-elevated',
  text: '--color-text',
  textSecondary: '--color-text-secondary',
  textTertiary: '--color-text-tertiary',
  border: '--color-border',
  borderSecondary: '--color-border-secondary',
  bubbleMine: '--color-bubble-mine',
  bubbleOther: '--color-bubble-other',
  accentColor: '--color-accent',
  accentHoverColor: '--color-accent-hover',
  categoryActiveColor: '--color-category-active',
  categoryActiveTextColor: '--color-category-active-text',
  categoryInactiveColor: '--color-category-inactive',
  categoryInactiveTextColor: '--color-category-inactive-text',
};

/** Default accent/category colors used as fallback for themes created before these properties existed */
const ACCENT_DEFAULTS: Partial<ThemeColors> = {
  accentColor: '#5865f2',
  accentHoverColor: '#4752c4',
  categoryActiveColor: '#5865f2',
  categoryActiveTextColor: '#ffffff',
  categoryInactiveColor: '#2b2d31',
  categoryInactiveTextColor: '#b5bac1',
};

export function applyThemeColors(colors: ThemeColors): void {
  const root = document.documentElement;
  for (const [key, cssVar] of Object.entries(CSS_VAR_MAP)) {
    const value = colors[key as keyof ThemeColors]
      ?? ACCENT_DEFAULTS[key as keyof ThemeColors]
      ?? '';
    root.style.setProperty(cssVar, value);
  }
}

export function getThemeById(id: string): ThemePreset | undefined {
  return THEME_PRESETS.find((t) => t.id === id);
}
