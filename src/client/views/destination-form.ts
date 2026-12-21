import { t } from '../i18n';
import { api } from '../lib/api';
import { $, $$, esc } from '../lib/dom';
import { check, field, rules } from '../lib/form';
import type { Destination } from '../lib/model';
import { copy, dialog, showFieldErrors, toast } from '../lib/overlay';
import {
  DESTINATION_TEMPLATE_LIST,
  DESTINATION_TEMPLATES,
  ECOSYSTEM_EVENTS,
  type DestinationTemplateId,
} from '../../domain/ecosystem';
import { EVENT_TYPES } from '../../domain/event-types';

const KNOWN = new Set<string>([...EVENT_TYPES, ...ECOSYSTEM_EVENTS]);

function checkboxes(types: readonly string[], selected: readonly string[] | undefined): string {
  return types
    .map(
      (type) =>
        `<label class="check"><input type="checkbox" name="type" value="${type}"${selected?.includes(type) ? ' checked' : ''}><span class="mono">${type}</span></label>`,
    )
    .join('');
}

function templatePicker(): string {
  const buttons = [
    `<button type="button" class="tpl-opt" data-tpl="" aria-pressed="true">${esc(t('dest.templateCustom'))}</button>`,
    ...DESTINATION_TEMPLATE_LIST.map(
      (tpl) =>
        `<button type="button" class="tpl-opt" data-tpl="${tpl.id}" aria-pressed="false">${esc(tpl.name)}</button>`,
    ),
  ].join('');
  return `<div class="field" data-name="template">
    <span class="legend">${esc(t('dest.template'))}</span>
    <div class="tpl-picker" role="group" aria-label="${esc(t('dest.template'))}">${buttons}</div>
    <span class="err" aria-live="polite"></span>
  </div>`;
}

function body(d: Destination | null): string {
  const ecoBoxes = checkboxes(ECOSYSTEM_EVENTS, d?.types);
  const commonBoxes = checkboxes(EVENT_TYPES, d?.types);
  const custom = d?.types.filter((type) => !KNOWN.has(type)).join(', ') ?? '';
  return `${d ? '' : templatePicker()}
    ${field({ name: 'name', label: t('dest.name'), value: d?.name, maxlength: 80 })}
    ${field({ name: 'url', label: t('dest.url'), type: 'url', value: d?.url, maxlength: 500 })}
    <div class="field" data-name="types">
      <span class="legend">${esc(t('dest.types'))}</span>
      <fieldset class="types types-group"><legend class="types-sub">${esc(t('dest.typesEcosystem'))}</legend>${ecoBoxes}</fieldset>
      <fieldset class="types types-group"><legend class="types-sub">${esc(t('dest.typesCommon'))}</legend>${commonBoxes}</fieldset>
      <span class="err" aria-live="polite"></span>
    </div>
    ${field({ name: 'custom', label: t('dest.custom'), value: custom, maxlength: 400 })}`;
}

export function showSecret(secret: string) {
  const node = dialog({
    title: t('dest.secretTitle'),
    body: `<p>${t('dest.secretBody')}</p><pre tabindex="0" id="secret">${esc(secret)}</pre><button type="button" class="link-btn" id="copy-secret">${t('copy')}</button>`,
  });
  $('#copy-secret', node).addEventListener('click', () => void copy(secret));
}

function read(node: HTMLElement) {
  const checked = $$<HTMLInputElement>('input[name=type]:checked', node).map((c) => c.value);
  const custom = $<HTMLInputElement>('#f-custom', node)
    .value.split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  return {
    name: $<HTMLInputElement>('#f-name', node).value,
    url: $<HTMLInputElement>('#f-url', node).value.trim(),
    types: [...new Set([...checked, ...custom])],
  };
}

function wireTemplates(node: HTMLElement, onSelect: (id: DestinationTemplateId | '') => void) {
  const buttons = $$<HTMLButtonElement>('.tpl-opt', node);
  if (!buttons.length) return;
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const id = (btn.dataset.tpl ?? '') as DestinationTemplateId | '';
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === btn));
      onSelect(id);
      if (!id) return;
      const tpl = DESTINATION_TEMPLATES[id];
      $<HTMLInputElement>('#f-name', node).value = tpl.name;
      $<HTMLInputElement>('#f-url', node).value = `https://${tpl.id}.${t('dest.templateHost')}${tpl.inboundPath}`;
      const selected = new Set<string>(tpl.events);
      for (const box of $$<HTMLInputElement>('input[name=type]', node)) {
        box.checked = selected.has(box.value);
      }
    });
  }
}

export function editDestination(current: Destination | null, done: () => Promise<void>) {
  let template: DestinationTemplateId | '' = '';
  const node = dialog({
    title: current ? t('dest.edit') : t('dest.add'),
    body: body(current),
    confirm: current ? t('dest.save') : t('dest.add'),
    submit: async (dlg) => {
      const value = read(dlg);
      const errors = check(
        { name: value.name, url: value.url },
        { name: rules.name, url: (v) => (/^https?:\/\/\S+$/.test(v) ? null : 'url_invalid') },
      );
      if (!value.types.length) errors.types = 'types_required';
      showFieldErrors($('form', dlg), errors);
      if (Object.keys(errors).length) return false;
      const payload = !current && template ? { ...value, template } : value;
      const created = current
        ? await api<{ secret?: string }>(`/api/destinations/${current.id}`, 'PUT', value)
        : await api<{ secret?: string }>('/api/destinations', 'POST', payload);
      await done();
      toast(t('dest.saved'));
      if (created.secret) showSecret(created.secret);
      return true;
    },
  });
  if (!current) wireTemplates(node, (id) => (template = id));
}
