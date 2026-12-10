/** What the timetable shows: the loaded data and the choices of the person looking at it. */
import type { Destination, Message } from '../lib/model';
import { isOpen, standing } from '../lib/model';

export interface Data {
  now: number;
  destinations: Destination[];
  messages: Message[];
}

export interface View {
  /** Window length in seconds. */
  span: number;
  query: string;
  filter: 'all' | 'delivered' | 'retrying' | 'failed';
  sort: 'open' | 'new';
  /** '' = every destination, 'attention' = only those with unfinished deliveries. */
  lane: string;
  selected: string | null;
  attempt: number | null;
}

export const initialView = (): View => ({
  span: 21600,
  query: '',
  filter: 'all',
  sort: 'open',
  lane: '',
  selected: null,
  attempt: null,
});

const MOBILE_LANES = 4;

export const weight = (data: Data, destination: Destination): number =>
  standing(data.messages.filter((m) => m.destinationId === destination.id)).open;

export const inScope = (data: Data, view: View, destination: Destination): boolean =>
  !view.lane || (view.lane === 'attention' ? weight(data, destination) > 0 : destination.id === view.lane);

/** On a narrow screen only four lanes fit, so those with something pending come first. */
export function lanesFor(data: Data, view: View, narrow: boolean): Destination[] {
  const found = data.destinations.filter((d) => inScope(data, view, d));
  if (!narrow || found.length <= MOBILE_LANES) return found;
  return [...found].sort((a, b) => weight(data, b) - weight(data, a)).slice(0, MOBILE_LANES);
}

export function busiest(data: Data): string {
  const top = [...data.destinations].sort((a, b) => weight(data, b) - weight(data, a))[0];
  return top && weight(data, top) ? top.id : '';
}

export function scopedMessages(data: Data, view: View): Message[] {
  const shown = new Set(data.destinations.filter((d) => inScope(data, view, d)).map((d) => d.id));
  return data.messages.filter((m) => shown.has(m.destinationId));
}

const matchesFilter = (m: Message, filter: View['filter']): boolean => {
  if (filter === 'all') return true;
  if (filter === 'retrying') return m.status === 'retrying' || m.status === 'pending';
  return m.status === filter;
};

export const countFor = (messages: Message[], filter: View['filter']): number =>
  messages.filter((m) => matchesFilter(m, filter)).length;

const urgency = (m: Message): number =>
  m.status === 'retrying' || m.status === 'pending' ? 0 : m.status === 'failed' ? 1 : 2;

export function listed(data: Data, view: View): Message[] {
  const names = new Map(data.destinations.map((d) => [d.id, d.name]));
  const query = view.query.toLowerCase();
  return scopedMessages(data, view)
    .filter((m) => matchesFilter(m, view.filter))
    .filter((m) => `${m.type} ${m.id} ${names.get(m.destinationId) ?? ''}`.toLowerCase().includes(query))
    .sort((a, b) => (view.sort === 'open' ? urgency(a) - urgency(b) : 0) || b.createdAt - a.createdAt);
}

export const unfinished = (data: Data, view: View): Message[] => {
  const paused = new Set(data.destinations.filter((d) => d.paused).map((d) => d.id));
  return scopedMessages(data, view).filter((m) => isOpen(m) && !paused.has(m.destinationId));
};
