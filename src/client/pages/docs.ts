import { t } from '../i18n';
import { $ } from '../lib/dom';
import type { Session } from '../lib/model';
import { mountHeader, publicShell } from '../lib/shell';

publicShell();
/** Raw fetch: an anonymous visitor must read the docs, not bounce to the sign-in page. */
const session = await fetch('/api/auth/session')
  .then(async (r) => (r.ok ? ((await r.json()) as Session) : null))
  .catch(() => null);
mountHeader(session ? 'app' : 'site', session);

const ARRIVES = `POST /hooks
webhook-id: msg_9f2c…
webhook-timestamp: 1796901600
webhook-signature: v1,&lt;base64 HMAC-SHA256 of "id.timestamp.body"&gt;
content-type: application/json`;

const TYPESCRIPT = `import { verify } from './nuncia-sdk';

// throws if the body changed or the timestamp is old
const event = await verify(rawBody, request.headers, process.env.WEBHOOK_SECRET);`;

const PYTHON = `import base64, hashlib, hmac, time

def verify(body: bytes, headers, secret: str) -> None:
    msg_id, sent = headers["webhook-id"], headers["webhook-timestamp"]
    if abs(time.time() - int(sent)) > 300:
        raise ValueError("old timestamp")
    key = base64.b64decode(secret.removeprefix("whsec_"))
    mac = hmac.new(key, f"{msg_id}.{sent}.".encode() + body, hashlib.sha256)
    expected = "v1," + base64.b64encode(mac.digest()).decode()
    signatures = headers["webhook-signature"].split()
    if not any(hmac.compare_digest(expected, s) for s in signatures):
        raise ValueError("bad signature")`;

const PUBLISH = `curl -X POST ${location.origin}/v1/events \\
  -H "authorization: Bearer $NUNCIA_API_KEY" -H 'content-type: application/json' \\
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'`;

const PUBLISH_ECOSYSTEM = `curl -X POST ${location.origin}/v1/events \\
  -H "authorization: Bearer $NUNCIA_API_KEY" -H 'content-type: application/json' \\
  -d '{"id":"evt_1","type":"lead.ganho","version":1,"occurred_at":"2026-12-10T12:00:00Z","source":"tovena","environment":"production","tenant_ref":"org_1","idempotency_key":"lead_1","data":{"lead_id":"lead_1"}}'`;

const MODULE_LIST = `curl "${location.origin}/v1/module/deliveries?status=failed&type=lead.ganho" \\
  -H "authorization: Bearer $NUNCIA_MODULE_KEY"`;

const block = (title: string, content: string, id = '') =>
  `<section class="block"${id ? ` id="${id}"` : ''}><h2>${title}</h2>${content}</section>`;
const code = (source: string) => `<pre tabindex="0">${source}</pre>`;
const waits = ['+30 s', '+5 min', '+30 min', '+2 h', '+5 h', '+10 h']
  .map((w) => `<li><span class="mono">${w}</span></li>`)
  .join('');

$('#main').innerHTML =
  `<div class="page-head"><div><h1>${t('docs.title')}</h1><p class="sub">${t('docs.sub')}</p></div></div>
  ${block(t('docs.arrives'), `${code(ARRIVES)}<p>${t('docs.answer')}</p>`)}
  ${block('TypeScript', `${code(TYPESCRIPT)}<p class="small muted mono">sdk/typescript/index.ts</p>`)}
  ${block(t('docs.python'), code(PYTHON))}
  ${block(t('docs.publish'), `<p>${t('docs.publishBody')}</p>${code(PUBLISH)}<a class="link-btn" href="/openapi.json">${t('docs.openapi')}</a>`)}
  ${block(t('docs.ecosystem'), `<p>${t('docs.ecosystemBody')}</p><p>${t('docs.templates')}</p>${code(PUBLISH_ECOSYSTEM)}<a class="link-btn" href="/.well-known/ecossistema.json">${t('docs.contract')}</a>`)}
  ${block(t('docs.module'), `<p>${t('docs.moduleBody')}</p>${code(MODULE_LIST)}`)}
  ${block(t('docs.fail'), `<ol class="schedule">${waits}</ol><p>${t('docs.failBody')}</p>`)}
  ${block(t('docs.privacy'), `<p>${t('docs.privacyBody')}</p>`, 'privacy')}
  <div class="block last"></div>`;

if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
