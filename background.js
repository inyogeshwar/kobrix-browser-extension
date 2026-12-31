// Kobrix Browser Bridge (MV3 service worker)
// Connects to local Kobrix PC Bridge / WebSocket server on 127.0.0.1.

let ws = null;
let keepAliveTimer = null;

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "ping" }));
    }
  }, 20000);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

async function connectBridge() {
  const { bridgeUrl = "ws://127.0.0.1:4097/browser" } = await chrome.storage.local.get("bridgeUrl");
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  try {
    ws = new WebSocket(bridgeUrl);
    ws.onopen = () => {
      chrome.storage.local.set({ status: "connected" });
      startKeepAlive();
    };
    ws.onclose = () => {
      stopKeepAlive();
      chrome.storage.local.set({ status: "disconnected" });
      ws = null;
    };
    ws.onerror = () => chrome.storage.local.set({ status: "error" });
    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data || "{}");
      if (msg.type === "pong") return;
      if (msg.action === "open" && msg.url) {
        const tab = await chrome.tabs.create({ url: msg.url });
        ws?.send(JSON.stringify({ id: msg.id, ok: true, tabId: tab.id }));
      } else if (msg.action === "read") {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return ws?.send(JSON.stringify({ id: msg.id, ok: false, error: "No active tab" }));
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => ({
            url: location.href,
            title: document.title,
            text: (document.body?.innerText || "").slice(0, 4000)
          })
        });
        ws?.send(JSON.stringify({ id: msg.id, ok: true, data: result }));
      } else {
        ws?.send(JSON.stringify({ id: msg.id, ok: false, error: "Unsupported action" }));
      }
    };
  } catch (_) {
    chrome.storage.local.set({ status: "error" });
  }
}

chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
  if (req.type === "connect") {
    connectBridge().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (req.type === "disconnect") {
    ws?.close();
    ws = null;
    chrome.storage.local.set({ status: "disconnected" });
    sendResponse({ ok: true });
  }
});
