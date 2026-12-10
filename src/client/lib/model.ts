/** Shapes returned by the API and the rules the screens share about them. */
import { t } from '../i18n';
import { clock } from './format';

export type Status = 'pending' | 'retrying' | 'delivered' | 'failed' | 'cancelled';

export interface Attempt {
  at: number;
  code: number;
  ms: number;
}

export interface Message {
  id: string;
  destinationId: string;
  type: string;
  status: Status;
  createdAt: number;
  nextAt: number | null;
  attempts: Attempt[];
}

export interface Destination {
  id: string;
  name: string;
  url: string;
  types: string[];
  secretTail: string;
  rotatingUntil: number | null;
  paused: boolean;
}

export interface Session {
  name: string;
  email: string;
  role: 'owner' | 'operator' | 'viewer';
  workspace: string;
  demo: boolean;
}

export const isOpen = (m: Message): boolean => m.status !== 'delivered' && m.status !== 'cancelled';

export function statusClass(status: Status): string {
  if (status === 'pending') return 'retrying';
  return status === 'cancelled' ? 'paused' : status;
}

export function statusLabel(m: Pick<Message, 'status' | 'nextAt'>): string {
  if (m.status === 'retrying') return t('status.retrying', { time: m.nextAt ? clock(m.nextAt) : '—' });
  return t(`status.${m.status}`);
}

export const badge = (m: Pick<Message, 'status' | 'nextAt'>): string =>
  `<span class="st ${statusClass(m.status)}">${statusLabel(m)}</span>`;

export function standing(messages: Message[]) {
  const failed = messages.filter((m) => m.status === 'failed').length;
  const retrying = messages.filter((m) => m.status === 'retrying' || m.status === 'pending').length;
  const parts = [
    failed ? t('chart.failedN', { n: failed }) : '',
    retrying ? t('chart.retryingN', { n: retrying }) : '',
  ].filter(Boolean);
  const cls = failed ? 'failed' : retrying ? 'retrying' : '';
  return { failed, retrying, open: failed + retrying, cls, text: parts.join(' · ') || t('chart.settled') };
}
