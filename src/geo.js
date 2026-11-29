/* Exact-label dictionary for X's About data. No free-text guessing. */
(() => {
  const COUNTRIES = globalThis.XRG_COUNTRIES || [];
  const REGIONS = globalThis.XRG_REGIONS || [];

  function normalize(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/&/g, " and ")
      .replace(/['’`]/g, " ")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function ccToFlag(cc) {
    if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
    return String.fromCodePoint(...[...cc].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
  }

  const countryByKey = new Map();
  const countryRecords = [];
  for (const country of COUNTRIES) {
    const record = {
      ...country,
      flag: ccToFlag(country.cc),
      key: `c:${country.cc}`
    };
    countryRecords.push(record);
    for (const label of [country.name, ...country.aliases]) {
      const key = normalize(label);
      if (key && !countryByKey.has(key)) countryByKey.set(key, record);
    }
  }

  const regionByKey = new Map();
  const regionRecords = [];
  for (const region of REGIONS) {
    const record = {
      ...region,
      key: `r:${region.key}`,
      filterKey: region.key
    };
    regionRecords.push(record);
    regionByKey.set(normalize(region.name), record);
  }

  // Prefix index for "United States App Store" style connection labels.
  const countryPrefixes = [];
  for (const [key, record] of countryByKey) {
    if (key.length >= 2) countryPrefixes.push({ key, record });
  }
  countryPrefixes.sort((a, b) => b.key.length - a.key.length);

  const SOURCE_SUFFIXES = new Set([
    "app store", "play store", "google play", "android app", "ios app",
    "app", "web", "mobile web", "twitter web app", "twitter for iphone",
    "twitter for android", "iphone", "ipad", "android"
  ]);

  function parseSource(source) {
    const value = normalize(source);
    if (!value) return null;

    // "App Store (United States)" / "App Store - US"
    const wrapped = value.match(/^(?:app store|play store|google play)\s*(.+)$/);
    if (wrapped) {
      const inner = countryByKey.get(wrapped[1]);
      if (inner) return inner;
    }

    for (const { key, record } of countryPrefixes) {
      if (value === key) return record;
      if (!value.startsWith(key + " ")) continue;
      const rest = value.slice(key.length + 1).trim();
      if (SOURCE_SUFFIXES.has(rest)) return record;
      if (rest.startsWith("app store") || rest.startsWith("play store") || rest.startsWith("google play")) {
        return record;
      }
    }
    return null;
  }

  function resolveLabel(label) {
    const raw = String(label || "").trim();
    if (!raw) return null;
    const key = normalize(raw);
    if (!key || key === "unknown" || key === "not available" || key === "n a" || key === "none") {
      return null;
    }

    const country = countryByKey.get(key);
    if (country) {
      return {
        type: "country",
        key: country.key,
        cc: country.cc,
        name: country.name,
        flag: country.flag,
        raw
      };
    }

    const region = regionByKey.get(key);
    if (region) {
      return {
        type: "region",
        key: region.key,
        regionKey: region.filterKey,
        name: region.name,
        flag: region.icon,
        raw
      };
    }

    return { type: "unknown", key: null, name: raw, flag: "🌐", raw };
  }

  function countryByCc(cc) {
    return countryRecords.find(country => country.cc === String(cc || "").toUpperCase()) || null;
  }

  function filterKeyForLabel(label) {
    const resolved = resolveLabel(label);
    return resolved && resolved.type !== "unknown" ? resolved.key : null;
  }

  function displayForFilterKey(key) {
    if (String(key).startsWith("c:")) {
      const country = countryByCc(String(key).slice(2));
      return country ? `${country.flag} ${country.name}` : String(key);
    }
    if (String(key).startsWith("r:")) {
      const regionKey = String(key).slice(2);
      const region = regionRecords.find(item => item.filterKey === regionKey);
      return region ? `${region.icon} ${region.name}` : String(key);
    }
    return String(key);
  }

  const sortedCountries = [...countryRecords].sort((a, b) => a.name.localeCompare(b.name));
  const sortedRegions = [...regionRecords].sort((a, b) => a.name.localeCompare(b.name));

  globalThis.XRG_GEO = {
    normalize,
    resolveLabel,
    parseSource,
    countryByCc,
    filterKeyForLabel,
    displayForFilterKey,
    countries: sortedCountries,
    regions: sortedRegions,
    ccToFlag
  };
})();
