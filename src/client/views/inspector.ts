/** Bottom drawer of one delivery: attempts, the signed request and what the destination answered. */
import { t } from '../i18n';
import { api } from '../lib/api';
import { $, $$, esc } from '../lib/dom';
import { clock, codeText, prettyJson } from '../lib/format';
import { badge, type Attempt, type Destination, type Message } from '../lib/model';
import { icon } from '../lib/icons';
import { copy } from '../lib/overlay';
import { cancelRetry, rescheduleRetry } from './retry';
import { shareProof } from './share';

export interface SignedAttempt extends Attempt {
  signature: string;
  responseHeaders: string;
  responseBody: string;
}

export interface Detail extends Omit<Message, 'attempts'> {
  body: string;
  destination: Destination;
  attempts: SignedAttempt[];
}

export interface Handlers {
  close: () => void;
  redeliver: (id: string) => Promise<void>;
  pick: (attempt: number) => void;
  /** Reload the data and redraw after a retry was cancelled or moved. */
  refresh: (id: string) => Promise<void>;
}

export const fetchDetail = (id: string, signal?: AbortSignal) =>
  api<Detail>(`/api/deliveries/${id}`, 'GET', undefined, signal);

function headersOf(detail: Detail, a: SignedAttempt): string {
  return `webhook-id: ${detail.id}\nwebhook-timestamp: ${Math.floor(a.at / 1000)}\nwebhook-signature: ${a.signature}`;
}

function curlOf(detail: Detail, a: SignedAttempt): string {
  const headers = headersOf(detail, a)
    .split('\n')
    .map((h) => `  -H '${h}' \\`)
    .join('\n');
  const body = detail.body.replace(/'/g, `'\\''`);
  return `curl -X POST '${detail.destination.url.replace(/'/g, '%27')}' \\\n  -H 'content-type: application/json' \\\n${headers}\n  --data-raw '${body}'`;
}

function attemptRows(detail: Detail, now: number): string {
  const row = (i: number, time: string, label: string, cls: string, took: string) =>
    `<li><button data-try="${i}" aria-pressed="false"><span class="muted">${i + 1}</span><span class="mono">${time}</span><span class="${cls}">${label}</span><span class="mono muted">${took}</span></button></li>`;
  const done = detail.attempts.map((a, i) =>
    row(i, clock(a.at, true), codeText(a.code), a.code >= 200 && a.code < 300 ? '' : 'bad', `${a.ms} ms`),
  );
  if (detail.nextAt !== null) {
    const minutes = Math.max(1, Math.round((detail.nextAt - now) / 60_000));
    done.push(
      row(detail.attempts.length, clock(detail.nextAt, true), t('in.scheduled'), 'due', t('in.inMin', { n: minutes })),
    );
  }
  return done.join('');
}

function markup(detail: Detail, now: number, canSend: boolean): string {
  const scheduled = detail.nextAt !== null && (detail.status === 'retrying' || detail.status === 'pending');
  const actions = canSend
    ? `<button class="btn" id="redeliver"${detail.destination.paused ? ' disabled' : ''}>${t('in.redeliver')}</button>
       ${scheduled ? `<button class="link-btn" id="reschedule">${t('in.reschedule')}</button><button class="link-btn" id="cancel-retry">${t('in.cancelRetry')}</button>` : ''}
       <button class="link-btn" id="proof">${t('in.proof')}</button>`
    : '';
  const copies = ['JSON', t('in.headers'), 'curl']
    .map((label, i) => `<button class="link-btn" data-copy="${i}">${label}</button>`)
    .join('');
  const info = (pop: string, label: string) =>
    `<button class="info" data-pop="${pop}" aria-label="${label}" aria-expanded="false"></button>`;
  return `<div class="drawer-head">
      <h2 class="mono" tabindex="-1">${esc(detail.type)}</h2>${badge(detail)}
      <span class="small muted">${t('in.to', { name: esc(detail.destination.name) })} · <span class="mono">${detail.id}</span></span>
      <div class="end">${actions}<button class="icon-btn" id="close" aria-label="${t('in.close')}">${icon('close', 18)}</button></div>
    </div>
    <div class="drawer-body">
      <section><div class="col-head"><h3>${t('in.attempts')} ${info('backoff', t('in.backoff'))}</h3></div>
        <ol class="tries">${attemptRows(detail, now)}</ol>${detail.attempts.length ? '' : `<p class="small muted">${t('in.none')}</p>`}</section>
      <section><div class="col-head"><h3>${t('in.request')} ${info('signature', t('in.signature'))}</h3>
          <span class="copies"><span class="small muted">${t('copy')}</span>${copies}</span></div>
        <div class="code-wrap"><pre tabindex="0" id="request"></pre></div>
        <button class="link-btn" id="expand" aria-expanded="false" aria-controls="request">${t('in.expand')}</button></section>
      <section><div class="col-head"><h3 id="answer-title"></h3></div><pre tabindex="0" id="answer" aria-live="polite"></pre>
        <p class="small muted">${t('in.same')}</p></section>
    </div>`;
}

function showRequest(drawer: HTMLElement, detail: Detail, sent: SignedAttempt | undefined) {
  const head = sent ? `${headersOf(detail, sent)}\n\n` : '';
  const pre = $('#request', drawer);
  pre.textContent = `POST ${detail.destination.url}\n${head}${prettyJson(detail.body)}`;
  $('.code-wrap', drawer).classList.toggle('clipped', pre.scrollHeight > pre.clientHeight + 2);
  const sources = sent ? [detail.body, headersOf(detail, sent), curlOf(detail, sent)] : [detail.body, '', ''];
  for (const button of $$<HTMLButtonElement>('[data-copy]', drawer)) {
    const value = sources[Number(button.dataset.copy)] ?? '';
    button.disabled = !value;
    button.onclick = () => void copy(value);
  }
}

export function showAttempt(drawer: HTMLElement, detail: Detail, index: number) {
  const attempt = detail.attempts[index];
  for (const button of $$('[data-try]', drawer))
    button.setAttribute('aria-pressed', String(Number(button.dataset.try) === index));
  $('#answer-title', drawer).textContent = t('in.response', { n: index + 1 });
  const answer = $('#answer', drawer);
  if (attempt) {
    answer.textContent = `${codeText(attempt.code)} · ${attempt.ms} ms\n\n${attempt.responseHeaders}\n\n${attempt.responseBody}`;
  } else if (detail.nextAt !== null) {
    answer.textContent = t('in.notSent', { time: clock(detail.nextAt, true) });
  } else answer.textContent = t('in.none');
  showRequest(drawer, detail, attempt ?? detail.attempts.at(-1));
}

function bind(drawer: HTMLElement, detail: Detail, handlers: Handlers) {
  for (const button of $$('[data-try]', drawer)) {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.try);
      showAttempt(drawer, detail, index);
      handlers.pick(index);
    });
  }
  $('#close', drawer).addEventListener('click', handlers.close);
  $('#expand', drawer).addEventListener('click', (event) => {
    const tall = drawer.classList.toggle('tall');
    const button = event.currentTarget as HTMLElement;
    button.textContent = tall ? t('in.collapse') : t('in.expand');
    button.setAttribute('aria-expanded', String(tall));
    $('.code-wrap', drawer).classList.toggle('open', tall);
  });
  drawer.querySelector<HTMLButtonElement>('#redeliver')?.addEventListener('click', async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    await handlers.redeliver(detail.id);
  });
  const refresh = () => handlers.refresh(detail.id);
  drawer.querySelector('#reschedule')?.addEventListener('click', () => rescheduleRetry(detail.id, refresh));
  drawer.querySelector('#cancel-retry')?.addEventListener('click', () => cancelRetry(detail.id, refresh));
  drawer.querySelector('#proof')?.addEventListener('click', () => shareProof(detail.id));
}

export function openDrawer(drawer: HTMLElement, detail: Detail, now: number, canSend: boolean, handlers: Handlers) {
  drawer.innerHTML = markup(detail, now, canSend);
  drawer.hidden = false;
  document.body.classList.add('with-drawer');
  bind(drawer, detail, handlers);
  showAttempt(drawer, detail, Math.max(0, detail.attempts.length - 1));
}

export function closeDrawer(drawer: HTMLElement) {
  drawer.hidden = true;
  drawer.innerHTML = '';
  drawer.classList.remove('tall');
  document.body.classList.remove('with-drawer');
}
