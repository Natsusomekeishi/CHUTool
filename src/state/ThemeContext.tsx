import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

import { storage } from '../services/storage';
import { darkColors, lightColors, type Palette } from '../theme';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

export const THEME_OPTIONS: { value: ThemePreference; label: string; hint?: string }[] = [
  { value: 'system', label: '跟随系统', hint: '随手机的深色模式自动切换' },
  { value: 'light', label: '浅色', hint: '始终使用浅色外观' },
  { value: 'dark', label: '深色', hint: '始终使用深色外观' },
];

type ThemeApi = {
  hydrated: boolean;
  /** 用户的选择：跟随系统 / 浅色 / 深色 */
  preference: ThemePreference;
  /** 实际生效的外观 */
  scheme: ColorScheme;
  colors: Palette;
  setPreference: (next: ThemePreference) => Promise<void>;
};

const ThemeContext = createContext<ThemeApi | null>(null);

function normalize(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [hydrated, setHydrated] = useState(false);
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await storage.getTheme();
      if (cancelled) return;
      setPreferenceState(normalize(saved));
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const scheme: ColorScheme =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;

  const setPreference = useCallback(async (next: ThemePreference) => {
    setPreferenceState(next);
    await storage.setTheme(next);
  }, []);

  const api = useMemo<ThemeApi>(
    () => ({
      hydrated,
      preference,
      scheme,
      colors: scheme === 'dark' ? darkColors : lightColors,
      setPreference,
    }),
    [hydrated, preference, scheme, setPreference]
  );

  return <ThemeContext.Provider value={api}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme 必须在 ThemeProvider 内使用');
  }
  return context;
}

/**
 * 把「颜色 → 样式表」的函数缓存起来，主题变化时才重建。
 * 用法：`const styles = useThemedStyles(createStyles);`（createStyles 必须是模块级函数）
 */
export function useThemedStyles<T extends Record<string, unknown>>(
  creator: (colors: Palette) => T
): T {
  const { colors } = useTheme();
  return useMemo(() => creator(colors), [creator, colors]);
}
