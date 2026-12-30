import { t, type Key } from '../i18n';
import { api, isAbort, latest } from '../lib/api';
import { $, esc } from '../lib/dom';
import { clock } from '../lib/format';
import { copy, dialog, menu, toast, toastError } from '../lib/overlay';
import { loadError } from '../lib/load-error';
import { appShell } from '../lib/shell';
import { confirmRemoval } from '../views/confirm';

interface Connector {
  id: string;
  name: string;
  direction: 'in' | 'out';
  event: string;
  from: string;
  to: string;
  sample: unknown;
  signature?: string;
  missing: string[];
  runs: { at: number; source: 'sample' | 'inbound'; deliveredTo: number; error: string | null }[];
}

const session = await appShell();
const canSend = session.role !== 'viewer';
let connectors: Connector[] = [];
let inbound: string | null = null;
let workspaceId = '';
let query = '';

const does = (c: Connector) => t(`conn.does.${c.id}` as Key);

function item(c: Connector): string {
  const last = c.runs[0];
  const status = last
    ? `<span class="st ${last.error ? 'failed' : 'delivered'}">${t('conn.last', { time: clock(last.at) })}</span>`
    : `<span class="muted">${t('conn.never')}</span>`;
  const run = canSend ? `<button class="link-btn" data-act="run" data-id="${c.id}">${t('conn.run')}</button>` : '';
  const dir = c.direction === 'in' ? 'in →' : 'out →';
  return `<li>
    <div><h2 class="dest-name">${esc(c.name)}</h2><p class="small muted"><span class="mono">${dir}</span> ${c.direction === 'in' ? t('conn.in') : t('conn.out')}</p></div>
    <div><p>${does(c)}</p><p class="small mono muted">${esc(c.from)} → ${esc(c.to)}</p></div>
    <p class="small">${status}</p>
    <div class="tools"><button class="link-btn" data-act="open" data-id="${c.id}">${t('conn.contract')}</button>${run}</div></li>`;
}

function render() {
  const found = connectors.filter((c) => `${c.name} ${does(c)} ${c.event}`.toLowerCase().includes(query.toLowerCase()));
  $('#list').innerHTML =
    found.map(item).join('') ||
    `<li><div><p>${t('conn.nomatch')}</p><button class="link-btn" data-act="clear">${t('clear')}</button></div></li>`;
}

const request = latest();

async function load() {
  try {
    const data = await api<{ inbound: string | null; workspaceId: string; connectors: Connector[] }>(
      '/api/connectors',
      'GET',
      undefined,
      request(),
    );
    workspaceId = data.workspaceId;
    connectors = data.connectors;
    inbound = data.inbound;
    render();
  } catch (error) {
    if (!isAbort(error)) throw error;
  }
}

/** First load of the screen: a failure keeps the page and offers another try. */
async function start() {
  try {
    await load();
  } catch {
    $('#list').innerHTML = `<li>${loadError()}</li>`;
    $('#again').addEventListener('click', () => void start());
  }
}

function contract(c: Connector) {
  const address =
    c.direction === 'in' && inbound
      ? `<h3 class="small">${t('conn.address')}</h3><pre tabindex="0">${esc(inbound.replace('{connector}', c.id))}</pre><button type="button" class="link-btn" data-copy>${t('copy')}</button>`
      : c.direction === 'out'
        ? `<p class="small">${t('conn.outNote', { event: c.event, name: esc(c.name) })}</p>`
        : '';
  const signed = c.signature ? `<p class="small">${t('conn.signed', { header: c.signature })}</p>` : '';
  const setup =
    inbound && c.direction === 'in' && c.missing.length
      ? `<p class="small">${t('conn.unconfigured', { names: c.missing.join(', '), id: esc(workspaceId) })}</p>`
      : '';
  const runs = c.runs
    .map(
      (r) =>
        `<li class="small"><span class="mono">${clock(r.at, true)}</span> ${t(`conn.log.${r.source}`)} · ${r.error ? t('conn.log.mismatch') : t('conn.log.ok', { n: r.deliveredTo })}</li>`,
    )
    .join('');
  const node = dialog({
    title: `${c.name} · ${t('conn.contract')}`,
    body: `<p class="small">${t('conn.maps', { from: `<span class="mono">${c.from}</span>`, to: `<span class="mono">${c.to}</span>` })}</p>
      <h3 class="small">${t('conn.sample')}</h3><pre tabindex="0">${esc(JSON.stringify(c.sample, null, 2))}</pre>${address}${signed}${setup}
      ${runs ? `<h3 class="small">${t('conn.log')}</h3><ul class="bulk-list">${runs}</ul>` : ''}`,
  });
  node
    .querySelector('[data-copy]')
    ?.addEventListener('click', () => void copy((inbound ?? '').replace('{connector}', c.id)));
}

async function runSample(c: Connector) {
  try {
    const { deliveredTo } = await api<{ deliveredTo: number }>(`/api/connectors/${c.id}/run`, 'POST', {});
    await load();
    toast(
      deliveredTo ? t('conn.ran', { n: deliveredTo }) : t('conn.ranNone', { event: c.event }),
      deliveredTo ? { label: t('conn.openTimetable'), run: () => location.assign('/timetable.html') } : undefined,
    );
    document.querySelector<HTMLElement>(`[data-act="run"][data-id="${c.id}"]`)?.focus();
  } catch (error) {
    toastError(error);
  }
}

const options = () =>
  confirmRemoval(t('conn.newAddress'), t('conn.newAddressBody'), t('conn.newAddress'), async () => {
    await api('/api/connectors/token', 'POST', {});
    await load();
    toast(t('conn.newAddressDone'));
  });

$('#main').innerHTML = `<div class="page-head">
    <div><h1>${t('conn.title')}</h1><p class="sub">${t('conn.sub')}</p></div>
    <div class="end"><div class="search"><label class="sr" for="q">${t('conn.search')}</label><input id="q" type="search" placeholder="${t('conn.search')}" autocomplete="off"></div>
    ${session.role === 'owner' ? `<button class="icon-btn" id="options" aria-haspopup="menu" aria-expanded="false" aria-label="${t('conn.options')}">⋯</button>` : ''}</div></div>
  <ul class="rows" id="list"></ul>`;

$('#list').addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-act]');
  if (!button) return;
  if (button.dataset.act === 'clear') {
    query = '';
    $<HTMLInputElement>('#q').value = '';
    return render();
  }
  const connector = connectors.find((c) => c.id === button.dataset.id);
  if (!connector) return;
  if (button.dataset.act === 'run') void runSample(connector);
  else contract(connector);
});
document.querySelector<HTMLElement>('#options')?.addEventListener('click', (e) => {
  menu(e.currentTarget as HTMLElement, [{ label: t('conn.newAddress'), danger: true, run: options }]);
});
$('#q').addEventListener('input', (e) => {
  query = (e.target as HTMLInputElement).value;
  render();
});
await start();
