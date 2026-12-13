/** The two sending actions of the timetable: a test event and the confirmed bulk redelivery. */
import { t, tError } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { clock } from '../lib/format';
import type { Destination, Message } from '../lib/model';
import { dialog, toast } from '../lib/overlay';

export function sendTest(
  destinations: Destination[],
  done: (id: string, code: number) => Promise<void>,
  stuck: Set<string> = new Set(),
  preselect = '',
) {
  const open = destinations.filter((d) => !d.paused);
  if (!open.length) return toast(destinations.length ? tError('destination_paused') : t('tt.noDest'));
  const ordered = [...open].sort((a, b) => Number(stuck.has(b.id)) - Number(stuck.has(a.id)));
  const options = ordered
    .map((d) => {
      const group = stuck.has(d.id) ? t('tt.stuckGroup') : t('tt.okGroup');
      const selected = d.id === preselect ? ' selected' : '';
      return `<option value="${d.id}"${selected}>${esc(group)} — ${esc(d.name)}</option>`;
    })
    .join('');
  dialog({
    title: t('tt.sendTitle'),
    body: `<div class="field"><label for="d">${t('tt.col.destination')}</label><select id="d">${options}</select></div><p class="small muted">${t('tt.sendNote')}</p>`,
    confirm: t('tt.sendConfirm'),
    submit: async (node) => {
      const destinationId = $<HTMLSelectElement>('#d', node).value;
      const sent = await api<{ id: string; code: number }>('/api/deliveries/test', 'POST', { destinationId });
      await done(sent.id, sent.code);
    },
  });
}

/** The person sees how many and which, and the server receives exactly those ids. */
export function redeliverAll(messages: Message[], done: () => Promise<void>) {
  const n = messages.length;
  const list = messages.slice(0, 200);
  dialog({
    title: t('tt.bulk.title', { n: list.length }),
    body: `<p>${t('tt.bulk.body')}</p><ul class="bulk-list small">${list.map((m) => `<li class="mono">${clock(m.createdAt)} · ${esc(m.type)}</li>`).join('')}</ul>`,
    confirm: t('tt.bulk.confirm', { n: list.length }),
    submit: async () => {
      const result = await api<{ queued: number }>('/api/deliveries/redeliver', 'POST', { ids: list.map((m) => m.id) });
      await done();
      toast(t('tt.bulk.done', { n: Math.min(n, result.queued) }));
    },
  });
}
