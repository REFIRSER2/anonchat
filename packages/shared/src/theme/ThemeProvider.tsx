import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { THEME_PRESETS, applyThemeColors, getThemeById } from './themes';
import type { ThemeColors, ThemePreset } from './themes';

const CUSTOM_THEMES_KEY = 'anonchat-custom-themes';

interface ThemeContextType {
  theme: string;
  setTheme: (themeId: string) => void;
  toggleTheme: () => void;
  currentColors: ThemeColors;
  isDark: boolean;
  presets: ThemePreset[];
  customThemes: ThemePreset[];
  addCustomTheme: (theme: ThemePreset) => void;
  updateCustomTheme: (id: string, theme: Partial<ThemePreset>) => void;
  removeCustomTheme: (id: string) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function loadCustomThemes(): ThemePreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored = localStorage.getItem(CUSTOM_THEMES_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function saveCustomThemes(themes: ThemePreset[]): void {
  localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes));
}

function resolveTheme(themeId: string, customThemes: ThemePreset[]): ThemePreset {
  const preset = getThemeById(themeId);
  if (preset) return preset;
  const custom = customThemes.find((t) => t.id === themeId);
  if (custom) return custom;
  return THEME_PRESETS[1]; // fallback to dark
}

interface ThemeProviderProps {
  children: ReactNode;
  defaultTheme?: string;
  storageKey?: string;
}

export function ThemeProvider({
  children,
  defaultTheme = 'dark',
  storageKey = 'anonchat-theme',
}: ThemeProviderProps) {
  const [customThemes, setCustomThemes] = useState<ThemePreset[]>(loadCustomThemes);
  const [theme, setThemeState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(storageKey);
      if (stored) return stored;
    }
    return defaultTheme;
  });

  const resolved = resolveTheme(theme, customThemes);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, theme);
    }
  }, [theme, storageKey]);

  // Apply CSS variables whenever theme changes
  useEffect(() => {
    applyThemeColors(resolved.colors);
    // Update dark/light class for Tailwind
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(resolved.isDark ? 'dark' : 'light');
  }, [resolved]);

  const setTheme = useCallback((newTheme: string) => {
    setThemeState(newTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const current = resolveTheme(prev, customThemes);
      return current.isDark ? 'light' : 'dark';
    });
  }, [customThemes]);

  const addCustomTheme = useCallback((newTheme: ThemePreset) => {
    setCustomThemes((prev) => {
      const updated = [...prev, newTheme];
      saveCustomThemes(updated);
      return updated;
    });
  }, []);

  const updateCustomTheme = useCallback((id: string, changes: Partial<ThemePreset>) => {
    setCustomThemes((prev) => {
      const updated = prev.map((t) => (t.id === id ? { ...t, ...changes } : t));
      saveCustomThemes(updated);
      return updated;
    });
  }, []);

  const removeCustomTheme = useCallback((id: string) => {
    setCustomThemes((prev) => {
      const updated = prev.filter((t) => t.id !== id);
      saveCustomThemes(updated);
      return updated;
    });
    // If currently using the removed theme, switch to dark
    setThemeState((prev) => (prev === id ? 'dark' : prev));
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        currentColors: resolved.colors,
        isDark: resolved.isDark,
        presets: THEME_PRESETS,
        customThemes,
        addCustomTheme,
        updateCustomTheme,
        removeCustomTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
