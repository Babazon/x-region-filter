/* Shared settings storage for the popup and options page. */
(() => {
  const { normalizeSettings } = XRG_CONFIG;
  const KEY = "settings";

  async function load() {
    let local = {};
    let sync = {};
    try { local = await chrome.storage.local.get(KEY); } catch { /* ignore */ }
    if (!local[KEY]) {
      try { sync = await chrome.storage.sync.get(KEY); } catch { /* ignore */ }
    }
    return normalizeSettings(local[KEY] || sync[KEY] || {});
  }

  async function save(settings) {
    const normalized = normalizeSettings(settings);
    await chrome.storage.local.set({ [KEY]: normalized });
    return normalized;
  }

  async function update(patch) {
    const current = await load();
    return save({ ...current, ...patch });
  }

  function onChange(callback) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[KEY]) {
        callback(normalizeSettings(changes[KEY].newValue || {}));
      }
    });
  }

  async function clearCache() {
    await chrome.storage.local.remove(["aboutCache", "stats", "rateLimitUntil"]);
    await chrome.storage.local.set({ cacheClearedAt: Date.now() });
  }

  function exportSettings(settings) {
    const normalized = normalizeSettings(settings);
    // Never put auth material in a file the user might share.
    const { authToken, csrfToken, ...safe } = normalized;
    return {
      app: "x-region-filter",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: safe
    };
  }

  function importSettings(value, current = null) {
    const raw = value && typeof value === "object" && value.settings && typeof value.settings === "object"
      ? value.settings
      : value;
    if (!raw || typeof raw !== "object") throw new Error("That file does not contain settings.");
    const normalized = normalizeSettings(raw);

    // Exports intentionally omit auth tokens. Keep the tokens already saved
    // locally unless the imported file explicitly provides replacements.
    if (current) {
      if (!Object.prototype.hasOwnProperty.call(raw, "authToken")) {
        normalized.authToken = current.authToken || "";
      }
      if (!Object.prototype.hasOwnProperty.call(raw, "csrfToken")) {
        normalized.csrfToken = current.csrfToken || "";
      }
    }
    return normalized;
  }

  globalThis.XRG_SETTINGS = {
    load,
    save,
    update,
    onChange,
    clearCache,
    exportSettings,
    importSettings
  };
})();
