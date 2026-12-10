/** One message on the grid: it goes down, and when refused comes back, waits and leaves again. */
import { t } from '../i18n';
import { clock, codeText } from '../lib/format';
import { statusLabel, statusClass, type Destination, type Message } from '../lib/model';
import { point, type Geometry } from './frame';
import { LEAN, type Mark, type Trip } from './layout';
import { node, text } from './svg';

export interface TripStyle {
  selected: string | null;
  activeAttempt: number | null;
  onPick?: (id: string) => void;
}

interface Pen {
  g: Geometry;
  group: SVGGElement;
  tags: SVGGElement;
  hits: [[number, number], [number, number]][];
  top: number;
  hold: number;
  bottom: number;
}

function segment(pen: Pen, cls: string, a: [number, number], b: [number, number]) {
  const { length } = pen.g.window;
  if ((a[0] < 0 && b[0] < 0) || (a[0] > length && b[0] > length)) return;
  const clamp = (u: number) => Math.max(0, Math.min(length, u));
  const from: [number, number] = [clamp(a[0]), a[1]];
  const to: [number, number] = [clamp(b[0]), b[1]];
  const [x1, y1] = point(pen.g, ...from);
  const [x2, y2] = point(pen.g, ...to);
  node('line', { class: cls, x1, y1, x2, y2 }, pen.group);
  pen.hits.push([from, to]);
}

const inside = (pen: Pen, u: number) => u >= 0 && u <= pen.g.window.length;

function cross(parent: Element, x: number, y: number, size: number, cls: string) {
  const d = `M${x - size} ${y - size}l${size * 2} ${size * 2}M${x + size} ${y - size}l${-size * 2} ${size * 2}`;
  node('path', { class: cls, d }, parent);
}

/** Small marks keep earlier failures visible when a group ends delivered. */
function failureTicks(pen: Pen, mark: Mark) {
  for (let k = 1; k <= Math.min(mark.failures, 3); k += 1) {
    const u = mark.u + LEAN - k * 9;
    if (!inside(pen, u)) continue;
    const [x, y] = point(pen.g, u, pen.bottom);
    cross(pen.group, x, y, 3, 'cross tick');
  }
  segment(pen, 'wait', [mark.u - Math.min(mark.failures, 3) * 9, pen.hold], [mark.u, pen.hold]);
}

function arrival(pen: Pen, mark: Mark, message: Message) {
  const u = mark.u + LEAN;
  if (inside(pen, u)) {
    const [x, y] = point(pen.g, u, pen.bottom);
    if (mark.ok) node('rect', { class: 'arrive', x: x - 4, y: y - 4, width: 8, height: 8 }, pen.group);
    else cross(pen.group, x, y, 5, 'cross');
  }
  if (mark.indexes.length < 2 || !inside(pen, mark.u)) return;
  // The count sits towards the sending rail, clear of this mark and of the previous one.
  const [x, y] = point(pen.g, mark.u + LEAN, pen.bottom - (pen.g.vertical ? 30 : 8));
  const label = text(
    pen.tags,
    'count',
    x - (pen.g.vertical ? 0 : 10),
    y + (pen.g.vertical ? -2 : 4),
    `×${mark.indexes.length}`,
    pen.g.vertical ? 'middle' : 'end',
  );
  node('title', {}, label).textContent = mark.indexes.map((i) => attemptText(message, i)).join('\n');
}

function attemptText(message: Message, index: number): string {
  const a = message.attempts[index];
  return a ? t('chart.attempt', { n: index + 1, time: clock(a.at, true), code: codeText(a.code), ms: a.ms }) : '';
}

function leg(pen: Pen, trip: Trip, k: number, style: TripStyle) {
  const mark = trip.marks[k] as Mark;
  const { message } = trip;
  const active =
    message.id === style.selected && style.activeAttempt !== null && mark.indexes.includes(style.activeAttempt);
  const from = k === 0 ? pen.top : pen.hold;
  if (active) {
    const [x1, y1] = point(pen.g, mark.u, from);
    const [x2, y2] = point(pen.g, mark.u + LEAN, pen.bottom);
    node('line', { class: 'active', x1, y1, x2, y2 }, pen.group);
  }
  segment(pen, mark.ok ? 'leg' : 'leg no', [mark.u, from], [mark.u + LEAN, pen.bottom]);
  const tip = node('title', {}, pen.group.lastElementChild ?? pen.group);
  tip.textContent = mark.indexes.map((i) => attemptText(message, i)).join('\n');
  if (mark.ok && mark.failures > 0) failureTicks(pen, mark);
  arrival(pen, mark, message);
  if (mark.ok) return;
  const next = trip.marks[k + 1]?.u ?? trip.planned;
  if (next === null) return;
  segment(pen, 'back', [mark.u + LEAN, pen.bottom], [mark.u + LEAN * 2, pen.hold]);
  segment(pen, 'wait', [mark.u + LEAN * 2, pen.hold], [next, pen.hold]);
}

function planned(pen: Pen, trip: Trip) {
  if (trip.planned === null || trip.message.nextAt === null) return;
  const u = trip.planned;
  segment(pen, 'planned', [u, trip.marks.length ? pen.hold : pen.top], [u + LEAN, pen.bottom]);
  if (!inside(pen, u)) return;
  const [x, y] = point(pen.g, u, pen.hold);
  const nearEdge = !pen.g.vertical && x > pen.g.width - 56;
  const at = pen.g.vertical ? { x: x + 8, y: y + 16 } : { x: nearEdge ? x - 6 : x + 3, y: y - 4 };
  text(pen.tags, 'next-name', at.x, at.y, clock(trip.message.nextAt), nearEdge ? 'end' : 'start');
}

function interaction(group: SVGGElement, message: Message, style: TripStyle) {
  const pick = style.onPick;
  if (!pick) return;
  group.addEventListener('click', () => pick(message.id));
  group.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    pick(message.id);
  });
}

export function drawTrip(
  svg: Element,
  g: Geometry,
  laneIndex: number,
  trip: Trip,
  destination: Destination,
  style: TripStyle,
) {
  const { message } = trip;
  const from = g.starts[laneIndex] ?? 0;
  const dim = style.selected !== null && style.selected !== message.id ? ' dim' : '';
  const picked = style.selected === message.id ? ' selected' : '';
  const label = t('chart.trip', {
    type: message.type,
    name: destination.name,
    time: clock(message.createdAt),
    status: statusLabel(message),
    count: message.attempts.length,
  });
  const group = node(
    'g',
    { class: `trip ${statusClass(message.status)}${picked}${dim}`, 'data-id': message.id, 'aria-label': label },
    svg,
  );
  group.setAttribute('role', style.onPick ? 'button' : 'img');
  if (style.onPick) group.setAttribute('tabindex', '0');
  const tags = node('g', { class: `tags${dim}` }, svg);
  const top = from + g.pad;
  const hold = top + trip.track * (g.gaps[laneIndex] ?? 0);
  const pen: Pen = { g, group, tags, hits: [], top, hold, bottom: from + (g.sizes[laneIndex] ?? 0) - g.pad };
  trip.marks.forEach((_, k) => leg(pen, trip, k, style));
  planned(pen, trip);
  for (const [a, b] of pen.hits) {
    const [x1, y1] = point(g, ...a);
    const [x2, y2] = point(g, ...b);
    node('line', { class: 'hit', x1, y1, x2, y2 }, group);
  }
  if (picked) {
    const halo = node('g', { class: 'halo', 'aria-hidden': 'true' });
    for (const [a, b] of pen.hits) {
      const [x1, y1] = point(g, ...a);
      const [x2, y2] = point(g, ...b);
      node('line', { x1, y1, x2, y2 }, halo);
    }
    group.prepend(halo);
  }
  interaction(group, message, style);
}
