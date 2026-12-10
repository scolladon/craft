// Local stand-in for the Slack Web API and a Socket Mode WebSocket. Test helper only: binds
// 127.0.0.1, hand-rolls the RFC 6455 frames it needs, records every call and ack.

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const LOOPBACK = '127.0.0.1';
const TS_BASE = 1700000000;
const FIRST_SEQUENCE = 100;
const OP_TEXT = 0x1;
const OP_CLOSE = 0x8;
const FIN = 0x80;
const LEN_16 = 126;
const LEN_64 = 127;
const MAX_16 = 0xffff;
const MASK_BYTES = 4;
const LOW_7 = 0x7f;
const SEQUENCE_PAD = 3;

const frame = (opcode, payload) => {
  const length = payload.length;
  if (length < LEN_16) return Buffer.concat([Buffer.from([FIN | opcode, length]), payload]);
  if (length <= MAX_16) {
    const head = Buffer.alloc(4);
    head[0] = FIN | opcode;
    head[1] = LEN_16;
    head.writeUInt16BE(length, 2);
    return Buffer.concat([head, payload]);
  }
  const head = Buffer.alloc(10);
  head[0] = FIN | opcode;
  head[1] = LEN_64;
  head.writeBigUInt64BE(BigInt(length), 2);
  return Buffer.concat([head, payload]);
};

// Returns { opcode, payload, rest } for one complete masked client frame, or null.
const decode = (buffer) => {
  if (buffer.length < 2) return null;
  const opcode = buffer[0] & 0x0f;
  let length = buffer[1] & LOW_7;
  let offset = 2;
  if (length === LEN_16) {
    if (buffer.length < 4) return null;
    length = buffer.readUInt16BE(2);
    offset = 4;
  } else if (length === LEN_64) {
    if (buffer.length < 10) return null;
    length = Number(buffer.readBigUInt64BE(2));
    offset = 10;
  }
  if (buffer.length < offset + MASK_BYTES + length) return null;
  const mask = buffer.subarray(offset, offset + MASK_BYTES);
  const payload = Buffer.from(buffer.subarray(offset + MASK_BYTES, offset + MASK_BYTES + length));
  payload.forEach((byte, index) => {
    payload[index] = byte ^ mask[index % MASK_BYTES];
  });
  return { opcode, payload, rest: buffer.subarray(offset + MASK_BYTES + length) };
};

const readBody = (request) =>
  new Promise((resolve) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => resolve(body));
  });

export const startFakeSlack = async () => {
  const calls = [];
  const acks = [];
  const closes = [];
  let seeded = [];
  let sequence = FIRST_SEQUENCE;
  let socket = null;
  let port = 0;

  const nextTs = () => `${TS_BASE}.${String(sequence++).padStart(SEQUENCE_PAD, '0')}000`;

  let failingHistory = 0;
  let failingOpens = 0;

  const answerOf = (method, form) => {
    if (method === 'auth.test') return { ok: true, user_id: 'U-BOT' };
    if (method === 'apps.connections.open' && failingOpens-- > 0) return { ok: false, error: 'ratelimited' };
    if (method === 'apps.connections.open') return { ok: true, url: `ws://${LOOPBACK}:${port}/socket` };
    if (method === 'chat.postMessage') return { ok: true, ts: nextTs(), channel: form.channel };
    if (method === 'conversations.create') return { ok: true, channel: { id: `C-${form.name}` } };
    if (method === 'conversations.replies' && failingHistory-- > 0) return { ok: false, error: 'ratelimited' };
    if (method === 'conversations.replies') return { ok: true, messages: seeded };
    return { ok: true };
  };

  const send = (payload) => socket?.write(frame(OP_TEXT, Buffer.from(JSON.stringify(payload))));

  const onFrames = (sock) => {
    let pending = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      for (let next = decode(pending); next; next = decode(pending)) {
        pending = next.rest;
        if (next.opcode === OP_CLOSE) {
          closes.push(sock.remotePort);
          sock.end(frame(OP_CLOSE, Buffer.alloc(0)));
          return;
        }
        acks.push(JSON.parse(next.payload.toString('utf8')));
      }
    });
    sock.on('error', () => {});
  };

  const server = createServer(async (request, response) => {
    const method = request.url.replace('/api/', '');
    const form = Object.fromEntries(new URLSearchParams(await readBody(request)));
    calls.push({ method, authorization: request.headers.authorization, form });
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(answerOf(method, form)));
  });

  server.on('upgrade', (request, sock) => {
    const accept = createHash('sha1').update(request.headers['sec-websocket-key'] + WS_GUID).digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket = sock;
    onFrames(sock);
    send({ type: 'hello' });
  });

  await new Promise((resolve) => server.listen(0, LOOPBACK, resolve));
  port = server.address().port;

  return {
    apiBase: `http://${LOOPBACK}:${port}/api`,
    calls,
    acks,
    closes,
    sendEnvelope: send,
    sendText: (text) => socket?.write(frame(OP_TEXT, Buffer.from(text))),
    dropSocket: () => socket?.destroy(),
    seedReplies: (messages) => {
      seeded = messages;
    },
    failHistory: (count) => {
      failingHistory = count;
    },
    failConnectionsOpen: (count) => {
      failingOpens = count;
    },
    close: () =>
      new Promise((resolve) => {
        socket?.destroy();
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
};
