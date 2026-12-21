import { t } from '../i18n';

const info = (pop: string, label: string) =>
  `<button class="info" data-pop="${pop}" aria-label="${label}" aria-expanded="false"></button>`;

function story(): string {
  return `<section class="story" id="story" aria-labelledby="headline"><div class="stage">
    <div class="hero-copy"><h1 id="headline">${t('land.title')}</h1>
      <div><p class="lead">${t('land.lead')}</p><a class="btn" href="/register">${t('land.start')}</a></div></div>
    <figure class="journey">
      <figcaption class="small muted"><span><span class="mono">invoice.paid → billing.example.com</span> · ${t('land.demo')}</span><span>${t('land.width')}</span></figcaption>
      <div id="hero" role="img" aria-label="${t('land.heroLabel')}"></div>
      <div class="scrub"><div class="scrub-lead"><button class="play-btn" id="play" type="button" aria-pressed="false"></button></div>
        <input id="scrub" type="range" min="3" max="43" step="1" value="18" aria-label="${t('land.scrub')}">
        <output class="mono" for="scrub" id="clock"></output></div>
    </figure></div></section>`;
}

function proof(): string {
  const row = (time: string, label: string, cls: string) =>
    `<li><span class="mono">${time}</span><span class="${cls}">${label}</span></li>`;
  const gap = (time: string, cls = '') => `<li class="gap ${cls}"><span class="mono">${time}</span></li>`;
  return `<section class="proof enter" id="proof"><div class="split"><div><h2>${t('land.proof.title')}</h2><p>${t('land.proof.body')}</p>
      <a class="link-btn" href="/proof#sample">${t('land.proof.link')}</a></div>
    <ol class="receipt" aria-label="${t('land.proof.label')}">${row('11:20:00', '429 Too Many Requests', 'bad')}${gap('30 s')}${row('11:20:30', '429 Too Many Requests', 'bad')}${gap('5 min', 'wide-gap')}<li><span class="mono">11:25:30</span><strong>200 OK</strong></li></ol></div></section>`;
}

function verify(): string {
  const sample = `import { verify } from './nuncia-sdk';

const event = await verify(rawBody, request.headers, secret);
// throws if the body changed or the timestamp is old`;
  return `<section class="verify enter"><div class="split flip"><div><h2>${t('land.verify.title')}</h2><p>${t('land.verify.body')} ${info('signature', t('in.signature'))}</p>
    <a class="link-btn" href="/docs">${t('land.verify.link')}</a></div><pre tabindex="0"><code>${sample}</code></pre></div></section>`;
}

function connectors(): string {
  const stops = (
    [
      ['WhatsApp', 'whatsapp'],
      ['Pix', 'pix'],
      ['Mercado Pago', 'mercado-pago'],
      ['Stripe', 'stripe'],
      ['Google Sheets', 'google-sheets'],
      ['n8n', 'n8n'],
      ['Email', 'email'],
    ] as const
  )
    .map(([name, id]) => `<li><strong>${name}</strong><span>${t(`conn.does.${id}`)}</span></li>`)
    .join('');
  return `<section class="lines enter" id="connectors"><h2>${t('land.conn.title')}</h2><p class="muted">${t('land.conn.body')}</p><ul class="stops">${stops}</ul></section>`;
}

function details(): string {
  const faq = ([1, 2, 3] as const)
    .map((n) => `<details><summary>${t(`land.faq.q${n}`)}</summary><p>${t(`land.faq.a${n}`)}</p></details>`)
    .join('');
  return `<section class="how enter"><div class="split"><div><h2>${t('land.how.title')}</h2><p>${t('land.how.body')}</p></div>
    <div><h2>${t('land.faq.title')}</h2>${faq}</div></div></section>`;
}

function pricing(): string {
  return `<section class="request enter" id="pricing"><div class="split"><div><h2>${t('land.price.title')}</h2><p>${t('land.price.body')}</p>
    <p>${t('land.price.pay')}</p><p class="small muted">${t('land.price.not')}</p></div><form id="quote" novalidate></form></div></section>`;
}

export const sections = () => story() + proof() + verify() + connectors() + details() + pricing();
