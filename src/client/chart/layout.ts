/**
 * Geometry of the timetable along the time axis, with no DOM. Each destination is a lane; messages
 * that wait for a retry at the same time get their own sub-track so no dashed line hides another.
 */
import type { Message } from '../lib/model';

export const LEAN = 11;
const GROUP_WIDTH = LEAN * 2.6;
/** Anchored charts (the proof) merge only marks that would sit on top of each other. */
const ANCHORED_GROUP = 4;
const SPREAD = LEAN * 2.4;

export interface Mark {
  /** Position of the departure along the time axis. */
  u: number;
  /** Index of the attempts (0 based) drawn by this mark. */
  indexes: number[];
  ok: boolean;
  failures: number;
}

export interface Trip {
  message: Message;
  track: number;
  marks: Mark[];
  /** Departure of the scheduled retry, when there is one. */
  planned: number | null;
}

export interface Lane {
  id: string;
  tracks: number;
  trips: Trip[];
}

export interface Window {
  start: number;
  end: number;
  length: number;
}

export interface Options {
  selected?: string | null;
  /** Keep every departure exactly on its timestamp (used by the proof of delivery). */
  anchored?: boolean;
}

export const position = ({ start, end, length }: Window, at: number): number => ((at - start) / (end - start)) * length;

const succeeded = (code: number) => code >= 200 && code < 300;

function marksOf(message: Message, window: Window, options: Options): Mark[] {
  const expanded = !options.anchored && message.id === options.selected;
  const width = options.anchored ? ANCHORED_GROUP : GROUP_WIDTH;
  const marks: Mark[] = [];
  message.attempts.forEach((attempt, index) => {
    let u = position(window, attempt.at);
    const last = marks.at(-1);
    // The selected message opens its groups so every attempt can be told apart.
    if (expanded) u = last ? Math.max(u, last.u + SPREAD) : u;
    else if (last && u - last.u < width) {
      last.indexes.push(index);
      last.ok = succeeded(attempt.code);
      if (!last.ok) last.failures += 1;
      return;
    }
    const ok = succeeded(attempt.code);
    marks.push({ u, indexes: [index], ok, failures: ok ? 0 : 1 });
  });
  return marks;
}

const waits = (m: Message) => m.nextAt !== null || m.attempts.length > 1;

function plannedOf(message: Message, marks: Mark[], window: Window): number | null {
  if (message.nextAt === null) return null;
  const u = position(window, message.nextAt);
  const last = marks.at(-1);
  return last ? Math.max(u, last.u + SPREAD) : u;
}

/** Greedy interval colouring: a waiting message takes the first track that is free again. */
function assignTracks(trips: Trip[]): number {
  const busyUntil: number[] = [];
  const waiting = trips.filter((trip) => waits(trip.message) && (trip.marks.length > 1 || trip.planned !== null));
  waiting.sort((a, b) => a.message.createdAt - b.message.createdAt);
  for (const trip of waiting) {
    const from = trip.marks[0]?.u ?? trip.planned ?? 0;
    const to = (trip.planned ?? trip.marks.at(-1)?.u ?? from) + LEAN * 2;
    const free = busyUntil.findIndex((until) => until < from);
    trip.track = free === -1 ? busyUntil.length : free;
    busyUntil[trip.track] = to;
  }
  return Math.max(1, busyUntil.length);
}

function visible(trip: Trip, window: Window): boolean {
  const first = trip.marks[0]?.u ?? trip.planned;
  if (first === null || first === undefined) return false;
  const last = trip.planned ?? trip.marks.at(-1)?.u ?? first;
  return first <= window.length && last + LEAN >= 0;
}

export function layout(laneIds: string[], messages: Message[], window: Window, options: Options = {}): Lane[] {
  return laneIds.map((id) => {
    const trips = messages
      .filter((m) => m.destinationId === id && m.status !== 'cancelled')
      .map((message) => {
        const marks = marksOf(message, window, options);
        return { message, track: 0, marks, planned: plannedOf(message, marks, window) };
      })
      .filter((trip) => visible(trip, window));
    return { id, tracks: assignTracks(trips), trips };
  });
}

const MINUTE = 60_000;

/** Spacing of the hour lines for a window length. */
export function hourStep(span: number, compact: boolean): number {
  if (span <= 15 * MINUTE) return (compact ? 2 : 3) * MINUTE;
  if (span <= 60 * MINUTE) return 10 * MINUTE;
  return (span <= 360 * MINUTE ? 60 : 240) * MINUTE;
}

/** The window starts on an hour line and keeps a quarter of it for what is still scheduled. */
export function windowRange(now: number, span: number): { start: number; end: number } {
  const step = hourStep(span, false);
  const start = Math.floor((now - span * 0.75) / step) * step;
  return { start, end: start + span };
}
