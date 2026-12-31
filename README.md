# Kobrix Browser Bridge (Chrome Extension MV3 + PC Bridge)

Connect Chrome, Edge, or Brave on your PC (Windows, Linux, macOS) to **Kobrix Code** so your agent can open tabs and read live pages.

## 1. Install Extension (Load Unpacked)
1. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder.

## 2. Start PC Bridge Server (Zero Dependencies)
```bash
node bridge/server.mjs
```
Optional security token & LAN bind:
```bash
HOST=0.0.0.0 PORT=4097 KOBRIX_BRIDGE_TOKEN=your-secret node bridge/server.mjs
```

## 3. Connect & Test
1. Click the extension icon in Chrome, keep `ws://127.0.0.1:4097/browser`, and tap **Connect to PC Bridge**.
2. Check status: `curl http://127.0.0.1:4097/status`
3. Open a tab remotely:
   ```bash
   curl -X POST http://127.0.0.1:4097/action -H "Content-Type: application/json" -d '{"action":"open","url":"https://github.com"}'
   ```
4. Read the active tab:
   ```bash
   curl -X POST http://127.0.0.1:4097/action -H "Content-Type: application/json" -d '{"action":"read"}'
   ```
