export const EVENT_TYPES = [
  'payment.approved',
  'pix.received',
  'subscription.canceled',
  'order.created',
  'row.appended',
  'message.delivered',
  'email.bounced',
] as const;

/** Customers publish their own event names too, as long as they look like `noun.verb`. */
export const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,3}$/;
