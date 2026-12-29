export type ThemeId =
  | 'slate'
  | 'midnight'
  | 'forest'
  | 'sunset'
  | 'violet'
  | 'mid-ocean'
  | 'mid-sage'
  | 'mid-dusk'
  | 'mid-sand'
  | 'mid-lavender'
  | 'mid-cloud'
  | 'light-mist'
  | 'light-warm';

export type ThemeTone = 'dark' | 'mid' | 'light';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  mode: 'dark' | 'light';
  tone: ThemeTone;
  swatches: [string, string, string, string]; // [rail, sidebar, main, accent]
}

export const THEME_STORAGE_KEY = 'duman_theme';
export const DEFAULT_THEME_ID: ThemeId = 'slate';

export const THEMES: ThemeDefinition[] = [
  {
    id: 'slate',
    name: 'Duman Gri',
    mode: 'dark',
    tone: 'dark',
    swatches: ['#272C38', '#2D3341', '#343B4A', '#5B73E8'],
  },
  {
    id: 'midnight',
    name: 'Gece Yarısı',
    mode: 'dark',
    tone: 'dark',
    swatches: ['#111520', '#171C2A', '#1E2435', '#6882F6'],
  },
  {
    id: 'forest',
    name: 'Orman',
    mode: 'dark',
    tone: 'dark',
    swatches: ['#16211E', '#1D2B27', '#243530', '#10B981'],
  },
  {
    id: 'sunset',
    name: 'Gün Batımı',
    mode: 'dark',
    tone: 'dark',
    swatches: ['#211C1B', '#2A2322', '#332B29', '#E07F45'],
  },
  {
    id: 'violet',
    name: 'Duman Mor',
    mode: 'dark',
    tone: 'dark',
    swatches: ['#1E1928', '#262033', '#2F2840', '#966DF2'],
  },
  {
    id: 'mid-ocean',
    name: 'Okyanus Sisi',
    mode: 'dark',
    tone: 'mid',
    swatches: ['#2F414D', '#374B58', '#405664', '#38BDF8'],
  },
  {
    id: 'mid-sage',
    name: 'Adaçayı',
    mode: 'dark',
    tone: 'mid',
    swatches: ['#35453E', '#3E5048', '#475B52', '#34D399'],
  },
  {
    id: 'mid-dusk',
    name: 'Gül Kurusu',
    mode: 'dark',
    tone: 'mid',
    swatches: ['#413440', '#4B3C49', '#564554', '#E879A9'],
  },
  {
    id: 'mid-sand',
    name: 'Kumlu Taş',
    mode: 'light',
    tone: 'mid',
    swatches: ['#C8BCAE', '#D3C9BC', '#DFD7CB', '#C26A34'],
  },
  {
    id: 'mid-lavender',
    name: 'Lavanta Gri',
    mode: 'light',
    tone: 'mid',
    swatches: ['#C4BED3', '#D0CBDE', '#DDD9E8', '#6D5BD0'],
  },
  {
    id: 'mid-cloud',
    name: 'Yumuşak Bulut',
    mode: 'light',
    tone: 'mid',
    swatches: ['#BBCBD8', '#C8D6E1', '#D5E1EA', '#3574D4'],
  },
  {
    id: 'light-mist',
    name: 'Gündüz Sisi',
    mode: 'light',
    tone: 'light',
    swatches: ['#DCE3EC', '#E9EEF5', '#F4F7FB', '#4F6BF6'],
  },
  {
    id: 'light-warm',
    name: 'Sıcak Kağıt',
    mode: 'light',
    tone: 'light',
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
