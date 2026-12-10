/** Creating, copying and revoking proof links. */
import { t } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { copy, dialog, toast, toastError } from '../lib/overlay';

function ready(id: string, url: string) {
  const node = dialog({
    title: t('proofDlg.ready'),
    body: `<div class="field"><label for="proof-url">URL</label><input id="proof-url" readonly value="${esc(url)}"></div>
      <div class="inline"><button type="button" class="link-btn" data-copy-url>${t('copy')}</button>
      <a class="link-btn" href="${esc(url)}" target="_blank" rel="noopener">${t('proofDlg.open')}</a>
      <button type="button" class="link-btn" data-revoke>${t('proofDlg.revoke')}</button></div>`,
  });
  $('[data-copy-url]', node).addEventListener('click', () => void copy(url));
  $('[data-revoke]', node).addEventListener('click', async () => {
    try {
      await api(`/api/deliveries/${id}/proofs`, 'DELETE');
      node.close();
      toast(t('proofDlg.revoked'));
    } catch (error) {
      toastError(error);
    }
  });
}

export function shareProof(id: string) {
  const days = [1, 7, 30]
    .map((d) => `<option value="${d}"${d === 7 ? ' selected' : ''}>${t(`proofDlg.day${d as 1 | 7 | 30}`)}</option>`)
    .join('');
  dialog({
    title: t('proofDlg.title'),
    body: `<p>${t('proofDlg.body', { id: `<span class="mono">${esc(id)}</span>` })}</p>
      <div class="field"><label for="ttl">${t('proofDlg.ttl')}</label><select id="ttl">${days}</select></div>`,
    confirm: t('proofDlg.create'),
    submit: async (node) => {
      const ttlDays = Number($<HTMLSelectElement>('#ttl', node).value);
      const proof = await api<{ url: string }>(`/api/deliveries/${id}/proofs`, 'POST', { ttlDays });
      ready(id, proof.url);
    },
  });
}
