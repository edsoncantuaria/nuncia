/**
 * The paper of the timetable: lanes, rails, hour lines and labels. `u` is the time axis and `v`
 * crosses the lanes; on narrow screens time runs downwards.
 */
import { t } from '../i18n';
import { clock } from '../lib/format';
import { standing, type Destination, type Message } from '../lib/model';
import { hourStep, position, type Lane, type Window } from './layout';
import { node, text } from './svg';

export interface Geometry {
  vertical: boolean;
  compact: boolean;
  width: number;
  height: number;
  head: number;
  bar: number;
  /** Lane starts and sizes across the `v` axis. */
  starts: number[];
  sizes: number[];
  pad: number;
  /** Distance between the sub-tracks of each lane. */
  gaps: number[];
  window: Window;
}

export const point = (g: Geometry, u: number, v: number): [number, number] =>
  g.vertical ? [g.head + v, g.bar + u] : [g.head + u, g.bar + v];

const TRAVEL = 44;
const TOUCH = 48;

export interface Space {
  width: number;
  room: number;
  compact: boolean;
}

function measure(lanes: Lane[], vertical: boolean, across: number, pad: number) {
  const solo = vertical && lanes.length === 1;
  if (!vertical) {
    const gaps = lanes.map(() => 14);
    return { gaps, sizes: lanes.map((l) => pad * 2 + (l.tracks - 1) * 14 + TRAVEL) };
  }
  const size = across / Math.max(1, lanes.length);
  // Sub-tracks keep a full touch target apart when there is a single lane on the screen.
  const wanted = solo ? TOUCH : 12;
  const gaps = lanes.map((l) => (l.tracks > 1 ? Math.min(wanted, (size - pad * 2 - TRAVEL) / (l.tracks - 1)) : 0));
  return { gaps, sizes: lanes.map(() => size) };
}

export function geometry(lanes: Lane[], range: { start: number; end: number }, space: Space): Geometry {
  const vertical = space.width < 640;
  const head = vertical ? 52 : space.compact ? 48 : 224;
  const bar = vertical ? 64 : 32;
  const pad = vertical && lanes.length === 1 ? 26 : 16;
  const length = vertical
    ? Math.max(space.compact ? 300 : 380, Math.min(560, space.room))
    : space.width - head - (space.compact ? 8 : 32);
  const { gaps, sizes } = measure(lanes, vertical, space.width - head, pad);
  const starts = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const across = sizes.reduce((a, b) => a + b, 0);
  const height = vertical ? bar + length + 16 : bar + across + 8;
  const window = { ...range, length };
  return { vertical, compact: space.compact, width: space.width, height, head, bar, starts, sizes, pad, gaps, window };
}

function line(svg: Element, g: Geometry, cls: string, a: [number, number], b: [number, number]) {
  const [x1, y1] = point(g, ...a);
  const [x2, y2] = point(g, ...b);
  node('line', { class: cls, x1, y1, x2, y2 }, svg);
}

const shorten = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);

function laneLabels(svg: Element, g: Geometry, i: number, destination: Destination, messages: Message[]) {
  const from = g.starts[i] ?? 0;
  const size = g.sizes[i] ?? 0;
  const status = standing(messages.filter((m) => m.destinationId === destination.id));
  if (g.vertical) {
    const label =
      g.sizes.length === 1
        ? `${shorten(destination.name, 26)} · ${status.text}`
        : shorten(destination.name, Math.max(4, Math.floor(size / 9)));
    text(svg, 'lane-name', g.head + from + size / 2, 22, label, 'middle');
    text(svg, 'rail-name', g.head + from + g.pad, 44, t('chart.out'), 'middle');
    text(svg, 'rail-name', g.head + from + size - g.pad, 44, t('chart.in'), 'middle');
    return;
  }
  if (!g.compact) {
    const name = text(svg, 'lane-name', 24, g.bar + from + 33, shorten(destination.name, 20));
    node('title', {}, name).textContent = destination.name;
    text(svg, `rail-name ${status.cls}`, 24, g.bar + from + 52, status.text);
  }
  const x = g.head - 12;
  text(svg, 'rail-name', x, g.bar + from + g.pad + 4, t('chart.out'), 'end');
  text(svg, 'rail-name', x, g.bar + from + size - g.pad + 4, t('chart.in'), 'end');
}

function lanesBackground(svg: Element, g: Geometry, destinations: Destination[], messages: Message[]) {
  destinations.forEach((destination, i) => {
    const from = g.starts[i] ?? 0;
    const size = g.sizes[i] ?? 0;
    const length = g.window.length;
    if (i % 2 === 0) {
      const [x, y] = point(g, 0, from);
      const box = g.vertical ? { x, y, width: size, height: length } : { x: 0, y, width: g.width, height: size };
      node('rect', { class: 'lane-band', ...box }, svg);
    }
    line(svg, g, 'rail', [0, from + g.pad], [length, from + g.pad]);
    line(svg, g, 'rail', [0, from + size - g.pad], [length, from + size - g.pad]);
    laneLabels(svg, g, i, destination, messages);
  });
}

function hours(svg: Element, g: Geometry, now: number) {
  const { start, end, length } = g.window;
  const across = g.sizes.reduce((a, b) => a + b, 0);
  const step = hourStep(end - start, g.compact);
  const nowU = position(g.window, now);
  const nowShown = now >= start && now <= end;
  for (let at = Math.ceil(start / step) * step; at <= end; at += step) {
    const u = position(g.window, at);
    line(svg, g, 'hour', [u, 0], [u, across]);
    const [x, y] = point(g, u, 0);
    if (g.vertical) text(svg, 'hour-name', 4, y + 4, clock(at));
    else if (u < length - 20 && !(nowShown && nowU - u > -24 && nowU - u < 64))
      text(svg, 'hour-name', x + 4, 20, clock(at));
  }
  if (!nowShown) return;
  line(svg, g, 'now', [nowU, 0], [nowU, across]);
  const [x, y] = point(g, nowU, 0);
  if (g.vertical) text(svg, 'now-name', 4, y - 6, t('chart.now'));
  else text(svg, 'now-name', x, 20, t('chart.now'), 'middle');
}

export function drawFrame(svg: Element, g: Geometry, destinations: Destination[], messages: Message[], now: number) {
  lanesBackground(svg, g, destinations, messages);
  hours(svg, g, now);
}
