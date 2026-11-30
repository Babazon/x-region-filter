/* MV3 service worker: install defaults, per-tab badge, and tab broadcasts. */
importScripts("/src/config.js");

const X_TAB_RE = /^https:\/\/(?:x|twitter)\.com\//;
const BADGE_COLOR = "#1d9bf0";

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install") return;
  try {
    const stored = await chrome.storage.local.get("settings");
    if (!stored.settings) {
      await chrome.storage.local.set({ settings: XRG_CONFIG.cloneDefaults() });
    }
  } catch {
    /* Storage is unavailable during some enterprise-managed installs. */
  }
});

async function xTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    // Host permissions expose URLs only for x.com/twitter.com tabs here,
    // so this avoids requesting the broad "tabs" permission.
    return tabs.filter(tab => typeof tab.url === "string" && X_TAB_RE.test(tab.url));
  } catch {
    return [];
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  if (message.type === "XRG_BADGE") {
    const tabId = sender.tab && sender.tab.id;
    if (tabId == null) return;
    const count = Math.max(0, Number(message.hidden) || 0);
    const text = count > 999 ? "999+" : count > 0 ? String(count) : "";
    try {
      Promise.allSettled([
        chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR }),
        chrome.action.setBadgeText({ tabId, text }),
        chrome.action.setTitle({
          tabId,
          title: count > 0 ? `X Region Filter — ${count} blocked this session` : "X Region Filter"
        })
      ]).catch(() => {});
    } catch {
      /* The tab closed between the message and the badge update. */
    }
    return;
  }

  if (message.type === "XRG_BROADCAST") {
    (async () => {
      if (message.action === "clear") {
        await chrome.storage.local.remove(["aboutCache", "stats", "rateLimitUntil"]);
        await chrome.storage.local.set({ cacheClearedAt: Date.now() });
      }

      const tabs = await xTabs();
      const type = message.action === "clear" ? "XRG_CLEAR_CACHE" : "XRG_RESCAN";
      await Promise.allSettled(
        tabs.map(tab => (tab.id == null ? null : chrome.tabs.sendMessage(tab.id, { type })))
      );
      sendResponse({ ok: true, tabs: tabs.length });
    })().catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});
