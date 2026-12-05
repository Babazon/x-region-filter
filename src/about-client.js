/* Rate-limited client for X's AboutAccountQuery. Runs in the isolated world. */
(() => {
  // Current AboutAccountQuery ID, with older IDs kept as fallbacks.
  // X rotates these; the page hook also learns the live endpoint whenever
  // the user opens an account's "About this account" panel.
  const QUERY_IDS = [
    "R6gGgMGsdart9aosWYQybw",
    "zs_jFPFT78rBpXv9Z3U2YQ",
    "XRqGa7EeokUU5kppkh13EA"
  ];
  const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const NONE_TTL = 3 * 24 * 60 * 60 * 1000;
  const FAILURE_COOLDOWN = 5 * 60 * 1000;

  function originForPage() {
    return location.origin === "https://twitter.com" ? "https://twitter.com" : "https://x.com";
  }

  function defaultEndpoints() {
    return QUERY_IDS.map(id => `${originForPage()}/i/api/graphql/${id}/AboutAccountQuery`);
  }

  function normalizeEndpoint(endpoint) {
    try {
      const parsed = new URL(endpoint, originForPage());
      if (!/\/i\/api\/graphql\/[^/]+\/AboutAccountQuery\/?$/.test(parsed.pathname)) return "";
      const origin = /^https:\/\/(?:x|twitter)\.com$/.test(parsed.origin)
        ? parsed.origin
        : originForPage();
      return `${origin}${parsed.pathname.replace(/\/$/, "")}`;
    } catch {
      return "";
    }
  }

  function findAbout(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 14) return null;
    if (node.about_profile && typeof node.about_profile === "object") return node.about_profile;
    if (node.aboutProfile && typeof node.aboutProfile === "object") return node.aboutProfile;
    for (const value of Object.values(node)) {
      const found = findAbout(value, depth + 1);
      if (found) return found;
    }
    return null;
  }

  function findScreenName(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 14) return "";
    if (typeof node.screen_name === "string" && node.screen_name) return node.screen_name;
    for (const value of Object.values(node)) {
      const found = findScreenName(value, depth + 1);
      if (found) return found;
    }
    return "";
  }

  function entryFromAbout(handle, about) {
    const country = typeof about?.account_based_in === "string" ? about.account_based_in.trim() : "";
    const source = typeof about?.source === "string" ? about.source.trim() : "";
    const accurate = about?.location_accurate !== false;
    const location = country ? XRG_GEO.resolveLabel(country) : null;
    const sourceCountry = source ? XRG_GEO.parseSource(source) : null;
    return {
      handle,
      country,
      filterKey: location && location.type !== "unknown" ? location.key : null,
      locationType: location?.type || null,
      source,
      sourceKey: sourceCountry ? `c:${sourceCountry.cc}` : null,
      sourceCountry: sourceCountry?.name || "",
      accurate,
      checkedAt: Date.now(),
      status: location || sourceCountry ? "ok" : "none"
    };
  }

  function readReset(response, attempt) {
    const now = Date.now();
    const reset = Number(response.headers.get("x-rate-limit-reset"));
    if (Number.isFinite(reset) && reset > 0) return Math.max(now + 30_000, reset * 1000);
    const retryAfter = Number(response.headers.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.max(now + 5_000, now + retryAfter * 1000);
    return now + Math.min(60 * 60 * 1000, 5 * 60 * 1000 * Math.pow(2, Math.min(attempt, 4)));
  }

  class AboutClient {
    constructor({ getSettings, cache, setCacheEntry, onUpdate, onStatus, onEndpoint, onRateLimit }) {
      this.getSettings = getSettings;
      this.cache = cache;
      this.setCacheEntry = setCacheEntry;
      this.onUpdate = onUpdate || (() => {});
      this.onStatus = onStatus || (() => {});
      this.onEndpoint = onEndpoint || (() => {});
      this.onRateLimit = onRateLimit || (() => {});

      this.headers = null;
      this.endpoints = defaultEndpoints();
      this.endpointIndex = 0;
      this.queue = [];
      this.queued = new Map();
      this.inFlight = new Map();
      this.failures = new Map();
      this.active = 0;
      this.lastStart = 0;
      this.backoffUntil = 0;
      this.backoffAttempt = 0;
      this.lastError = "";
      this.pausedReason = "";
      this.timer = 0;
    }

    setHeaders(headers) {
      if (!headers || !headers.authorization || !headers["x-csrf-token"]) return;
      this.headers = { ...headers };
      if (this.pausedReason === "auth") {
        this.pausedReason = "";
        this.schedule(0);
      }
    }

    setEndpoint(endpoint, makePrimary = false) {
      const normalized = normalizeEndpoint(endpoint);
      if (!normalized) return;
      const index = this.endpoints.indexOf(normalized);
      if (makePrimary) {
        if (index >= 0) this.endpoints.splice(index, 1);
        this.endpoints.unshift(normalized);
        this.endpointIndex = 0;
      } else if (index < 0) {
        this.endpoints.push(normalized);
      }
      if (this.pausedReason === "endpoint") {
        this.pausedReason = "";
        this.schedule(0);
      }
    }

    resetEndpoints() {
      this.endpoints = defaultEndpoints();
      this.endpointIndex = 0;
      if (this.pausedReason === "endpoint") this.pausedReason = "";
      this.schedule(0);
    }

    resume() {
      if (this.pausedReason === "auth" || this.pausedReason === "endpoint") {
        this.pausedReason = "";
        this.schedule(0);
      }
    }

    restoreBackoff(until) {
      if (Number.isFinite(until) && until > Date.now()) {
        this.backoffUntil = until;
        this.pausedReason = "rate-limit";
        this.emitStatus();
      }
    }

    getStatus() {
      return {
        queue: this.queue.length,
        active: this.active,
        cacheCount: this.cache.size,
        backoffUntil: this.backoffUntil > Date.now() ? this.backoffUntil : 0,
        pausedReason: this.pausedReason,
        endpoint: this.endpoints[this.endpointIndex] || "",
        lastError: this.lastError
      };
    }

    emitStatus() {
      this.onStatus(this.getStatus());
    }

    isFresh(entry) {
      if (!entry || !entry.checkedAt) return false;
      const ttl = entry.status === "none" ? NONE_TTL : CACHE_TTL;
      return Date.now() - entry.checkedAt < ttl;
    }

    cached(handle) {
      const entry = this.cache.get(handle);
      return this.isFresh(entry) ? entry : null;
    }

    isPending(handle) {
      return this.inFlight.has(handle) || this.queued.has(handle);
    }

    lookup(rawHandle, { manual = false, force = false } = {}) {
      const handle = XRG_CONFIG.normalizeHandle(rawHandle);
      if (!handle) return Promise.resolve(null);
      if (!force) {
        const entry = this.cached(handle);
        if (entry) return Promise.resolve(entry);
      }
      if (this.inFlight.has(handle)) return this.inFlight.get(handle);
      if (this.queued.has(handle)) {
        const item = this.queued.get(handle);
        if (manual) item.priority = 2;
        return item.promise;
      }

      const failedUntil = this.failures.get(handle) || 0;
      if (!manual && failedUntil > Date.now()) return Promise.resolve(null);

      const item = { handle, manual, priority: manual ? 2 : 1, sequence: Date.now() + Math.random() };
      item.promise = new Promise(resolve => { item.resolve = resolve; });
      this.queued.set(handle, item);
      this.queue.push(item);
      this.schedule(0);
      return item.promise;
    }

    schedule(delay = 0) {
      if (this.timer) return;
      this.timer = setTimeout(() => {
        this.timer = 0;
        this.pump();
      }, Math.max(0, delay));
    }

    pump() {
      if (!this.queue.length) {
        this.emitStatus();
        return;
      }

      const now = Date.now();
      if (this.backoffUntil > now) {
        this.pausedReason = "rate-limit";
        this.schedule(this.backoffUntil - now);
        this.emitStatus();
        return;
      }
      if (this.pausedReason === "auth" || this.pausedReason === "endpoint") {
        this.emitStatus();
        return;
      }

      const speed = XRG_CONFIG.LOOKUP_SPEEDS[this.getSettings().lookupSpeed] || XRG_CONFIG.LOOKUP_SPEEDS.normal;
      if (this.active >= speed.concurrency) {
        this.emitStatus();
        return;
      }

      const wait = this.lastStart + speed.interval - now;
      if (wait > 0) {
        this.schedule(wait);
        this.emitStatus();
        return;
      }

      this.queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
      const item = this.queue.shift();
      if (!item) return;
      this.queued.delete(item.handle);
      this.active += 1;
      this.lastStart = Date.now();
      this.pausedReason = "";
      this.emitStatus();

      const request = this.fetchOne(item.handle)
        .then(entry => {
          item.resolve(entry);
          return entry;
        })
        .catch(error => {
          this.lastError = error?.message || "Lookup failed";
          const code = error?.code || "";

          if (code === "rate-limit") {
            this.pausedReason = "rate-limit";
          } else if (code === "auth") {
            this.pausedReason = "auth";
          } else if (code === "endpoint") {
            this.pausedReason = "";
          } else {
            this.failures.set(item.handle, Date.now() + FAILURE_COOLDOWN);
          }

          // A stale query ID or a rate limit should not throw the account away.
          if ((code === "rate-limit" || code === "endpoint") && !error?.noRetry && (item.retries || 0) < 2) {
            item.retries = (item.retries || 0) + 1;
            this.queued.set(item.handle, item);
            this.queue.push(item);
            return null;
          }

          item.resolve(null);
          return null;
        })
        .finally(() => {
          this.active -= 1;
          this.inFlight.delete(item.handle);
          this.emitStatus();
          this.schedule(0);
        });

      this.inFlight.set(item.handle, request);
      this.schedule(speed.interval);
    }

    buildHeaders() {
      const settings = this.getSettings() || {};
      const cookieCsrf = (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1] || "";
      let cookieCsrfValue = "";
      if (cookieCsrf) {
        try { cookieCsrfValue = decodeURIComponent(cookieCsrf); } catch { cookieCsrfValue = cookieCsrf; }
      }
      const authorization = XRG_CONFIG.normalizeAuthToken(settings.authToken)
        || this.headers?.authorization
        || "";
      const csrf = XRG_CONFIG.normalizeCsrfToken(settings.csrfToken)
        || this.headers?.["x-csrf-token"]
        || cookieCsrfValue;

      if (!authorization) {
        throw Object.assign(
          new Error("No X authorization header available. Reload x.com or add an auth token in Options."),
          { code: "auth" }
        );
      }
      if (!csrf) {
        throw Object.assign(
          new Error("No X CSRF token available. Reload x.com or add a ct0 token in Options."),
          { code: "auth" }
        );
      }

      return {
        authorization,
        "x-csrf-token": csrf,
        "x-twitter-active-user": "yes",
        "x-twitter-auth-type": "OAuth2Session",
        "x-twitter-client-language": "en",
        accept: "*/*",
        "content-type": "application/json",
        "accept-language": "en-US,en;q=0.9",
        ...(this.headers || {}),
        authorization,
        "x-csrf-token": csrf
      };
    }

    async fetchOne(handle) {
      const endpoint = this.endpoints[this.endpointIndex];
      if (!endpoint) {
        this.pausedReason = "endpoint";
        throw Object.assign(new Error("No About endpoint available"), { code: "endpoint" });
      }

      const url = `${endpoint}?variables=${encodeURIComponent(JSON.stringify({ screenName: handle }))}`;
      let response;
      try {
        response = await fetch(url, {
          method: "GET",
          credentials: "include",
          headers: this.buildHeaders(),
          referrer: location.href,
          referrerPolicy: "origin-when-cross-origin"
        });
      } catch (error) {
        throw new Error(`Network error: ${error.message}`);
      }

      if (response.status === 429) {
        this.backoffAttempt += 1;
        this.backoffUntil = readReset(response, this.backoffAttempt);
        this.onRateLimit?.(this.backoffUntil);
        this.pausedReason = "rate-limit";
        this.emitStatus();
        throw Object.assign(new Error("Rate limited by X"), { code: "rate-limit" });
      }

      if (response.status === 401 || response.status === 403) {
        this.headers = null;
        this.pausedReason = "auth";
        throw Object.assign(new Error("X rejected the lookup. Reload x.com and sign in."), { code: "auth" });
      }

      if (response.status === 404) {
        // A 404 here almost always means X rotated the GraphQL query ID.
        if (this.endpointIndex < this.endpoints.length - 1) {
          this.endpointIndex += 1;
          this.lastError = "Endpoint changed; retrying with a fallback.";
          this.onEndpoint(this.endpoints[this.endpointIndex]);
          throw Object.assign(new Error("About endpoint changed"), { code: "endpoint" });
        }
        this.pausedReason = "endpoint";
        this.lastError = "X's About endpoint changed. Open an account's About panel or set an override in Options.";
        throw Object.assign(new Error(this.lastError), { code: "endpoint", noRetry: true });
      }

      if (!response.ok) {
        throw new Error(`X returned HTTP ${response.status}`);
      }

      const data = await response.json();
      const about = findAbout(data);
      const responseHandle = findScreenName(data);
      if (responseHandle && responseHandle.toLowerCase() !== handle.toLowerCase()) {
        throw new Error("X returned data for a different account");
      }

      if (!about) {
        const entry = this.noneEntry(handle);
        this.commit(handle, entry);
        return entry;
      }

      const entry = entryFromAbout(handle, about);
      this.backoffAttempt = 0;
      this.backoffUntil = 0;
      this.lastError = "";
      this.pausedReason = "";
      this.commit(handle, entry);
      return entry;
    }

    noneEntry(handle) {
      return {
        handle,
        country: "",
        filterKey: null,
        locationType: null,
        source: "",
        sourceKey: null,
        sourceCountry: "",
        accurate: true,
        checkedAt: Date.now(),
        status: "none"
      };
    }

    commit(handle, entry) {
      this.setCacheEntry(handle, entry);
      this.onUpdate(handle, entry);
      this.emitStatus();
    }
  }

  globalThis.XRG_ABOUT = { AboutClient, defaultEndpoints, normalizeEndpoint, entryFromAbout };
})();
