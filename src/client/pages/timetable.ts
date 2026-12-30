/** Timetable controller: loads the data, keeps the view choices and redraws grid, list and drawer. */
import { t } from '../i18n';
import { reveal, drawChart } from '../chart/render';
import { windowRange } from '../chart/layout';
import { api, isAbort, latest } from '../lib/api';
import { $, $$, esc, reducedMotion } from '../lib/dom';
import { codeText, day } from '../lib/format';
import { toast, toastError } from '../lib/overlay';
import { appShell } from '../lib/shell';
import { closeDrawer, fetchDetail, openDrawer, type Detail } from '../views/inspector';
import { openFilterMenu, renderBulk, renderGlobal, renderRows } from '../views/list';
import { loadError } from '../lib/load-error';
import { board, pageHead, skeleton } from '../views/markup';
import { redeliverAll, sendTest } from '../views/send';
import { shareProof } from '../views/share';
import { initialView, lanesFor, listed, unfinished, weight, type Data } from '../views/state';

const REFRESH = 15_000;

const session = await appShell();
const canSend = session.role !== 'viewer';
const view = initialView();
const main = $('#main');
const drawer = $('#drawer');
const narrow = () => innerWidth < 700;
let data: Data = { now: Date.now(), destinations: [], messages: [] };
let offline = !navigator.onLine;
let fingerprint = '';
const boardRequest = latest();
const detailRequest = latest();

function draw() {
  const range = windowRange(data.now, view.span * 1000);
  drawChart($('#board'), {
    destinations: lanesFor(data, view, narrow()),
    messages: data.messages,
    ...range,
    now: data.now,
    selected: view.selected,
    activeAttempt: view.attempt,
    onPick: (id) => void select(id),
  });
}

function render() {
  draw();
  renderGlobal(data, view);
  renderRows(data, view, canSend);
  renderBulk(data, view, offline);
  const send = document.querySelector<HTMLButtonElement>('#send');
  if (send) send.disabled = offline;
}

/** Returns whether the board changed. A request overtaken by a newer one changes nothing. */
async function load() {
  let next: Data;
  try {
    next = await api<Data>('/api/timetable', 'GET', undefined, boardRequest());
  } catch (error) {
    if (isAbort(error)) return false;
    throw error;
  }
  const print = JSON.stringify([next.destinations, next.messages]);
  const changed = print !== fingerprint;
  data = next;
  fingerprint = print;
  return changed;
}

function showDrawer(detail: Detail) {
  openDrawer(drawer, detail, data.now, canSend, {
    close: () => void select(null),
    redeliver,
    refresh: async (id) => {
      await load();
      await select(id, false);
    },
    pick: (attempt) => {
      view.attempt = attempt;
      draw();
    },
  });
}

async function select(id: string | null, scroll = true) {
  const previous = view.selected;
  view.selected = id;
  view.attempt = null;
  const signal = detailRequest();
  if (!id) {
    closeDrawer(drawer);
    render();
    document.querySelector<HTMLElement>(`.row-btn[data-id="${previous}"]`)?.focus({ preventScroll: true });
    return;
  }
  try {
    const detail = await fetchDetail(id, signal);
    view.attempt = Math.max(0, detail.attempts.length - 1);
    showDrawer(detail);
    render();
  } catch (error) {
    if (isAbort(error)) return;
    view.selected = null;
    return toastError(error);
  }
  if (scroll) {
    const behavior = reducedMotion() ? 'auto' : 'smooth';
    // While the drawer is open the page is locked and the list column scrolls on its own.
    scrollTo({ top: 0, behavior });
    main.scrollTo({ top: 0, behavior });
  }
  reveal($('#board'), id);
  $('h2', drawer).focus({ preventScroll: true });
}

async function redeliver(id: string) {
  try {
    const { code } = await api<{ code: number }>(`/api/deliveries/${id}/redeliver`, 'POST', {});
    await load();
    await select(id, false);
    toast(t('in.redelivered', { code: codeText(code) }), { label: t('tt.receipt'), run: () => shareProof(id) });
  } catch (error) {
    toastError(error);
    await select(id, false);
  }
}

const afterSending = async (id?: string, code?: number) => {
  view.lane = '';
  await load();
  if (id && !listed(data, view).some((m) => m.id === id)) {
    view.filter = 'all';
  }
  render();
  if (id) reveal($('#board'), id);
  if (id && code !== undefined) {
    toast(t('tt.sent', { code: codeText(code) }), { label: t('tt.inspect'), run: () => void select(id) });
  }
};

const startTest = () => {
  const stuck = new Set(data.destinations.filter((d) => weight(data, d) > 0).map((d) => d.id));
  sendTest(data.destinations, afterSending, stuck, view.lane === 'attention' ? '' : view.lane);
};

function bindFilters() {
  $('#q').addEventListener('input', (e) => {
    view.query = (e.target as HTMLInputElement).value;
    renderRows(data, view, canSend);
  });
  $('#filter-btn').addEventListener('click', (e) => {
    openFilterMenu(e.currentTarget as HTMLElement, data, view, render);
  });
  $('#sort-toggle').addEventListener('click', () => {
    view.sort = view.sort === 'open' ? 'new' : 'open';
    render();
  });
  $('#chips').addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-rm]');
    if (!btn) return;
    const kind = btn.dataset.rm;
    if (kind === 'filter') view.filter = 'all';
    else if (kind === 'lane') view.lane = '';
    else if (kind === 'sort') view.sort = 'open';
    render();
  });
  $('#rows').addEventListener('click', (e) => {
    const target = e.target as Element;
    const row = target.closest<HTMLElement>('[data-id]');
    if (row) void select(row.dataset.id ?? null);
    else if (target.closest('#first')) startTest();
    else if (target.closest('#clear')) {
      Object.assign(view, { query: '', filter: 'all', lane: '' });
      $<HTMLInputElement>('#q').value = '';
      render();
    }
  });
  document
    .querySelector('#bulk')
    ?.addEventListener('click', () => redeliverAll(unfinished(data, view), () => afterSending()));
}

function bindGrid() {
  $('#span').addEventListener('change', (e) => {
    view.span = Number((e.target as HTMLSelectElement).value);
    draw();
  });
  $('#global').addEventListener('click', () => {
    view.lane = 'attention';
    render();
  });
  for (const button of $$('[data-view]')) {
    button.addEventListener('click', () => {
      $('#view').dataset.mode = button.dataset.view;
      for (const other of $$('[data-view]')) other.setAttribute('aria-pressed', String(other === button));
      if (button.dataset.view === 'grid') draw();
    });
  }
}

function watch() {
  const connection = () => {
    offline = !navigator.onLine;
    $('#offline').hidden = !offline;
    render();
  };
  addEventListener('online', connection);
  addEventListener('offline', connection);
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    render();
  });
  // Collapsing the sidebar or opening the drawer changes the room for the chart without resizing the window.
  new ResizeObserver(() => {
    if (document.querySelector('#board')) draw();
  }).observe(main);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && view.selected && !document.querySelector('dialog, .menu, .pop')) void select(null);
  });
  setInterval(async () => {
    if (document.hidden || offline || document.querySelector('dialog, .menu, .pop')) return;
    // Scheduled retries happen on the server; the open drawer is only rebuilt when something changed.
    if (!(await load().catch(() => false))) return;
    render();
    if (view.selected) await select(view.selected, false);
  }, REFRESH);
}

async function start() {
  const subtitle = `${esc(session.workspace)} · ${day(Date.now())} · UTC`;
  main.innerHTML = `${pageHead(subtitle, canSend)}<div id="view">${skeleton()}</div>`;
  try {
    await load();
  } catch {
    $('#view').innerHTML = loadError(t('tt.error'), t('tt.errorBody'));
    $('#again').addEventListener('click', () => void start());
    return;
  }
  $('#view').innerHTML = board(canSend);
  $('#view').dataset.mode = narrow() ? 'list' : 'grid';
  for (const button of $$('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === $('#view').dataset.mode));
  }
  document.querySelector('#send')?.addEventListener('click', startTest);
  bindFilters();
  bindGrid();
  await document.fonts.ready;
  render();
  const open = new URLSearchParams(location.search).get('open');
  if (open && data.messages.some((m) => m.id === open)) await select(open, false);
}

$('#offline').textContent = t('tt.offline');
$('#offline').hidden = !offline;
await start();
watch();
