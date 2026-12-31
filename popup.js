// popup.js
const qs = sel => document.querySelector(sel);

function getOpts() {
  return {
    voiceName: qs("#voiceList").value || null,
    rate: parseFloat(qs("#rate").value || "1.0") || 1.0,
    pitch: parseFloat(qs("#pitch").value || "0") || 0,
    rubyPolicy: (qs("#preferRubyRt").checked ? "prefer_rt"
               : qs("#ignoreRubyRt").checked ? "ignore_rt"
               : "as_is")
  };
}

async function sendToTab(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); }
  catch { return null; }
}
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}
function isSupportedUrl(url=""){ return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url); }

// ---- 音声リスト読み込み（リトライ付き）----
async function loadVoicesIntoSelect() {
  const sel = qs("#voiceList");
  sel.innerHTML = `<option value="">読み込み中…</option>`;
  const tab = await getActiveTab();
  if (!tab || !isSupportedUrl(tab.url || "")) { sel.innerHTML = `<option value="">このタブでは取得できません</option>`; return; }

  const saved = await chrome.storage.local.get(["voiceName","rubyPolicy","rate","pitch"]);
  let attempts = 0, voices = [];
  while (attempts < 5) {
    const resp = await sendToTab(tab.id, { type: "GET_VOICES" });
    voices = resp?.voices || [];
    if (voices.length) break;
    await new Promise(r => setTimeout(r, 400));
    attempts++;
  }
  if (!voices.length) { sel.innerHTML = `<option value="">取得できませんでした</option>`; }
  else {
    sel.innerHTML = "";
    for (const v of voices) {
      const opt = document.createElement("option");
      opt.value = v.name;
      opt.textContent = `${v.name} - ${v.lang}`;
      sel.appendChild(opt);
    }
    if (saved.voiceName && voices.some(v => v.name === saved.voiceName)) sel.value = saved.voiceName;
  }

  // 既定は prefer_rt。保存がなければ prefer_rt をセット。
  const policy = saved.rubyPolicy || "prefer_rt";
  qs("#preferRubyRt").checked = policy === "prefer_rt";
  qs("#ignoreRubyRt").checked = policy === "ignore_rt";

  if (saved.rate)  qs("#rate").value  = saved.rate;
  if (saved.pitch) qs("#pitch").value = saved.pitch;
}

// チェックは排他にする & 設定を保存
function wireRubyToggles() {
  const a = qs("#preferRubyRt"), b = qs("#ignoreRubyRt");
  const sync = async (who) => {
    if (who === a && a.checked) b.checked = false;
    if (who === b && b.checked) a.checked = false;
    const rubyPolicy = a.checked ? "prefer_rt" : b.checked ? "ignore_rt" : "as_is";
    await chrome.storage.local.set({ rubyPolicy });
  };
  a.addEventListener("change", ()=>sync(a));
  b.addEventListener("change", ()=>sync(b));
}

document.addEventListener("DOMContentLoaded", () => {
  loadVoicesIntoSelect();
  wireRubyToggles();
  qs("#reloadVoices").addEventListener("click", loadVoicesIntoSelect);

  // 設定の保存
  qs("#voiceList").addEventListener("change", async () => {
    await chrome.storage.local.set({ voiceName: qs("#voiceList").value });
  });
  qs("#rate").addEventListener("change", async () => {
    await chrome.storage.local.set({ rate: qs("#rate").value });
  });
  qs("#pitch").addEventListener("change", async () => {
    await chrome.storage.local.set({ pitch: qs("#pitch").value });
  });
});

// ---- ボタン群 ----
async function withActiveTab(fn){ const tab = await getActiveTab(); if (tab) return fn(tab); }
qs("#speakSelection").addEventListener("click", () => withActiveTab(tab => sendToTab(tab.id, { type: "READ_SELECTION", opts: getOpts() })));
qs("#speakWhole").addEventListener("click", () => withActiveTab(tab => sendToTab(tab.id, { type: "READ_WHOLE", opts: getOpts() })));
qs("#pauseResume").addEventListener("click", () => withActiveTab(tab => sendToTab(tab.id, { type: "PAUSE_RESUME" })));
qs("#stop").addEventListener("click", () => withActiveTab(tab => sendToTab(tab.id, { type: "STOP" })));
qs("#openAndRead").addEventListener("click", async () => {
  const url = qs("#url").value.trim();
  if (!url) { alert("URLを入力してください"); return; }
  const opts = getOpts();
  const tab = await chrome.tabs.create({ url, active: true });
  if (!tab?.id) return;
  const listener = async (tabId, changeInfo) => {
    if (tabId === tab.id && changeInfo.status === "complete") {
      chrome.tabs.onUpdated.removeListener(listener);
      await sendToTab(tab.id, { type: "READ_WHOLE", opts });
    }
  };
  chrome.tabs.onUpdated.addListener(listener);
});

// ★ フロートパネルをページ上に表示/非表示
qs("#toggleFloat").addEventListener("click", () => {
  withActiveTab(tab => sendToTab(tab.id, { type: "TOGGLE_FLOAT_PANEL" }));
});
