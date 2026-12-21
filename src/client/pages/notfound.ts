import { t } from '../i18n';
import { $ } from '../lib/dom';
import { publicShell } from '../lib/shell';

publicShell();
document.title = `${t('nf.title')} · Nuncia`;
$('#main').innerHTML = `<svg viewBox="0 0 600 120" role="img" aria-label="${t('nf.svg')}">
    <path class="nf-rail" d="M0 16H600M0 104H600"/><path class="nf-fail" d="M120 16L200 104L280 16"/>
    <path class="nf-wait" d="M280 16H600"/><path class="nf-fail" d="M190 94l20 20M210 94l-20 20"/></svg>
  <h1>${t('nf.title')}</h1><p>${t('nf.body')}</p><a class="btn" href="/">${t('nf.back')}</a>`;
