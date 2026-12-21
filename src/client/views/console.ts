/** Landing console: send an event, watch the signature, the attempts and the receiver's check. */
import { t } from '../i18n';
import { $, reducedMotion } from '../lib/dom';
import { icon } from '../lib/icons';
import {
  BEHAVIOURS,
  EVENTS,
  receiverAccepts,
  scenario,
  signEvent,
  waitText,
  type Behaviour,
  type EventType,
  type Signed,
  type Step,
} from './console-run';

const WAIT_MS = 850;
const PAUSE_MS = 520;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function consoleMarkup(): string {
  const events = EVENTS.map(
    (type, i) =>
      `<label class="seg"><input type="radio" name="evt" value="${type}"${i === 0 ? ' checked' : ''}><span class="mono">${type}</span></label>`,
  ).join('');
  const behaviours = BEHAVIOURS.map((b) => `<option value="${b}">${t(`con.b.${b}`)}</option>`).join('');
  return `<section class="console" aria-label="${t('con.label')}">
    <header class="con-bar"><span class="mono">POST https://billing.example.com/hooks</span><span class="tag">${t('con.example')}</span></header>
    <div class="con-grid">
      <div class="con-col"><h2>${t('con.req')}</h2><pre class="con-body mono" id="con-body"></pre>
        <h2>${t('con.sig')}</h2><pre class="con-sig mono" id="con-sig"></pre><p class="small con-note">${t('con.secret')}</p></div>
      <div class="con-col"><h2>${t('con.attempts')}</h2><ol class="con-list" id="con-list" aria-live="polite"></ol></div>
      <div class="con-col"><h2>${t('con.verify')}</h2><p class="con-verify" id="con-verify"></p>
        <label class="switch"><input type="checkbox" id="con-tamper"><span>${t('con.tamper')}</span></label>
        <a class="link-btn con-proof" href="/proof#sample">${icon('receipt-text', 16)}${t('con.proof')}</a></div>
    </div>
    <form class="con-controls" id="con-form">
      <fieldset class="segs"><legend class="sr">${t('con.event')}</legend>${events}</fieldset>
      <div class="field"><label for="con-b" class="sr">${t('con.endpoint')}</label><select id="con-b" aria-label="${t('con.endpoint')}">${behaviours}</select></div>
      <button class="btn on-dark" type="submit">${icon('send', 16)}${t('con.send')}</button>
      <span class="small con-speed">${t('con.speed')}</span>
    </form></section>`;
}

const row = (step: Step) => {
  const result = step.code === 0 ? t('con.timeout') : String(step.code);
  const cls = step.status === 'delivered' ? 'ok' : step.status === 'failed' ? 'bad' : 'wait';
  return `<li class="con-row ${cls}"><span class="mono">${t('con.attempt', { n: step.n })}</span><strong class="mono">${result}</strong><span class="mono muted">${step.code === 0 ? '10 s' : `${step.ms} ms`}</span></li>`;
};

function finalLine(steps: Step[]): string {
  const last = steps[steps.length - 1] as Step;
  if (last.status === 'delivered') return t('con.d', { n: last.n });
  return last.code === 410 ? t('con.g') : t('con.f', { n: last.n });
}

async function showWait(list: HTMLElement, step: Step, token: () => boolean) {
  const wait = step.wait as number;
  const item = document.createElement('li');
  item.className = 'con-wait';
  item.innerHTML = `<span class="mono con-count"></span><span class="con-fill"></span>`;
  list.append(item);
  list.scrollTop = list.scrollHeight;
  const count = $('.con-count', item);
  const started = performance.now();
  while (token()) {
    const left = Math.max(0, 1 - (performance.now() - started) / WAIT_MS);
    count.textContent = t('con.wait', { time: waitText(Math.ceil(wait * left)) });
    if (left === 0) break;
    await new Promise(requestAnimationFrame);
  }
}

export function mountConsole(host: HTMLElement) {
  host.innerHTML = consoleMarkup();
  const list = $('#con-list', host);
  const form = $<HTMLFormElement>('#con-form', host);
  const tamper = $<HTMLInputElement>('#con-tamper', host);
  let run = 0;
  let sent: Signed | null = null;

  const check = async () => {
    const out = $('#con-verify', host);
    if (!sent) return;
    const ok = await receiverAccepts(sent, tamper.checked);
    out.className = `con-verify ${ok ? 'ok' : 'bad'}`;
    out.innerHTML = `${icon(ok ? 'shield-check' : 'ban', 18)}<span>${ok ? t('con.valid') : t('con.invalid')}</span>`;
  };

  async function play() {
    const mine = ++run;
    const alive = () => mine === run;
    const data = new FormData(form);
    const type = (data.get('evt') ?? EVENTS[0]) as EventType;
    const behaviour = $<HTMLSelectElement>('#con-b', host).value as Behaviour;
    const steps = scenario(behaviour);
    const calm = reducedMotion();
    list.replaceChildren();
    $('#con-verify', host).replaceChildren();
    sent = await signEvent(type);
    if (!alive()) return;
    $('#con-body', host).textContent = sent.body;
    const chars = [
      ...`webhook-id: ${sent.id}\nwebhook-timestamp: ${sent.timestamp}\nwebhook-signature: ${sent.header}`,
    ];
    const sig = $('#con-sig', host);
    sig.replaceChildren(
      ...chars.map((c, i) => {
        if (c === '\n') return document.createTextNode('\n');
        const span = document.createElement('span');
        span.className = 'ch';
        span.style.setProperty('--i', String(i));
        span.textContent = c;
        return span;
      }),
    );
    for (const step of steps) {
      list.insertAdjacentHTML('beforeend', row(step));
      list.scrollTop = list.scrollHeight;
      if (!calm) await sleep(PAUSE_MS);
      if (!alive()) return;
      if (step.wait !== null && !calm) await showWait(list, step, alive);
      if (!alive()) return;
    }
    list.insertAdjacentHTML('beforeend', `<li class="con-final ${steps.at(-1)?.status}">${finalLine(steps)}</li>`);
    await check();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void play();
  });
  tamper.addEventListener('change', () => void check());
  void play();
}
