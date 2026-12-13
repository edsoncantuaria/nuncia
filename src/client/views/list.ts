/** The list under the grid: the text equivalent of every trip, with filter chips and the bulk action. */
import { t, type Key } from '../i18n';
import { $, esc } from '../lib/dom';
import { clock } from '../lib/format';
import { badge, standing, type Message } from '../lib/model';
import { menu, type MenuItem } from '../lib/overlay';
import { countFor, listed, scopedMessages, unfinished, weight, type Data, type StatusFilter, type View } from './state';

function trajectory(m: Message): string {
  const last = m.attempts.at(-1);
  if (!last) return `<span class="traj wait">out ⇢ …</span>`;
  if (last.code >= 200 && last.code < 300) {
    return `<span class="traj ok">out → ${last.code} in</span> <span class="muted">· ${last.ms} ms</span>`;
  }
  return `<span class="traj bad">out ⇥ ${last.code || '—'}</span> <span class="muted">· ${last.ms} ms</span>`;
}

function row(data: Data, view: View, m: Message): string {
  const destination = data.destinations.find((d) => d.id === m.destinationId);
  const unit = m.attempts.length === 1 ? t('tt.attempt') : t('tt.attempts');
  return `<tr class="${m.id === view.selected ? 'selected' : ''}">
    <td class="c-time mono">${clock(m.createdAt)}</td>
    <td class="c-event"><button class="row-btn mono" data-id="${m.id}">${esc(m.type)}</button></td>
    <td class="c-dest">${esc(destination?.name ?? '')}</td>
    <td class="c-status">${badge(m)}</td>
    <td class="c-tries num mono">${m.attempts.length} <span class="unit">${unit}</span></td>
    <td class="c-ms num mono">${trajectory(m)}</td></tr>`;
}

function emptyRow(data: Data, view: View, canSend: boolean): string {
  let inner = `<p>${t('tt.nomatch')}</p><button type="button" class="link-btn" id="clear">${t('tt.clear')}</button>`;
  if (!data.destinations.length) {
    inner = `<p><strong>${t('tt.noDest')}</strong></p><a class="btn" href="/destinations">${t('tt.addDest')}</a>`;
  } else if (!data.messages.length) {
    const first = canSend ? `<button type="button" class="btn" id="first">${t('tt.first')}</button>` : '';
    inner = `<p><strong>${t('tt.empty')}</strong> ${t('tt.emptyHint')}</p>${first}`;
  } else if (view.filter === 'open' && !view.query && !view.lane) {
    inner = `<p><strong>${t('tt.allSettled')}</strong></p><button type="button" class="link-btn" id="clear">${t('tt.showAll', { n: data.messages.length })}</button>`;
  }
  return `<tr><td colspan="6" class="empty-row">${inner}</td></tr>`;
}

function chip(kind: string, label: string, count?: number): string {
  const n = count !== undefined ? ` <span class="mono chip-n">${count}</span>` : '';
  return `<span class="chip" data-chip="${kind}"><span>${esc(label)}${n}</span><button type="button" class="chip-x" data-rm="${kind}" aria-label="${esc(t('tt.removeFilter', { name: label }))}">×</button></span>`;
}

export function renderChips(data: Data, view: View) {
  const scoped = scopedMessages(data, view);
  const parts: string[] = [];
  if (view.filter !== 'all') {
    const label = t(`tt.filter.${view.filter}` as Key);
    parts.push(chip('filter', label, countFor(scoped, view.filter)));
  }
  if (view.lane) {
    const label =
      view.lane === 'attention'
        ? t('tt.attention', { n: data.destinations.filter((d) => weight(data, d) > 0).length })
        : (data.destinations.find((d) => d.id === view.lane)?.name ?? view.lane);
    parts.push(chip('lane', label));
  }
  if (view.sort !== 'open') {
    parts.push(chip('sort', t('tt.sort.new')));
  }
  $('#chips').innerHTML = parts.join('');
}

export function openFilterMenu(button: HTMLElement, data: Data, view: View, onChange: () => void) {
  const scoped = scopedMessages(data, view);
  const statuses: StatusFilter[] = ['open', 'failed', 'retrying', 'delivered', 'all'];
  const items: MenuItem[] = [
    { label: t('tt.filter'), heading: true, run: () => {} },
    ...statuses.map((f) => ({
      label: `${t(`tt.filter.${f}` as Key)} (${countFor(scoped, f)})`,
      active: view.filter === f,
      run: () => {
        view.filter = f;
        onChange();
      },
    })),
  ];

  if (data.destinations.length > 0) {
    const stuck = data.destinations.filter((d) => weight(data, d) > 0);
    items.push({ label: t('tt.lanes'), heading: true, run: () => {} });
    items.push({
      label: t('tt.all', { n: data.destinations.length }),
      active: view.lane === '',
      run: () => {
        view.lane = '';
        onChange();
      },
    });
    if (stuck.length > 0) {
      items.push({
        label: t('tt.attention', { n: stuck.length }),
        active: view.lane === 'attention',
        run: () => {
          view.lane = 'attention';
          onChange();
        },
      });
    }
    for (const d of data.destinations) {
      items.push({
        label: d.name,
        active: view.lane === d.id,
        run: () => {
          view.lane = d.id;
          onChange();
        },
      });
    }
  }

  items.push(
    { label: t('tt.sort'), heading: true, run: () => {} },
    {
      label: t('tt.sort.open'),
      active: view.sort === 'open',
      run: () => {
        view.sort = 'open';
        onChange();
      },
    },
    {
      label: t('tt.sort.new'),
      active: view.sort === 'new',
      run: () => {
        view.sort = 'new';
        onChange();
      },
    },
  );

  menu(button, items);
}

export function renderRows(data: Data, view: View, canSend: boolean) {
  const found = listed(data, view);
  $('#rows').innerHTML = found.map((m) => row(data, view, m)).join('') || emptyRow(data, view, canSend);
  renderChips(data, view);
}

export function renderBulk(data: Data, view: View, offline: boolean) {
  const button = document.querySelector<HTMLButtonElement>('#bulk');
  if (!button) return;
  const n = unfinished(data, view).length;
  button.hidden = n === 0;
  button.textContent = t('tt.bulk', { n });
  button.disabled = offline || n === 0;
}

/** Failures elsewhere stay visible while the grid shows a single destination. */
export function renderGlobal(data: Data, view: View) {
  const all = standing(data.messages);
  const button = $<HTMLButtonElement>('#global');
  button.hidden = !all.open || !view.lane || view.lane === 'attention';
  button.className = `global-state ${all.cls}`;
  button.textContent = t('tt.global', { text: all.text });
}
