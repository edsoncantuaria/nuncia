/** Top bar, theme, language and the skip link, rendered once per page. */
import { lang, LANGS, setLang, t, type Key, type Lang } from '../i18n';
import { api, ApiError } from './api';
import { $, esc } from './dom';
import type { Session } from './model';
import { icon, type IconName } from './icons';
import { loadError } from './load-error';
import { installPopovers, menu, toastError } from './overlay';

const SIDE_KEY = 'nuncia-side';

export function applyTheme() {
  document.documentElement.dataset.theme = 'light';
  try {
    if (localStorage.getItem(SIDE_KEY) === 'rail') document.documentElement.dataset.side = 'rail';
  } catch {
    /* storage blocked: the sidebar stays open */
  }
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
}

interface Link {
  href: string;
  key: Key;
  icon: IconName;
}
const APP_NAV: { group: Key; links: Link[] }[] = [
  {
    group: 'nav.g.operate',
    links: [
      { href: '/timetable', key: 'nav.timetable', icon: 'activity' },
      { href: '/destinations', key: 'nav.destinations', icon: 'webhook' },
      { href: '/connectors', key: 'nav.connectors', icon: 'plug' },
    ],
  },
  { group: 'nav.g.reference', links: [{ href: '/docs', key: 'nav.docs', icon: 'book-open' }] },
];
const SITE_NAV: Link[] = [
  { href: '/#proof', key: 'nav.proof', icon: 'badge' },
  { href: '/#connectors', key: 'nav.connectors', icon: 'plug' },
  { href: '/docs', key: 'nav.docs', icon: 'book-open' },
  { href: '/#pricing', key: 'nav.pricing', icon: 'card' },
];

export const brand = (href: string) =>
  `<a class="brand" href="${href}"><img src="/favicon.svg" alt=""><span>Nuncia</span></a>`;

/* Flag-icons 4x3 flags (MIT, see public/img/flags/LICENSE.txt), embedded in the repo. */
const LANG_FLAG: Record<Lang, string> = { en: 'us', pt: 'br', es: 'es' };
const LANG_CODE: Record<Lang, string> = { en: 'EN', pt: 'BR', es: 'ES' };
const LANG_NAME: Record<Lang, string> = { en: 'English', pt: 'Português', es: 'Español' };
const flagImg = (l: Lang) => `<img class="lang-flag" src="/img/flags/${LANG_FLAG[l]}.svg" alt="" aria-hidden="true">`;

export function languagePicker(): string {
  const options = LANGS.map(
    (l) =>
      `<button type="button" role="option" data-lang-option="${l}" aria-selected="${l === lang}">${flagImg(l)}<span>${LANG_NAME[l]}</span>${l === lang ? `<span class="lang-check">${icon('check', 14)}</span>` : ''}</button>`,
  ).join('');
  return `<span class="lang"><button type="button" class="lang-btn" data-lang-btn aria-haspopup="listbox" aria-expanded="false" aria-label="${t('language')}: ${LANG_CODE[lang]} (${LANG_NAME[lang]})">${flagImg(lang)}<span>${LANG_CODE[lang]}</span><span class="lang-caret" aria-hidden="true"></span></button><span class="lang-menu" role="listbox" aria-label="${t('language')}" hidden>${options}</span></span>`;
}

const here = () => location.pathname.replace(/\.html$/, '');

/** Workspace and person; opens the menu that holds the account page and sign out. */
function accountButton(session: Session): string {
  // Named by its own content: the rail and the phone bar hide the text visually, not from assistive technology.
  return `<button type="button" class="who" data-account aria-haspopup="menu" aria-expanded="false" data-tip="${t('nav.account')}">${icon('account', 20)}<span class="who-text"><strong>${esc(session.workspace)}</strong> <span>${esc(session.name)} · ${t(`role.${session.role}` as Key)}</span> <span class="sr">${t('nav.accountMenu')}</span></span></button>`;
}

async function signOut() {
  try {
    await api('/api/auth/logout', 'POST', {});
    location.assign('/');
  } catch (error) {
    toastError(error);
  }
}

function bindAccount(header: HTMLElement) {
  const button = header.querySelector<HTMLButtonElement>('[data-account]');
  button?.addEventListener('click', () =>
    menu(button, [
      { label: t('nav.account'), run: () => location.assign('/account') },
      { label: t('acc.signout'), run: () => void signOut() },
    ]),
  );
}

function appMarkup(session: Session | null): string {
  const link = ({ href, key, icon: name }: Link) =>
    `<a href="${href}" data-tip="${t(key)}"${href === here() ? ' aria-current="page"' : ''}>${icon(name, 18)}<span>${t(key)}</span></a>`;
  const nav = APP_NAV.map(({ group, links }) => `<p class="nav-group">${t(group)}</p>${links.map(link).join('')}`).join(
    '',
  );
  const who = session ? accountButton(session) : '';
  const demo = session?.demo
    ? `<button class="demo-tag" data-pop="demo" aria-expanded="false">${icon('info', 14)}<span>${t('demo.tag')}</span></button>`
    : '';
  return `${brand('/timetable')}
    <button class="menu-toggle icon-btn" aria-expanded="false" aria-controls="nav" aria-label="${t('menu')}">${icon('menu', 20)}</button>
    <nav id="nav" aria-label="${t('nav.main')}">${nav}</nav>
    <div class="end">${who}${demo}${languagePicker()}<button class="side-toggle" type="button" data-side-toggle data-tip="${t('nav.collapse')}" aria-label="${t('nav.collapse')}">${icon('panel-close', 18)}<span class="label full-only">${t('nav.collapse')}</span></button></div>`;
}

function siteMarkup(): string {
  const link = ({ href, key, icon: name }: Link) => `<a href="${href}">${icon(name, 16)}<span>${t(key)}</span></a>`;
  return `${brand('/')}
    <button class="menu-toggle icon-btn" aria-expanded="false" aria-controls="nav" aria-label="${t('menu')}">${icon('menu', 20)}</button>
    <nav id="nav" aria-label="${t('nav.main')}">${SITE_NAV.map(link).join('')}<a class="menu-only" href="/signin">${t('nav.signin')}</a></nav>
    <div class="end"><a class="link-btn wide" href="/signin">${t('nav.signin')}</a><a class="btn ghost wide" href="/register">${t('nav.register')}</a>${languagePicker()}</div>`;
}

export function bindControls(root: ParentNode) {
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

function bindSidebar(header: HTMLElement) {
  const toggle = header.querySelector<HTMLButtonElement>('[data-side-toggle]');
  toggle?.addEventListener('click', () => {
    const rail = document.documentElement.dataset.side !== 'rail';
    if (rail) document.documentElement.dataset.side = 'rail';
    else delete document.documentElement.dataset.side;
    const label = t(rail ? 'nav.expand' : 'nav.collapse');
    toggle.setAttribute('aria-label', label);
    toggle.dataset.tip = label;
    toggle.querySelector('.label')!.textContent = label;
    toggle.querySelector('.ic')!.outerHTML = icon(rail ? 'panel-open' : 'panel-close', 18);
    try {
      localStorage.setItem(SIDE_KEY, rail ? 'rail' : 'open');
    } catch {
      /* storage blocked: the choice lasts until the page closes */
    }
  });
  if (document.documentElement.dataset.side === 'rail' && toggle) {
    toggle.querySelector('.ic')!.outerHTML = icon('panel-open', 18);
    toggle.setAttribute('aria-label', t('nav.expand'));
    toggle.dataset.tip = t('nav.expand');
    toggle.querySelector('.label')!.textContent = t('nav.expand');
  }
}

export function mountHeader(kind: 'app' | 'site', session: Session | null = null) {
  const header = $('[data-header]');
  header.className = `top top-${kind}`;
  header.innerHTML = kind === 'app' ? appMarkup(session) : siteMarkup();
  const menuButton = $('.menu-toggle', header);
  menuButton.addEventListener('click', () =>
    menuButton.setAttribute('aria-expanded', String(header.classList.toggle('open'))),
  );
  bindControls(header);
  if (kind === 'app') {
    bindSidebar(header);
    bindAccount(header);
    document.body.classList.add('app-page');
  }
}

function localiseShell() {
  const skip = document.querySelector('.skip');
  if (skip) skip.textContent = t('skip');
}

/** A dropped connection is not a sign out: the page waits for the person to try again. */
async function loadSession(): Promise<Session> {
  for (;;) {
    try {
      return await api<Session>('/api/auth/session');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'signed_out') throw error;
      const main = $('#main');
      main.innerHTML = loadError();
      await new Promise((resolve) => $('#again', main).addEventListener('click', resolve, { once: true }));
      main.replaceChildren();
    }
  }
}

/** Pages of the app: loads the session (or goes to sign in) and draws the header. */
export async function appShell(): Promise<Session> {
  applyTheme();
  localiseShell();
  installPopovers();
  const session = await loadSession();
  mountHeader('app', session);
  return session;
}

export function publicShell(popovers: Record<string, () => string> = {}) {
  applyTheme();
  localiseShell();
  installPopovers(popovers);
}
