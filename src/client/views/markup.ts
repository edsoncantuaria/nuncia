/** Static markup of the timetable page. */
import { t, type Key } from '../i18n';

const spans: [number, Key][] = [
  [900, 'tt.span.15m'],
  [3600, 'tt.span.1h'],
  [21600, 'tt.span.6h'],
  [86400, 'tt.span.24h'],
];

export function pageHead(subtitle: string, canSend: boolean): string {
  const options = spans
    .map(([s, key]) => `<option value="${s}"${s === 21600 ? ' selected' : ''}>${t(key)}</option>`)
    .join('');
  const send = canSend ? `<button class="btn" id="send"><span>${t('tt.send')}</span></button>` : '';
  return `<div class="page-head tt-head">
    <div><h1>${t('tt.title')}</h1><p class="sub">${subtitle}</p></div>
    <div class="end"><div class="windows"><label class="sr" for="span">${t('tt.window')}</label><select id="span">${options}</select></div>${send}</div>
  </div>`;
}

function mobileTabs(): string {
  return `<div class="mobile-bar">
    <div class="view-toggle" role="group" aria-label="${t('tt.view')}">
      <button type="button" data-view="list" aria-pressed="true">${t('tt.list')}</button>
      <button type="button" data-view="grid" aria-pressed="false">${t('tt.showChart')}</button>
    </div>
  </div>`;
}

function legend(): string {
  return `<div class="legend-row small">
    <div class="view-bar">
      <button class="info" data-pop="scale" aria-label="${t('pop.scale')}" aria-expanded="false"></button>
    </div>
    <button class="global-state" id="global" hidden></button>
  </div>`;
}

function listHead(canSend: boolean): string {
  const bulk = canSend
    ? `<div class="end"><button type="button" class="link-btn" id="bulk" hidden></button></div>`
    : '';
  return `<div class="list-head">
    <div class="search-bar">
      <div class="search-field">
        <div class="chips" id="chips" aria-label="${t('tt.filter')}"></div>
        <label class="sr" for="q">${t('tt.search')}</label>
        <input id="q" type="search" placeholder="${t('tt.search')}" autocomplete="off">
      </div>
      <button type="button" class="link-btn filter-btn" id="filter-btn" aria-haspopup="menu" aria-expanded="false">${t('tt.addFilter')}</button>
      <button type="button" class="link-btn" id="sort-toggle" aria-pressed="false">${t('tt.sort.open')}</button>
    </div>
    ${bulk}</div>`;
}

export function board(canSend: boolean): string {
  const columns = (['sent', 'event', 'destination', 'status', 'attempts', 'response'] as const)
    .map((c) => `<th${c === 'attempts' || c === 'response' ? ' class="num"' : ''}>${t(`tt.col.${c}`)}</th>`)
    .join('');
  return `${mobileTabs()}${legend()}<div class="board-wrap" id="board"></div>${listHead(canSend)}
    <table><thead><tr>${columns}</tr></thead><tbody id="rows"></tbody></table>`;
}

export const skeleton = () =>
  `<div class="skeleton" role="status" aria-label="${t('tt.loading')}"><i></i><i></i><i></i><i></i><span class="muted">${t('tt.loading')}</span></div>`;

export const loadError = () =>
  `<div class="state bad" role="alert"><h2>${t('tt.error')}</h2><p>${t('tt.errorBody')}</p><button class="btn" id="again">${t('retry')}</button></div>`;
