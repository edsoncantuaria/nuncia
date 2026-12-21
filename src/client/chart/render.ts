import { t } from '../i18n';
import { reducedMotion } from '../lib/dom';
import { clock } from '../lib/format';
import type { Destination, Message } from '../lib/model';
import { drawFrame, geometry, type Geometry } from './frame';
import { layout } from './layout';
import { node } from './svg';
import { drawTrip, type TripStyle } from './trip';

export interface ChartInput extends Partial<TripStyle> {
  destinations: Destination[];
  messages: Message[];
  start: number;
  end: number;
  now: number;
  compact?: boolean;
  anchored?: boolean;
}

/** With many destinations the grid scrolls inside and the hour ruler stays on top. */
function pinAxis(host: HTMLElement, svg: SVGSVGElement, g: Geometry) {
  host.onscroll = null;
  if (g.vertical || g.compact) return;
  const axis = node('g', { class: 'axis' }, svg);
  node('rect', { x: 0, y: 0, width: g.width, height: g.bar - 4 }, axis);
  axis.append(...svg.querySelectorAll(':scope > .hour-name, :scope > .now-name'));
  host.onscroll = () => axis.setAttribute('transform', `translate(0 ${host.scrollTop})`);
  host.onscroll(new Event('scroll'));
}

export function drawChart(host: HTMLElement, input: ChartInput): void {
  // Hidden (list mode on a phone): nothing to measure, and a zero width would draw negative shapes.
  if (host.clientWidth === 0) return;
  const { destinations, messages, start, end, now } = input;
  const selected = input.selected ?? null;
  const space = {
    width: host.clientWidth,
    room: innerHeight - (host.getBoundingClientRect().top + scrollY) - 88,
    compact: input.compact ?? false,
  };
  const lanes = layout(
    destinations.map((d) => d.id),
    messages,
    { start, end, length: geometry([], { start, end }, space).window.length },
    { selected, anchored: input.anchored },
  );
  const g = geometry(lanes, { start, end }, space);
  const label = t('chart.label', { from: clock(start), to: clock(end) });
  const svg = node('svg', {
    width: g.width,
    height: g.height,
    viewBox: `0 0 ${g.width} ${g.height}`,
    class: 'board',
    role: 'group',
    'aria-label': label,
  });
  drawFrame(svg, g, destinations, messages, now);
  const style: TripStyle = { selected, activeAttempt: input.activeAttempt ?? null, onPick: input.onPick };
  lanes.forEach((lane, i) => {
    const destination = destinations[i] as Destination;
    // The selected trip is drawn last so its halo stays on top.
    const ordered = [...lane.trips].sort(
      (a, b) => Number(a.message.id === selected) - Number(b.message.id === selected),
    );
    for (const trip of ordered) drawTrip(svg, g, i, trip, destination, style);
  });
  host.replaceChildren(svg);
  pinAxis(host, svg, g);
}

/** Reveals one trip along the time axis with a growing clip (transform only). */
export function reveal(host: HTMLElement, id: string): void {
  const svg = host.querySelector('svg');
  const trip = svg?.querySelector(`.trip[data-id="${CSS.escape(id)}"]`);
  if (!svg || !trip || reducedMotion()) return;
  const vertical = host.clientWidth < 640;
  const clipId = `clip-${id}`;
  const clip = node('clipPath', { id: clipId }, svg);
  const rect = node(
    'rect',
    {
      x: 0,
      y: 0,
      width: svg.width.baseVal.value,
      height: svg.height.baseVal.value,
      class: vertical ? 'grow-y' : 'grow-x',
    },
    clip,
  );
  trip.setAttribute('clip-path', `url(#${clipId})`);
  rect.addEventListener(
    'animationend',
    () => {
      trip.removeAttribute('clip-path');
      clip.remove();
    },
    { once: true },
  );
}
