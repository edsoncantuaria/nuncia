import { t } from '../i18n';
import { drawChart } from '../chart/render';
import { api } from '../lib/api';
import { $ } from '../lib/dom';
import type { Message } from '../lib/model';
import { copy } from '../lib/overlay';
import { bindControls, brand, languagePicker, publicShell } from '../lib/shell';
import type { Proof } from '../views/proof-types';
import { proofMarkup } from '../views/proof-view';
import { sampleProof } from '../views/sample';

const token = location.hash.slice(1);
const main = $('#main');
publicShell();

function header(demo: boolean) {
  $('[data-header]').innerHTML =
    `${brand('/')}<div class="end"><span class="small muted">${t('proof.readonly')}${demo ? ` · ${t('proof.demo')}` : ''}</span>${languagePicker()}</div>`;
  bindControls(document.body);
}

function draw(p: Proof) {
  const first = p.attempts[0]?.at ?? p.createdAt;
  const end = p.nextAt ?? p.attempts.at(-1)?.at ?? first;
  const span = Math.max(600_000, end - first);
  const pad = Math.round(span * 0.12);
  const message: Message = {
    id: p.id,
    destinationId: 'd',
    type: p.type,
    status: p.status,
    createdAt: p.createdAt,
    nextAt: p.nextAt,
    attempts: p.attempts,
  };
  drawChart($('#board'), {
    destinations: [
      {
        id: 'd',
        name: p.destination.name,
        url: p.destination.url,
        types: [],
        secretTail: '',
        rotatingUntil: null,
        paused: false,
      },
    ],
    messages: [message],
    start: first - pad,
    end: end + pad * 1.6,
    now: Date.now(),
    compact: true,
    anchored: true,
  });
}

async function signedIn(): Promise<boolean> {
  return fetch('/api/auth/session').then(
    (r) => r.ok,
    () => false,
  );
}

async function show() {
  const proof = token === 'sample' ? await sampleProof() : await api<Proof>(`/api/proof/${encodeURIComponent(token)}`);
  header(proof.demo);
  main.innerHTML = proofMarkup(proof, token !== 'sample' && (await signedIn()));
  main.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-copy]');
    if (button) void copy($(`#${button.dataset.copy}`).textContent ?? '');
  });
  $('#print').addEventListener('click', () => print());
  $('#copy-link').addEventListener('click', () => void copy(location.href));
  await document.fonts.ready;
  draw(proof);
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    draw(proof);
  });
}

try {
  await show();
} catch {
  header(false);
  main.innerHTML = `<h1>${t('proof.invalid')}</h1><p>${t('proof.invalidBody')}</p><a class="btn" href="/">${t('proof.about')}</a>`;
}
addEventListener('hashchange', () => location.reload());
