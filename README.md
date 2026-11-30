# X Region Filter

A Chromium extension that hides posts and replies on **x.com** when the author’s X-reported region is on your block list.

It uses the same data X shows under **“About this account”**:

- **Account based in** — X’s own country or broad region label for the account.
- **Connected via** — the App Store / Play Store region X associates with the account.
- **Location accuracy** — X’s warning that a location may be inaccurate, for example because of a VPN.

No third-party service is contacted. Filters, account data, and settings stay in your browser profile.

> Not affiliated with X Corp. This relies on X’s internal web API, which can change without notice.

## What it does

- Hides matching posts in the home timeline, search, profiles, and replies.
- Optionally checks quoted posts and the account that reposted a post.
- Optionally hides matching accounts in “Who to follow”, search people results, and similar cells.
- Shows a small country/region badge next to checked posts (optional).
- Shows a session count on the toolbar icon for posts and replies hidden since the current x.com page loaded.
- Can hide a post completely, collapse it to a small “hidden” bar, or dim it.
- Supports manual **always allow** and **always hide** account lists.
- Caches each account’s region locally for 30 days (3 days when X has no data), so scrolling does not re-query the same accounts.

## Install (unpacked)

1. Open `chrome://extensions` in Chrome, Edge, Brave, or another Chromium browser.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`x-region-filter`).
4. Open or reload `https://x.com` while signed in.

After installing or updating, reload any open x.com tab so the content script can attach.

## Use

1. Click the extension icon, then **Options**.
2. Search for a country, or pick an X region label such as “Europe” or “South Asia”.
3. Check every region you want to hide.
4. Turn on **Also match “Connected via”** if app-store regions should count too.
5. Reload the x.com tab and scroll.

This build starts with the current browser configuration’s block list already selected (South and Southeast Asia, North Africa, and a long list of countries). Use **Clear shown** or **Reset everything** if you want to start from an empty list.

The popup has a quick **Check an account** box. Enter a handle to see what X reports for it, then block its country, block its app-store region, allow it, or force-hide it.

### Matching rules

- A country filter (`c:US`) matches the country in **Account based in**.
- A region filter (`r:europe`) matches X’s broad **Account based in** label exactly. It does **not** automatically expand to every country in Europe; select those countries as well if that is what you want.
- **Connected via** is only matched when **Also match “Connected via”** is enabled.
- **Ignore possibly inaccurate locations** prevents a location-only match when X sets `location_accurate: false`. It does not suppress app-store matches.
- **Always allow** wins over everything. **Always hide** works even when X has no region data for the account.

### Rate limits

X rate-limits the About endpoint. The default **Normal** speed starts one lookup per second. If X returns `429`, the extension pauses until the reset time and then resumes. Long scroll sessions may still take a while to check every new account; results are cached as they arrive.

If lookups stop working, open the popup. It shows whether the extension is paused for a rate limit, waiting for auth, or blocked by a changed About endpoint.

### Manual authentication

The extension normally captures the auth headers X already sends. If capture fails, open **Options → Lookups → Manual authentication** and paste an authorization value and the `ct0` CSRF token. Both are optional, stored only in `chrome.storage.local`, and excluded from exported settings files.

## Privacy

- No analytics, telemetry, or remote servers.
- Settings and the region cache use `chrome.storage.local`.
- Lookups go directly from the x.com page to X’s own GraphQL endpoint, with the session already present in the browser.
- Auth headers are captured from X’s own page requests and kept in memory for the tab. Manual auth tokens are stored locally and never exported.
- The extension does not read your password. It reads the non-HttpOnly `ct0` cookie only to reuse X’s CSRF token for the same X request.
- No bearer token is hardcoded in the extension source.

## How it works

1. `src/page-hook.js` runs in the page’s MAIN world. It observes X’s `fetch`/XHR calls, captures the auth/CSRF headers X already sends, and notices the current `AboutAccountQuery` URL and any About responses.
2. `src/content.js` runs in the isolated extension world. It scans the DOM for tweets and people cells, extracts author handles, and asks the rate-limited client for each author’s region.
3. `src/about-client.js` calls `https://x.com/i/api/graphql/<queryId>/AboutAccountQuery?variables={"screenName":"handle"}` and maps the response to a country or X region key.
4. `src/geo.js` matches X’s exact labels against the local country/region dictionary. Unknown labels are shown but never guessed.
5. Matching rows are hidden, collapsed, or dimmed. Optional badges show the detected region.

X rotates GraphQL query IDs occasionally. The extension ships with known IDs, learns the current one when X itself opens an “About this account” panel, and retries a fallback ID on `404`. A manual endpoint override is available under **Options → Lookups → Advanced endpoint override**.

## Project layout

```
manifest.json
icons/                     generated PNG icons
scripts/make-icons.js      dependency-free icon generator
src/
  background.js            install defaults, badge, tab broadcasts
  config.js                defaults, validation, shared helpers
  content.js               DOM scanning, hiding, cache, UI
  content.css
  page-hook.js             MAIN-world fetch/XHR hook
  about-client.js          rate-limited AboutAccountQuery client
  geo.js                   label → country/region matching
  data/countries.js
  data/regions.js
  settings.js              shared storage for popup/options
  popup.html / .css / .js
  options.html / .css / .js
tests/geo.test.js          Node tests for parsing and settings
```

## Development

Requires Node 18+ for the tests and icon script.

```bash
npm test          # run the Node test suite
npm run icons     # regenerate icons/*.png
```

Load the folder as an unpacked extension after changing files. Chrome does not hot-reload content scripts; reload the x.com tab after each update.

## Limitations

- Only x.com / twitter.com. Other X clients are not covered.
- Requires being signed in to x.com. Logged-out pages do not have the headers needed for About lookups.
- X does not publish region data for every account. Those accounts are treated as “no data” and are not hidden by region filters.
- “Account based in” can be a broad label such as “Europe” rather than a country. That is why region labels are separate filters.
- “Connected via” describes an app-store region, not necessarily where the person physically is.
- X’s DOM and internal API are not stable. Selectors and query IDs may need maintenance.
- The extension is MV3 Chromium-only right now. Firefox/Safari are not packaged.

## Troubleshooting

**Popup says “Reload this x.com tab…”**
The content script is not attached. Reload the tab after installing, updating, or reloading the extension.

**“X rejected the lookup. Reload x.com, or add an auth token in Options.”**
The captured auth headers or CSRF token went stale. Reload x.com so the page hook can capture a fresh set. If that still fails, paste a current authorization value and `ct0` token under **Options → Lookups → Manual authentication**.

**Lookups pause for a long time**
X returned a rate limit. The popup shows the reset time. Lower the speed to **Gentle**, or clear the cache less often.

**Every account shows “no data”**
X may have rotated the query ID. Open any account’s “About this account” panel once so the page hook can capture the new endpoint, or set a current URL under **Advanced endpoint override**. A `404` on both built-in query IDs means neither is current.

**The timeline looks sparse while scrolling**
Turn off **Collapse posts until checked**. The default is off; when on, posts stay collapsed until their author is checked.

## License

MIT. See `LICENSE` if included in your copy; otherwise treat this as sample code you can adapt.
