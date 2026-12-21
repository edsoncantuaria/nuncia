/**
 * Local doubles for the outside world in e2e and screenshots:
 * an HTTP endpoint that receives Nuncia deliveries and an SMTP server that captures mail.
 * Control endpoints (/_config, /_received, /_emails, /_reset) let the tests script scenarios.
 */
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';

const HTTP_PORT = Number(process.env.STUB_HTTP_PORT || 28791);
const SMTP_PORT = Number(process.env.STUB_SMTP_PORT || 28792);

const state = {
  /** Status the webhook endpoint answers with; [status, times] pairs consumed in order. */
  script: [],
  received: [],
  emails: [],
};

const decodeBase64 = (value) => Buffer.from(value, 'base64').toString('utf8');

function readBody(request) {
  return new Promise((resolve) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => resolve(text));
  });
}

const http = createHttpServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://stub');
  const body = await readBody(request);
  if (pathname === '/_health') {
    response.writeHead(200).end('ok');
    return;
  }
  if (pathname === '/_reset') {
    state.script = [];
    state.received = [];
    state.emails = [];
    response.writeHead(200).end('{}');
    return;
  }
  if (pathname === '/_config') {
    state.script.push(...JSON.parse(body));
    response.writeHead(200).end('{}');
    return;
  }
  if (pathname === '/_received') {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state.received));
    return;
  }
  if (pathname === '/_emails') {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state.emails));
    return;
  }
  const [status, times] = state.script.shift() ?? [200, 1];
  if (times > 1) state.script.unshift([status, times - 1]);
  state.received.push({
    path: pathname,
    at: Date.now(),
    status,
    id: request.headers['webhook-id'] ?? '',
    timestamp: request.headers['webhook-timestamp'] ?? '',
    signature: request.headers['webhook-signature'] ?? '',
    body,
  });
  response
    .writeHead(status, { 'content-type': 'application/json' })
    .end(status < 300 ? '{"received":true}' : 'unavailable');
});

// SMTP in plain mode (the worker connects with MAIL_SECURE=none). One session at a time is enough.
const smtp = createNetServer((socket) => {
  const write = (line) => socket.write(`${line}\r\n`);
  write('220 stub.local ESMTP ready');
  let dataMode = false;
  let message = '';
  socket.on('data', (chunk) => {
    const text = chunk.toString();
    if (dataMode) {
      message += text;
      if (!message.endsWith('\r\n.\r\n')) return;
      dataMode = false;
      const to = /^To: <(.+)>/m.exec(message)?.[1] ?? '';
      const subject = /^Subject: =\?UTF-8\?B\?(.+)\?=/m.exec(message)?.[1] ?? '';
      const mailBody = /Content-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n\.\r\n/.exec(message)?.[1] ?? '';
      state.emails.push({
        to,
        subject: decodeBase64(subject.replace(/\r\n/g, '')),
        text: decodeBase64(mailBody.replace(/\r\n/g, '')),
      });
      message = '';
      write('250 accepted');
      return;
    }
    for (const line of text.split('\r\n').filter(Boolean)) {
      const command = line.toUpperCase();
      if (command.startsWith('DATA')) {
        dataMode = true;
        write('354 go ahead');
        return;
      }
      if (command.startsWith('QUIT')) {
        write('221 bye');
        socket.end();
        return;
      }
      write(command.startsWith('EHLO') ? '250-stub.local\r\n250 OK' : '250 OK');
    }
  });
});

http.listen(HTTP_PORT, '127.0.0.1', () => process.stdout.write(`http stub on ${HTTP_PORT}\n`));
smtp.listen(SMTP_PORT, '127.0.0.1', () => process.stdout.write(`smtp stub on ${SMTP_PORT}\n`));
