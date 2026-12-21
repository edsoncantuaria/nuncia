import { describe, expect, it } from 'vitest';
import { mailer } from '../../src/services/mail/mailer';
import type { Connect, SmtpSocket } from '../../src/services/mail/smtp';
import type { Env } from '../../src/env';

/** A scripted SMTP server: answers each command and keeps what it heard. */
function fakeServer(rejectRecipient = false) {
  const heard: string[] = [];
  const secure: string[] = [];
  const open = (): SmtpSocket => {
    let reply: (line: string) => void = () => undefined;
    let inData = false;
    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        reply = (line) => controller.enqueue(new TextEncoder().encode(`${line}\r\n`));
        if (!secure.length) reply('220 ready');
      },
    });
    const answer = (text: string): string => {
      if (inData) {
        inData = false;
        return '250 queued';
      }
      if (text.startsWith('EHLO')) return '250-hello\r\n250 AUTH PLAIN';
      if (text.startsWith('STARTTLS')) return '220 go';
      if (text.startsWith('AUTH')) return '235 ok';
      if (text.startsWith('RCPT') && rejectRecipient) return '550 no such user';
      if (text.startsWith('DATA')) inData = true;
      return text.startsWith('DATA') ? '354 send' : text.startsWith('QUIT') ? '221 bye' : '250 ok';
    };
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        const text = new TextDecoder().decode(chunk);
        heard.push(text);
        reply(answer(text));
      },
    });
    const startTls = () => {
      secure.push('tls');
      return open();
    };
    return { readable, writable, startTls, close: async () => undefined };
  };
  return { connect: open as Connect, heard, secure };
}

const env = { MAIL_HOST: 'smtp.test', MAIL_FROM: 'nuncia@nuncia.test', MAIL_USERNAME: 'u', MAIL_PASSWORD: 'p' } as Env;
const mail = { to: 'ana@studio.test', subject: 'Olá', text: 'link' };

describe('smtp submission', () => {
  it('upgrades to TLS, authenticates and sends the message', async () => {
    const server = fakeServer();
    expect(await mailer(env, server.connect)(mail)).toBe(true);
    const transcript = server.heard.join('');
    expect(server.secure).toEqual(['tls']);
    expect(transcript).toMatch(
      /STARTTLS[\s\S]*AUTH PLAIN[\s\S]*MAIL FROM:<nuncia@nuncia.test>[\s\S]*RCPT TO:<ana@studio.test>/,
    );
  });

  it('keeps header injection out of the message', async () => {
    const server = fakeServer();
    await mailer(env, server.connect)({ ...mail, to: 'a@b.test\r\nBcc: x@y.test' });
    expect(server.heard.join('')).not.toContain('\r\nBcc:');
  });

  it('reports a refusal and a missing configuration', async () => {
    expect(await mailer(env, fakeServer(true).connect)(mail)).toBe(false);
    expect(await mailer({} as Env, fakeServer().connect)(mail)).toBe(false);
  });
});
