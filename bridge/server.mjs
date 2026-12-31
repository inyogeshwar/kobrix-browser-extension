/**
 * Kobrix PC Browser Bridge Server (zero external dependencies, pure Node.js 18+).
 * Pairs your Chrome/Edge/Brave Kobrix Browser Extension (ws://127.0.0.1:4097/browser)
 * with Kobrix Code on your phone or local CLI via HTTP POST /action.
 *
 * Usage:
 *   node bridge/server.mjs
 *   (optional) KOBRIX_BRIDGE_TOKEN=mysecret PORT=4097 node bridge/server.mjs
 */
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.PORT || 4097);
const HOST = process.env.HOST || "127.0.0.1";
const TOKEN = process.env.KOBRIX_BRIDGE_TOKEN || "";

let wsSocket = null;
const pending = new Map();
let reqCounter = 1;

function sendWsText(socket, text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function decodeWsFrames(chunk) {
  const messages = [];
  let offset = 0;
  while (offset + 2 <= chunk.length) {
    const startOffset = offset;
    const opcode = chunk[offset] & 0x0f;
    const masked = (chunk[offset + 1] & 0x80) !== 0;
    let len = chunk[offset + 1] & 0x7f;
    offset += 2;
    if (len === 126) {
      if (offset + 2 > chunk.length) { offset = startOffset; break; }
      len = chunk.readUInt16BE(offset);
      offset += 2;
    } else if (len === 127) {
      if (offset + 8 > chunk.length) { offset = startOffset; break; }
      len = Number(chunk.readBigUInt64BE(offset));
      offset += 8;
    }
    const mask = masked ? chunk.subarray(offset, offset + 4) : null;
    if (masked) {
      if (offset + 4 > chunk.length) { offset = startOffset; break; }
      offset += 4;
    }
    if (offset + len > chunk.length) { offset = startOffset; break; }
    const data = Buffer.from(chunk.subarray(offset, offset + len));
    offset += len;
    if (masked && mask) {
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    }
    if (opcode === 0x8) return { close: true, messages, remaining: Buffer.alloc(0) };
    if (opcode === 0x1) messages.push(data.toString("utf8"));
  }
  return { close: false, messages, remaining: chunk.subarray(offset) };
}

function jsonRes(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") return jsonRes(res, 204, {});

  if (req.url === "/status" && req.method === "GET") {
    return jsonRes(res, 200, {
      ok: true,
      extension_connected: Boolean(wsSocket && !wsSocket.destroyed),
      port: PORT
    });
  }

  if (req.url === "/action" && req.method === "POST") {
    if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) {
      return jsonRes(res, 401, { error: "unauthorized" });
    }
    if (!wsSocket || wsSocket.destroyed) {
      return jsonRes(res, 503, { error: "Browser extension is not connected" });
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body || "{}");
        const id = reqCounter++;
        const timer = setTimeout(() => {
          pending.delete(id);
          jsonRes(res, 504, { error: "timeout waiting for browser extension" });
        }, 15_000);
        pending.set(id, (msg) => {
          clearTimeout(timer);
          jsonRes(res, 200, msg);
        });
        sendWsText(wsSocket, JSON.stringify({ ...parsed, id }));
      } catch (_) {
        jsonRes(res, 400, { error: "invalid JSON" });
      }
    });
    return;
  }

  jsonRes(res, 404, { error: "not_found", endpoints: ["GET /status", "POST /action", "WS /browser"] });
});

server.on("upgrade", (req, socket) => {
  if (!req.url?.startsWith("/browser")) {
    socket.destroy();
    return;
  }
  const key = req.headers["sec-websocket-key"];
  if (!key) return socket.destroy();
  const accept = crypto
    .createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  if (wsSocket && !wsSocket.destroyed) wsSocket.destroy();
  wsSocket = socket;
  console.log("[Kobrix Bridge] Browser extension connected.");

  let wsBuf = Buffer.alloc(0);
  socket.on("data", (buf) => {
    wsBuf = Buffer.concat([wsBuf, buf]);
    const { close, messages, remaining } = decodeWsFrames(wsBuf);
    wsBuf = remaining;
    if (close) return socket.destroy();
    for (const raw of messages) {
      try {
        const msg = JSON.parse(raw);
        if (msg.type === "ping") {
          sendWsText(socket, JSON.stringify({ type: "pong" }));
          continue;
        }
        if (msg.id && pending.has(msg.id)) {
          const cb = pending.get(msg.id);
          pending.delete(msg.id);
          cb(msg);
        }
      } catch (_) {}
    }
  });
  socket.on("close", () => {
    if (wsSocket === socket) wsSocket = null;
    console.log("[Kobrix Bridge] Browser extension disconnected.");
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[Kobrix Bridge] Listening on http://${HOST}:${PORT}`);
  console.log(`[Kobrix Bridge] Extension WebSocket URL: ws://${HOST}:${PORT}/browser`);
  console.log(`[Kobrix Bridge] Status check: http://${HOST}:${PORT}/status`);
});
