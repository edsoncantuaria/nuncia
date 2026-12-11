/** WhatsApp Business Cloud API (Meta Graph): sends one message from the project's phone number. */
import type { Services } from '../env';
import { providerCall, required } from './call';

const DEFAULT_VERSION = 'v23.0';

export type WhatsAppMessage =
  { to: string; text: string } | { to: string; template: { name: string; language: string } };

export async function sendWhatsApp(services: Services, message: WhatsAppMessage): Promise<string> {
  const { env } = services;
  const token = required(env.WHATSAPP_ACCESS_TOKEN, 'WHATSAPP_ACCESS_TOKEN');
  const phone = required(env.WHATSAPP_PHONE_NUMBER_ID, 'WHATSAPP_PHONE_NUMBER_ID');
  const content =
    'text' in message
      ? { type: 'text', text: { body: message.text } }
      : {
          type: 'template',
          template: { name: message.template.name, language: { code: message.template.language } },
        };
  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || DEFAULT_VERSION}/${encodeURIComponent(phone)}/messages`;
  const answer = await providerCall<{ messages?: { id: string }[] }>(services, 'whatsapp', url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: message.to, ...content }),
  });
  return answer.messages?.[0]?.id ?? '';
}
