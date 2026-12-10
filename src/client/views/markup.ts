/** Static markup of the timetable page. */
import { t } from '../i18n';

const spans: [number, string][] = [
  [900, '15 m'],
  [3600, '1 h'],
  [21600, '6 h'],
  [86400, '24 h'],
];

export function pageHead(subtitle: string, canSend: boolean): string {
  const windows = spans
    .map(([s, label]) => `<button data-span="${s}" aria-pressed="${s === 21600}">${label}</button>`)
    .join('');
  const send = canSend ? `<button class="btn" id="send"><span>${t('tt.send')}</span></button>` : '';
  return `<div class="page-head tt-head">
    <div><h1>${t('tt.title')}</h1><p class="sub">${subtitle}</p></div>
    <div class="end"><div class="windows" role="group" aria-label="${t('tt.window')}">${windows}</div>${send}</div>
  </div>`;
}

const finalIcon = `<svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><path class="final" d="M3 1l4 12M4 10l6 6M10 10l-6 6"/></svg>`;

function legend(): string {
  return `<div class="legend-row small">
    <span class="key"><span class="st delivered">${t('legend.delivered')}</span><span class="st retrying">${t('legend.retrying')}</span>
      <span class="st failed">${t('legend.failed')}</span><span class="muted">${t('legend.count')}</span>
      <span class="muted final-key">${finalIcon} ${t('legend.final')}</span><span class="muted rails-key">${t('legend.rails')}</span></span>
    <div class="view-bar">
      <div class="view-toggle" role="group" aria-label="${t('tt.view')}"><button data-view="grid" aria-pressed="true">${t('tt.grid')}</button><button data-view="list" aria-pressed="false">${t('tt.list')}</button></div>
      <label class="lane-filter"><span class="sr">${t('tt.lanes')}</span><select id="lane"></select></label>
      <button class="info" data-pop="scale" aria-label="${t('pop.scale')}" aria-expanded="false"></button>
    </div>
    <button class="global-state" id="global" hidden></button>
  </div>`;
}

function listHead(canSend: boolean): string {
  const filters = (['all', 'delivered', 'retrying', 'failed'] as const)
    .map(
      (f) =>
        `<button data-f="${f}" aria-pressed="${f === 'all'}">${t(`tt.filter.${f}`)} <span class="n"></span></button>`,
    )
    .join('');
  const bulk = canSend ? `<div class="end"><button class="link-btn" id="bulk"></button></div>` : '';
  return `<div class="list-head">
    <div class="search"><label class="sr" for="q">${t('tt.search')}</label><input id="q" type="search" placeholder="${t('tt.search')}" autocomplete="off"></div>
    <div class="filters" role="group" aria-label="${t('tt.filter')}">${filters}</div>
    <label class="sort small">${t('tt.sort')} <select id="sort"><option value="open">${t('tt.sort.open')}</option><option value="new">${t('tt.sort.new')}</option></select></label>
    ${bulk}</div>`;
}

export function board(canSend: boolean): string {
  const columns = (['sent', 'event', 'destination', 'status', 'attempts', 'response'] as const)
    .map((c) => `<th${c === 'attempts' || c === 'response' ? ' class="num"' : ''}>${t(`tt.col.${c}`)}</th>`)
    .join('');
  return `${legend()}<div class="board-wrap" id="board"></div>${listHead(canSend)}
    <table><thead><tr>${columns}</tr></thead><tbody id="rows"></tbody></table>`;
}

export const skeleton = () =>
  `<div class="skeleton" role="status" aria-label="${t('tt.loading')}"><i></i><i></i><i></i><i></i><span class="muted">${t('tt.loading')}</span></div>`;

export const loadError = () =>
  `<div class="state bad" role="alert"><h2>${t('tt.error')}</h2><p>${t('tt.errorBody')}</p><button class="btn" id="again">${t('retry')}</button></div>`;
