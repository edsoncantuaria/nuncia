import { t } from '../i18n';
import { api, isAbort, latest } from '../lib/api';
import { $, esc } from '../lib/dom';
import { clock, codeText } from '../lib/format';
import type { Destination, Status } from '../lib/model';
import { menu, toast, toastError } from '../lib/overlay';
import { loadError } from '../lib/load-error';
import { appShell } from '../lib/shell';
import { editDestination, showSecret } from '../views/destination-form';
import { confirmRemoval } from '../views/confirm';

interface Row extends Destination {
  recent: { at: number; status: Status }[];
}

const session = await appShell();
const canManage = session.role === 'owner';
const canSend = session.role !== 'viewer';
let rows: Row[] = [];
let now = Date.now();
let query = '';

/** A small timetable of the last 24 hours: one stroke per delivery. */
function spark(row: Row): string {
  const x = (at: number) => 4 + Math.max(0, 1 - (now - at) / 86_400_000) * 232;
  const marks = row.recent
    .map((m) => `<path class="${m.status === 'pending' ? 'retrying' : m.status}" d="M${x(m.at) - 4} 6l6 24"/>`)
    .join('');
  const bad = row.recent.filter((m) => m.status !== 'delivered').length;
  const caption = `${t('dest.since', { n: row.recent.length })}${bad ? ` · ${t('dest.bad', { n: bad })}` : ''}`;
  return `<figure class="spark"><svg viewBox="0 0 240 36" width="240" height="36" role="img" aria-label="${t('dest.spark', { n: row.recent.length, bad })}"><path class="rail" d="M0 6H240M0 30H240"/>${marks}</svg><figcaption class="small muted">${caption}</figcaption></figure>`;
}

function stateOf(row: Row): string {
  if (row.paused) return `<span class="st paused">${t('dest.paused')}</span>`;
  const stuck = row.recent.some((m) => m.status === 'retrying');
  return stuck
    ? `<span class="st retrying">${t('dest.retrying')}</span>`
    : `<span class="st delivered">${t('dest.receiving')}</span>`;
}

function item(row: Row): string {
  const rotating = row.rotatingUntil ? ` · ${t('dest.rotating', { time: clock(row.rotatingUntil) })}` : '';
  const test = canSend
    ? `<button class="link-btn" data-act="test"${row.paused ? ' disabled' : ''}>${t('dest.test')}</button>`
    : '';
  const more = canManage
    ? `<button class="icon-btn" data-act="more" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('more', { name: row.name }))}">⋯</button>`
    : '';
  return `<li data-id="${row.id}">
    <div><h2 class="dest-name">${esc(row.name)}</h2><p class="url mono">${esc(row.url)}</p></div>
    <div><p class="small mono">${row.types.map(esc).join(' · ')}</p><p class="small muted">${t('dest.secret', { tail: esc(row.secretTail) })}${rotating}</p></div>
    ${spark(row)}<div class="tools">${stateOf(row)}${test}${more}</div></li>`;
}

function render() {
  const found = rows.filter((r) =>
    `${r.name} ${r.url} ${r.types.join(' ')}`.toLowerCase().includes(query.toLowerCase()),
  );
  const add = canManage ? `<button class="btn" data-act="new">${t('dest.add')}</button>` : '';
  const empty = rows.length
    ? `<li><div><p>${t('dest.nomatch')}</p><button class="link-btn" data-act="clear">${t('clear')}</button></div></li>`
    : `<li><div><p><strong>${t('dest.none')}</strong> ${t('dest.noneHint')}</p>${add}</div></li>`;
  $('#list').innerHTML = found.map(item).join('') || empty;
}

const request = latest();

async function load() {
  try {
    const data = await api<{ now: number; destinations: Row[] }>('/api/destinations', 'GET', undefined, request());
    rows = data.destinations;
    now = data.now;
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

async function act(path: string, method: string, done: string) {
  try {
    await api(path, method, method === 'POST' ? {} : undefined);
    await load();
    toast(done);
  } catch (error) {
    toastError(error);
  }
}

async function sendTest(row: Row) {
  try {
    const sent = await api<{ code: number }>('/api/deliveries/test', 'POST', { destinationId: row.id });
    await load();
    toast(t('tt.sent', { code: codeText(sent.code) }), {
      label: t('conn.openTimetable'),
      run: () => location.assign('/timetable.html'),
    });
  } catch (error) {
    toastError(error);
  }
}

function openMenu(button: HTMLElement, row: Row) {
  const path = `/api/destinations/${row.id}`;
  menu(button, [
    { label: t('dest.editAction'), run: () => editDestination(row, load) },
    {
      label: t('dest.rotate'),
      run: () =>
        confirmRemoval(
          t('dest.rotateTitle'),
          t('pop.rotate'),
          t('dest.rotate'),
          async () => {
            const { secret } = await api<{ secret: string }>(`${path}/rotate`, 'POST', {});
            await load();
            showSecret(secret);
          },
          false,
        ),
    },
    row.paused
      ? { label: t('dest.resume'), run: () => void act(`${path}/resume`, 'POST', t('dest.saved')) }
      : {
          label: t('dest.pause'),
          run: () =>
            confirmRemoval(t('dest.pauseTitle'), t('dest.pauseBody', { name: row.name }), t('dest.pauseConfirm'), () =>
              act(`${path}/pause`, 'POST', t('dest.saved')),
            ),
        },
    {
      label: t('dest.delete'),
      danger: true,
      run: () =>
        confirmRemoval(t('dest.deleteTitle'), t('dest.deleteBody', { name: row.name }), t('dest.delete'), () =>
          act(path, 'DELETE', t('dest.deleted')),
        ),
    },
  ]);
}

$('#main').innerHTML = `<div class="page-head">
    <div><h1>${t('dest.title')}</h1><p class="sub">${t('dest.sub')}</p></div>
    <div class="end"><div class="search"><label class="sr" for="q">${t('dest.search')}</label><input id="q" type="search" placeholder="${t('dest.search')}" autocomplete="off"></div>
    ${canManage ? `<button class="btn" id="add">${t('dest.add')}</button>` : ''}</div></div>
  <ul class="rows" id="list"></ul>`;

$('#list').addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-act]');
  if (!button) return;
  const action = button.dataset.act;
  if (action === 'new') return editDestination(null, load);
  if (action === 'clear') {
    query = '';
    $<HTMLInputElement>('#q').value = '';
    return render();
  }
  const row = rows.find((r) => r.id === button.closest('li')?.dataset.id);
  if (!row) return;
  if (action === 'test') void sendTest(row);
  else openMenu(button, row);
});
document.querySelector('#add')?.addEventListener('click', () => editDestination(null, load));
$('#q').addEventListener('input', (e) => {
  query = (e.target as HTMLInputElement).value;
  render();
});
await start();
