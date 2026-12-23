export const PREFS_COOKIE = "expim-ui";
export const TOUR_COOKIE = "expim-tour";

export const THEMES = { system: "Как в системе", light: "Светлая", dark: "Тёмная" } as const;
export const ACCENTS = { blue: "Синий", green: "Зелёный", violet: "Фиолетовый", orange: "Оранжевый" } as const;
export const DENSITIES = { comfortable: "Обычная", compact: "Компактная" } as const;
export const BLOCKS = {
  products: "Товары",
  marketplaces: "Площадки",
  matrix: "Товар × площадка",
  expenses: "Структура расходов",
} as const;

export interface Prefs {
  theme: keyof typeof THEMES;
  accent: keyof typeof ACCENTS;
  density: keyof typeof DENSITIES;
  hidden: (keyof typeof BLOCKS)[];
}

export const DEFAULT_PREFS: Prefs = { theme: "light", accent: "blue", density: "comfortable", hidden: [] };

// The cookie is user-controlled, so every value is checked against the allowed ones.
export function parsePrefs(value: string | undefined): Prefs {
  let raw: Partial<Prefs> = {};
  try {
    raw = JSON.parse(value ?? "{}") ?? {};
  } catch {
    // A damaged cookie falls back to the defaults.
  }
  const pick = <T extends object>(options: T, v: unknown, fallback: keyof T) =>
    typeof v === "string" && Object.hasOwn(options, v) ? (v as keyof T) : fallback;
  return {
    theme: pick(THEMES, raw.theme, DEFAULT_PREFS.theme),
    accent: pick(ACCENTS, raw.accent, DEFAULT_PREFS.accent),
    density: pick(DENSITIES, raw.density, DEFAULT_PREFS.density),
    hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((b) => Object.hasOwn(BLOCKS, b)) : [],
  };
}

// Attributes of <html>; globals.css reacts to them.
export const prefsAttributes = (p: Prefs) => ({
  "data-theme": p.theme,
  "data-accent": p.accent,
  "data-density": p.density,
  "data-hide": p.hidden.join(" "),
});

// Browser only.
export function saveCookie(name: string, value: string): void {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}
