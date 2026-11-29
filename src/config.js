/* Shared defaults and small helpers. Loaded first in every extension context. */
(() => {
  // Default block list imported from the current browser configuration.
  const DEFAULT_BLOCKED = Object.freeze([
    "r:south asia",
    "r:southeast asia",
    "r:north africa",
    "c:AF",
    "c:BD",
    "c:PK",
    "c:SY",
    "c:KG",
    "c:MY",
    "c:NP",
    "c:PS",
    "c:SG",
    "c:VN",
    "c:AM",
    "c:BT",
    "c:GE",
    "c:IR",
    "c:JO",
    "c:LA",
    "c:MV",
    "c:KP",
    "c:PH",
    "c:TJ",
    "c:TM",
    "c:YE",
    "c:AZ",
    "c:CX",
    "c:IQ",
    "c:KZ",
    "c:LB",
    "c:MN",
    "c:OM",
    "c:QA",
    "c:LK",
    "c:TH",
    "c:AE",
    "c:BH",
    "c:BN",
    "c:CC",
    "c:KW",
    "c:MO",
    "c:MM",
    "c:SA",
    "c:TL",
    "c:UZ",
    "c:TR",
    "c:KH",
    "c:CY",
    "c:ID",
    "r:africa",
    "c:DZ",
    "c:BF",
    "c:CF",
    "c:CI",
    "c:GQ",
    "c:GA",
    "c:GW",
    "c:LY",
    "c:MR",
    "c:MZ",
    "c:RE",
    "c:SN",
    "c:ZA",
    "c:TG",
    "c:ZM",
    "c:ZW",
    "c:TN",
    "c:SS",
    "c:SC",
    "c:RW",
    "c:NA",
    "c:MG",
    "c:MU",
    "c:KE",
    "c:GM",
    "c:TD",
    "c:BI",
    "c:AO",
    "c:ER",
    "c:DJ",
    "c:CV",
    "c:BJ",
    "c:KM",
    "c:CD",
    "c:SZ",
    "c:GH",
    "c:LS",
    "c:MW",
    "c:YT",
    "c:NE",
    "c:SH",
    "c:SD",
    "c:SL",
    "c:UG",
    "c:EH",
    "c:TZ",
    "c:SO",
    "c:ST",
    "c:NG",
    "c:MA",
    "c:ML",
    "c:LR",
    "c:GN",
    "c:ET",
    "c:EG",
    "c:CG",
    "c:CM",
    "c:BW",
    "c:AQ",
    "c:BV",
    "c:TF",
    "c:HM",
    "c:CU",
    "c:SV",
    "c:GT",
    "c:PA",
    "c:LC",
    "c:SX",
    "c:VI",
    "c:MQ",
    "c:VG",
    "c:BB",
    "c:AI",
    "c:AG",
    "c:BZ",
    "c:CW",
    "c:GL",
    "c:HT",
    "c:MX",
    "c:PR",
    "c:MF",
    "c:TT",
    "c:TC",
    "c:PM",
    "c:BL",
    "c:MS",
    "c:HN",
    "c:GD",
    "c:DM",
    "c:KY",
    "c:BM",
    "c:BQ",
    "c:BS",
    "c:CR",
    "c:DO",
    "c:GP",
    "c:JM",
    "c:NI",
    "c:KN",
    "c:VC",
    "c:AS",
    "c:PF",
    "c:FM",
    "c:NU",
    "c:PG",
    "c:TK",
    "c:VU",
    "c:IO",
    "c:CN",
    "c:HK",
    "c:IN",
    "c:IL",
    "c:KR",
    "c:TW",
    "c:AW",
    "c:CK",
    "c:FJ",
    "c:GU",
    "c:KI",
    "c:MH",
    "c:NR",
    "c:NC",
    "c:NZ",
    "c:NF",
    "c:MP",
    "c:PW",
    "c:PN",
    "c:WS",
    "c:SB",
    "c:TO",
    "c:TV",
    "c:UM",
    "c:WF",
    "c:BO",
    "c:BR",
    "c:CL",
    "c:CO",
    "c:EC",
    "c:FK",
    "c:GF",
    "c:GY",
    "c:PY",
    "c:PE",
    "c:GS",
    "c:SR",
    "c:UY",
    "c:VE",
    "r:asia",
    "r:australasia",
    "r:caribbean",
    "r:central asia",
    "r:east asia",
    "r:east asia & pacific",
    "r:eastern europe (non-eu)",
    "r:europe",
    "r:north america",
    "r:oceania",
    "r:south america",
    "r:west asia",
    "c:UA"
  ]);

  const DEFAULTS = Object.freeze({
    enabled: true,

    // Unified filter keys: "c:US" for countries/territories, "r:europe" for X region labels.
    blocked: DEFAULT_BLOCKED,

    // Also match the country in X's "Connected via" label (App Store / Play Store region).
    matchSource: false,

    // When X marks the account location as possibly inaccurate, ignore it for matching.
    requireAccurate: false,

    // remove = collapse the row, placeholder = show a compact "hidden" bar, dim = grey it out.
    hideMode: "remove",

    // Check the author of a quoted post independently of the outer author.
    alsoQuoted: false,

    // Hide a repost if the account that reposted it is blocked.
    alsoReposts: true,

    // Hide matching entries in "Who to follow", search people results, etc.
    hideUserCells: true,

    // Show a small country/region badge beside tweet timestamps.
    showBadges: true,

    // Automatically ask X for "About this account" data as tweets scroll into view.
    autoLookup: true,

    // Start spacing / max overlap: gentle = 2s / 1, normal = 1s / 1, fast = 0.4s / 2.
    lookupSpeed: "normal",

    // Collapse tweets until their author's region has been checked. Off by default:
    // it makes the timeline sparse while the lookup queue catches up.
    holdUntilChecked: false,

    allowlist: [],
    forceHide: [],

    // Optional full URL override, e.g. https://x.com/i/api/graphql/<id>/AboutAccountQuery
    aboutEndpoint: "",

    // Optional manual auth. Normally the page hook captures these from X.
    // Stored locally only; excluded from exported settings.
    authToken: "",
    csrfToken: ""
  });

  const LOOKUP_SPEEDS = Object.freeze({
    gentle: { interval: 2000, concurrency: 1, label: "Gentle" },
    normal: { interval: 1000, concurrency: 1, label: "Normal" },
    fast: { interval: 400, concurrency: 2, label: "Fast" }
  });

  const HANDLE_RE = /^[a-z0-9_]{1,15}$/;

  function normalizeHandle(value) {
    return String(value || "").trim().replace(/^@/, "").toLowerCase();
  }

  function normalizeHandleList(values) {
    const seen = new Set();
    const out = [];
    for (const value of Array.isArray(values) ? values : []) {
      const handle = normalizeHandle(value);
      if (HANDLE_RE.test(handle) && !seen.has(handle)) {
        seen.add(handle);
        out.push(handle);
      }
    }
    return out;
  }

  function normalizeBlockedKey(value) {
    if (typeof value !== "string") return "";
    if (/^c:[a-z]{2}$/i.test(value)) return `c:${value.slice(2).toUpperCase()}`;
    if (/^r:[a-z0-9 ()&+-]+$/i.test(value)) return value.toLowerCase();
    return "";
  }

  function normalizeAuthToken(value) {
    let token = String(value || "").trim();
    if (!token) return "";
    token = token.replace(/^authorization\s*:\s*/i, "").trim();
    if (!token || /^bearer$/i.test(token)) return "";
    if (!/^bearer\s+/i.test(token)) token = `Bearer ${token}`;
    return token.slice(0, 4096);
  }

  function normalizeCsrfToken(value) {
    return String(value || "")
      .trim()
      .replace(/^ct0\s*=\s*/i, "")
      .replace(/^["']|["']$/g, "")
      .slice(0, 512);
  }

  function normalizeSettings(raw) {
    const settings = { ...DEFAULTS, ...(raw && typeof raw === "object" ? raw : {}) };

    const blocked = new Set();
    for (const key of Array.isArray(settings.blocked) ? settings.blocked : []) {
      const normalized = normalizeBlockedKey(key);
      if (normalized) blocked.add(normalized);
    }
    settings.blocked = [...blocked];

    settings.enabled = settings.enabled !== false;
    settings.matchSource = !!settings.matchSource;
    settings.requireAccurate = !!settings.requireAccurate;
    settings.hideMode = ["remove", "placeholder", "dim"].includes(settings.hideMode)
      ? settings.hideMode
      : "remove";
    settings.alsoQuoted = !!settings.alsoQuoted;
    settings.alsoReposts = settings.alsoReposts !== false;
    settings.hideUserCells = settings.hideUserCells !== false;
    settings.showBadges = settings.showBadges !== false;
    settings.autoLookup = settings.autoLookup !== false;
    settings.holdUntilChecked = !!settings.holdUntilChecked;
    settings.lookupSpeed = LOOKUP_SPEEDS[settings.lookupSpeed] ? settings.lookupSpeed : "normal";
    settings.allowlist = normalizeHandleList(settings.allowlist);
    settings.forceHide = normalizeHandleList(settings.forceHide);
    settings.aboutEndpoint = typeof settings.aboutEndpoint === "string"
      ? settings.aboutEndpoint.trim()
      : "";
    settings.authToken = normalizeAuthToken(settings.authToken);
    settings.csrfToken = normalizeCsrfToken(settings.csrfToken);

    return settings;
  }

  function todayKey() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }

  globalThis.XRG_CONFIG = {
    DEFAULTS,
    LOOKUP_SPEEDS,
    normalizeHandle,
    normalizeHandleList,
    normalizeBlockedKey,
    normalizeAuthToken,
    normalizeCsrfToken,
    normalizeSettings,
    todayKey,
    cloneDefaults
  };
})();
