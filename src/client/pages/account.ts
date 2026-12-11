import { t } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { menu, toastError } from '../lib/overlay';
import { appShell } from '../lib/shell';
import { auditSection } from '../views/audit';
import { deleteWorkspace } from '../views/delete-workspace';
import { keysSection } from '../views/keys';
import { peopleSection } from '../views/people';
import { loadBilling, planSection, planSlot } from '../views/plan';

const session = await appShell();
const canManage = session.role === 'owner';
const canExport = session.role !== 'viewer';

const section = (id: string, title: string, content: string, extra = '') =>
  `<section class="block ${extra}" aria-labelledby="h-${id}"><h2 id="h-${id}">${title}</h2>${content}</section>`;

const search = (id: string, label: string) =>
  `<div class="search"><label class="sr" for="${id}">${label}</label><input id="${id}" type="search" placeholder="${label}" autocomplete="off"></div>`;

const people = `<div class="list-head flush">${search('qp', t('acc.searchPeople'))}<div class="end">${canManage ? `<button class="link-btn" id="invite">${t('acc.invite')}</button>` : ''}</div></div><ul class="people" id="people"></ul>`;
const keys = `<p class="muted">${t('acc.keysHint')}</p><div class="list-head flush">${search('qk', t('acc.searchKeys'))}<div class="end"><button class="link-btn" id="new-key">${t('acc.newKey')}</button></div></div><ul class="people" id="keys"></ul>`;
const data = `<p class="muted">${t('acc.dataHint')}</p><div class="inline"><a class="link-btn" href="/api/export/csv" download>${t('acc.csv')}</a><a class="link-btn" href="/api/export/json" download>${t('acc.json')}</a></div>`;
const audit = `${search('qa', t('acc.searchAudit'))}<ul class="audit" id="audit"></ul>`;
const close = `<button class="link-btn" id="more" aria-haspopup="menu" aria-expanded="false">${t('acc.options')}</button>`;

const billing = canManage ? await loadBilling() : null;
const role = t(`acc.role.${session.role}`).split(':')[0] ?? '';
$('#main').innerHTML = `<div class="page-head">
    <div><h1>${t('acc.title')}</h1><p class="sub">${t('acc.you', { workspace: esc(session.workspace), name: esc(session.name), role: role.toLowerCase() })}</p></div>
    <div class="end"><button class="link-btn" id="signout">${t('acc.signout')}</button></div></div>
  ${billing?.enabled ? section('plan', t('plan.title'), planSlot) : ''}
  ${section('people', t('acc.people'), people)}
  ${canManage ? section('keys', t('acc.keys'), keys) : ''}
  ${canExport ? section('data', t('acc.data'), data) : ''}
  ${section('audit', t('acc.audit'), audit, canManage ? '' : 'last')}
  ${canManage ? section('close', t('acc.close'), close, 'last') : ''}`;

$('#signout').addEventListener('click', async () => {
  await api('/api/auth/logout', 'POST', {}).catch(toastError);
  location.assign('/');
});

if (billing?.enabled) await planSection(billing);
const log = await auditSection();
await peopleSection(session, log);
if (canManage) {
  await keysSection(log);
  $('#more').addEventListener('click', (e) => {
    menu(e.currentTarget as HTMLElement, [{ label: t('acc.delete'), danger: true, run: deleteWorkspace }]);
  });
}
