/* Isolated-world content script: DOM filtering, cache, and UI. */
(() => {
  const { DEFAULTS, normalizeHandle, normalizeSettings, todayKey } = XRG_CONFIG;
  const GEO = XRG_GEO;
  const ABOUT = XRG_ABOUT;

  const SEL = {
    tweet: 'article[data-testid="tweet"]',
    userName: '[data-testid="User-Name"]',
    userCell: '[data-testid="UserCell"]',
    cell: '[data-testid="cellInnerDiv"]',
    socialContext: '[data-testid="socialContext"]',
    time: 'a[href*="/status/"] time'
  };

  const EXCLUDED = new Set([
    "home", "explore", "notifications", "messages", "i", "compose", "search",
    "settings", "bookmarks", "lists", "communities", "jobs", "premium", "verified",
    "signup", "login", "logout", "tos", "privacy", "rules", "help", "about",
    "download", "account", "ads", "business", "creators", "developers", "grok",
    "spaces", "hashtag", "intent", "share", "connect_people", "who_to_follow",
    "onboarding", "explore", "notifications", "search_home"
  ]);

  const state = {
    settings: JSON.parse(JSON.stringify(DEFAULTS)),
    cache: new Map(),
    blocked: new Set(),
    allow: new Set(),
    forceHide: new Set(),
    stats: { date: todayKey(), hidden: 0, checked: 0 },
    // Session counters reset when the x.com page reloads.
    sessionHidden: 0,
    sessionCells: 0,
    enabled: true,
    ready: false,
    counted: new Set(),
    checkedHandles: new Set(),
    pendingUntil: new Map(),
    observed: new WeakSet(),
    scanTimer: 0,
    cacheTimer: 0,
    statsTimer: 0,
    badgeTimer: 0,
    mutationTimer: 0,
    batch: new Set(),
    status: null
  };

  let client = null;
  let observer = null;
  let intersection = null;

  /* ---------- storage ---------- */

  async function loadSettings() {
    let sync = {};
    let local = {};
    try { sync = await chrome.storage.sync.get("settings"); } catch { /* ignore */ }
    try { local = await chrome.storage.local.get("settings"); } catch { /* ignore */ }
    return normalizeSettings(local.settings || sync.settings || {});
  }

  async function loadLocal() {
    try {
      return await chrome.storage.local.get(["aboutCache", "stats", "rateLimitUntil", "workingEndpoint"]);
    } catch {
      return {};
    }
  }

  function scheduleCacheSave() {
    if (state.cacheTimer) return;
    state.cacheTimer = setTimeout(() => {
      state.cacheTimer = 0;
      persistCache();
    }, 1500);
  }

  async function persistCache() {
    const entries = [...state.cache.values()]
      .filter(entry => entry && entry.handle)
      .sort((a, b) => (b.checkedAt || 0) - (a.checkedAt || 0))
      .slice(0, 10000);
    const aboutCache = {};
    for (const entry of entries) aboutCache[entry.handle] = entry;
    try {
      await chrome.storage.local.set({ aboutCache });
    } catch {
      /* Extension reloaded or quota error. */
    }
  }

  function setCacheEntry(handle, entry) {
    const key = normalizeHandle(handle);
    if (!key || !entry) return;
    state.cache.set(key, { ...entry, handle: key });
    scheduleCacheSave();
  }

  function currentStats() {
    if (state.stats.date !== todayKey()) {
      state.stats = { date: todayKey(), hidden: 0, checked: 0 };
    }
    return state.stats;
  }

  function sendBadge(count) {
    try {
      const result = chrome.runtime.sendMessage({ type: "XRG_BADGE", hidden: count });
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      /* Extension was reloaded. */
    }
  }

  function scheduleBadge() {
    if (state.badgeTimer) return;
    state.badgeTimer = setTimeout(() => {
      state.badgeTimer = 0;
      sendBadge(state.enabled ? state.sessionHidden : 0);
    }, 250);
  }

  function scheduleStatsSave() {
    if (state.statsTimer) return;
    state.statsTimer = setTimeout(() => {
      state.statsTimer = 0;
      const stats = currentStats();
      try { chrome.storage.local.set({ stats }); } catch { /* ignore */ }
    }, 800);
  }

  function recordHidden(key, kind = "post") {
    if (!key || state.counted.has(key)) return;
    if (state.counted.size > 20000) state.counted.clear();
    state.counted.add(key);
    currentStats().hidden += 1;
    if (kind === "cell") state.sessionCells += 1;
    else state.sessionHidden += 1;
    scheduleStatsSave();
    scheduleBadge();
  }

  function recordChecked(handle) {
    if (!handle || state.checkedHandles.has(handle)) return;
    state.checkedHandles.add(handle);
    currentStats().checked += 1;
    scheduleStatsSave();
  }

  /* ---------- matching ---------- */

  function freshEntry(handle) {
    return client ? client.cached(handle) : null;
  }

  function decide(handle) {
    if (!state.enabled) return { hidden: false };
    if (state.allow.has(handle)) return { hidden: false };
    if (state.forceHide.has(handle)) return { hidden: true, reasons: ["manual"] };

    const entry = freshEntry(handle);
    if (!entry) {
      if (state.settings.holdUntilChecked && state.settings.autoLookup) {
        const until = state.pendingUntil.get(handle) || 0;
        if (until > Date.now()) return { hidden: true, reasons: ["checking"] };
      }
      return { hidden: false };
    }

    const reasons = [];
    if (entry.filterKey && state.blocked.has(entry.filterKey)) {
      if (!(state.settings.requireAccurate && entry.accurate === false)) reasons.push("location");
    }
    if (state.settings.matchSource && entry.sourceKey && state.blocked.has(entry.sourceKey)) {
      reasons.push("source");
    }
    return reasons.length ? { hidden: true, reasons, entry } : { hidden: false, entry };
  }

  function handleFrom(root) {
    if (!root) return "";
    for (const link of root.querySelectorAll('a[href^="/"]')) {
      const href = link.getAttribute("href") || "";
      const match = href.match(/^\/([A-Za-z0-9_]{1,15})(?:$|[/?])/);
      if (!match) continue;
      const handle = match[1].toLowerCase();
      if (!EXCLUDED.has(handle)) return handle;
    }
    return "";
  }

  function getAuthors(article) {
    const blocks = [...article.querySelectorAll(SEL.userName)];
    const handles = [];
    for (const block of blocks) {
      const handle = handleFrom(block);
      if (handle && !handles.includes(handle)) handles.push(handle);
    }
    let reposter = "";
    const cell = article.closest(SEL.cell);
    const context = cell ? cell.querySelector(SEL.socialContext) : null;
    const contextText = context ? (context.innerText || context.textContent || "") : "";
    if (context && /\b(reposted|retweeted)\b/i.test(contextText)) {
      reposter = handleFrom(context);
    }
    return { author: handles[0] || "", quoted: handles.slice(1), reposter };
  }

  function tweetId(article) {
    const link = article.querySelector(SEL.time)?.closest('a[href*="/status/"]');
    const match = (link?.getAttribute("href") || "").match(/\/status\/(\d+)/);
    return match ? match[1] : "";
  }

  function focusedStatusId() {
    return (location.pathname.match(/\/status\/(\d+)/) || [])[1] || "";
  }

  /* ---------- DOM: badges, placeholders, hiding ---------- */

  function displayLabel(entry) {
    if (!entry) return "";
    if (entry.filterKey) return GEO.displayForFilterKey(entry.filterKey);
    if (entry.country) return `🌐 ${entry.country}`;
    return "";
  }

  function removeBadge(article) {
    article.querySelectorAll(".xrg-badge").forEach(el => el.remove());
  }

  function updateBadge(article, handle) {
    if (!state.enabled || !state.settings.showBadges) {
      removeBadge(article);
      return;
    }
    const entry = freshEntry(handle);
    if (!entry || entry.status !== "ok") {
      removeBadge(article);
      return;
    }

    let label = "";
    if (entry.filterKey && entry.filterKey.startsWith("c:")) {
      const country = GEO.countryByCc(entry.filterKey.slice(2));
      label = country ? `${country.flag} ${country.cc}` : "🌐";
    } else if (entry.filterKey && entry.filterKey.startsWith("r:")) {
      const region = GEO.regions.find(item => item.key === entry.filterKey);
      label = region ? `${region.icon} ${region.name}` : "🌐";
    } else if (entry.sourceKey && entry.sourceKey.startsWith("c:")) {
      const country = GEO.countryByCc(entry.sourceKey.slice(2));
      label = country ? `📱 ${country.flag} ${country.cc}` : "📱";
    } else {
      removeBadge(article);
      return;
    }

    const warn = entry.accurate === false;
    const text = warn ? `${label}?` : label;
    const className = `xrg-badge${warn ? " xrg-badge-warn" : ""}`;
    const title = [
      entry.country ? `Account based in: ${entry.country}` : "Account based in: unknown",
      entry.source ? `Connected via: ${entry.source}` : "",
      warn ? "X marks this location as possibly inaccurate" : "X did not flag this location"
    ].filter(Boolean).join(" · ");

    const existing = article.querySelector(".xrg-badge");
    if (existing && existing.textContent === text && existing.className === className && existing.title === title) {
      return;
    }
    if (existing) existing.remove();

    const badge = document.createElement("span");
    badge.className = className;
    badge.textContent = text;
    badge.title = title;

    const timeLink = article.querySelector(SEL.time)?.closest('a[href*="/status/"]');
    if (timeLink) timeLink.insertAdjacentElement("afterend", badge);
  }

  function placeholderFor(target) {
    const previous = target.previousElementSibling;
    return previous && previous.classList.contains("xrg-placeholder") ? previous : null;
  }

  function removePlaceholder(target) {
    const placeholder = placeholderFor(target);
    if (placeholder) placeholder.remove();
  }

  function placeholderText(handle, decision) {
    if (decision.reasons.includes("checking")) return "Checking account region…";
    if (decision.reasons.includes("manual")) return `Hidden by your account filter (@${handle})`;
    const parts = [];
    if (decision.reasons.includes("location") && decision.entry) {
      parts.push(`account based in ${displayLabel(decision.entry)}`);
    }
    if (decision.reasons.includes("source") && decision.entry) {
      parts.push(`connected via ${decision.entry.source || decision.entry.sourceCountry || "a blocked app-store region"}`);
    }
    return parts.length ? `Hidden: ${parts.join(" · ")}` : "Hidden by your region filter";
  }

  function placeholderIcon(decision) {
    if (decision.reasons.includes("checking")) return "⏳";
    if (decision.reasons.includes("manual")) return "🚫";
    if (decision.entry?.filterKey?.startsWith("c:")) {
      return GEO.countryByCc(decision.entry.filterKey.slice(2))?.flag || "🌐";
    }
    if (decision.entry?.filterKey?.startsWith("r:")) {
      return GEO.regions.find(item => item.key === decision.entry.filterKey)?.icon || "🌐";
    }
    if (decision.entry?.sourceKey?.startsWith("c:")) {
      return GEO.countryByCc(decision.entry.sourceKey.slice(2))?.flag || "📱";
    }
    return "🚫";
  }

  function addPlaceholder(article, handle, decision) {
    const reason = placeholderText(handle, decision);
    const existing = placeholderFor(article);
    if (existing && existing.dataset.xrgFor === handle && existing.dataset.xrgReason === reason) return;

    removePlaceholder(article);
    const placeholder = document.createElement("div");
    placeholder.className = "xrg-placeholder";
    placeholder.dataset.xrgFor = handle;
    placeholder.dataset.xrgReason = reason;

    const icon = document.createElement("span");
    icon.className = "xrg-placeholder-icon";
    icon.textContent = placeholderIcon(decision);

    const text = document.createElement("span");
    text.className = "xrg-placeholder-text";
    text.textContent = reason;

    const show = document.createElement("button");
    show.type = "button";
    show.className = "xrg-show";
    show.textContent = "Show";
    show.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      article.dataset.xrgRevealed = handle;
      placeholder.remove();
      article.classList.remove("xrg-hide", "xrg-dim");
      updateBadge(article, handle);
    });

    placeholder.append(icon, text, show);
    article.parentElement.insertBefore(placeholder, article);
  }

  function showTweet(article) {
    article.classList.remove("xrg-hide", "xrg-dim");
    removePlaceholder(article);
    delete article.dataset.xrgBlockedFor;
    delete article.dataset.xrgHiddenFor;
  }

  function hideTweet(article, handle, decision) {
    if (!article || !article.parentElement) return;
    const key = tweetId(article) || `u:${handle}`;
    if (article.dataset.xrgHiddenFor !== key) {
      recordHidden(key);
      article.dataset.xrgHiddenFor = key;
    }
    article.dataset.xrgBlockedFor = handle;

    if (state.settings.hideMode === "dim") {
      article.classList.remove("xrg-hide");
      article.classList.add("xrg-dim");
      removePlaceholder(article);
    } else {
      article.classList.remove("xrg-dim");
      article.classList.add("xrg-hide");
      if (state.settings.hideMode === "placeholder") addPlaceholder(article, handle, decision);
      else removePlaceholder(article);
    }
    removeBadge(article);
  }

  function applyArticle(article) {
    if (!state.ready || !article.isConnected) return;
    const authors = getAuthors(article);
    if (!authors.author) return;

    const id = tweetId(article);
    const articleKey = id || authors.author;
    if (article.dataset.xrgFor && article.dataset.xrgFor !== articleKey) {
      delete article.dataset.xrgRevealed;
      delete article.dataset.xrgHiddenFor;
    }
    article.dataset.xrgFor = articleKey;

    register(article, [authors.author, ...authors.quoted, ...(authors.reposter ? [authors.reposter] : [])]);

    let decision = decide(authors.author);
    let matched = authors.author;

    if (!decision.hidden && state.settings.alsoQuoted) {
      for (const handle of authors.quoted) {
        const next = decide(handle);
        if (next.hidden) { decision = next; matched = handle; break; }
      }
    }
    if (!decision.hidden && state.settings.alsoReposts && authors.reposter) {
      const next = decide(authors.reposter);
      if (next.hidden) { decision = next; matched = authors.reposter; }
    }

    if (!decision.hidden && state.settings.holdUntilChecked && state.settings.autoLookup) {
      if (!freshEntry(authors.author) && (state.pendingUntil.get(authors.author) || 0) > Date.now()) {
        decision = { hidden: true, reasons: ["checking"] };
        matched = authors.author;
      }
    }

    const focused = focusedStatusId();
    if (decision.hidden && focused && id === focused && !state.forceHide.has(matched)) {
      showTweet(article);
      updateBadge(article, authors.author);
      if (state.enabled && inViewport(article)) {
        enqueueHandles([authors.author, ...authors.quoted]);
      }
      return;
    }

    if (decision.hidden) {
      if (article.dataset.xrgRevealed === matched) {
        showTweet(article);
        updateBadge(article, authors.author);
      } else {
        hideTweet(article, matched, decision);
      }
    } else {
      showTweet(article);
      updateBadge(article, authors.author);
    }

    if (state.enabled && inViewport(article)) enqueueHandles([authors.author, ...authors.quoted]);
  }

  function applyUserCell(cell) {
    if (!state.ready || !cell.isConnected) return;
    const handle = handleFrom(cell);
    if (!handle) return;
    register(cell, [handle]);

    const decision = decide(handle);
    if (decision.hidden && state.settings.hideUserCells) {
      if (cell.dataset.xrgHiddenFor !== handle) {
        recordHidden(`u:${handle}`, "cell");
        cell.dataset.xrgHiddenFor = handle;
      }
      cell.classList.remove("xrg-dim");
      cell.classList.add("xrg-hide");
    } else {
      cell.classList.remove("xrg-hide", "xrg-dim");
      delete cell.dataset.xrgHiddenFor;
    }

    if (state.enabled && inViewport(cell)) enqueueHandles([handle]);
  }

  /* ---------- lookup scheduling ---------- */

  function inViewport(element) {
    if (!element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    return rect.bottom > -400 && rect.top < window.innerHeight + 400;
  }

  function register(element, handles) {
    element.__xrgHandles = handles;
    if (!intersection || state.observed.has(element)) return;
    state.observed.add(element);
    intersection.observe(element);
  }

  function enqueueHandles(handles) {
    if (!state.enabled || !state.settings.autoLookup || !client) return;
    for (const raw of handles) {
      const handle = normalizeHandle(raw);
      if (!handle || state.allow.has(handle) || state.forceHide.has(handle)) continue;
      if (freshEntry(handle)) continue;
      if ((state.pendingUntil.get(handle) || 0) > Date.now()) continue;
      state.pendingUntil.set(handle, Date.now() + 20000);
      client.lookup(handle).then(entry => {
        if (!entry) state.pendingUntil.delete(handle);
      });
    }
  }

  function enqueueVisible() {
    if (!state.enabled) return;
    document.querySelectorAll(SEL.tweet).forEach(article => {
      if (!inViewport(article)) return;
      const authors = getAuthors(article);
      if (authors.author) enqueueHandles([authors.author, ...authors.quoted]);
    });
    document.querySelectorAll(SEL.userCell).forEach(cell => {
      if (!inViewport(cell)) return;
      const handle = handleFrom(cell);
      if (handle) enqueueHandles([handle]);
    });
  }

  /* ---------- scanning ---------- */

  function scanAll() {
    if (!state.ready) return;
    if (!state.enabled) {
      resetAll();
      return;
    }
    document.querySelectorAll(SEL.tweet).forEach(applyArticle);
    document.querySelectorAll(SEL.userCell).forEach(applyUserCell);
    cleanupPlaceholders();
    cleanupPending();
  }

  function cleanupPlaceholders() {
    document.querySelectorAll(".xrg-placeholder").forEach(placeholder => {
      const next = placeholder.nextElementSibling;
      if (!next || !next.classList.contains("xrg-hide")) placeholder.remove();
    });
  }

  function cleanupPending() {
    const now = Date.now();
    for (const [handle, until] of state.pendingUntil) {
      if (until <= now) state.pendingUntil.delete(handle);
    }
  }

  function scheduleScan() {
    if (state.scanTimer) return;
    state.scanTimer = setTimeout(() => {
      state.scanTimer = 0;
      scanAll();
    }, 120);
  }

  function resetAll() {
    document.querySelectorAll(".xrg-hide, .xrg-dim, .xrg-placeholder, .xrg-badge, [data-xrg-for], [data-xrg-hidden-for], [data-xrg-revealed]").forEach(element => {
      element.classList.remove("xrg-hide", "xrg-dim");
      if (element.classList.contains("xrg-placeholder") || element.classList.contains("xrg-badge")) {
        element.remove();
        return;
      }
      delete element.dataset.xrgFor;
      delete element.dataset.xrgHiddenFor;
      delete element.dataset.xrgRevealed;
      delete element.dataset.xrgBlockedFor;
    });
    state.pendingUntil.clear();
  }

  function applySettings(next) {
    const previous = state.settings;
    state.settings = next;
    state.enabled = next.enabled;
    state.blocked = new Set(next.blocked);
    state.allow = new Set(next.allowlist);
    state.forceHide = new Set(next.forceHide);

    if (client) {
      if (next.aboutEndpoint) client.setEndpoint(next.aboutEndpoint, true);
      else if (previous.aboutEndpoint) client.resetEndpoints();
      if (next.authToken !== previous.authToken || next.csrfToken !== previous.csrfToken) {
        client.resume();
      }
    }

    resetAll();
    if (state.enabled) {
      scanAll();
      enqueueVisible();
    }
    sendBadge(state.enabled ? state.sessionHidden : 0);
  }

  /* ---------- mutations ---------- */

  function collect(node) {
    if (!(node instanceof Element)) return;
    if (node.closest(".xrg-badge, .xrg-placeholder")) return;

    const article = node.closest(SEL.tweet);
    if (article) state.batch.add(article);
    const userCell = node.closest(SEL.userCell);
    if (userCell) state.batch.add(userCell);

    node.querySelectorAll(SEL.tweet).forEach(el => state.batch.add(el));
    node.querySelectorAll(SEL.userCell).forEach(el => state.batch.add(el));
  }

  function flushMutations() {
    state.mutationTimer = 0;
    const batch = [...state.batch];
    state.batch.clear();
    for (const element of batch) {
      if (!element.isConnected) continue;
      if (element.matches(SEL.tweet)) applyArticle(element);
      else applyUserCell(element);
    }
    cleanupPlaceholders();
  }

  function onMutations(mutations) {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) collect(node);
    }
    if (!state.batch.size || state.mutationTimer) return;
    state.mutationTimer = setTimeout(flushMutations, 60);
  }

  function onIntersect(entries) {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      const handles = element.__xrgHandles || [];
      enqueueHandles(handles);
      if (element.matches(SEL.tweet)) applyArticle(element);
    }
  }

  /* ---------- page messages ---------- */

  function handleCapturedAbout(handle, about) {
    const normalized = normalizeHandle(handle);
    if (!normalized || !about) return;
    const entry = ABOUT.entryFromAbout(normalized, about);
    setCacheEntry(normalized, entry);
    recordChecked(normalized);
    state.pendingUntil.delete(normalized);
    scheduleScan();
  }

  function onPageMessage(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.source !== "xrg-page") return;

    if (data.type === "headers" && client) {
      client.setHeaders(data.headers);
    } else if (data.type === "endpoint" && client) {
      const endpoint = ABOUT.normalizeEndpoint(data.endpoint);
      if (endpoint) {
        client.setEndpoint(endpoint, true);
        try { chrome.storage.local.set({ workingEndpoint: endpoint }); } catch { /* ignore */ }
      }
    } else if (data.type === "about") {
      handleCapturedAbout(data.handle, data.about);
    }
  }

  /* ---------- runtime messages ---------- */

  function statusPayload() {
    const { authToken, csrfToken, ...publicSettings } = state.settings;
    return {
      ok: true,
      enabled: state.enabled,
      blockedCount: state.blocked.size,
      cacheCount: state.cache.size,
      stats: currentStats(),
      sessionHidden: state.sessionHidden,
      sessionCells: state.sessionCells,
      status: client ? client.getStatus() : null,
      settings: publicSettings
    };
  }

  function onRuntimeMessage(message, sender, sendResponse) {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "XRG_STATUS") {
      sendResponse(statusPayload());
      return;
    }

    if (message.type === "XRG_LOOKUP") {
      const handle = normalizeHandle(message.handle);
      if (!handle) {
        sendResponse({ ok: false, error: "Enter a valid X handle." });
        return;
      }
      if (!client) {
        sendResponse({ ok: false, error: "The page is still starting up. Try again in a moment." });
        return;
      }
      client.lookup(handle, { manual: true, force: !!message.force })
        .then(entry => {
          if (entry) {
            setCacheEntry(handle, entry);
            recordChecked(handle);
            state.pendingUntil.delete(handle);
            scheduleScan();
          }
          sendResponse({ ok: !!entry, entry });
        })
        .catch(error => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    if (message.type === "XRG_CLEAR_CACHE") {
      state.cache.clear();
      state.counted.clear();
      state.checkedHandles.clear();
      state.pendingUntil.clear();
      state.stats = { date: todayKey(), hidden: 0, checked: 0 };
      state.sessionHidden = 0;
      state.sessionCells = 0;
      if (state.badgeTimer) {
        clearTimeout(state.badgeTimer);
        state.badgeTimer = 0;
      }
      if (client) client.failures.clear();
      persistCache();
      try { chrome.storage.local.set({ stats: state.stats }); } catch { /* ignore */ }
      sendBadge(0);
      resetAll();
      scanAll();
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "XRG_RESCAN") {
      resetAll();
      scanAll();
      enqueueVisible();
      sendResponse({ ok: true });
      return;
    }
  }

  /* ---------- boot ---------- */

  async function init() {
    const [settings, local] = await Promise.all([loadSettings(), loadLocal()]);
    state.settings = settings;
    state.enabled = settings.enabled;
    state.blocked = new Set(settings.blocked);
    state.allow = new Set(settings.allowlist);
    state.forceHide = new Set(settings.forceHide);

    if (local.stats && local.stats.date === todayKey()) {
      state.stats = {
        date: local.stats.date,
        hidden: Number(local.stats.hidden) || 0,
        checked: Number(local.stats.checked) || 0
      };
    }

    if (local.aboutCache && typeof local.aboutCache === "object") {
      for (const [key, entry] of Object.entries(local.aboutCache)) {
        const handle = normalizeHandle(entry?.handle || key);
        if (!handle || !entry || typeof entry !== "object") continue;
        state.cache.set(handle, { ...entry, handle });
      }
    }

    client = new ABOUT.AboutClient({
      getSettings: () => state.settings,
      cache: state.cache,
      setCacheEntry,
      onUpdate: (handle) => {
        recordChecked(handle);
        state.pendingUntil.delete(handle);
        scheduleScan();
      },
      onStatus: status => { state.status = status; },
      onEndpoint: endpoint => {
        try { chrome.storage.local.set({ workingEndpoint: endpoint }); } catch { /* ignore */ }
      },
      onRateLimit: until => {
        try { chrome.storage.local.set({ rateLimitUntil: until }); } catch { /* ignore */ }
      }
    });

    if (local.workingEndpoint) client.setEndpoint(local.workingEndpoint, true);
    if (settings.aboutEndpoint) client.setEndpoint(settings.aboutEndpoint, true);
    if (local.rateLimitUntil) client.restoreBackoff(Number(local.rateLimitUntil));

    window.addEventListener("message", onPageMessage);
    chrome.runtime.onMessage.addListener(onRuntimeMessage);

    chrome.storage.onChanged.addListener((changes, area) => {
      if ((area === "sync" || area === "local") && changes.settings) {
        applySettings(normalizeSettings(changes.settings.newValue || {}));
      }
      if (area === "local" && changes.cacheClearedAt) {
        state.cache.clear();
        state.pendingUntil.clear();
        if (client) client.failures.clear();
        resetAll();
        scanAll();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        scheduleScan();
        enqueueVisible();
      }
    });

    state.ready = true;
    sendBadge(state.enabled ? state.sessionHidden : 0);
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
  }

  function start() {
    if (!document.body || !state.ready) return;
    intersection = new IntersectionObserver(onIntersect, { rootMargin: "400px 0px" });
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { childList: true, subtree: true });

    if (state.enabled) {
      scanAll();
      enqueueVisible();
    } else {
      resetAll();
    }
  }

  init().catch(error => console.warn("[X Region Filter] init failed", error));
})();
