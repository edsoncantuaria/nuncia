import { en } from './en';
import { es } from './es';
import { pt } from './pt';

export type Key = keyof typeof en;
export type Catalog = Record<Key, string>;
export const LANGS = ['en', 'pt', 'es'] as const;
export type Lang = (typeof LANGS)[number];

export const CATALOGS: Record<Lang, Catalog> = { en, pt, es };
const STORE = 'nuncia-lang';

const isLang = (value: string): value is Lang => (LANGS as readonly string[]).includes(value);

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORE) ?? '';
    if (isLang(saved)) return saved;
  } catch {
    /* storage blocked: fall back to the browser preference */
  }
  const preferred = (globalThis.navigator?.language ?? 'en').slice(0, 2);
  return isLang(preferred) ? preferred : 'en';
}

export const lang: Lang = detect();

export function setLang(next: Lang): void {
  localStorage.setItem(STORE, next);
  location.reload();
}

export function t(key: Key, values: Record<string, string | number> = {}): string {
  return CATALOGS[lang][key].replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

/** Translates a server error code; unknown codes get the generic message. */
export function tError(code: string): string {
  const key = `err.${code}`;
  return t(key in en ? (key as Key) : 'err.unexpected');
}
