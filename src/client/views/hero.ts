/** The signature of the offer page: the day is drawn faintly, and time (scroll or play) inks it in. */
import { t } from '../i18n';
import { node, text } from '../chart/svg';
import { $, reducedMotion } from '../lib/dom';

const END = 45; // minutes from 11:57
const FIRST = 3;
const LAST = 43;
/** Still frame at 12:15: two failures inked, the delivery still ahead. */
const REST = 18;
const TRIES = [
  { m: 3, label: 'land.refused', ok: false },
  { m: 8, label: 'land.timeout', ok: false },
  { m: 38, label: 'land.ok', ok: true },
] as const;

const fmt = (min: number) => {
  const total = 11 * 60 + 57 + Math.floor(min);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

interface Plan {
  vertical: boolean;
  width: number;
  height: number;
  origin: number;
  length: number;
  near: number;
  far: number;
  lean: number;
}

function plan(host: HTMLElement): Plan {
  const vertical = host.clientWidth < 640;
  const width = host.clientWidth;
  const height = vertical ? 450 : Math.max(250, Math.min(360, innerHeight - 500));
  const origin = vertical ? 28 : 112;
  const length = (vertical ? height : width) - origin - (vertical ? 12 : 24);
  const near = vertical ? 146 : 62;
  const far = vertical ? width - 24 : height - 44;
  return { vertical, width, height, origin, length, near, far, lean: vertical ? 26 : Math.max(26, length * 0.035) };
}

const U = (p: Plan, min: number) => p.origin + (min / END) * p.length;
const pt = (p: Plan, u: number, v: number) => (p.vertical ? `${v} ${u}` : `${u} ${v}`);

function label(parent: Element, p: Plan, cls: string, u: number, v: number, content: string, anchor = 'middle') {
  const [x = 0, y = 0] = pt(p, u, v).split(' ').map(Number);
  text(parent, cls, x, y, content, anchor);
}

function rails(svg: Element, p: Plan) {
  const frame = node('g', {}, svg);
  const end = p.origin + p.length;
  node(
    'path',
    {
      class: 'rail',
      d: `M${pt(p, p.origin, p.near)}L${pt(p, end, p.near)}M${pt(p, p.origin, p.far)}L${pt(p, end, p.far)}`,
    },
    frame,
  );
  for (let min = 3; min <= END; min += 5) {
    node('path', { class: 'hour', d: `M${pt(p, U(p, min), p.near)}L${pt(p, U(p, min), p.far)}` }, frame);
    if (!p.vertical) label(frame, p, 'tick', U(p, min), 18, fmt(min));
  }
  if (p.vertical) {
    label(frame, p, 'station', 14, p.near, t('chart.out'));
    label(frame, p, 'station', 14, p.far, t('chart.in'), 'end');
    return;
  }
  label(frame, p, 'station', 0, p.near + 6, t('chart.out'), 'start');
  label(frame, p, 'station', 0, p.far + 6, t('chart.in'), 'start');
}

function endMark(g: Element, p: Plan, x: number, ok: boolean) {
  if (ok) {
    const d = p.vertical ? `M${p.far - 8} ${x - 8}h16v16h-16z` : `M${x - 8} ${p.far - 8}h16v16h-16z`;
    node('path', { class: 'end ok', d }, g);
    return;
  }
  const [cx = 0, cy = 0] = pt(p, x, p.far).split(' ').map(Number);
  node('path', { class: 'end', d: `M${cx - 8} ${cy - 8}l16 16M${cx + 8} ${cy - 8}l-16 16` }, g);
}

function journey(parent: Element, p: Plan, mode: 'ghost' | 'ink') {
  const g = node('g', { class: mode }, parent);
  TRIES.forEach((attempt, i) => {
    const u = U(p, attempt.m);
    const x = u + p.lean;
    node('path', { class: attempt.ok ? 'leg ok' : 'leg', d: `M${pt(p, u, p.near)}L${pt(p, x, p.far)}` }, g);
    endMark(g, p, x, attempt.ok);
    if (!attempt.ok) {
      node('path', { class: 'back', d: `M${pt(p, x, p.far)}L${pt(p, x + p.lean, p.near)}` }, g);
      node(
        'path',
        { class: 'wait', d: `M${pt(p, x + p.lean, p.near)}L${pt(p, U(p, TRIES[i + 1]?.m ?? attempt.m), p.near)}` },
        g,
      );
    }
    const cls = attempt.ok ? 'result ok' : 'result';
    if (p.vertical) label(g, p, cls, u + 5, p.near - 12, `${fmt(attempt.m)} ${t(attempt.label)}`, 'end');
    else label(g, p, cls, attempt.ok ? x - 14 : x, p.far + 30, t(attempt.label), attempt.ok ? 'end' : 'middle');
  });
  return g;
}

function build(host: HTMLElement) {
  const p = plan(host);
  const svg = node('svg', {
    width: p.width,
    height: p.height,
    viewBox: `0 0 ${p.width} ${p.height}`,
    class: 'hero-board',
    'aria-hidden': 'true',
  });
  rails(svg, p);
  journey(svg, p, 'ghost');
  const next = U(p, TRIES[2].m);
  if (p.vertical) label(svg, p, 'planned', next + 5, p.near - 12, t('land.next'), 'end');
  else label(svg, p, 'planned', next - 12, p.near - 10, t('land.next'), 'end');
  const clip = node('clipPath', { id: 'past' }, svg);
  const past = node('rect', { x: 0, y: 0, width: p.width, height: p.height, class: 'past' }, clip);
  journey(svg, p, 'ink').setAttribute('clip-path', 'url(#past)');
  const caret = node(
    'path',
    { class: 'caret', d: p.vertical ? `M44 0H${p.width - 8}` : `M0 28V${p.height - 24}` },
    svg,
  );
  host.replaceChildren(svg);
  return { p, past, caret };
}

const PLAY = '<span aria-hidden="true">▶</span>';
const PAUSE = '<span aria-hidden="true">❚❚</span>';

export function heroStory(story: HTMLElement) {
  const host = $('#hero', story);
  const scrub = $<HTMLInputElement>('#scrub', story);
  const play = $<HTMLButtonElement>('#play', story);
  const row = $('.scrub', story);
  let drawn = build(host);
  let timer = 0;

  /** The caret moves minute by minute, the same unit as the clock and the hour lines. */
  const set = (value: number) => {
    const { p, past, caret } = drawn;
    const min = Math.round(value);
    const u = p.origin + (min / END) * p.length;
    past.style.transformOrigin = '0 0';
    past.style.transform = p.vertical ? `scaleY(${u / p.height})` : `scaleX(${u / p.width})`;
    caret.style.transform = p.vertical ? `translateY(${u}px)` : `translateX(${u}px)`;
    scrub.value = String(min);
    $('#clock', story).textContent = fmt(min);
    const planned = story.querySelector<SVGElement>('.planned');
    if (planned) planned.style.opacity = min >= TRIES[2].m && p.vertical ? '0' : '1';
  };

  const button = (playing: boolean) => {
    play.setAttribute('aria-pressed', String(playing));
    play.innerHTML = `${playing ? PAUSE : PLAY}<span>${t(playing ? 'land.pause' : 'land.play')}</span>`;
    story.dataset.playing = String(playing);
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    button(false);
  };

  // The range thumb sits on the same column as the caret (thumb radius 8px).
  const align = () => {
    const { p } = drawn;
    row.classList.toggle('aligned', !p.vertical);
    const lead = $('.scrub-lead', story).offsetWidth;
    const offset = p.origin + (FIRST / END) * p.length - 8 - lead;
    scrub.style.marginLeft = p.vertical ? '' : `${Math.max(8, offset)}px`;
    scrub.style.width = p.vertical ? '' : `${((LAST - FIRST) / END) * p.length + 16 + Math.min(0, offset - 8)}px`;
  };

  let hold = 0;
  play.addEventListener('click', () => {
    if (timer) return stop();
    button(true);
    if (reducedMotion()) {
      // sem animação: o quadro salta direto ao estado completo; o scrub segue manual
      set(Number(scrub.value) >= LAST ? FIRST : LAST);
      return;
    }
    if (Number(scrub.value) >= LAST) set(FIRST);
    timer = window.setInterval(() => {
      const value = Number(scrub.value);
      if (value >= LAST) {
        // loop suave: segura no fim por algumas batidas e recomeça a linha
        if (++hold > 10) {
          hold = 0;
          set(FIRST);
        }
        return;
      }
      hold = 0;
      set(value + 1);
    }, 140);
  });

  const fromScroll = () => {
    const stage = $('.stage', story);
    const room = story.offsetHeight - stage.offsetHeight;
    if (room <= 0) return;
    const progress = Math.max(0, Math.min(1, -story.getBoundingClientRect().top / room + 64 / room));
    stop();
    set(REST + progress * (LAST - REST));
  };

  const start = () => {
    stop();
    drawn = build(host);
    align();
    if (reducedMotion()) set(LAST);
    else if (scrollY > 0) fromScroll();
    else set(REST);
  };

  scrub.addEventListener('input', () => {
    stop();
    set(Number(scrub.value));
  });
  if (!reducedMotion()) addEventListener('scroll', () => requestAnimationFrame(fromScroll), { passive: true });
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    start();
  });
  button(false);
  void document.fonts.ready.then(start);
}
