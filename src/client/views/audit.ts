import { t, type Key } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { clock, day } from '../lib/format';
import { toastError } from '../lib/overlay';

interface Entry {
  at: number;
  actor: string;
  action: string;
  subject: string;
}

/** Returns a function that reloads the log after something changed. */
export async function auditSection(): Promise<() => Promise<void>> {
  let entries: Entry[] = [];
  let query = '';
  const text = (e: Entry) => t(`audit.${e.action}` as Key, { subject: e.subject });
  const render = () => {
    const found = entries.filter((e) => `${e.actor} ${text(e)}`.toLowerCase().includes(query.toLowerCase()));
    const rows = found.map(
      (e) =>
        `<li><span class="mono muted">${clock(e.at)}<br>${day(e.at)}</span><span><strong>${esc(e.actor)}</strong> ${esc(text(e))}</span></li>`,
    );
    $('#audit').innerHTML =
      rows.join('') || `<li><span></span><span>${t(entries.length ? 'acc.nobody' : 'acc.nothing')}</span></li>`;
  };
  const load = async () => {
    try {
      entries = await api<Entry[]>('/api/audit');
      render();
    } catch (error) {
      toastError(error);
    }
  };
  $('#qa').addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    render();
  });
  await load();
  return load;
}
