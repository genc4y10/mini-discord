export type ThemeId =
  | 'slate'
  | 'midnight'
  | 'forest'
  | 'sunset'
  | 'violet'
  | 'light-mist'
  | 'light-warm';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  mode: 'dark' | 'light';
  swatches: [string, string, string, string]; // [rail, sidebar, main, accent]
}

export const THEME_STORAGE_KEY = 'duman_theme';
export const DEFAULT_THEME_ID: ThemeId = 'slate';

export const THEMES: ThemeDefinition[] = [
  {
    id: 'slate',
    name: 'Duman Gri',
    mode: 'dark',
    swatches: ['#272C38', '#2D3341', '#343B4A', '#5B73E8'],
  },
  {
    id: 'midnight',
    name: 'Gece Yarısı',
    mode: 'dark',
    swatches: ['#111520', '#171C2A', '#1E2435', '#6882F6'],
  },
  {
    id: 'forest',
    name: 'Orman',
    mode: 'dark',
    swatches: ['#16211E', '#1D2B27', '#243530', '#10B981'],
  },
  {
    id: 'sunset',
    name: 'Gün Batımı',
    mode: 'dark',
    swatches: ['#211C1B', '#2A2322', '#332B29', '#E07F45'],
  },
  {
    id: 'violet',
    name: 'Duman Mor',
    mode: 'dark',
    swatches: ['#1E1928', '#262033', '#2F2840', '#966DF2'],
  },
  {
    id: 'light-mist',
    name: 'Gündüz Sisi',
    mode: 'light',
    swatches: ['#DCE3EC', '#E9EEF5', '#F4F7FB', '#4F6BF6'],
  },
  {
    id: 'light-warm',
    name: 'Sıcak Kağıt',
    mode: 'light',
    swatches: ['#E4DDD1', '#EFE9DF', '#F8F4EC', '#CF6E34'],
  },
];

export function isValidThemeId(value: string | null | undefined): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function getStoredThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME_ID;
}

export function getThemeById(id: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function applyTheme(id: ThemeId): void {
  const theme = getThemeById(id);
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-theme-mode', theme.mode);
  root.style.colorScheme = theme.mode;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme.id);
  } catch {
    // Ignore storage errors
  }
}
