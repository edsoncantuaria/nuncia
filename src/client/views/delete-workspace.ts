import { t } from '../i18n';
import { api } from '../lib/api';
import { $ } from '../lib/dom';
import { field } from '../lib/form';
import { dialog } from '../lib/overlay';

export function deleteWorkspace() {
  dialog({
    title: t('acc.deleteTitle'),
    danger: true,
    body: `<p>${t('acc.deleteBody')}</p>${field({ name: 'confirm', label: t('acc.deleteWord') })}
      ${field({ name: 'password', label: t('acc.deletePassword'), type: 'password', autocomplete: 'current-password' })}`,
    confirm: t('acc.deleteConfirm'),
    submit: async (node) => {
      const confirm = $<HTMLInputElement>('#f-confirm', node).value;
      const password = $<HTMLInputElement>('#f-password', node).value;
      await api('/api/account', 'DELETE', { confirm, password });
      location.assign('/');
      return false;
    },
  });
}
