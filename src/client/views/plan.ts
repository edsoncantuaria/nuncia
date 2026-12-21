/** Current plan, open balances and the checkout dialog. Hidden where billing is not enabled. */
import { lang, t, type Key } from '../i18n';
import { api } from '../lib/api';
import { $, esc } from '../lib/dom';
import { day } from '../lib/format';
import { field } from '../lib/form';
import { dialog, showFieldErrors, toast, toastError } from '../lib/overlay';

type PlanId = 'free' | 'studio' | 'agency';
type Resource = 'destinations' | 'members' | 'apiKeys' | 'events';

interface Order {
  id: string;
  plan: PlanId;
  totalCents: number;
  paidCents: number;
  currency: string;
  status: 'open' | 'paid' | 'cancelled';
  createdAt: number;
}

export interface Billing {
  enabled: boolean;
  currency: string;
  providers: ('stripe' | 'mercado-pago')[];
  plan: PlanId;
  until: number | null;
  limits: Record<Resource, number>;
  usage: Record<Resource, number>;
  plans: { id: PlanId; priceCents: number; limits: Record<Resource, number> }[];
  orders: Order[];
}

const PROVIDERS = { stripe: 'Stripe', 'mercado-pago': 'Mercado Pago' };
const RESOURCES: Resource[] = ['destinations', 'members', 'apiKeys', 'events'];

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(lang === 'pt' ? 'pt-BR' : lang, {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);

const planName = (id: PlanId) => t(`plan.name.${id}`);

const openOrder = (billing: Billing, plan: PlanId) =>
  billing.orders.find((o) => o.plan === plan && o.status === 'open' && o.currency === billing.currency);

function remaining(billing: Billing, plan: PlanId): number {
  const order = openOrder(billing, plan);
  if (order && order.paidCents > 0) return order.totalCents - order.paidCents;
  return billing.plans.find((p) => p.id === plan)?.priceCents ?? 0;
}

function row(billing: Billing, offer: Billing['plans'][number]): string {
  const order = openOrder(billing, offer.id);
  const paid =
    order && order.paidCents > 0
      ? `<p class="small">${t('plan.balance', { paid: money(order.paidCents, order.currency), left: money(order.totalCents - order.paidCents, order.currency) })}</p>`
      : '';
  const limits = t('plan.limits', offer.limits);
  return `<li><div><strong>${planName(offer.id)}</strong><p class="small muted">${limits}</p>${paid}</div>
    <span class="small mono">${t('plan.yearly', { price: money(offer.priceCents, billing.currency) })}</span>
    <button class="link-btn" data-plan="${offer.id}">${t(paid ? 'plan.payRest' : 'plan.buy')}</button></li>`;
}

function checkoutDialog(billing: Billing, plan: PlanId) {
  const providers = billing.providers.map((p) => `<option value="${p}">${PROVIDERS[p]}</option>`).join('');
  const counts = Array.from({ length: 12 }, (_, i) => i + 1)
    .map((n) => `<option value="${n}">${n === 1 ? t('plan.once') : t('plan.times', { n })}</option>`)
    .join('');
  const value = (remaining(billing, plan) / 100).toFixed(2);
  dialog({
    title: `${planName(plan)} · ${t('plan.checkout')}`,
    body: `<p class="small">${t('plan.partHint')}</p>${field({ name: 'amount', label: t('plan.amount', { currency: billing.currency.toUpperCase() }), value, maxlength: 12 })}
      <div class="field"><label for="provider">${t('plan.provider')}</label><select id="provider">${providers}</select></div>
      <div class="field"><label for="installments">${t('plan.installments')}</label><select id="installments">${counts}</select></div>`,
    confirm: t('plan.continue'),
    submit: async (node) => {
      const typed = $<HTMLInputElement>('#f-amount', node).value.trim().replace(',', '.');
      const amountCents = Math.round(Number(typed) * 100);
      if (!(amountCents > 0)) {
        showFieldErrors($('form', node), { amount: 'amount_invalid' });
        return false;
      }
      const { url } = await api<{ url: string }>('/api/billing/checkout', 'POST', {
        plan,
        provider: $<HTMLSelectElement>('#provider', node).value,
        installments: Number($<HTMLSelectElement>('#installments', node).value),
        amountCents,
      });
      location.assign(url);
      return false;
    },
  });
}

function orderRow(order: Order): string {
  const money_ = (c: number) => money(c, order.currency);
  const cancel =
    order.status === 'open' && order.paidCents === 0
      ? `<button class="link-btn" data-cancel-order="${order.id}">${t('plan.cancelOrder')}</button>`
      : '';
  const receipt =
    order.paidCents > 0 ? `<button class="link-btn" data-receipt="${order.id}">${t('plan.receipt')}</button>` : '';
  return `<li><div><strong>${planName(order.plan)}</strong><p class="small muted">${day(order.createdAt)} · ${money_(order.paidCents)} / ${money_(order.totalCents)}</p></div>
    <span class="small">${t(`plan.order.${order.status}`)}</span><span>${receipt}${cancel}</span></li>`;
}

interface Receipt {
  plan: PlanId;
  currency: string;
  totalCents: number;
  payments: { provider: 'stripe' | 'mercado-pago'; amountCents: number; installments: number; paidAt: number }[];
}

async function showReceipt(id: string) {
  try {
    const r = await api<Receipt>(`/api/billing/orders/${id}/receipt`);
    const lines = r.payments
      .map((p) => {
        const times = p.installments === 1 ? t('plan.once') : t('plan.times', { n: p.installments });
        return `<li><span class="mono">${esc(t('plan.receiptPaid', { amount: money(p.amountCents, r.currency), date: day(p.paidAt) }))}</span><br><span class="small muted">${esc(t('plan.receiptVia', { provider: PROVIDERS[p.provider], times }))}</span></li>`;
      })
      .join('');
    dialog({
      title: t('plan.receiptTitle', { plan: planName(r.plan) }),
      body: `<ul class="receipt-lines">${lines}</ul><p><strong>${esc(t('plan.receiptTotal', { amount: money(r.totalCents, r.currency) }))}</strong></p>`,
    });
  } catch (error) {
    toastError(error);
  }
}

function cancelOrder(id: string, done: () => Promise<void>) {
  dialog({
    title: t('plan.cancelOrderTitle'),
    body: `<p>${t('plan.cancelOrderBody')}</p>`,
    confirm: t('plan.cancelOrder'),
    danger: true,
    submit: async () => {
      await api(`/api/billing/orders/${id}/cancel`, 'POST', {});
      await done();
      toast(t('plan.orderCancelled'));
    },
  });
}

export const planSlot = `<ul class="people" id="plans"></ul><h3 class="orders-title">${t('plan.orders')}</h3><ul class="people" id="orders"></ul>`;

function drawOrders(billing: Billing) {
  $('#orders').innerHTML = billing.orders.map(orderRow).join('');
  $('.orders-title').hidden = billing.orders.length === 0;
}

export async function planSection(billing: Billing) {
  const until = billing.until ? ` · ${t('plan.until', { date: day(billing.until) })}` : '';
  const used = RESOURCES.map((r) =>
    t(`plan.used.${r}` as Key, { used: billing.usage[r], limit: billing.limits[r] }),
  ).join(' · ');
  $('#plans').insertAdjacentHTML(
    'beforebegin',
    `<p class="muted">${t('plan.current', { name: esc(planName(billing.plan)) })}${until}</p><p class="small muted">${used}</p>`,
  );
  $('#plans').innerHTML = billing.plans.map((offer) => row(billing, offer)).join('');
  drawOrders(billing);
  $('#plans').addEventListener('click', (event) => {
    const plan = (event.target as Element).closest<HTMLElement>('[data-plan]')?.dataset.plan;
    if (plan) checkoutDialog(billing, plan as PlanId);
  });
  $('#orders').addEventListener('click', (event) => {
    const target = event.target as Element;
    const receipt = target.closest<HTMLElement>('[data-receipt]')?.dataset.receipt;
    const cancel = target.closest<HTMLElement>('[data-cancel-order]')?.dataset.cancelOrder;
    if (receipt) void showReceipt(receipt);
    if (cancel) {
      cancelOrder(cancel, async () => {
        const fresh = await loadBilling();
        if (fresh) {
          Object.assign(billing, fresh);
          drawOrders(billing);
          $('#plans').innerHTML = billing.plans.map((offer) => row(billing, offer)).join('');
        }
      });
    }
  });
  if (new URLSearchParams(location.search).get('billing') === 'returned') toast(t('plan.returned'));
}

export const loadBilling = () =>
  api<Billing>('/api/billing').catch((error: unknown) => {
    toastError(error);
    return null;
  });
