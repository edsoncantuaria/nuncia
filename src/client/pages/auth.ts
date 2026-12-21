/** Sign in, registration and recovery. Each field is a station; the line advances as fields become valid. */
import { lang, t, type Key } from '../i18n';
import { api, ApiError } from '../lib/api';
import { $, $$, esc } from '../lib/dom';
import { check, rules, values, type Rules } from '../lib/form';
import { showFieldErrors, toastError } from '../lib/overlay';
import { applyTheme, bindControls, brand, languagePicker, publicShell } from '../lib/shell';
import { drawTrack } from '../views/track';

type Kind = 'login' | 'register' | 'recover' | 'reset';

const FIELDS = {
  name: { label: 'auth.name', type: 'text', auto: 'name', rule: rules.name },
  email: { label: 'auth.email', type: 'email', auto: 'email', rule: rules.email },
  password: { label: 'auth.password', type: 'password', auto: 'current-password', rule: rules.required },
  newpass: {
    label: 'auth.newPassword',
    type: 'password',
    auto: 'new-password',
    rule: rules.newPassword,
    hint: 'auth.passwordHint',
  },
} as const;

type FieldName = keyof typeof FIELDS;

const PAGES: Record<
  Kind,
  { fields: FieldName[]; alt: [string, Key]; send: (data: Record<string, string>) => Promise<void> }
> = {
  login: {
    fields: ['email', 'password'],
    alt: ['/register', 'nav.register'],
    send: async (d) => {
      await api('/api/auth/login', 'POST', { email: d.email, password: d.password });
      location.assign('/timetable');
    },
  },
  register: {
    fields: ['name', 'email', 'newpass'],
    alt: ['/signin', 'nav.signin'],
    send: async (d) => {
      await api('/api/auth/register', 'POST', { name: d.name, email: d.email, password: d.newpass });
      location.assign('/timetable');
    },
  },
  recover: {
    fields: ['email'],
    alt: ['/signin', 'nav.signin'],
    send: async (d) => {
      await api('/api/auth/recover', 'POST', { email: d.email, lang });
      panel(
        t('auth.sent'),
        `<p>${t('auth.sentBody', { email: `<strong>${esc(d.email)}</strong>` })}</p><a class="link-btn" href="/recover">${t('auth.other')}</a>`,
      );
    },
  },
  reset: {
    fields: ['newpass'],
    alt: ['/signin', 'nav.signin'],
    send: async (d) => {
      await api('/api/auth/reset', 'POST', { token: location.hash.slice(1), password: d.newpass });
      history.replaceState(null, '', '/recover');
      panel(t('auth.changed'), `<p>${t('auth.changedBody')}</p><a class="btn" href="/signin">${t('nav.signin')}</a>`);
    },
  },
};

const path = location.pathname.replace(/\.html$/, '');
const kind: Kind =
  path === '/register' ? 'register' : path === '/signin' ? 'login' : location.hash.length > 1 ? 'reset' : 'recover';
const page = PAGES[kind];
const main = $('#main');

function panel(title: string, html: string) {
  main.innerHTML = `<h1 tabindex="-1">${title}</h1><div class="notice">${html}</div>`;
  $('h1', main).focus();
}

function station(name: FieldName, index: number): string {
  const f = FIELDS[name];
  const toggle =
    f.type === 'password'
      ? `<button type="button" class="icon-btn" aria-pressed="false" data-show="${name}">${t('auth.show')}</button>`
      : '';
  const hint = 'hint' in f ? `<span class="hint">${t(f.hint)}</span>` : '';
  return `<li class="station"><div class="field" data-name="${name}"><label for="${name}"><span class="no">${index + 1}</span>${t(f.label)}</label>
    <div class="pw"><input id="${name}" name="${name}" type="${f.type}" autocomplete="${f.auto}">${toggle}</div>${hint}<span class="err" aria-live="polite"></span></div></li>`;
}

function render() {
  document.title = `${t(`auth.${kind}.title`)} · Nuncia`;
  $('[data-alt]').innerHTML =
    `<div class="end">${languagePicker()}<a class="link-btn" href="${page.alt[0]}">${t(page.alt[1])}</a></div>`;
  $('[data-brand]').innerHTML = brand('/');
  bindControls(document.body);
  const extra = kind === 'login' ? `<a class="link-btn" href="/recover">${t('auth.forgot')}</a>` : '';
  main.innerHTML = `<h1>${t(`auth.${kind}.title`)}</h1>
    <form novalidate class="line n${page.fields.length}"><svg class="track" aria-hidden="true"></svg>
      <ol class="stations">${page.fields.map(station).join('')}<li class="station arrival"><button class="btn">${t(`auth.${kind}.button`)}</button></li></ol>
    </form><div class="below">${extra}</div>`;
}

const ruleSet: Rules = Object.fromEntries(page.fields.map((name) => [name, FIELDS[name].rule]));

applyTheme();
publicShell();
render();

const form = $<HTMLFormElement>('form', main);
const redraw = () =>
  requestAnimationFrame(() => {
    if (!form.isConnected) return;
    const done = page.fields.map(
      (name) => !FIELDS[name].rule((form.elements.namedItem(name) as HTMLInputElement).value),
    );
    drawTrack(form, done);
  });

async function submit() {
  const data = values(form);
  const errors = check(data, ruleSet);
  showFieldErrors(form, errors);
  if (Object.keys(errors).length) {
    redraw();
    return;
  }
  const button = $<HTMLButtonElement>('.arrival .btn', form);
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  try {
    await page.send(data);
  } catch (error) {
    const fields = error instanceof ApiError ? error.fields : {};
    // Server codes name the API field; the registration form calls its password `newpass`.
    if (fields.password && page.fields.includes('newpass')) fields.newpass = fields.password;
    if (Object.keys(fields).length) showFieldErrors(form, fields);
    else toastError(error);
    button.disabled = false;
    button.removeAttribute('aria-busy');
    redraw();
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  void submit();
});
form.addEventListener('input', redraw);
for (const button of $$('[data-show]', form)) {
  button.addEventListener('click', () => {
    const input = form.elements.namedItem(button.dataset.show ?? '') as HTMLInputElement;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? t('auth.hide') : t('auth.show');
    button.setAttribute('aria-pressed', String(show));
  });
}
addEventListener('resize', redraw);
await document.fonts.ready;
redraw();
