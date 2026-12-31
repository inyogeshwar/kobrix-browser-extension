# Kobrix Browser Extension & PC Bridge — Agent Guide (`AGENTS.md`)

- **Purpose:** Chrome/Edge/Brave Manifest V3 extension + zero-dependency Node.js PC Bridge server (`bridge/server.mjs`).
- **Extension Tools (`background.js` v1.1.0):** `open`, `read`, `scroll`, `click`, `type`, `screenshot`, `tabs`, `close` (with 20s MV3 keepalive ping/pong and `<all_urls>` host permission).
- **Server (`bridge/server.mjs`):**
  - Start: `node bridge/server.mjs` (default `ws://127.0.0.1:4097/browser`)
  - Optional LAN mode: `HOST=0.0.0.0 PORT=4097 KOBRIX_BRIDGE_TOKEN=<secret> node bridge/server.mjs`
  - Endpoints: `GET /status`, `POST /action`, `WS /browser`
- **Critical WebSocket Rules:**
  - RFC 6455 magic GUID MUST be `258EAFA5-E914-47DA-95CA-C5AB0DC85B11`.
  - Keep TCP frame buffering in `decodeWsFrames` so large PNG screenshots (> 64 KB) do not timeout.
- **Verify:** Run `node --check background.js` and `node --check bridge/server.mjs` before pushing.
- **Git privacy:** Commit using your GitHub noreply email.
