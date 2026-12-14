import { createMorph } from 'morphicons/dom';

/** Custom listbox that replaces the visible native select on every screen.
 * The native element stays in the DOM (hidden) as the form value holder, so
 * existing change handlers and validation keep working unchanged. */

function labelFor(select: HTMLSelectElement): string {
  if (select.getAttribute('aria-label')) return select.getAttribute('aria-label') ?? '';
  if (select.id) {
    const label = document.querySelector(`label[for="${CSS.escape(select.id)}"]`);
    if (label?.textContent) return label.textContent.trim();
  }
  const host = select.closest('label');
  return host?.querySelector('.sr')?.textContent?.trim() ?? host?.childNodes[0]?.textContent?.trim() ?? '';
}

function enhance(select: HTMLSelectElement) {
  if (select.dataset.uiSelect) return;
  select.dataset.uiSelect = '1';
  const wrap = document.createElement('span');
  wrap.className = 'ui-select';
  select.before(wrap);
  wrap.append(select);
  select.classList.add('ui-select-native');
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ui-select-btn';
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  const name = labelFor(select);
  if (name) button.setAttribute('aria-label', name);
  const text = document.createElement('span');
  text.className = 'ui-select-text';
  const caret = document.createElement('span');
  caret.className = 'ui-select-caret';
  caret.setAttribute('aria-hidden', 'true');
  caret.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  button.append(text, caret);
  // Chevron de estado com morph de mola (morphicons 2.0.2, sem CDN);
  // reducedMotion user respeita o sistema operacional.
  const chevron = createMorph(caret.querySelector('path') as SVGPathElement, 'm6 9 6 6 6-6', {
    reducedMotion: 'user',
    strokeWidth: 2.9,
  });

  const list = document.createElement('ul');
  list.className = 'ui-select-list';
  list.setAttribute('role', 'listbox');
  if (name) list.setAttribute('aria-label', name);
  list.hidden = true;
  wrap.append(button, list);

  const sync = () => {
    text.textContent = select.selectedOptions[0]?.textContent ?? '';
    if (name) button.setAttribute('aria-label', `${name}: ${text.textContent}`);
    button.disabled = select.disabled;
    list.replaceChildren(
      ...[...select.options].map((option) => {
        const item = document.createElement('li');
        item.setAttribute('role', 'option');
        item.tabIndex = -1;
        item.dataset.value = option.value;
        item.setAttribute('aria-selected', String(option.selected));
        item.className = option.selected ? 'selected' : '';
        item.textContent = option.textContent;
        item.addEventListener('click', () => choose(option.value));
        return item;
      }),
    );
  };
  const close = (focus = false) => {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    chevron.morphTo('m6 9 6 6 6-6');
    if (focus) button.focus();
  };
  const open = () => {
    sync();
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    chevron.morphTo('m6 15 6-6 6 6');
    list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  };
  const choose = (value: string) => {
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    sync();
    close(true);
  };

  button.addEventListener('click', () => (list.hidden ? open() : close()));
  button.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      open();
    }
  });
  list.addEventListener('keydown', (event) => {
    const items = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') close(true);
    else if (event.key === 'ArrowDown') items[Math.min(at + 1, items.length - 1)]?.focus();
    else if (event.key === 'ArrowUp') items[Math.max(at - 1, 0)]?.focus();
    else if (event.key === 'Home') items[0]?.focus();
    else if (event.key === 'End') items.at(-1)?.focus();
    else if (event.key === 'Enter' || event.key === ' ') {
      const value = (document.activeElement as HTMLElement)?.dataset.value;
      if (value !== undefined) choose(value);
    } else return;
    event.preventDefault();
  });
  document.addEventListener('click', (event) => {
    if (!wrap.contains(event.target as Node)) close();
  });
  select.addEventListener('change', sync);
  new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributes: true });
  const label = select.id ? document.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
  label?.addEventListener('click', (event) => {
    event.preventDefault();
    button.focus();
  });
  sync();
}

let installed = false;
export function installSelects() {
  if (installed) return;
  installed = true;
  const scan = (root: ParentNode) => root.querySelectorAll?.('select').forEach((s) => enhance(s as HTMLSelectElement));
  scan(document);
  new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes)
        if (node instanceof HTMLElement) {
          if (node instanceof HTMLSelectElement) enhance(node);
          scan(node);
        }
  }).observe(document.body, { childList: true, subtree: true });
}
