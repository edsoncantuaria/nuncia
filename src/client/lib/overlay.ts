/** Popover, menu, modal and toast shared by every screen. */
import { t, tError, type Key } from '../i18n';
import { ApiError } from './api';
import { $, esc } from './dom';
import { installSelects } from './select';

let floating: { node: HTMLElement; button: HTMLElement } | null = null;

function closeFloating(focusBack = false) {
  if (!floating) return;
  floating.node.remove();
  floating.button.setAttribute('aria-expanded', 'false');
  if (focusBack) floating.button.focus();
  floating = null;
}

function openFloating(button: HTMLElement, node: HTMLElement) {
  const same = floating?.button === button;
  closeFloating();
  if (same) return;
  // Stays inside the landmark or dialog of its button.
  const host = button.closest<HTMLElement>('dialog, [data-header]') ?? document.body;
  host.append(node);
  const r = button.getBoundingClientRect();
  const base = host === document.body ? { left: -scrollX, top: -scrollY } : host.getBoundingClientRect();
  const left = Math.max(16, Math.min(r.left, innerWidth - node.offsetWidth - 16));
  const below = r.bottom + 6 + node.offsetHeight < innerHeight;
  node.style.left = `${left - base.left}px`;
  node.style.top = `${(below ? r.bottom + 6 : r.top - node.offsetHeight - 6) - base.top}px`;
  button.setAttribute('aria-expanded', 'true');
  floating = { node, button };
}

export interface MenuItem {
  label: string;
  danger?: boolean;
  active?: boolean;
  heading?: boolean;
  run: () => void;
}

export function menu(button: HTMLElement, items: MenuItem[]) {
  const node = document.createElement('div');
  node.className = 'menu';
  node.setAttribute('role', 'menu');
  for (const item of items) {
    if (item.heading) {
      const head = document.createElement('div');
      head.className = 'menu-head';
      head.setAttribute('role', 'presentation');
      head.textContent = item.label;
      node.append(head);
      continue;
    }
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.setAttribute('role', 'menuitem');
    entry.textContent = item.label;
    if (item.danger) entry.classList.add('danger');
    if (item.active) entry.classList.add('active');
    entry.addEventListener('click', () => {
      closeFloating(true);
      item.run();
    });
    node.append(entry);
  }
  node.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const entries = [...node.querySelectorAll('button')];
    const at = entries.indexOf(document.activeElement as HTMLButtonElement);
    entries[(at + step + entries.length) % entries.length]?.focus();
  });
  openFloating(button, node);
  node.querySelector('button')?.focus();
}

/** `data-pop="scale"` opens the explanation stored under `pop.scale`. */
export function installPopovers(extra: Record<string, () => string> = {}) {
  installSelects();
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    const trigger = target.closest<HTMLElement>('[data-pop]');
    if (trigger) {
      const name = trigger.dataset.pop ?? '';
      const node = document.createElement('div');
      node.className = 'pop';
      node.setAttribute('role', 'note');
      node.innerHTML = extra[name]?.() ?? esc(t(`pop.${name}` as Key));
      openFloating(trigger, node);
      return;
    }
    if (floating && !floating.node.contains(target) && !floating.button.contains(target)) closeFloating();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeFloating(true);
  });
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export function toast(message: string, action?: ToastAction) {
  document.querySelector('.toast')?.remove();
  const node = document.createElement('div');
  node.className = 'toast';
  node.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  node.append(text);
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-act';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      node.remove();
      action.run();
    });
    node.append(btn);
  }
  document.body.append(node);
  setTimeout(() => node.remove(), action ? 6500 : 4000);
}

export const toastError = (error: unknown) => toast(tError(error instanceof ApiError ? error.code : 'unexpected'));

export interface DialogOptions {
  title: string;
  /** Trusted markup: interpolated user values must already be escaped. */
  body: string;
  confirm?: string;
  danger?: boolean;
  /** Return false to keep the dialog open. Server errors are written next to their fields. */
  submit?: (dialog: HTMLDialogElement) => Promise<boolean | void>;
}

/** Writes a message under each named field and focuses the first one. */
export function showFieldErrors(form: HTMLFormElement, errors: Record<string, string>) {
  let first: HTMLElement | null = null;
  for (const field of form.querySelectorAll<HTMLElement>('.field[data-name]')) {
    const name = field.dataset.name ?? '';
    const code = errors[name];
    const slot = field.querySelector('.err');
    if (slot) slot.textContent = code ? tError(code) : '';
    const input = field.querySelector<HTMLElement>('input, select, textarea');
    input?.setAttribute('aria-invalid', code ? 'true' : 'false');
    if (code) first ??= input;
  }
  first?.focus();
}

async function run(dialogElement: HTMLDialogElement, form: HTMLFormElement, submit: DialogOptions['submit']) {
  const button = form.querySelector<HTMLButtonElement>('.actions .btn');
  button?.setAttribute('aria-busy', 'true');
  try {
    if ((await submit?.(dialogElement)) !== false) dialogElement.close();
  } catch (error) {
    if (error instanceof ApiError && Object.keys(error.fields).length) showFieldErrors(form, error.fields);
    else toastError(error);
  } finally {
    button?.removeAttribute('aria-busy');
  }
}

export function dialog(options: DialogOptions): HTMLDialogElement {
  const { title, body, confirm, danger, submit } = options;
  const node = document.createElement('dialog');
  if (danger) {
    node.className = 'danger-dialog';
    node.setAttribute('role', 'alertdialog');
  }
  node.setAttribute('aria-labelledby', 'dlg-title');
  const action = confirm ? `<button class="btn${danger ? ' danger' : ''}">${esc(confirm)}</button>` : '';
  node.innerHTML = `<h2 id="dlg-title">${esc(title)}</h2><form novalidate>${body}<div class="actions">
    <button type="button" class="link-btn" data-cancel>${t(confirm ? 'cancel' : 'close')}</button>${action}</div></form>`;
  document.body.append(node);
  const opener = document.activeElement as HTMLElement | null;
  node.addEventListener('close', () => {
    node.remove();
    opener?.focus();
  });
  $('[data-cancel]', node).addEventListener('click', () => node.close());
  const form = $<HTMLFormElement>('form', node);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void run(node, form, submit);
  });
  node.showModal();
  if (danger) $('[data-cancel]', node).focus();
  return node;
}

export async function copy(value: string, done = t('copied')) {
  try {
    await navigator.clipboard.writeText(value);
    toast(done);
  } catch {
    toast(t('copy.blocked'));
  }
}
