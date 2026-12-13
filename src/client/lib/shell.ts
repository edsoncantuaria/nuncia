/** Top bar, theme, language and the skip link, rendered once per page. */
import { lang, LANGS, setLang, t, type Key, type Lang } from '../i18n';
import { api } from './api';
import { $ } from './dom';
import type { Session } from './model';
import { installPopovers } from './overlay';

const stored = (): string | null => {
  try {
    return localStorage.getItem('relvo-theme');
  } catch {
    return null;
  }
};

export function applyTheme() {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = stored() ?? (dark ? 'dark' : 'light');
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('relvo-theme', next);
  } catch {
    /* storage blocked: the theme lasts only for this page */
  }
}

const NAV: Record<'app' | 'site', [string, Key][]> = {
  app: [
    ['/timetable', 'nav.timetable'],
    ['/destinations', 'nav.destinations'],
    ['/connectors', 'nav.connectors'],
    ['/docs', 'nav.docs'],
    ['/account', 'nav.account'],
  ],
  site: [
    ['/#proof', 'nav.proof'],
    ['/#connectors', 'nav.connectors'],
    ['/docs', 'nav.docs'],
    ['/#pricing', 'nav.pricing'],
  ],
};

const NAV_ICONS: Record<string, string> = {
  '/timetable': '<circle cx="8" cy="8" r="6"/><path d="M8 5v3l2 2"/>',
  '/destinations':
    '<path d="M8 14s-4.5-4-4.5-7.5a4.5 4.5 0 0 1 9 0C12.5 10 8 14 8 14Z"/><circle cx="8" cy="6.5" r="1.6"/>',
  '/connectors': '<path d="M6 2v4M10 2v4M4 6h8v2a4 4 0 0 1-8 0V6Z"/><path d="M8 12v2"/>',
  '/docs': '<path d="M4 2h7a1 1 0 0 1 1 1v11H5a1 1 0 0 1-1-1V2Z"/><path d="M4 12a1 1 0 0 1 1-1h7"/>',
  '/account': '<circle cx="8" cy="5.5" r="2.8"/><path d="M2.8 14c.7-2.2 2.7-3.3 5.2-3.3s4.5 1.1 5.2 3.3"/>',
  '/#proof': '<path d="M3 8.5 6.2 11.5 13 4.5"/>',
  '/#connectors': '<path d="M6 2v4M10 2v4M4 6h8v2a4 4 0 0 1-8 0V6Z"/><path d="M8 12v2"/>',
  '/#pricing': '<path d="M2.5 2.5h6l5 5-6 6-5-5v-6Z"/><circle cx="5.5" cy="5.5" r="1.2"/>',
};
const navIcon = (href: string) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICONS[href] ?? ''}</svg>`;

const themeIcon = `<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"/><path d="M18 2v16H2z" fill="currentColor"/></svg>`;

export const brand = (href: string) => `<a class="brand" href="${href}"><img src="/favicon.svg" alt="">Relvo</a>`;

/* Flag-icons 4x3 flags (MIT, see public/img/flags/LICENSE.txt), embedded in the repo. */
const LANG_FLAG: Record<Lang, string> = { en: 'us', pt: 'br', es: 'es' };
const LANG_CODE: Record<Lang, string> = { en: 'EN', pt: 'BR', es: 'ES' };
const LANG_NAME: Record<Lang, string> = { en: 'English', pt: 'Português', es: 'Español' };
const flagImg = (l: Lang) => `<img class="lang-flag" src="/img/flags/${LANG_FLAG[l]}.svg" alt="" aria-hidden="true">`;

export function languagePicker(): string {
  const options = LANGS.map(
    (l) =>
      `<button type="button" role="option" data-lang-option="${l}" aria-selected="${l === lang}">${flagImg(l)}<span>${LANG_NAME[l]}</span>${l === lang ? '<span class="lang-check" aria-hidden="true">✓</span>' : ''}</button>`,
  ).join('');
  return `<span class="lang"><button type="button" class="lang-btn" data-lang-btn aria-haspopup="listbox" aria-expanded="false" aria-label="${t('language')}: ${LANG_CODE[lang]} (${LANG_NAME[lang]})">${flagImg(lang)}<span>${LANG_CODE[lang]}</span><span class="lang-caret" aria-hidden="true"></span></button><span class="lang-menu" role="listbox" aria-label="${t('language')}" hidden>${options}</span></span>`;
}

function markup(kind: 'app' | 'site', demo: boolean): string {
  const here = location.pathname.replace(/\.html$/, '');
  const link = ([href, key]: [string, Key]) =>
    `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${navIcon(href)}<span>${t(key)}</span></a>`;
  const signIn = `<a class="menu-only" href="/signin">${t('nav.signin')}</a>`;
  const end =
    kind === 'app'
      ? demo
        ? `<button class="demo-tag" data-pop="demo" aria-expanded="false">${t('demo.tag')}</button>`
        : ''
      : `<a class="link-btn wide" href="/signin">${t('nav.signin')}</a><a class="link-btn wide" href="/register">${t('nav.register')}</a>`;
  return `${brand(kind === 'app' ? '/timetable' : '/')}
    <button class="menu-toggle icon-btn" aria-expanded="false" aria-controls="nav">${t('menu')}</button>
    <nav id="nav" aria-label="${t('nav.main')}">${NAV[kind].map(link).join('')}${kind === 'site' ? signIn : ''}</nav>
    <div class="end">${end}${languagePicker()}<button class="icon-btn" data-theme-toggle aria-label="${t('theme')}">${themeIcon}</button></div>`;
}

export function bindControls(root: ParentNode) {
  root.querySelector('[data-theme-toggle]')?.addEventListener('click', toggleTheme);
  root.querySelectorAll<HTMLElement>('.lang').forEach((picker) => {
    const button = picker.querySelector<HTMLButtonElement>('[data-lang-btn]');
    const menu = picker.querySelector<HTMLElement>('.lang-menu');
    if (!button || !menu) return;
    const close = () => {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    button.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    });
    picker.querySelectorAll<HTMLButtonElement>('[data-lang-option]').forEach((option) =>
      option.addEventListener('click', () => {
        close();
        setLang(option.dataset.langOption as Lang);
      }),
    );
    document.addEventListener('click', (event) => {
      if (!picker.contains(event.target as Node)) close();
    });
    picker.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        close();
        button.focus();
      }
    });
  });
}

export function mountHeader(kind: 'app' | 'site', demo = false) {
  const header = $('[data-header]');
  header.className = `top top-${kind}`;
  header.innerHTML = markup(kind, demo);
  const menuButton = $('.menu-toggle', header);
  menuButton.addEventListener('click', () =>
    menuButton.setAttribute('aria-expanded', String(header.classList.toggle('open'))),
  );
  bindControls(header);
}

function localiseShell() {
  const skip = document.querySelector('.skip');
  if (skip) skip.textContent = t('skip');
}

/** Pages of the app: loads the session (or goes to sign in) and draws the header. */
export async function appShell(): Promise<Session> {
  applyTheme();
  localiseShell();
  installPopovers();
  const session = await api<Session>('/api/auth/session');
  mountHeader('app', session.demo);
  document.body.classList.add('app-page');
  return session;
}

export function publicShell(popovers: Record<string, () => string> = {}) {
  applyTheme();
  localiseShell();
  installPopovers(popovers);
}
