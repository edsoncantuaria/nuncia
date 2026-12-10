import { t } from '../i18n';
import { esc } from '../lib/dom';
import { clock, codeText, day, duration } from '../lib/format';
import type { Proof } from './proof-types';

function headline(p: Proof): string {
  const last = p.attempts.at(-1);
  if (p.status === 'delivered' && last) return t('proof.delivered', { time: clock(last.at, true) });
  if (p.status === 'retrying' && p.nextAt) return t('proof.retrying', { time: clock(p.nextAt) });
  return p.status === 'pending' ? t('proof.pending') : t('proof.failed');
}

function summary(p: Proof): string {
  const first = p.attempts[0];
  const last = p.attempts.at(-1);
  const after =
    p.attempts.length > 1 && first && last
      ? t('proof.after', { n: p.attempts.length, wait: duration(last.at - first.at) })
      : p.attempts.length
        ? t('proof.first')
        : '';
  return `<span class="mono">${esc(p.type)}</span> ${t('proof.to')} <strong>${esc(p.destination.name)}</strong>, ${after}`;
}

function table(p: Proof): string {
  const rows = p.attempts.map((a, i) => {
    const cls = a.code >= 200 && a.code < 300 ? 'good' : 'bad';
    return `<tr><td class="c-event">${i + 1}</td><td class="c-status mono">${clock(a.at, true)}</td><td class="c-dest ${cls}">${codeText(a.code)}</td><td class="c-time num mono">${a.ms} ms</td></tr>`;
  });
  return `<table class="proof-table"><thead><tr><th><abbr title="${t('proof.colAttempt')}">#</abbr></th><th>${t('proof.colTime')}</th><th>${t('proof.colResponse')}</th><th class="num">${t('proof.colDuration')}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

export function verifyCommand(p: Proof): string {
  if (!p.signed) return '';
  return `KEY=$(printf %s "\${WEBHOOK_SECRET#whsec_}" | base64 -d | od -An -tx1 | tr -d ' \\n')
{ printf '%s' '${p.id}.${p.signed.timestamp}.'; cat body.json; } |
  openssl dgst -sha256 -mac HMAC -macopt hexkey:$KEY -binary | base64`;
}

function evidence(p: Proof): string {
  const entries: [string, string, string][] = [
    [t('proof.url'), 'v-url', p.destination.url],
    ['webhook-id', 'v-id', p.id],
    ['webhook-timestamp', 'v-time', String(p.signed?.timestamp ?? '—')],
    [t('proof.digest'), 'v-digest', p.digest],
    ['webhook-signature', 'v-signature', p.signed?.signature ?? '—'],
  ];
  const rows = entries.map(
    ([name, id, value]) =>
      `<dt>${name}</dt><dd><span class="mono" id="${id}">${esc(value)}</span><button class="link-btn no-print" data-copy="${id}" aria-label="${t('copy')} ${name}">${t('copy')}</button></dd>`,
  );
  const command = p.signed
    ? `<div class="col-head"><h3 class="small">${t('proof.recompute')}</h3><button class="link-btn no-print" data-copy="v-command">${t('proof.copyCommand')}</button></div>
       <pre class="mono" id="v-command" tabindex="0">${esc(verifyCommand(p))}</pre><p class="small muted">${t('proof.bodyNote')}</p>`
    : '';
  return `<section class="verify-block" aria-labelledby="verify-title"><h2 id="verify-title">${t('proof.check')}</h2><dl>${rows.join('')}</dl>${command}</section>`;
}

export function proofMarkup(p: Proof, signedIn: boolean): string {
  const legend = `<p class="proof-legend small"><span class="st delivered">${t('legend.delivered')}</span><span class="st retrying">${t('legend.retrying')}</span><span class="st failed">${t('legend.failed')}</span><span class="muted">${t('legend.rails')}</span></p>`;
  const back = signedIn
    ? `<a class="link-btn" href="/timetable?open=${encodeURIComponent(p.id)}">${t('proof.back')}</a>`
    : '';
  return `<p class="small muted">${day(p.createdAt)} · <span class="mono">${esc(p.id)}</span></p>
    <h1>${headline(p)}</h1><p class="lead">${summary(p)}</p>
    <div class="proof-board">${legend}<div id="board"></div></div>
    <div class="proof-cols"><div>${table(p)}
      <div class="proof-foot"><div class="no-print"><button class="btn" id="print">${t('proof.print')}</button><button class="link-btn" id="copy-link">${t('proof.copyLink')}</button>${back}</div>
        <p class="small muted">${t('proof.expires', { date: day(p.expiresAt) })} <button class="info" data-pop="proof" aria-label="${t('proof.what')}" aria-expanded="false"></button></p></div></div>
      ${evidence(p)}</div>`;
}
