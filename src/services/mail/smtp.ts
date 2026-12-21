/** Minimal SMTP submission client (RFC 5321) over any duplex socket. */
import { toBase64, utf8 } from '../../lib/encoding';
import type { Mail } from '../../env';

export interface SmtpSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  startTls: () => SmtpSocket;
  close: () => Promise<void>;
}

export type Connect = (
  address: { hostname: string; port: number },
  options: { secureTransport: 'on' | 'off' | 'starttls'; allowHalfOpen: boolean },
) => SmtpSocket;

export interface SmtpConfig {
  host: string;
  port: number;
  secure: 'tls' | 'starttls' | 'none';
  username?: string;
  password?: string;
  from: string;
}

interface Channel {
  command: (line: string | null, expected: number) => Promise<void>;
  release: () => void;
}

function channel(socket: SmtpSocket): Channel {
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const decoder = new TextDecoder();
  let buffer = '';
  const reply = async (): Promise<number> => {
    for (;;) {
      const done = /^(\d{3}) .*\r\n/m.exec(buffer);
      if (done) {
        buffer = buffer.slice(done.index + done[0].length);
        return Number(done[1]);
      }
      const chunk = await reader.read();
      if (chunk.done) throw new Error('smtp connection closed');
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  };
  return {
    async command(line, expected) {
      if (line !== null) await writer.write(utf8(`${line}\r\n`));
      const code = await reply();
      if (code !== expected) throw new Error(`smtp expected ${expected}, got ${code}`);
    },
    release() {
      reader.releaseLock();
      writer.releaseLock();
    },
  };
}

const header = (value: string) => value.replace(/[\r\n]+/g, ' ');
const encoded = (value: string) => `=?UTF-8?B?${toBase64(utf8(header(value)))}?=`;

export function message(config: SmtpConfig, mail: Mail, date: Date): string {
  const body = toBase64(utf8(mail.text)).replace(/.{1,76}/g, '$&\r\n');
  return [
    `From: Nuncia <${header(config.from)}>`,
    `To: <${header(mail.to)}>`,
    `Subject: ${encoded(mail.subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${config.from.split('@')[1] ?? 'nuncia'}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

async function transmit(io: Channel, config: SmtpConfig, mail: Mail): Promise<void> {
  await io.command(`MAIL FROM:<${header(config.from)}>`, 250);
  await io.command(`RCPT TO:<${header(mail.to)}>`, 250);
  await io.command('DATA', 354);
  await io.command(`${message(config, mail, new Date())}\r\n.`, 250);
}

/** Without a mail it only opens and authenticates the session, to prove the server is usable. */
export async function sendSmtp(connect: Connect, config: SmtpConfig, mail?: Mail): Promise<void> {
  const address = { hostname: config.host, port: config.port };
  const transport = { tls: 'on', starttls: 'starttls', none: 'off' } as const;
  let socket = connect(address, { secureTransport: transport[config.secure], allowHalfOpen: false });
  let io = channel(socket);
  try {
    await io.command(null, 220);
    await io.command('EHLO nuncia', 250);
    if (config.secure === 'starttls') {
      await io.command('STARTTLS', 220);
      io.release();
      socket = socket.startTls();
      io = channel(socket);
      await io.command('EHLO nuncia', 250);
    }
    if (config.username && config.password) {
      await io.command(`AUTH PLAIN ${toBase64(utf8(`\0${config.username}\0${config.password}`))}`, 235);
    }
    if (mail) await transmit(io, config, mail);
    await io.command('QUIT', 221);
  } finally {
    await socket.close().catch(() => undefined);
  }
}
