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

/** Returns a sender that answers `false` when mail is not configured or the server refused it. */
export function mailer(env: Env, connect: Connect): (mail: Mail) => Promise<boolean> {
  return async (mail) => {
    const config = smtpConfig(env);
    if (!config) return false;
    try {
      await sendSmtp(connect, config, mail);
      return true;
    } catch (error) {
      console.error('mail not sent', error instanceof Error ? error.message : error);
      return false;
    }
  };
}
