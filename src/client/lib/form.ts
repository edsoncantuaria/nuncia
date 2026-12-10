import { esc } from './dom';

export interface FieldOptions {
  name: string;
  label: string;
  type?: string;
  value?: string;
  autocomplete?: string;
  maxlength?: number;
  prefix?: string;
}

export function field({
  name,
  label,
  type = 'text',
  value = '',
  autocomplete = 'off',
  maxlength = 200,
  prefix = 'f',
}: FieldOptions): string {
  const id = `${prefix}-${name}`;
  return `<div class="field" data-name="${name}"><label for="${id}">${esc(label)}</label>
    <input id="${id}" name="${name}" type="${type}" value="${esc(value)}" autocomplete="${autocomplete}" maxlength="${maxlength}">
    <span class="err" aria-live="polite"></span></div>`;
}

export const values = (form: HTMLFormElement): Record<string, string> =>
  Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));

export type Rules = Record<string, (value: string) => string | null>;

/** Client-side convenience checks; the server validates again. */
export const rules = {
  name: (v: string) => (v.trim().length < 2 ? 'name_short' : null),
  email: (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'email_invalid'),
  required: (v: string) => (v ? null : 'required'),
  newPassword: (v: string) => (v.length >= 12 ? null : 'password_short'),
};

export function check(data: Record<string, string>, checks: Rules): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [name, rule] of Object.entries(checks)) {
    const code = rule(data[name] ?? '');
    if (code) errors[name] = code;
  }
  return errors;
}
