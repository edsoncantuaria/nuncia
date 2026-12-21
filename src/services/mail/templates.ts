import type { Mail } from '../../env';

export type Lang = 'en' | 'pt' | 'es';

const RESET = {
  en: ['Choose a new Nuncia password', 'This link works once, for 30 minutes:'],
  pt: ['Escolha uma nova senha do Nuncia', 'Este link funciona uma única vez, por 30 minutos:'],
  es: ['Elige una nueva contraseña de Nuncia', 'Este enlace funciona una sola vez, durante 30 minutos:'],
} as const;

const INVITE = {
  en: ['You were invited to a Nuncia timetable', 'Choose your password here (valid for 7 days, once):'],
  pt: ['Você foi convidado para um quadro do Nuncia', 'Escolha sua senha aqui (vale 7 dias, uma vez):'],
  es: ['Te invitaron a un horario de Nuncia', 'Elige tu contraseña aquí (vale 7 días, una vez):'],
} as const;

const compose = (to: string, [subject, lead]: readonly [string, string], link: string): Mail => ({
  to,
  subject,
  text: `${lead}\n\n${link}\n`,
});

export const resetMail = (to: string, lang: Lang, link: string): Mail => compose(to, RESET[lang], link);
export const inviteMail = (to: string, lang: Lang, link: string): Mail => compose(to, INVITE[lang], link);

export const quoteMail = (to: string, quote: { name: string; email: string; what: string }): Mail => ({
  to,
  subject: `Quote request from ${quote.name}`,
  text: `${quote.name} <${quote.email}>\n\n${quote.what}\n`,
});
