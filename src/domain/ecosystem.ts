/** Ecosystem v1 event catalog, envelope validation, sibling destination templates and discovery contract. */
import { AppError } from '../lib/errors';
import { EVENT_TYPE_PATTERN } from './event-types';

export const ECOSYSTEM_CONTRACT_VERSION = 1 as const;
export const ECOSYSTEM_INBOUND_PATH = '/api/ecossistema/eventos';

export const API_KEY_SCOPES = ['publish', 'module'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const ECOSYSTEM_EVENTS = [
  'lead.criado',
  'lead.ganho',
  'lead.perdido',
  'conversa.transferida',
  'conversa.resolvida',
  'proposta.enviada',
  'proposta.aceita',
  'proposta.recusada',
  'cobranca.criada',
  'cobranca.paga',
  'cobranca.vencida',
  'pedido.criado',
  'pedido.cancelado',
  'tarefa.concluida',
  'fatura.emitida',
  'fatura.paga',
  'reserva.criada',
  'reserva.cancelada',
] as const;

export type EcosystemEventType = (typeof ECOSYSTEM_EVENTS)[number];

export const ECOSYSTEM_EMITS = ['entrega.concluida', 'entrega.falhou'] as const;

const CATALOG_SET = new Set<string>(ECOSYSTEM_EVENTS);
export const isEcosystemEvent = (type: string): type is EcosystemEventType => CATALOG_SET.has(type);

export interface DestinationTemplate {
  id: 'ostiva' | 'tovena' | 'edrin' | 'nulva';
  name: string;
  events: readonly EcosystemEventType[];
  inboundPath: string;
}

export const DESTINATION_TEMPLATES = {
  ostiva: {
    id: 'ostiva',
    name: 'Ostiva',
    events: ['proposta.aceita', 'cobranca.paga', 'pedido.criado', 'tarefa.concluida'],
    inboundPath: ECOSYSTEM_INBOUND_PATH,
  },
  tovena: {
    id: 'tovena',
    name: 'Tovena',
    events: ['lead.criado', 'lead.ganho'],
    inboundPath: ECOSYSTEM_INBOUND_PATH,
  },
  edrin: {
    id: 'edrin',
    name: 'Edrin',
    events: ['lead.ganho'],
    inboundPath: ECOSYSTEM_INBOUND_PATH,
  },
  nulva: {
    id: 'nulva',
    name: 'Nulva',
    events: ['proposta.aceita', 'pedido.criado', 'fatura.emitida'],
    inboundPath: ECOSYSTEM_INBOUND_PATH,
  },
} as const satisfies Record<string, DestinationTemplate>;

export type DestinationTemplateId = keyof typeof DESTINATION_TEMPLATES;
export const DESTINATION_TEMPLATE_IDS = ['ostiva', 'tovena', 'edrin', 'nulva'] as const;
export const DESTINATION_TEMPLATE_LIST: readonly DestinationTemplate[] = DESTINATION_TEMPLATE_IDS.map(
  (id) => DESTINATION_TEMPLATES[id],
);

export interface EcosystemLinks {
  status_callback?: string;
}

export interface EcosystemEnvelope {
  id: string;
  type: string;
  version: 1;
  occurred_at: string;
  source: string;
  environment: 'sandbox' | 'production';
  tenant_ref: string;
  idempotency_key: string;
  data: Record<string, unknown>;
  correlation_id?: string;
  causation_id?: string;
  links?: EcosystemLinks;
}

export interface LegacyEventInput {
  type: string;
  data: Record<string, unknown>;
  idempotencyKey?: string;
}

export type ParsedPublishEvent =
  { kind: 'ecosystem'; envelope: EcosystemEnvelope } | { kind: 'legacy'; event: LegacyEventInput };

const SLUG_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const ISO_8601_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const ENVELOPE_ONLY_KEYS = [
  'id',
  'version',
  'occurred_at',
  'source',
  'environment',
  'tenant_ref',
  'idempotency_key',
  'correlation_id',
  'causation_id',
  'links',
] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isValidIso8601(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_8601_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function readTrimmedString(value: unknown, max = 120): { ok: true; value: string } | { ok: false; code: string } {
  if (typeof value !== 'string') return { ok: false, code: 'required' };
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, code: 'required' };
  if (trimmed.length > max) return { ok: false, code: 'too_long' };
  return { ok: true, value: trimmed };
}

function validateOptionalEnvelopeFields(
  record: Record<string, unknown>,
  fields: Record<string, string>,
): { correlation_id?: string; causation_id?: string; links?: EcosystemLinks } {
  const result: { correlation_id?: string; causation_id?: string; links?: EcosystemLinks } = {};

  if (record.correlation_id !== undefined && record.correlation_id !== null) {
    const parsed = readTrimmedString(record.correlation_id);
    if (!parsed.ok) fields.correlation_id = parsed.code === 'too_long' ? 'too_long' : 'correlation_id_invalid';
    else result.correlation_id = parsed.value;
  }

  if (record.causation_id !== undefined && record.causation_id !== null) {
    const parsed = readTrimmedString(record.causation_id);
    if (!parsed.ok) fields.causation_id = parsed.code === 'too_long' ? 'too_long' : 'causation_id_invalid';
    else result.causation_id = parsed.value;
  }

  if (record.links !== undefined && record.links !== null) {
    if (!isPlainObject(record.links)) {
      fields.links = 'links_invalid';
    } else if (record.links.status_callback !== undefined && record.links.status_callback !== null) {
      if (!isValidHttpUrl(record.links.status_callback)) {
        fields['links.status_callback'] = 'url_invalid';
      } else {
        result.links = { status_callback: record.links.status_callback };
      }
    } else {
      result.links = {};
    }
  }

  return result;
}

function validateEnvelope(record: Record<string, unknown>, type: string): EcosystemEnvelope {
  const fields: Record<string, string> = {};

  const id = readTrimmedString(record.id);
  if (!id.ok) fields.id = id.code;

  if (record.version === undefined || record.version === null) {
    fields.version = 'required';
  } else if (record.version !== ECOSYSTEM_CONTRACT_VERSION) {
    fields.version = 'version_unsupported';
  }

  if (record.occurred_at === undefined || record.occurred_at === null || record.occurred_at === '') {
    fields.occurred_at = 'required';
  } else if (!isValidIso8601(record.occurred_at)) {
    fields.occurred_at = 'occurred_at_invalid';
  }

  const source = readTrimmedString(record.source, 64);
  if (!source.ok) {
    fields.source = source.code;
  } else if (!SLUG_PATTERN.test(source.value)) {
    fields.source = 'source_invalid';
  }

  if (record.environment === undefined || record.environment === null || record.environment === '') {
    fields.environment = 'required';
  } else if (record.environment !== 'sandbox' && record.environment !== 'production') {
    fields.environment = 'environment_invalid';
  }

  const tenantRef = readTrimmedString(record.tenant_ref);
  if (!tenantRef.ok) fields.tenant_ref = tenantRef.code;

  const hasSnakeKey = record.idempotency_key !== undefined && record.idempotency_key !== null;
  const hasCamelKey = record.idempotencyKey !== undefined && record.idempotencyKey !== null;
  const rawKey = hasSnakeKey ? record.idempotency_key : record.idempotencyKey;
  const idempotencyKey = readTrimmedString(rawKey);
  if (!idempotencyKey.ok) {
    fields.idempotency_key = idempotencyKey.code;
  } else if (hasSnakeKey && hasCamelKey) {
    const camelParsed = readTrimmedString(record.idempotencyKey);
    if (!camelParsed.ok || camelParsed.value !== idempotencyKey.value) {
      fields.idempotency_key = 'idempotency_key_mismatch';
    }
  }

  if (!isPlainObject(record.data)) {
    fields.data = 'data_invalid';
  }

  const optionals = validateOptionalEnvelopeFields(record, fields);

  if (Object.keys(fields).length > 0) {
    throw new AppError('envelope_invalid', 400, fields);
  }

  const envelope: EcosystemEnvelope = {
    id: (id as { ok: true; value: string }).value,
    type,
    version: ECOSYSTEM_CONTRACT_VERSION,
    occurred_at: record.occurred_at as string,
    source: (source as { ok: true; value: string }).value,
    environment: record.environment as 'sandbox' | 'production',
    tenant_ref: (tenantRef as { ok: true; value: string }).value,
    idempotency_key: (idempotencyKey as { ok: true; value: string }).value,
    data: record.data as Record<string, unknown>,
  };
  if (optionals.correlation_id !== undefined) envelope.correlation_id = optionals.correlation_id;
  if (optionals.causation_id !== undefined) envelope.causation_id = optionals.causation_id;
  if (optionals.links !== undefined) envelope.links = optionals.links;
  return envelope;
}

function validatePresentEnvelopeFields(record: Record<string, unknown>): void {
  const fields: Record<string, string> = {};

  if ('id' in record && record.id !== undefined) {
    const id = readTrimmedString(record.id);
    if (!id.ok) fields.id = id.code;
  }
  if ('version' in record && record.version !== undefined) {
    if (record.version !== ECOSYSTEM_CONTRACT_VERSION) fields.version = 'version_unsupported';
  }
  if ('occurred_at' in record && record.occurred_at !== undefined) {
    if (!isValidIso8601(record.occurred_at)) fields.occurred_at = 'occurred_at_invalid';
  }
  if ('source' in record && record.source !== undefined) {
    const source = readTrimmedString(record.source, 64);
    if (!source.ok || !SLUG_PATTERN.test(source.value)) fields.source = 'source_invalid';
  }
  if ('environment' in record && record.environment !== undefined) {
    if (record.environment !== 'sandbox' && record.environment !== 'production') {
      fields.environment = 'environment_invalid';
    }
  }
  if ('tenant_ref' in record && record.tenant_ref !== undefined) {
    const tenantRef = readTrimmedString(record.tenant_ref);
    if (!tenantRef.ok) fields.tenant_ref = tenantRef.code;
  }
  if ('idempotency_key' in record && record.idempotency_key !== undefined) {
    const key = readTrimmedString(record.idempotency_key);
    if (!key.ok) fields.idempotency_key = key.code;
  }
  validateOptionalEnvelopeFields(record, fields);

  if (Object.keys(fields).length > 0) {
    throw new AppError('envelope_invalid', 400, fields);
  }
}

export function parsePublishEvent(raw: unknown): ParsedPublishEvent {
  if (!isPlainObject(raw)) {
    throw new AppError('invalid', 400, { body: 'invalid' });
  }

  const rawType = raw.type;
  if (typeof rawType !== 'string' || rawType.length > 80 || !EVENT_TYPE_PATTERN.test(rawType)) {
    const code = typeof rawType === 'string' && rawType.length > 80 ? 'too_long' : 'type_invalid';
    throw new AppError('invalid', 400, { type: code });
  }

  if (isEcosystemEvent(rawType)) {
    return { kind: 'ecosystem', envelope: validateEnvelope(raw, rawType) };
  }

  const hasEnvelopeField = ENVELOPE_ONLY_KEYS.some((key) => key in raw && raw[key] !== undefined);
  if (hasEnvelopeField) {
    validatePresentEnvelopeFields(raw);
  }

  const legacyFields: Record<string, string> = {};
  if (!isPlainObject(raw.data)) legacyFields.data = 'data_invalid';

  let idempotencyKey: string | undefined;
  const rawKey = raw.idempotencyKey ?? raw.idempotency_key;
  if (rawKey !== undefined) {
    const parsedKey = readTrimmedString(rawKey);
    if (!parsedKey.ok) legacyFields.idempotencyKey = parsedKey.code;
    else idempotencyKey = parsedKey.value;
  }

  if (Object.keys(legacyFields).length > 0) {
    throw new AppError('invalid', 400, legacyFields);
  }

  return {
    kind: 'legacy',
    event: {
      type: rawType,
      data: raw.data as Record<string, unknown>,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    },
  };
}

export function ecosystemContract() {
  return {
    name: 'nuncia',
    role: 'event_bus',
    contract_version: ECOSYSTEM_CONTRACT_VERSION,
    catalog: [...ECOSYSTEM_EVENTS],
    consumes: [...ECOSYSTEM_EVENTS],
    emits: [...ECOSYSTEM_EMITS],
    endpoints: {
      publish: '/v1/events',
      destinations: '/api/destinations',
      module: {
        deliveries: '/v1/module/deliveries',
        delivery: '/v1/module/deliveries/:id',
        redeliver: '/v1/module/deliveries/:id/redeliver',
        cancel: '/v1/module/deliveries/:id/cancel',
      },
    },
    scopes: {
      publish: ['POST /v1/events', 'POST /v1/whatsapp/messages'],
      module: [
        'GET /v1/module/deliveries',
        'GET /v1/module/deliveries/:id',
        'POST /v1/module/deliveries/:id/redeliver',
        'POST /v1/module/deliveries/:id/cancel',
      ],
    },
    signature: {
      standard: 'Standard Webhooks',
      algorithm: 'HMAC-SHA256',
      headers: ['webhook-id', 'webhook-timestamp', 'webhook-signature'],
    },
    templates: DESTINATION_TEMPLATE_LIST.map((tpl) => ({
      id: tpl.id,
      name: tpl.name,
      events: [...tpl.events],
      inbound_path: tpl.inboundPath,
    })),
  };
}
