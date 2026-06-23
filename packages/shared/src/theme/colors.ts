export interface ThemeColors {
  background: {
    primary: string;
    secondary: string;
    tertiary: string;
    elevated: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    inverse: string;
  };
  border: {
    primary: string;
    secondary: string;
    focus: string;
  };
  bubble: {
    mine: string;
    mineText: string;
    other: string;
    otherText: string;
  };
  accent: string;
  error: string;
  success: string;
  warning: string;
}

export const darkColors: ThemeColors = {
  background: {
    primary: '#000000',
    secondary: '#111111',
    tertiary: '#1A1A1A',
    elevated: '#222222',
  },
  text: {
    primary: '#FFFFFF',
    secondary: '#999999',
    tertiary: '#666666',
    inverse: '#000000',
  },
  border: {
    primary: '#333333',
    secondary: '#222222',
    focus: '#FFFFFF',
  },
  bubble: {
    mine: '#FFFFFF',
    mineText: '#000000',
    other: '#1A1A1A',
    otherText: '#FFFFFF',
  },
  accent: '#FFFFFF',
  error: '#FF4444',
  success: '#44FF44',
  warning: '#FFAA00',
};

export const lightColors: ThemeColors = {
  background: {
    primary: '#FFFFFF',
    secondary: '#F5F5F5',
    tertiary: '#EEEEEE',
    elevated: '#FFFFFF',
  },
  text: {
    primary: '#000000',
    secondary: '#666666',
    tertiary: '#999999',
    inverse: '#FFFFFF',
  },
  border: {
    primary: '#DDDDDD',
    secondary: '#EEEEEE',
    focus: '#000000',
  },
  bubble: {
    mine: '#000000',
    mineText: '#FFFFFF',
    other: '#F0F0F0',
    otherText: '#000000',
  },
  accent: '#000000',
  error: '#CC0000',
  success: '#008800',
  warning: '#CC8800',
};

export const colors = {
  dark: darkColors,
  light: lightColors,
} as const;
