"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function loadContext(files) {
  const context = vm.createContext({
    console,
    URL,
    setTimeout,
    clearTimeout,
    location: { origin: "https://x.com", href: "https://x.com/home" },
    document: { cookie: "" }
  });
  for (const file of files) {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    vm.runInContext(source, context, { filename: file });
  }
  return context;
}

const geoContext = loadContext([
  "src/config.js",
  "src/data/countries.js",
  "src/data/regions.js",
  "src/geo.js"
]);
const { XRG_GEO: GEO } = geoContext;

const appContext = loadContext([
  "src/config.js",
  "src/data/countries.js",
  "src/data/regions.js",
  "src/geo.js",
  "src/about-client.js"
]);
const { XRG_CONFIG: CONFIG, XRG_ABOUT: ABOUT } = appContext;

const settingsContext = loadContext(["src/config.js", "src/settings.js"]);
const { XRG_SETTINGS: SETTINGS } = settingsContext;

test("country labels resolve to ISO keys", () => {
  const cases = [
    ["United States", "c:US"],
    ["USA", "c:US"],
    ["U.S.A.", "c:US"],
    ["United Kingdom", "c:GB"],
    ["UK", "c:GB"],
    ["Türkiye", "c:TR"],
    ["Côte d'Ivoire", "c:CI"],
    ["South Korea", "c:KR"],
    ["Czech Republic", "c:CZ"],
    ["Cape Verde", "c:CV"],
    ["The Netherlands", "c:NL"]
  ];

  for (const [label, key] of cases) {
    const resolved = GEO.resolveLabel(label);
    assert.equal(resolved.type, "country", label);
    assert.equal(resolved.key, key, label);
    assert.match(resolved.flag, /\p{Regional_Indicator}{2}/u, label);
  }
});

test("X region labels stay separate from countries", () => {
  const europe = GEO.resolveLabel("Europe");
  assert.equal(europe.type, "region");
  assert.equal(europe.key, "r:europe");

  const southAsia = GEO.resolveLabel("South Asia");
  assert.equal(southAsia.type, "region");
  assert.equal(southAsia.key, "r:south asia");

  assert.equal(GEO.filterKeyForLabel("Europe"), "r:europe");
  assert.equal(GEO.filterKeyForLabel("United States"), "c:US");
});

test("unknown and placeholder labels are not treated as countries", () => {
  for (const label of ["", "Unknown", "N/A", "Web", "Narnia"]) {
    const resolved = GEO.resolveLabel(label);
    assert.ok(resolved === null || resolved.type === "unknown", label);
    assert.equal(resolved?.key ?? null, null, label);
  }
});

test("connected-via labels parse into app-store countries", () => {
  const cases = [
    ["United States App Store", "US"],
    ["Japan App Store", "JP"],
    ["Canada Android App", "CA"],
    ["United Kingdom App Store", "GB"],
    ["App Store (United States)", "US"],
    ["Google Play (Japan)", "JP"],
    ["US App Store", "US"]
  ];

  for (const [label, cc] of cases) {
    const parsed = GEO.parseSource(label);
    assert.ok(parsed, label);
    assert.equal(parsed.cc, cc, label);
  }

  for (const label of ["", "Web", "Twitter for iPhone", "Unknown"]) {
    assert.equal(GEO.parseSource(label), null, label);
  }
});

test("display labels round-trip for filters", () => {
  assert.match(GEO.displayForFilterKey("c:US"), /United States/);
  assert.match(GEO.displayForFilterKey("r:europe"), /Europe/);
  assert.equal(GEO.displayForFilterKey("c:ZZ"), "c:ZZ");
});

test("settings normalization keeps only valid filter keys", () => {
  const settings = CONFIG.normalizeSettings({
    enabled: false,
    blocked: ["c:us", "r:Europe", "nope", "c:USA", "r:south asia"],
    matchSource: 1,
    lookupSpeed: "warp",
    allowlist: ["@Alice", "alice", "bad handle", "bob_2"],
    forceHide: "not an array"
  });

  assert.equal(settings.enabled, false);
  assert.deepEqual([...settings.blocked], ["c:US", "r:europe", "r:south asia"]);
  assert.equal(settings.matchSource, true);
  assert.equal(settings.lookupSpeed, "normal");
  assert.deepEqual([...settings.allowlist], ["alice", "bob_2"]);
  assert.deepEqual([...settings.forceHide], []);
  assert.equal(settings.hideMode, "remove");
});

test("about entries map location and app-store region independently", () => {
  const both = ABOUT.entryFromAbout("alice", {
    account_based_in: "Japan",
    source: "United States App Store",
    location_accurate: false
  });
  assert.equal(both.filterKey, "c:JP");
  assert.equal(both.sourceKey, "c:US");
  assert.equal(both.accurate, false);
  assert.equal(both.status, "ok");

  const region = ABOUT.entryFromAbout("bob", {
    account_based_in: "Europe",
    source: "Web",
    location_accurate: true
  });
  assert.equal(region.filterKey, "r:europe");
  assert.equal(region.sourceKey, null);
  assert.equal(region.status, "ok");

  const empty = ABOUT.entryFromAbout("carol", {});
  assert.equal(empty.status, "none");
  assert.equal(empty.filterKey, null);
});

test("About endpoint normalization accepts only the AboutAccountQuery path", () => {
  assert.equal(
    ABOUT.normalizeEndpoint("https://x.com/i/api/graphql/abc123/AboutAccountQuery/"),
    "https://x.com/i/api/graphql/abc123/AboutAccountQuery"
  );
  assert.equal(
    ABOUT.normalizeEndpoint("/i/api/graphql/abc123/AboutAccountQuery"),
    "https://x.com/i/api/graphql/abc123/AboutAccountQuery"
  );
  assert.equal(ABOUT.normalizeEndpoint("https://x.com/i/api/graphql/abc123/HomeTimeline"), "");
  assert.equal(ABOUT.normalizeEndpoint("not a url"), "");
});

test("auth overrides are normalized and optional", () => {
  assert.equal(CONFIG.normalizeAuthToken("abc123"), "Bearer abc123");
  assert.equal(CONFIG.normalizeAuthToken("Bearer abc123"), "Bearer abc123");
  assert.equal(CONFIG.normalizeAuthToken("authorization: Bearer abc123"), "Bearer abc123");
  assert.equal(CONFIG.normalizeAuthToken("Bearer"), "");
  assert.equal(CONFIG.normalizeAuthToken(""), "");
  assert.equal(CONFIG.normalizeCsrfToken("ct0=abc123"), "abc123");
  assert.equal(CONFIG.normalizeCsrfToken('"abc123"'), "abc123");

  const settings = CONFIG.normalizeSettings({
    authToken: "secret",
    csrfToken: "ct0=csrf-value"
  });
  assert.equal(settings.authToken, "Bearer secret");
  assert.equal(settings.csrfToken, "csrf-value");
});

test("defaults include the current browser block list", () => {
  assert.ok(CONFIG.DEFAULTS.blocked.length > 100);
  assert.ok(CONFIG.DEFAULTS.blocked.includes("r:south asia"));
  assert.ok(CONFIG.DEFAULTS.blocked.includes("c:UA"));

  const settings = CONFIG.normalizeSettings({});
  assert.ok(settings.blocked.includes("c:UA"));
  assert.equal(settings.matchSource, false);
  assert.equal(settings.lookupSpeed, "normal");
});

test("settings exports omit auth tokens and imports preserve saved ones", () => {
  const exported = SETTINGS.exportSettings({
    blocked: ["c:US"],
    authToken: "secret",
    csrfToken: "csrf"
  });

  assert.equal(exported.settings.authToken, undefined);
  assert.equal(exported.settings.csrfToken, undefined);
  assert.deepEqual([...exported.settings.blocked], ["c:US"]);

  const imported = SETTINGS.importSettings(exported, {
    authToken: "Bearer saved",
    csrfToken: "saved-csrf"
  });
  assert.equal(imported.authToken, "Bearer saved");
  assert.equal(imported.csrfToken, "saved-csrf");

  const replaced = SETTINGS.importSettings({
    settings: { authToken: "new-token", csrfToken: "new-csrf" }
  }, {
    authToken: "Bearer old",
    csrfToken: "old-csrf"
  });
  assert.equal(replaced.authToken, "Bearer new-token");
  assert.equal(replaced.csrfToken, "new-csrf");
});

test("country and region datasets have unique keys", () => {
  const countryCodes = new Set();
  for (const country of GEO.countries) {
    assert.match(country.cc, /^[A-Z]{2}$/);
    assert.ok(!countryCodes.has(country.cc), `duplicate ${country.cc}`);
    countryCodes.add(country.cc);
    assert.ok(country.key === `c:${country.cc}`);
  }

  const regionKeys = new Set();
  for (const region of GEO.regions) {
    assert.ok(!regionKeys.has(region.key), `duplicate ${region.key}`);
    regionKeys.add(region.key);
    assert.equal(region.key, `r:${region.filterKey}`);
  }
});
