import type { Env, Mail } from '../../env';
import { sendSmtp, type Connect, type SmtpConfig } from './smtp';

export function smtpConfig(env: Env): SmtpConfig | null {
  if (!env.MAIL_HOST || !env.MAIL_FROM) return null;
  const secure = env.MAIL_SECURE === 'tls' || env.MAIL_SECURE === 'none' ? env.MAIL_SECURE : 'starttls';
  return {
    host: env.MAIL_HOST,
    port: Number(env.MAIL_PORT || 587),
    secure,
    username: env.MAIL_USERNAME,
    password: env.MAIL_PASSWORD,
    from: env.MAIL_FROM,
  };
}

async function session(env: Env, connect: Connect, mail?: Mail): Promise<boolean> {
  const config = smtpConfig(env);
  if (!config) return false;
  try {
    await sendSmtp(connect, config, mail);
    return true;
  } catch (error) {
    console.error('mail not sent', error instanceof Error ? error.message : error);
    return false;
  }
}

/** Returns a sender that answers `false` when mail is not configured or the server refused it. */
export const mailer = (env: Env, connect: Connect) => (mail: Mail) => session(env, connect, mail);

/** Opens and authenticates a session without sending, to tell whether mail works right now. */
export const mailProbe = (env: Env, connect: Connect) => () => session(env, connect);
