// Kobrix Browser Bridge v1.1 (MV3 service worker)
// Full browser automation tools: open, read, screenshot, click, type, scroll, tabs, close.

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

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab found");
  return tab;
}

async function handleAction(msg) {
  switch (msg.action) {
    case "open": {
      if (!msg.url) throw new Error("Missing url");
      const tab = await chrome.tabs.create({ url: msg.url, active: true });
      return { tabId: tab.id, url: msg.url };
    }
    case "tabs": {
      const list = await chrome.tabs.query({ currentWindow: true });
      return list.map(t => ({ id: t.id, title: t.title, url: t.url, active: t.active }));
    }
    case "close": {
      const targetId = msg.tabId || (await getActiveTab()).id;
      await chrome.tabs.remove(targetId);
      return { closed: targetId };
    }
    case "read": {
      const tab = await getActiveTab();
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({
          url: location.href,
          title: document.title,
          text: (document.body?.innerText || "").slice(0, 4000)
        })
      });
      return result;
    }
    case "scroll": {
      const tab = await getActiveTab();
      const dir = String(msg.direction || "down").toLowerCase();
      const amount = Number(msg.amount || 600);
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [dir, amount],
        func: (direction, px) => {
          if (direction === "top") window.scrollTo(0, 0);
          else if (direction === "bottom") window.scrollTo(0, document.body.scrollHeight);
          else if (direction === "up") window.scrollBy(0, -px);
          else window.scrollBy(0, px);
          return { scrollY: window.scrollY };
        }
      });
      return { scrolled: dir };
    }
    case "click": {
      const tab = await getActiveTab();
      const selector = String(msg.selector || "");
      if (!selector) throw new Error("Missing selector");
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [selector],
        func: (sel) => {
          let el = null;
          try { el = document.querySelector(sel); } catch (_) {}
          if (!el) {
            el = Array.from(document.querySelectorAll("a,button,[role=button]"))
              .find(n => (n.innerText || "").trim().toLowerCase().includes(sel.toLowerCase()));
          }
          if (!el) return { clicked: false, error: "Element not found" };
          el.click();
          return { clicked: true, text: (el.innerText || "").slice(0, 80) };
        }
      });
      return result;
    }
    case "type": {
      const tab = await getActiveTab();
      const selector = String(msg.selector || "input,textarea");
      const text = String(msg.text || "");
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [selector, text, Boolean(msg.submit)],
        func: (sel, val, submit) => {
          const el = document.querySelector(sel);
          if (!el) return { typed: false, error: "Input not found" };
          el.focus();
          el.value = val;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          if (submit && el.form) el.form.submit();
          return { typed: true };
        }
      });
      return result;
    }
    case "screenshot": {
      const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: "png" });
      return { mimeType: "image/png", dataUrl };
    }
    default:
      throw new Error(`Unsupported action: ${msg.action}`);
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
      try {
        const data = await handleAction(msg);
        ws?.send(JSON.stringify({ id: msg.id, ok: true, data }));
      } catch (err) {
        ws?.send(JSON.stringify({ id: msg.id, ok: false, error: String(err?.message || err) }));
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
    stopKeepAlive();
    chrome.storage.local.set({ status: "disconnected" });
    sendResponse({ ok: true });
  }
});
