import { BACKOFF, MAX_ATTEMPTS } from '../../domain/retry';
import { LIMITS, type PlanId } from '../../domain/plans';
import { t, type Key } from '../i18n';
import { icon } from '../lib/icons';
import { waitText } from './console-run';

const info = (pop: string, label: string) =>
  `<button class="info" data-pop="${pop}" aria-label="${label}" aria-expanded="false"></button>`;

function story(): string {
  const headers = ['id', 'timestamp', 'signature']
    .map((name) => `<div><dt>webhook-${name}</dt><dd data-signed="${name}"></dd></div>`)
    .join('');
  return `<section class="hero" id="story" aria-labelledby="headline">
    <div class="spec-head"><div><p class="seal mono">STANDARD WEBHOOKS · HMAC-SHA256</p><h1 id="headline">${t('land.title')}</h1>
    <p class="lead">${t('land.lead')}</p><p class="cta"><a class="btn" href="/register">${t('land.start')}${icon('arrow-right', 16)}</a><a class="btn ghost" href="/docs">${t('land.verify.link')}</a></p></div>
    <div class="signed"><h2>${t('con.sig')} · ${t('con.example')}</h2><dl class="mono">${headers}</dl></div></div>
    <div id="console"></div></section>`;
}

function proof(): string {
  const list = (kind: 'sees' | 'never', mark: 'check' | 'ban') =>
    `<div><h3>${t(`land.proof.${kind}`)}</h3><ul class="marks ${kind}">${([1, 2, 3] as const)
      .map((n) => `<li>${icon(mark, 16)}${t(`land.proof.${kind === 'sees' ? 's' : 'n'}${n}` as Key)}</li>`)
      .join('')}</ul></div>`;
  return `<section class="band enter" id="proof"><div class="split"><div><p class="kicker mono">${t('nav.proof')}</p><h2>${t('land.proof.title')}</h2><p>${t('land.proof.body')}</p>
    <a class="link-btn" href="/proof#sample">${icon('receipt', 16)}${t('land.proof.link')}</a></div>
    <div class="sheet" aria-label="${t('land.proof.label')}">${list('sees', 'check')}${list('never', 'ban')}</div></div></section>`;
}

function verify(): string {
  const sample = `import { verify } from './nuncia-sdk';

const event = await verify(rawBody, request.headers, secret);
// throws if the body changed or the timestamp is old`;
  return `<section class="enter" id="verify"><div class="split flip"><pre tabindex="0"><code>${sample}</code></pre>
    <div><p class="kicker mono">webhook-signature</p><h2>${t('land.verify.title')}</h2><p>${t('land.verify.body')} ${info('signature', t('in.signature'))}</p>
    <a class="link-btn" href="/docs">${icon('book-open', 16)}${t('land.verify.link')}</a></div></div></section>`;
}

const PROVIDERS = [
  ['WhatsApp', 'whatsapp'],
  ['Pix', 'pix'],
  ['Mercado Pago', 'mercado-pago'],
  ['Stripe', 'stripe'],
  ['Google Sheets', 'google-sheets'],
  ['n8n', 'n8n'],
  ['Email', 'email'],
] as const;

function connectors(): string {
  const rows = PROVIDERS.map(
    ([name, id]) => `<li><strong>${name}</strong><span>${t(`conn.does.${id}`)}</span></li>`,
  ).join('');
  return `<section class="enter" id="connectors"><p class="kicker mono">${t('nav.connectors')}</p><h2>${t('land.conn.title')}</h2><p class="muted">${t('land.conn.body')}</p><ul class="inbound">${rows}</ul></section>`;
}

/** Bar widths follow the real waits on a log scale, so 30 s and 10 h both stay readable. */
function backoff(): string {
  const longest = Math.log(BACKOFF[BACKOFF.length - 1] as number);
  const steps = BACKOFF.map((wait, i) => {
    const width = (Math.log(wait) / longest).toFixed(3);
    return `<li data-w="${width}"><span class="mono">${t('land.how.step', { n: i + 1 })}</span><span class="rung"><i></i></span><strong class="mono">${waitText(wait)}</strong></li>`;
  }).join('');
  return `<section class="band enter" id="how"><div class="split"><div><p class="kicker mono">${MAX_ATTEMPTS} × POST</p><h2>${t('land.how.title')}</h2><p>${t('land.how.body')}</p></div>
    <div><ol class="ladder">${steps}</ol><p class="small muted">${t('land.how.final')}</p></div></div></section>`;
}

function plans(): string {
  const ids = ['free', 'studio', 'agency'] as const satisfies readonly PlanId[];
  const resources = ['destinations', 'members', 'apiKeys', 'events'] as const;
  const head = ids.map((id) => `<th scope="col">${t(`plan.name.${id}`)}</th>`).join('');
  const body = resources
    .map(
      (r) =>
        `<tr><th scope="row">${t(`land.plan.${r}`)}</th>${ids.map((id) => `<td class="mono">${LIMITS[id][r].toLocaleString()}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table class="plans"><thead><tr><td></td>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function faq(): string {
  return ([1, 2, 3] as const)
    .map(
      (n) =>
        `<div class="acc"><h3><button type="button" aria-expanded="false" aria-controls="faq-${n}">${t(`land.faq.q${n}`)}${icon('chevron-down', 16)}</button></h3><p id="faq-${n}" hidden>${t(`land.faq.a${n}`)}</p></div>`,
    )
    .join('');
}

function pricing(): string {
  return `<section class="band enter" id="pricing"><div class="split"><div><p class="kicker mono">${t('nav.pricing')}</p><h2>${t('land.price.title')}</h2><p>${t('land.price.body')}</p>
    <p>${t('land.price.pay')}</p>${plans()}<p class="small muted">${t('land.price.not')}</p></div><form id="quote" novalidate></form></div></section>
    <section class="enter" id="faq"><h2>${t('land.faq.title')}</h2><div class="accs">${faq()}</div></section>`;
}

export const sections = () => story() + backoff() + connectors() + proof() + verify() + pricing();
