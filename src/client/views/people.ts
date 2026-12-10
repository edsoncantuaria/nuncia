import { lang, t } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { check, field, rules } from '../lib/form';
import type { Session } from '../lib/model';
import { copy, dialog, menu, showFieldErrors, toast, toastError } from '../lib/overlay';
import { confirmRemoval } from './confirm';

interface Member {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'operator' | 'viewer';
}

function inviteDialog(done: () => Promise<void>) {
  const roles = (['viewer', 'operator'] as const)
    .map((r) => `<option value="${r}">${t(`acc.role.${r}`)}</option>`)
    .join('');
  dialog({
    title: t('acc.invite'),
    body: `${field({ name: 'name', label: t('acc.inviteName'), maxlength: 80 })}${field({ name: 'email', label: t('acc.inviteEmail'), type: 'email', maxlength: 160 })}
      <div class="field"><label for="role">${t('acc.inviteRole')}</label><select id="role">${roles}</select></div>`,
    confirm: t('acc.inviteSend'),
    submit: async (node) => {
      const value = {
        name: $<HTMLInputElement>('#f-name', node).value,
        email: $<HTMLInputElement>('#f-email', node).value,
      };
      const errors = check(value, { name: rules.name, email: rules.email });
      showFieldErrors($('form', node), errors);
      if (Object.keys(errors).length) return false;
      const role = $<HTMLSelectElement>('#role', node).value;
      const result = await api<{ mailed: boolean; link?: string }>('/api/members', 'POST', { ...value, role, lang });
      await done();
      if (result.mailed) return toast(t('acc.invited'));
      handOver(result.link ?? '');
    },
  });
}

function handOver(link: string) {
  const node = dialog({
    title: t('acc.invite'),
    body: `<p>${t('acc.inviteLink')}</p><pre tabindex="0">${esc(link)}</pre><button type="button" class="link-btn" data-copy>${t('copy')}</button>`,
  });
  $('[data-copy]', node).addEventListener('click', () => void copy(link));
}

export async function peopleSection(session: Session, changed: () => Promise<void>) {
  const canManage = session.role === 'owner';
  let members: Member[] = [];
  let query = '';
  const render = () => {
    const found = members.filter((m) => `${m.name} ${m.email} ${m.role}`.toLowerCase().includes(query.toLowerCase()));
    $('#people').innerHTML =
      found
        .map((m) => {
          const actions =
            canManage && m.role !== 'owner'
              ? `<button class="icon-btn" data-id="${m.id}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('more', { name: m.name }))}">⋯</button>`
              : '<span></span>';
          return `<li><div><strong>${esc(m.name)}</strong><p class="small muted">${esc(m.email)}</p></div><span class="small">${t(`acc.role.${m.role}`)}</span>${actions}</li>`;
        })
        .join('') || `<li><div><p>${t('acc.nobody')}</p></div></li>`;
  };
  const load = async () => {
    members = await api<Member[]>('/api/members');
    render();
  };
  const done = async () => {
    await load();
    await changed();
  };
  const setRole = async (m: Member, role: 'operator' | 'viewer') => {
    try {
      await api(`/api/members/${m.id}`, 'PUT', { role });
      await done();
    } catch (error) {
      toastError(error);
    }
  };
  $('#people').addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-id]');
    const member = members.find((m) => m.id === button?.dataset.id);
    if (!button || !member) return;
    const other = member.role === 'viewer' ? 'operator' : 'viewer';
    menu(button, [
      {
        label: t(other === 'operator' ? 'acc.makeOperator' : 'acc.makeViewer'),
        run: () => void setRole(member, other),
      },
      {
        label: t('acc.remove'),
        danger: true,
        run: () =>
          confirmRemoval(
            t('acc.removeTitle'),
            t('acc.removeBody', { name: member.name }),
            t('acc.remove'),
            async () => {
              await api(`/api/members/${member.id}`, 'DELETE');
              await done();
            },
          ),
      },
    ]);
  });
  document.querySelector('#invite')?.addEventListener('click', () => inviteDialog(done));
  $('#qp').addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    render();
  });
  await load().catch(toastError);
}
