const urlInput = document.getElementById("bridgeUrl");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["bridgeUrl", "status"], ({ bridgeUrl, status }) => {
  urlInput.value = bridgeUrl || "ws://127.0.0.1:4097/browser";
  statusEl.textContent = "Status: " + (status || "disconnected");
});

document.getElementById("connectBtn").addEventListener("click", () => {
  chrome.storage.local.set({ bridgeUrl: urlInput.value.trim() }, () => {
    chrome.runtime.sendMessage({ type: "connect" });
    statusEl.textContent = "Status: connecting...";
  });
});

document.getElementById("disconnectBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "disconnect" });
  statusEl.textContent = "Status: disconnected";
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.status) {
    statusEl.textContent = "Status: " + changes.status.newValue;
  }
});
