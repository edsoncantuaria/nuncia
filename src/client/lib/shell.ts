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

const themeIcon = `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"/><path d="M18 2v16H2z" fill="currentColor"/></svg>`;

export const brand = (href: string) => `<a class="brand" href="${href}"><img src="/favicon.svg" alt="">Relvo</a>`;

export function languagePicker(): string {
  const label: Record<Lang, string> = { en: 'EN', pt: 'PT', es: 'ES' };
  const options = LANGS.map((l) => `<option value="${l}"${l === lang ? ' selected' : ''}>${label[l]}</option>`).join(
    '',
  );
  return `<label class="lang"><span class="sr">${t('language')}</span><select data-lang>${options}</select></label>`;
}

function markup(kind: 'app' | 'site', demo: boolean): string {
  const here = location.pathname.replace(/\.html$/, '');
  const link = ([href, key]: [string, Key]) =>
    `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${t(key)}</a>`;
  const signIn = `<a class="menu-only" href="/signin">${t('nav.signin')}</a>`;
  const end =
    kind === 'app'
      ? demo
        ? `<button class="demo-tag" data-pop="demo" aria-expanded="false">${t('demo.tag')}</button>`
        : ''
      : `<a class="link-btn wide" href="/signin">${t('nav.signin')}</a><a class="btn wide" href="/register">${t('nav.register')}</a>`;
  return `${brand(kind === 'app' ? '/timetable' : '/')}
    <button class="menu-toggle icon-btn" aria-expanded="false" aria-controls="nav">${t('menu')}</button>
    <nav id="nav" aria-label="${t('nav.main')}">${NAV[kind].map(link).join('')}${kind === 'site' ? signIn : ''}</nav>
    <div class="end">${end}${languagePicker()}<button class="icon-btn" data-theme-toggle aria-label="${t('theme')}">${themeIcon}</button></div>`;
}

export function bindControls(root: ParentNode) {
  root.querySelector('[data-theme-toggle]')?.addEventListener('click', toggleTheme);
  root.querySelector<HTMLSelectElement>('[data-lang]')?.addEventListener('change', (event) => {
    const value = (event.target as HTMLSelectElement).value as Lang;
    setLang(value);
  });
}

export function mountHeader(kind: 'app' | 'site', demo = false) {
  const header = $('[data-header]');
  header.className = 'top';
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
