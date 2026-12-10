/** The line above the access form: one leg per field, solid once that field is valid. */
import { node } from '../chart/svg';

export function drawTrack(form: HTMLFormElement, done: boolean[]) {
  const svg = form.querySelector<SVGSVGElement>('.track');
  if (!svg) return;
  const vertical = innerWidth <= 900;
  const stops = [...form.querySelectorAll<HTMLElement>('.station')].map((s) =>
    vertical ? s.offsetTop + 12 : s.offsetLeft + 8,
  );
  const width = vertical ? 32 : form.clientWidth;
  const height = vertical ? form.clientHeight : 120;
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  const [out, arrive] = vertical ? [6, 26] : [16, 96];
  const point = (u: number, v: number) => (vertical ? `${v} ${u}` : `${u} ${v}`);
  const path = (cls: string, d: string) => node('path', { class: cls, d }, svg);
  svg.replaceChildren();
  const long = vertical ? height : width;
  path('rail', `M${point(0, out)}L${point(long, out)}M${point(0, arrive)}L${point(long, arrive)}`);
  for (const u of stops) path('rail', `M${point(u, out)}L${point(u, arrive)}`);
  done.forEach((ok, i) => {
    const [from, to] = i % 2 ? [arrive, out] : [out, arrive];
    path(ok ? 'leg done' : 'leg', `M${point(stops[i] ?? 0, from)}L${point(stops[i + 1] ?? 0, to)}`);
  });
  const end = stops.at(-1) ?? 0;
  const [x = 0, y = 0] = point(end, done.length % 2 ? arrive : out)
    .split(' ')
    .map(Number);
  path('stop', `M${x - 6} ${y - 6}h12v12h-12z`);
}
