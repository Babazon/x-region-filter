/*
 * MAIN-world hook. It never makes requests itself. It only:
 *  - captures the auth/CSRF headers X already sends to its GraphQL API
 *  - captures AboutAccountQuery responses when X opens "About this account"
 * Everything is forwarded to the isolated content script via postMessage.
 */
(() => {
  const SAFE_HEADERS = new Set([
    "authorization",
    "x-csrf-token",
    "x-twitter-active-user",
    "x-twitter-auth-type",
    "x-twitter-client-language"
  ]);

  let lastHeaderSignature = "";
  let lastEndpoint = "";
  let lastAboutSignature = "";

  function post(message) {
    try {
      window.postMessage({ source: "xrg-page", ...message }, location.origin);
    } catch {
      /* The page is navigating. */
    }
  }

  function urlOf(input) {
    if (typeof input === "string") return input;
    if (input && typeof input.url === "string") return input.url;
    return "";
  }

  function headerEntries(headers) {
    if (!headers) return [];
    try {
      if (typeof Headers !== "undefined" && headers instanceof Headers) {
        return [...headers.entries()];
      }
      if (Array.isArray(headers)) {
        return headers.map(pair => [pair[0], pair[1]]);
      }
      return Object.entries(headers);
    } catch {
      return [];
    }
  }

  function captureHeaders(headers) {
    const picked = {};
    for (const [rawName, rawValue] of headerEntries(headers)) {
      const name = String(rawName).toLowerCase();
      if (!SAFE_HEADERS.has(name)) continue;
      const value = String(rawValue || "");
      if (value) picked[name] = value;
    }
    if (!picked.authorization || !picked["x-csrf-token"]) return;

    const signature = JSON.stringify(picked);
    if (signature === lastHeaderSignature) return;
    lastHeaderSignature = signature;
    post({ type: "headers", headers: picked });
  }

  function captureEndpoint(url) {
    try {
      const parsed = new URL(url, location.href);
      if (!/\/i\/api\/graphql\/[^/]+\/AboutAccountQuery\/?$/.test(parsed.pathname)) return;
      const endpoint = `${parsed.origin}${parsed.pathname.replace(/\/$/, "")}`;
      if (endpoint === lastEndpoint) return;
      lastEndpoint = endpoint;
      post({ type: "endpoint", endpoint });
    } catch {
      /* Ignore malformed URLs. */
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

  function screenNameFromUrl(url) {
    try {
      const parsed = new URL(url, location.href);
      const variables = parsed.searchParams.get("variables");
      if (!variables) return "";
      const parsedVariables = JSON.parse(variables);
      return typeof parsedVariables.screenName === "string" ? parsedVariables.screenName : "";
    } catch {
      return "";
    }
  }

  function handleAbout(data, url) {
    const about = findAbout(data);
    if (!about) return;

    const handle = screenNameFromUrl(url) || findScreenName(data);
    if (!handle) return;

    const accountBasedIn = about.account_based_in ?? about.accountBasedIn ?? "";
    const source = about.source ?? "";
    const accurate = about.location_accurate ?? about.locationAccurate;
    if (!accountBasedIn && !source && accurate === undefined) return;

    const payload = {
      account_based_in: typeof accountBasedIn === "string" ? accountBasedIn : "",
      source: typeof source === "string" ? source : "",
      location_accurate: accurate !== false
    };

    const signature = `${handle}|${payload.account_based_in}|${payload.source}|${payload.location_accurate}`;
    if (signature === lastAboutSignature) return;
    lastAboutSignature = signature;
    post({ type: "about", handle, about: payload });
  }

  function parseAboutText(text, url) {
    if (!text || text.length > 2_000_000) return;
    try {
      handleAbout(JSON.parse(text), url);
    } catch {
      /* Not JSON, or truncated. */
    }
  }

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    try {
      const url = urlOf(args[0]);
      if (url && url.includes("/i/api/graphql/")) {
        const init = args[1];
        const headers = init && init.headers
          ? init.headers
          : args[0] && typeof args[0] === "object"
            ? args[0].headers
            : null;
        captureHeaders(headers);
        if (url.includes("AboutAccountQuery")) captureEndpoint(url);
      }

      const promise = originalFetch.apply(this, args);
      if (url && url.includes("AboutAccountQuery")) {
        promise
          .then(response => {
            if (!response || !response.ok) return;
            response.clone().text().then(text => parseAboutText(text, url)).catch(() => {});
          })
          .catch(() => {});
      }
      return promise;
    } catch {
      return originalFetch.apply(this, args);
    }
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      this.__xrgUrl = url;
      this.__xrgHeaders = {};
    } catch {
      /* Ignore. */
    }
    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (this.__xrgHeaders) this.__xrgHeaders[name] = value;
    } catch {
      /* Ignore. */
    }
    return originalSetHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    try {
      const url = this.__xrgUrl;
      if (url && url.includes("/i/api/graphql/")) {
        captureHeaders(this.__xrgHeaders);
        if (url.includes("AboutAccountQuery")) {
          captureEndpoint(url);
          this.addEventListener("load", () => {
            try {
              if (this.responseType === "" || this.responseType === "text") {
                parseAboutText(this.responseText, url);
              } else if (this.responseType === "json" && this.response) {
                handleAbout(this.response, url);
              }
            } catch {
              /* Ignore. */
            }
          });
        }
      }
    } catch {
      /* Ignore. */
    }
    return originalSend.apply(this, args);
  };
})();
