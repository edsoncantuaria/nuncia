import { t } from '../i18n';
import { api } from '../lib/api';
import { $, $$, esc } from '../lib/dom';
import { check, field, rules } from '../lib/form';
import type { Destination } from '../lib/model';
import { copy, dialog, showFieldErrors, toast } from '../lib/overlay';
import { EVENT_TYPES } from '../../domain/event-types';

const COMMON: readonly string[] = EVENT_TYPES;

function body(d: Destination | null): string {
  const boxes = EVENT_TYPES.map(
    (type) =>
      `<label class="check"><input type="checkbox" name="type" value="${type}"${d?.types.includes(type) ? ' checked' : ''}><span class="mono">${type}</span></label>`,
  ).join('');
  const custom = d?.types.filter((type) => !COMMON.includes(type)).join(', ') ?? '';
  return `${field({ name: 'name', label: t('dest.name'), value: d?.name, maxlength: 80 })}
    ${field({ name: 'url', label: t('dest.url'), type: 'url', value: d?.url, maxlength: 500 })}
    <div class="field" data-name="types"><fieldset class="types"><legend class="legend">${t('dest.types')}</legend>${boxes}</fieldset><span class="err" aria-live="polite"></span></div>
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

export function editDestination(current: Destination | null, done: () => Promise<void>) {
  dialog({
    title: current ? t('dest.edit') : t('dest.add'),
    body: body(current),
    confirm: current ? t('dest.save') : t('dest.add'),
    submit: async (node) => {
      const value = read(node);
      const errors = check(
        { name: value.name, url: value.url },
        { name: rules.name, url: (v) => (/^https?:\/\/\S+$/.test(v) ? null : 'url_invalid') },
      );
      if (!value.types.length) errors.types = 'types_required';
      showFieldErrors($('form', node), errors);
      if (Object.keys(errors).length) return false;
      const created = current
        ? await api<{ secret?: string }>(`/api/destinations/${current.id}`, 'PUT', value)
        : await api<{ secret?: string }>('/api/destinations', 'POST', value);
      await done();
      toast(t('dest.saved'));
      if (created.secret) showSecret(created.secret);
      return true;
    },
  });
}
