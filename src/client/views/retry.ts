/** Stop or move the scheduled retry of one delivery. Both ask first and say what happens. */
import { t } from '../i18n';
import { api } from '../lib/api';
import { $ } from '../lib/dom';
import { clock } from '../lib/format';
import { dialog, toast } from '../lib/overlay';

const WHEN = [5, 60, 360, 1440] as const;

export function cancelRetry(id: string, done: () => Promise<void>) {
  dialog({
    title: t('in.cancelTitle'),
    body: `<p>${t('in.cancelBody')}</p>`,
    confirm: t('in.cancelConfirm'),
    danger: true,
    submit: async () => {
      await api(`/api/deliveries/${id}/cancel`, 'POST', {});
      await done();
      toast(t('in.cancelled'));
    },
  });
}

export function rescheduleRetry(id: string, done: () => Promise<void>) {
  const options = WHEN.map((m) => `<option value="${m}">${t(`in.when.${m}`)}</option>`).join('');
  dialog({
    title: t('in.rescheduleTitle'),
    body: `<div class="field"><label for="when">${t('in.rescheduleWhen')}</label><select id="when">${options}</select></div>`,
    confirm: t('in.rescheduleConfirm'),
    submit: async (node) => {
      const minutes = Number($<HTMLSelectElement>('#when', node).value);
      const { nextAt } = await api<{ nextAt: number }>(`/api/deliveries/${id}/reschedule`, 'POST', { minutes });
      await done();
      toast(t('in.rescheduled', { time: clock(nextAt, true) }));
    },
  });
}
