(() => {
  const { normalizeHandle, LOOKUP_SPEEDS } = XRG_CONFIG;
  const GEO = XRG_GEO;
  const SETTINGS = XRG_SETTINGS;

  const $ = id => document.getElementById(id);
  const els = {
    enabled: $("enabled"),
    statusLine: $("statusLine"),
    notice: $("notice"),
    statHidden: $("statHidden"),
    statChecked: $("statChecked"),
    statBlocked: $("statBlocked"),
    statCache: $("statCache"),
    lookupForm: $("lookupForm"),
    handleInput: $("handleInput"),
    lookupBtn: $("lookupBtn"),
    lookupResult: $("lookupResult"),
    rescan: $("rescan"),
    clear: $("clear"),
    options: $("options"),
    rateInfo: $("rateInfo")
  };

  let settings = null;
  let tab = null;
  let status = null;
  let lookup = null;
  let noticeOverride = null;
  let noticeTimer = 0;
  let busy = false;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function fmtTime(timestamp) {
    try {
      return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "later";
    }
  }

  function setNotice(text, kind = "") {
    els.notice.textContent = text;
    els.notice.className = `notice${kind ? ` ${kind}` : ""}`;
  }

  function hideNotice() {
    els.notice.textContent = "";
    els.notice.className = "notice hidden";
  }

  function showTransient(text, kind = "good") {
    noticeOverride = { text, kind };
    renderNotice();
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      noticeTimer = 0;
      noticeOverride = null;
      renderNotice();
    }, 2600);
  }

  function renderNotice() {
    if (noticeOverride) {
      setNotice(noticeOverride.text, noticeOverride.kind);
      return;
    }
    if (!tab) {
      setNotice("Open x.com in this window to filter posts. Options still work.");
      return;
    }
    if (!status || status.fallback) {
      setNotice("Reload this x.com tab so the extension can attach to the page.", "warn");
      return;
    }
    const runtime = status.status;
    if (runtime && runtime.backoffUntil) {
      setNotice(`X rate-limited lookups. Paused until ${fmtTime(runtime.backoffUntil)}.`, "warn");
      return;
    }
    if (runtime && runtime.pausedReason === "auth") {
      setNotice("X rejected the lookup. Reload x.com, or add an auth token in Options.", "warn");
      return;
    }
    if (runtime && runtime.pausedReason === "endpoint") {
      setNotice("X changed its About endpoint. Open an account’s “About” panel once, or set an override in Options.", "warn");
      return;
    }
    if (!settings.enabled) {
      setNotice("Filtering is off. Turn it on to hide matching posts.");
      return;
    }
    hideNotice();
  }

  function renderStatus() {
    els.enabled.checked = !!settings.enabled;

    const stats = (status && status.stats) || { hidden: 0, checked: 0 };
    const sessionHidden = status && Number.isFinite(status.sessionHidden)
      ? status.sessionHidden
      : status && status.fallback
        ? "–"
        : Number(stats.hidden) || 0;
    els.statHidden.textContent = sessionHidden;
    els.statHidden.title = status && status.fallback
      ? "Reload the x.com tab to see the session count."
      : "Posts and replies hidden since this x.com page loaded.";
    els.statChecked.textContent = Number(stats.checked) || 0;
    els.statBlocked.textContent = settings.blocked.length;
    els.statCache.textContent = status && Number.isFinite(status.cacheCount) ? status.cacheCount : "–";

    let line = "Filtering on";
    if (!tab) line = "Not on x.com";
    else if (!status || status.fallback) line = "Waiting for the page";
    else if (!settings.enabled) line = "Filtering is off";
    else if (status.status && status.status.backoffUntil) {
      line = `Paused until ${fmtTime(status.status.backoffUntil)}`;
    } else if (status.status && status.status.pausedReason === "auth") {
      line = "Auth needed";
    } else if (status.status && status.status.pausedReason === "endpoint") {
      line = "Endpoint changed";
    } else if (status.status && status.status.queue > 0) {
      line = `Filtering · ${status.status.queue} in queue`;
    } else if (status.status && status.status.active > 0) {
      line = "Filtering · checking accounts";
    } else if (Number(status.sessionHidden) > 0) {
      line = `Filtering · ${status.sessionHidden} blocked this session`;
    }
    els.statusLine.textContent = line;

    const speed = LOOKUP_SPEEDS[settings.lookupSpeed] || LOOKUP_SPEEDS.normal;
    els.rateInfo.textContent = `Lookups: ${speed.label}`;
    renderNotice();
  }

  function actionButton(label, action, key, danger = false) {
    const button = element("button", danger ? "danger" : "", label);
    button.type = "button";
    button.dataset.action = action;
    if (key) button.dataset.key = key;
    return button;
  }

  function resultLine(label, value) {
    const row = element("div", "result-line");
    const left = element("span", "", label);
    const right = element("span", "", value);
    right.title = value;
    row.append(left, right);
    return row;
  }

  function renderResult() {
    const wrap = els.lookupResult;
    if (!lookup) {
      wrap.classList.add("hidden");
      wrap.replaceChildren();
      return;
    }

    wrap.classList.remove("hidden");
    wrap.replaceChildren();

    if (lookup.loading) {
      wrap.append(element("div", "result-empty", `Checking @${lookup.handle}…`));
      return;
    }

    if (lookup.error) {
      wrap.append(element("div", "result-empty", lookup.error));
      return;
    }

    const entry = lookup.entry;
    const handle = lookup.handle;

    if (!entry || entry.status === "none") {
      wrap.append(element("div", "result-empty", `X does not publish region data for @${handle}.`));
      const actions = element("div", "result-actions");
      actions.append(
        actionButton(settings.allowlist.includes(handle) ? "Remove allow" : "Allow account", "allow"),
        actionButton(settings.forceHide.includes(handle) ? "Remove force-hide" : "Force hide", "force", null, true)
      );
      wrap.append(actions);
      return;
    }

    wrap.append(resultLine("Account based in", entry.country || "Not shown"));
    wrap.append(resultLine("Connected via", entry.source || "Not shown"));

    if (entry.accurate === false) {
      wrap.append(element("div", "result-warn", "X marks this location as possibly inaccurate (VPN or shared connection)."));
    }

    const actions = element("div", "result-actions");

    if (entry.filterKey) {
      const blocked = settings.blocked.includes(entry.filterKey);
      actions.append(actionButton(
        `${blocked ? "Unblock" : "Block"} ${GEO.displayForFilterKey(entry.filterKey)}`,
        "toggle-block",
        entry.filterKey
      ));
    }

    if (entry.sourceKey) {
      const blocked = settings.blocked.includes(entry.sourceKey);
      actions.append(actionButton(
        `${blocked ? "Unblock" : "Block"} app store ${GEO.displayForFilterKey(entry.sourceKey)}`,
        "toggle-block",
        entry.sourceKey
      ));
    }

    actions.append(actionButton(
      settings.allowlist.includes(handle) ? "Remove allow" : "Allow account",
      "allow"
    ));
    actions.append(actionButton(
      settings.forceHide.includes(handle) ? "Remove force-hide" : "Force hide",
      "force",
      null,
      true
    ));

    wrap.append(actions);
  }

  function render() {
    renderStatus();
    renderResult();
  }

  async function loadFallbackStats() {
    try {
      const local = await chrome.storage.local.get(["stats", "aboutCache"]);
      return {
        ok: true,
        fallback: true,
        enabled: settings.enabled,
        blockedCount: settings.blocked.length,
        cacheCount: local.aboutCache && typeof local.aboutCache === "object"
          ? Object.keys(local.aboutCache).length
          : 0,
        stats: local.stats || { hidden: 0, checked: 0 },
        status: null
      };
    } catch {
      return null;
    }
  }

  async function refreshStatus() {
    if (!tab) {
      status = await loadFallbackStats();
      return;
    }
    try {
      status = await chrome.tabs.sendMessage(tab.id, { type: "XRG_STATUS" });
    } catch {
      status = await loadFallbackStats();
    }
  }

  async function toggleBlocked(key) {
    const blocked = new Set(settings.blocked);
    if (blocked.has(key)) blocked.delete(key);
    else blocked.add(key);
    settings = await SETTINGS.save({ ...settings, blocked: [...blocked] });
    render();
  }

  async function toggleAllow(handle) {
    const allow = new Set(settings.allowlist);
    const force = new Set(settings.forceHide);
    if (allow.has(handle)) {
      allow.delete(handle);
    } else {
      allow.add(handle);
      force.delete(handle);
    }
    settings = await SETTINGS.save({ ...settings, allowlist: [...allow], forceHide: [...force] });
    render();
  }

  async function toggleForce(handle) {
    const allow = new Set(settings.allowlist);
    const force = new Set(settings.forceHide);
    if (force.has(handle)) {
      force.delete(handle);
    } else {
      force.add(handle);
      allow.delete(handle);
    }
    settings = await SETTINGS.save({ ...settings, allowlist: [...allow], forceHide: [...force] });
    render();
  }

  async function onResultClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button || busy) return;
    const action = button.dataset.action;
    const handle = lookup && lookup.handle;
    if (!handle && action !== "toggle-block") return;

    busy = true;
    button.disabled = true;
    try {
      if (action === "toggle-block") await toggleBlocked(button.dataset.key);
      else if (action === "allow") await toggleAllow(handle);
      else if (action === "force") await toggleForce(handle);
      showTransient(action === "force" && settings.forceHide.includes(handle)
        ? `@${handle} will always be hidden.`
        : "Saved.", "good");
    } finally {
      busy = false;
      button.disabled = false;
      render();
    }
  }

  async function doLookup(event) {
    event.preventDefault();
    if (!tab) {
      showTransient("Open x.com first, then check an account.", "warn");
      return;
    }

    const handle = normalizeHandle(els.handleInput.value);
    if (!handle) {
      lookup = { error: "Enter a valid X handle (letters, numbers, underscore)." };
      renderResult();
      return;
    }

    lookup = { handle, loading: true };
    els.lookupBtn.disabled = true;
    els.lookupBtn.textContent = "Checking…";
    renderResult();

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "XRG_LOOKUP", handle });
      if (!response || !response.ok) {
        lookup = { handle, error: (response && response.error) || "Lookup failed. Try again in a moment." };
      } else {
        lookup = { handle, entry: response.entry };
      }
    } catch {
      lookup = { handle, error: "Could not reach the page. Reload x.com and try again." };
    } finally {
      els.lookupBtn.disabled = false;
      els.lookupBtn.textContent = "Check";
      renderResult();
      refreshStatus().then(renderStatus);
    }
  }

  async function doRescan() {
    if (!tab) {
      showTransient("Open x.com first.", "warn");
      return;
    }
    try {
      await chrome.tabs.sendMessage(tab.id, { type: "XRG_RESCAN" });
      showTransient("Timeline rescanned.");
      await refreshStatus();
      renderStatus();
    } catch {
      showTransient("Reload x.com so the extension can attach.", "warn");
    }
  }

  async function doClear() {
    if (!confirm("Clear cached account regions and today's counters?")) return;
    els.clear.disabled = true;
    try {
      await chrome.runtime.sendMessage({ type: "XRG_BROADCAST", action: "clear" });
    } catch {
      await SETTINGS.clearCache();
    }
    lookup = null;
    await refreshStatus();
    render();
    showTransient("Cache cleared.");
    els.clear.disabled = false;
  }

  function bind() {
    els.enabled.addEventListener("change", async () => {
      settings = await SETTINGS.save({ ...settings, enabled: els.enabled.checked });
      render();
      showTransient(settings.enabled ? "Filtering on." : "Filtering off.");
      setTimeout(async () => {
        await refreshStatus();
        renderStatus();
      }, 350);
    });

    els.lookupForm.addEventListener("submit", doLookup);
    els.lookupResult.addEventListener("click", onResultClick);
    els.rescan.addEventListener("click", doRescan);
    els.clear.addEventListener("click", doClear);
    els.options.addEventListener("click", () => chrome.runtime.openOptionsPage());

    SETTINGS.onChange(next => {
      settings = next;
      render();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.stats && changes.stats.newValue) {
        if (status) status.stats = changes.stats.newValue;
        renderStatus();
      }
    });
  }

  async function boot() {
    settings = await SETTINGS.load();
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const active = tabs[0];
      if (active && /^https:\/\/(?:x|twitter)\.com\//.test(active.url || "")) tab = active;
    } catch {
      tab = null;
    }

    bind();
    await refreshStatus();
    render();
    if (tab) els.handleInput.focus();
  }

  boot().catch(error => {
    els.statusLine.textContent = "Could not start";
    setNotice(`Popup error: ${error.message}`, "warn");
  });
})();
