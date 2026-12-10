/** The list under the grid: the text equivalent of every trip, with counts and the bulk action. */
import { t } from '../i18n';
import { $, $$, esc } from '../lib/dom';
import { clock } from '../lib/format';
import { badge, standing, type Message } from '../lib/model';
import { countFor, listed, scopedMessages, unfinished, weight, type Data, type View } from './state';

function row(data: Data, view: View, m: Message): string {
  const destination = data.destinations.find((d) => d.id === m.destinationId);
  const last = m.attempts.at(-1);
  const unit = m.attempts.length === 1 ? t('tt.attempt') : t('tt.attempts');
  return `<tr class="${m.id === view.selected ? 'selected' : ''}">
    <td class="c-time mono">${clock(m.createdAt)}</td>
    <td class="c-event"><button class="row-btn mono" data-id="${m.id}">${esc(m.type)}</button></td>
    <td class="c-dest">${esc(destination?.name ?? '')}</td>
    <td class="c-status">${badge(m)}</td>
    <td class="c-tries num">${m.attempts.length} <span class="unit">${unit}</span></td>
    <td class="c-ms num mono">${last ? `${last.code || '—'} · ${last.ms} ms` : '—'}</td></tr>`;
}

function emptyRow(data: Data, canSend: boolean): string {
  let inner = `<p>${t('tt.nomatch')}</p><button class="link-btn" id="clear">${t('tt.clear')}</button>`;
  if (!data.destinations.length)
    inner = `<p><strong>${t('tt.noDest')}</strong></p><a class="link-btn" href="/destinations">${t('tt.addDest')}</a>`;
  else if (!data.messages.length) {
    const first = canSend ? `<button class="link-btn" id="first">${t('tt.first')}</button>` : '';
    inner = `<p><strong>${t('tt.empty')}</strong> ${t('tt.emptyHint')}</p>${first}`;
  }
  return `<tr><td colspan="6" class="empty-row">${inner}</td></tr>`;
}

export function renderRows(data: Data, view: View, canSend: boolean) {
  const found = listed(data, view);
  $('#rows').innerHTML = found.map((m) => row(data, view, m)).join('') || emptyRow(data, canSend);
  const scoped = scopedMessages(data, view);
  for (const button of $$('[data-f]')) {
    $('.n', button).textContent = String(countFor(scoped, button.dataset.f as View['filter']));
    button.setAttribute('aria-pressed', String(button.dataset.f === view.filter));
  }
}

export function renderBulk(data: Data, view: View, offline: boolean) {
  const button = document.querySelector<HTMLButtonElement>('#bulk');
  if (!button) return;
  const n = unfinished(data, view).length;
  button.textContent = t('tt.bulk', { n });
  button.disabled = offline || n === 0;
}

export function renderPicker(data: Data, view: View) {
  const option = (value: string, label: string) =>
    `<option value="${value}"${view.lane === value ? ' selected' : ''}>${esc(label)}</option>`;
  const group = (label: string, list: Data['destinations']) =>
    list.length ? `<optgroup label="${esc(label)}">${list.map((d) => option(d.id, d.name)).join('')}</optgroup>` : '';
  const stuck = data.destinations.filter((d) => weight(data, d) > 0);
  $('#lane').innerHTML =
    option('', t('tt.all', { n: data.destinations.length })) +
    option('attention', t('tt.attention', { n: stuck.length })) +
    group(t('tt.stuckGroup'), stuck) +
    group(
      t('tt.okGroup'),
      data.destinations.filter((d) => weight(data, d) === 0),
    );
}

/** Failures elsewhere stay visible while the grid shows a single destination. */
export function renderGlobal(data: Data, view: View) {
  const all = standing(data.messages);
  const button = $<HTMLButtonElement>('#global');
  button.hidden = !all.open || !view.lane || view.lane === 'attention';
  button.className = `global-state ${all.cls}`;
  button.textContent = t('tt.global', { text: all.text });
}
