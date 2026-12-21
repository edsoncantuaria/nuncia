import { t } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { icon } from '../lib/icons';
import { day } from '../lib/format';
import { check, field, rules } from '../lib/form';
import { copy, dialog, showFieldErrors, toastError } from '../lib/overlay';
import { confirmRemoval } from './confirm';

interface ApiKey {
  id: string;
  name: string;
  tail: string;
  createdAt: number;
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
    const found = keys.filter((k) => k.name.toLowerCase().includes(query.toLowerCase()));
    $('#keys').innerHTML =
      found
        .map(
          (
            k,
          ) => `<li><div><strong>${esc(k.name)}</strong><p class="small muted mono">mk_••••${esc(k.tail)} · ${day(k.createdAt)}</p></div><span></span>
            <button class="icon-btn" data-id="${k.id}" aria-label="${t('acc.revoke')} ${esc(k.name)}">${icon('x', 16)}</button></li>`,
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
    dialog({
      title: t('acc.newKey'),
      body: field({ name: 'name', label: t('acc.keyName'), maxlength: 80 }),
      confirm: t('acc.newKey'),
      submit: async (node) => {
        const name = $<HTMLInputElement>('#f-name', node).value;
        const errors = check({ name }, { name: rules.name });
        showFieldErrors($('form', node), errors);
        if (Object.keys(errors).length) return false;
        const { key } = await api<{ key: string }>('/api/keys', 'POST', { name });
        await done();
        showKey(key);
        return true;
      },
    });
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
