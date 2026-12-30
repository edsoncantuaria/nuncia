import { t, type Key } from '../i18n';
import { api, ApiError } from '../lib/api';
import { $, $$, esc, reducedMotion } from '../lib/dom';
import { check, field, rules, values } from '../lib/form';
import { showFieldErrors, toastError } from '../lib/overlay';
import { brand, mountHeader, publicShell } from '../lib/shell';
import { mountConsole } from '../views/console';
import { signEvent } from '../views/console-run';
import { sections } from '../views/landing-sections';

publicShell();
mountHeader('site');
$('#main').innerHTML = sections();
$('.foot').innerHTML = `${brand('/')}<p class="small">${t('land.foot')} ${t('land.author')}</p>
  <a href="/docs">${t('nav.docs')}</a><a href="/docs#privacy">${t('land.privacy')}</a><a href="https://edsondev.com.br" rel="noopener">edsondev.com.br</a>`;

for (const step of $$('[data-w]')) step.style.setProperty('--w', step.dataset.w ?? '1');
mountConsole($('#console'));
void fillSignedCard();
bindAccordions();

/** The header card shows a signature computed here by the product's own rule, over the sample secret. */
async function fillSignedCard() {
  const { id, timestamp, header } = await signEvent('invoice.paid');
  for (const [name, value] of Object.entries({ id, timestamp, signature: header })) {
    $(`[data-signed="${name}"]`).textContent = String(value);
  }
}

/** FAQ disclosure: buttons with aria-expanded, no native details element. */
function bindAccordions() {
  for (const button of $$<HTMLButtonElement>('.acc button')) {
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      $(`#${button.getAttribute('aria-controls')}`).hidden = !open;
    });
  }
}

/** Blocks ease in once as they reach the screen. */
function revealOnScroll() {
  if (reducedMotion()) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('seen');
      observer.unobserve(entry.target);
    }
  });
  for (const block of $$('.enter')) {
    block.classList.add('waiting');
    observer.observe(block);
  }
}

async function requestQuote(form: HTMLFormElement) {
  const data = values(form);
  const what = (v: string) => (v.trim().length < 20 ? 'what_short' : null);
  const errors = check(data, { name: rules.name, email: rules.email, what });
  showFieldErrors(form, errors);
  if (Object.keys(errors).length) return;
  const button = $<HTMLButtonElement>('button', form);
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    await api('/api/quote', 'POST', data);
    form.innerHTML = `<h3 tabindex="-1">${t('land.form.done' as Key)}</h3><p>${esc(t('land.form.doneBody'))}</p>`;
    $('h3', form).focus();
  } catch (error) {
    if (error instanceof ApiError && Object.keys(error.fields).length) showFieldErrors(form, error.fields);
    else toastError(error);
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

const form = $<HTMLFormElement>('#quote');
form.innerHTML = `${field({ name: 'name', label: t('land.form.name'), autocomplete: 'name', maxlength: 80 })}
  ${field({ name: 'email', label: t('land.form.email'), type: 'email', autocomplete: 'email', maxlength: 160 })}
  <div class="field" data-name="what"><label for="f-what">${t('land.form.what')}</label><textarea id="f-what" name="what" maxlength="2000"></textarea><span class="err" aria-live="polite"></span></div>
  <button class="btn">${t('land.form.send')}</button>`;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  void requestQuote(form);
});
revealOnScroll();
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
