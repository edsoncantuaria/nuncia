/** Request schemas. Messages are codes that the client translates. */
import { z } from 'zod';
import { API_KEY_SCOPES, DESTINATION_TEMPLATE_IDS, DESTINATION_TEMPLATES } from './ecosystem';
import { EVENT_TYPE_PATTERN } from './event-types';

const name = z.string().trim().min(2, 'name_short').max(80, 'too_long');
const email = z.string().trim().toLowerCase().max(160, 'too_long').email('email_invalid');
const password = z.string().min(12, 'password_short').max(200, 'too_long');
const token = z.string().min(20, 'link_invalid').max(200, 'link_invalid');
const eventType = z.string().max(80, 'too_long').regex(EVENT_TYPE_PATTERN, 'type_invalid');
const destinationTypes = z.array(eventType).min(1, 'types_required').max(50, 'too_long');
const templateId = z.enum(DESTINATION_TEMPLATE_IDS, { errorMap: () => ({ message: 'template_invalid' }) });

export const registerInput = z.object({ name, email, password });
export const loginInput = z.object({ email, password: z.string().min(1, 'required').max(200, 'too_long') });
export const recoverInput = z.object({ email, lang: z.enum(['en', 'pt', 'es']).default('en') });
export const resetInput = z.object({ token, password });

export const destinationInput = z.object({
  name,
  url: z.string().trim().max(500, 'too_long').url('url_invalid'),
  types: destinationTypes,
});

export const createDestinationInput = z
  .object({
    template: templateId.optional(),
    name: name.optional(),
    url: z.string().trim().max(500, 'too_long').url('url_invalid'),
    types: destinationTypes.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.template) {
      if (value.name === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'name_short' });
      }
      if (value.types === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['types'], message: 'types_required' });
      }
    }
  });

export function resolveDestinationCreate(
  input: z.infer<typeof createDestinationInput>,
): z.infer<typeof destinationInput> {
  if (input.template) {
    const tpl = DESTINATION_TEMPLATES[input.template];
    return {
      name: input.name ?? tpl.name,
      url: input.url,
      types: input.types ?? [...tpl.events],
    };
  }
  return {
    name: input.name as string,
    url: input.url,
    types: input.types as string[],
  };
}

export const testInput = z.object({ destinationId: z.string().min(1, 'required') });
export const redeliverInput = z.object({ ids: z.array(z.string().max(60)).min(1, 'required').max(200, 'too_long') });
export const rescheduleInput = z.object({ minutes: z.number().int().min(1, 'required').max(10_080, 'too_long') });
export const proofInput = z.object({ ttlDays: z.union([z.literal(1), z.literal(7), z.literal(30)]) });
export const inviteInput = z.object({
  name,
  email,
  role: z.enum(['operator', 'viewer']),
  lang: z.enum(['en', 'pt', 'es']).default('en'),
});
export const roleInput = z.object({ role: z.enum(['operator', 'viewer']) });
const apiKeyScope = z.enum(API_KEY_SCOPES, { errorMap: () => ({ message: 'scope_invalid' }) });
export const apiKeyInput = z.object({ name, scope: apiKeyScope.default('publish') });
export const deleteAccountInput = z.object({
  confirm: z.literal('DELETE', { errorMap: () => ({ message: 'confirm_delete' }) }),
  password: z.string().min(1, 'required').max(200, 'too_long'),
});

export const quoteInput = z.object({
  name,
  email,
  what: z.string().trim().min(20, 'what_short').max(2000, 'too_long'),
});

export const publishInput = z.object({
  type: eventType,
  data: z.record(z.unknown()),
  idempotencyKey: z.string().trim().min(1).max(120, 'too_long').optional(),
});

export const checkoutInput = z.object({
  plan: z.enum(['studio', 'agency']),
  provider: z.enum(['stripe', 'mercado-pago']),
  amountCents: z.number().int().positive('amount_invalid').optional(),
  installments: z.number().int().min(1).max(12).default(1),
});

const phone = z.string().regex(/^\d{8,15}$/, 'phone_invalid');
export const whatsappInput = z.union([
  z.object({ to: phone, text: z.string().min(1, 'required').max(4096, 'too_long') }),
  z.object({
    to: phone,
    template: z.object({ name: z.string().min(1).max(512), language: z.string().min(2).max(10) }),
  }),
]);
