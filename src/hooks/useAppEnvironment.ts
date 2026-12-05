import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import type {
  FontFamilyOption,
  FontSizeOption,
  ThemeMode,
} from '../types/lax';

interface UseAppEnvironmentOptions {
  theme?: ThemeMode;
  fontSize?: FontSizeOption;
  fontFamily?: FontFamilyOption;
  vaultLocked: boolean;
  onToggleCommandPalette: () => void;
  onOpenQuickCapture: () => void;
  onOpenDailyNote: () => void;
  onToggleShortcuts: () => void;
  onEscapeTopModal: () => void;
}

/**
 * Coordinates HTML theme/typography tokens, native Android StatusBar styling,
 * and global keyboard shortcuts for the Lax workspace.
 */
export function useAppEnvironment({
  theme = 'dark',
  fontSize = 'md',
  fontFamily = 'sans',
  vaultLocked,
  onToggleCommandPalette,
  onOpenQuickCapture,
  onOpenDailyNote,
  onToggleShortcuts,
  onEscapeTopModal,
}: UseAppEnvironmentOptions) {
  useEffect(() => {
    const applyEnvironment = () => {
      const resolvedTheme =
        theme === 'system'
          ? window.matchMedia?.('(prefers-color-scheme: light)').matches
            ? 'light'
            : 'dark'
          : theme;

      document.documentElement.dataset.theme = resolvedTheme;
      document.documentElement.dataset.fontSize = fontSize;
      document.documentElement.dataset.fontFamily = fontFamily;

      if (Capacitor.isNativePlatform()) {
        StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);
        StatusBar.setStyle({
          style: resolvedTheme === 'light' ? Style.Light : Style.Dark,
        }).catch(() => undefined);
        StatusBar.setBackgroundColor({
          color: resolvedTheme === 'light' ? '#f4f4f6' : '#000000',
        }).catch(() => undefined);
      }
    };

    applyEnvironment();

    if (theme !== 'system' || !window.matchMedia) {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = () => applyEnvironment();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener?.(handleChange);
    return () => mediaQuery.removeListener?.(handleChange);
  }, [theme, fontSize, fontFamily]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (vaultLocked) return;
      const mod = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        onOpenQuickCapture();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        onOpenDailyNote();
        return;
      }
      if (!inInput && e.key === '?') {
        e.preventDefault();
        onToggleShortcuts();
        return;
      }
      if (e.key === 'Escape') {
        onEscapeTopModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    vaultLocked,
    onToggleCommandPalette,
    onOpenQuickCapture,
    onOpenDailyNote,
    onToggleShortcuts,
    onEscapeTopModal,
  ]);
}
