import { API_KEY_SCOPES, type ApiKeyScope } from '../../domain/ecosystem';
import { t } from '../i18n';
import { api } from '../lib/api';
import { $, $$, esc } from '../lib/dom';
import { icon } from '../lib/icons';
import { day } from '../lib/format';
import { check, field, rules } from '../lib/form';
import { copy, dialog, showFieldErrors, toastError } from '../lib/overlay';
import { confirmRemoval } from './confirm';

interface ApiKey {
  id: string;
  name: string;
  scope: ApiKeyScope;
  tail: string;
  createdAt: number;
}

const scopeLabel = (scope: ApiKeyScope) => t(scope === 'module' ? 'acc.scope.module' : 'acc.scope.publish');
const scopeHint = (scope: ApiKeyScope) => t(scope === 'module' ? 'acc.scopeHint.module' : 'acc.scopeHint.publish');

function scopePicker(): string {
  const buttons = API_KEY_SCOPES.map(
    (scope) =>
      `<button type="button" class="tpl-opt" data-scope="${scope}" aria-pressed="${scope === 'publish'}">${esc(scopeLabel(scope))}</button>`,
  ).join('');
  return `<div class="field" data-name="scope">
    <span class="legend">${esc(t('acc.keyScope'))}</span>
    <div class="tpl-picker" role="group" aria-label="${esc(t('acc.keyScope'))}">${buttons}</div>
    <p class="small muted" data-scope-hint>${esc(scopeHint('publish'))}</p>
    <span class="err" aria-live="polite"></span>
  </div>`;
}

function wireScopePicker(node: HTMLElement, onSelect: (scope: ApiKeyScope) => void) {
  const buttons = $$<HTMLButtonElement>('[data-scope]', node);
  const hint = $('[data-scope-hint]', node);
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const scope = (btn.dataset.scope === 'module' ? 'module' : 'publish') as ApiKeyScope;
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === btn));
      hint.textContent = scopeHint(scope);
      onSelect(scope);
    });
  }
}

function showKey(key: string) {
  const node = dialog({
    title: t('acc.keyTitle'),
    body: `<p>${t('acc.keyBody')}</p><pre tabindex="0" id="api-key">${esc(key)}</pre><button type="button" class="link-btn" data-copy>${t('copy')}</button>`,
  });
  $('[data-copy]', node).addEventListener('click', () => void copy(key));
}

export async function keysSection(changed: () => Promise<void>) {
  let keys: ApiKey[] = [];
  let query = '';
  const render = () => {
    const q = query.toLowerCase();
    const found = keys.filter((k) => `${k.name} ${k.scope} ${scopeLabel(k.scope)}`.toLowerCase().includes(q));
    $('#keys').innerHTML =
      found
        .map(
          (k) =>
            `<li><div><strong>${esc(k.name)}</strong><p class="small muted mono">mk_••••${esc(k.tail)} · ${esc(scopeLabel(k.scope))} · ${day(k.createdAt)}</p></div><span></span>
            <button class="icon-btn" data-id="${k.id}" aria-label="${t('acc.revoke')} ${esc(k.name)}">${icon('close', 16)}</button></li>`,
        )
        .join('') || `<li><div><p class="muted">${t('acc.noKeys')}</p></div></li>`;
  };
  const load = async () => {
    keys = await api<ApiKey[]>('/api/keys');
    render();
  };
  const done = async () => {
    await load();
    await changed();
  };
  $('#new-key').addEventListener('click', () => {
    let scope: ApiKeyScope = 'publish';
    const node = dialog({
      title: t('acc.newKey'),
      body: `${field({ name: 'name', label: t('acc.keyName'), maxlength: 80 })}${scopePicker()}`,
      confirm: t('acc.newKey'),
      submit: async (dlg) => {
        const name = $<HTMLInputElement>('#f-name', dlg).value;
        const errors = check({ name }, { name: rules.name });
        showFieldErrors($('form', dlg), errors);
        if (Object.keys(errors).length) return false;
        const { key } = await api<{ key: string }>('/api/keys', 'POST', { name, scope });
        await done();
        showKey(key);
        return true;
      },
    });
    wireScopePicker(node, (value) => (scope = value));
  });
  $('#keys').addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-id]');
    const key = keys.find((k) => k.id === button?.dataset.id);
    if (!key) return;
    confirmRemoval(t('acc.revokeTitle'), t('acc.revokeBody', { name: key.name }), t('acc.revoke'), async () => {
      await api(`/api/keys/${key.id}`, 'DELETE');
      await done();
    });
  });
  $('#qk').addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    render();
  });
  await load().catch(toastError);
}
