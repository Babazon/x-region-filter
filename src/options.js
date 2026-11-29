(() => {
  const { cloneDefaults, normalizeHandleList } = XRG_CONFIG;
  const GEO = XRG_GEO;
  const SETTINGS = XRG_SETTINGS;

  const $ = id => document.getElementById(id);
  const els = {
    enabled: $("enabled"),
    search: $("search"),
    selectionSummary: $("selectionSummary"),
    regionChips: $("regionChips"),
    countryGroups: $("countryGroups"),
    selectShown: $("selectShown"),
    clearShown: $("clearShown"),
    allowlist: $("allowlist"),
    forceHide: $("forceHide"),
    lookupSpeed: $("lookupSpeed"),
    speedHint: $("speedHint"),
    aboutEndpoint: $("aboutEndpoint"),
    statBlocked: $("statBlocked"),
    statHidden: $("statHidden"),
    statChecked: $("statChecked"),
    statCache: $("statCache"),
    rescan: $("rescan"),
    clear: $("clear"),
    clearTokens: $("clearTokens"),
    exportBtn: $("export"),
    importBtn: $("import"),
    importFile: $("importFile"),
    reset: $("reset"),
    saveState: $("saveState"),
    toast: $("toast")
  };

  const CONTINENTS = {
    AF: { name: "Africa", icon: "🌍" },
    AN: { name: "Antarctica", icon: "🧊" },
    AS: { name: "Asia", icon: "🌏" },
    EU: { name: "Europe", icon: "🌍" },
    NA: { name: "North America", icon: "🌎" },
    OC: { name: "Oceania", icon: "🌏" },
    SA: { name: "South America", icon: "🌎" },
    OT: { name: "Other", icon: "🌐" }
  };

  const SPEED_HINTS = {
    gentle: "Gentle starts one lookup every two seconds. Slowest, but safest for X’s internal limits.",
    normal: "Normal starts one lookup per second. X may still rate-limit long scroll sessions; the extension pauses and resumes automatically.",
    fast: "Fast starts up to two lookups at once, 0.4 seconds apart. Useful for a quick catch-up, but more likely to hit a rate limit."
  };

  let settings = null;
  let saveTimer = 0;
  let toastTimer = 0;
  let lastSaved = "";

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function toast(text, error = false) {
    els.toast.textContent = text;
    els.toast.className = `toast${error ? " error" : ""}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = 0;
      els.toast.className = "toast hidden";
    }, 2600);
  }

  function setSaveState(text) {
    els.saveState.textContent = text;
  }

  function buildRegions() {
    const fragment = document.createDocumentFragment();
    for (const region of GEO.regions) {
      const label = element("label", "chip");
      label.dataset.search = `${region.name} ${region.key}`.toLowerCase();
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = region.key;
      input.dataset.key = region.key;
      label.append(input, element("span", "", `${region.icon} ${region.name}`));
      fragment.append(label);
    }
    els.regionChips.append(fragment);
  }

  function buildCountries() {
    const groups = new Map();
    for (const country of GEO.countries) {
      const cont = CONTINENTS[country.cont] ? country.cont : "OT";
      if (!groups.has(cont)) groups.set(cont, []);
      groups.get(cont).push(country);
    }

    const order = ["AF", "AN", "AS", "EU", "NA", "OC", "SA", "OT"];
    const fragment = document.createDocumentFragment();

    for (const cont of order) {
      const countries = groups.get(cont);
      if (!countries || !countries.length) continue;

      const details = document.createElement("details");
      details.dataset.continent = cont;

      const summary = document.createElement("summary");
      const title = element("span", "", `${CONTINENTS[cont].icon} ${CONTINENTS[cont].name}`);
      const count = element("span", "group-count", "0/0");
      summary.append(title, count);

      const grid = element("div", "country-grid");
      for (const country of countries) {
        const label = element("label", "country");
        label.dataset.search = `${country.name} ${country.cc} ${country.aliases.join(" ")}`.toLowerCase();

        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = country.key;
        input.dataset.key = country.key;

        label.append(
          input,
          element("span", "flag", country.flag),
          element("span", "name", country.name),
          element("span", "cc", country.cc)
        );
        grid.append(label);
      }

      details.append(summary, grid);
      fragment.append(details);
    }

    els.countryGroups.append(fragment);
  }

  function updateGroupCounts() {
    for (const details of els.countryGroups.querySelectorAll("details")) {
      const boxes = [...details.querySelectorAll('input[data-key]')];
      let visible = 0;
      let selected = 0;
      for (const box of boxes) {
        if (box.checked) selected += 1;
        if (!box.closest(".country").hidden) visible += 1;
      }
      const count = details.querySelector(".group-count");
      if (count) count.textContent = `${selected}/${boxes.length}`;
      details.hidden = visible === 0;
    }
  }

  function syncChecks() {
    const blocked = new Set(settings.blocked);
    document.querySelectorAll('input[data-key]').forEach(input => {
      input.checked = blocked.has(input.value);
    });
    updateGroupCounts();
    renderSummary();
    els.statBlocked.textContent = settings.blocked.length;
  }

  function renderSummary() {
    els.selectionSummary.replaceChildren();
    for (const key of settings.blocked) {
      const chip = element("span", "selection-chip");
      const label = element("span", "", GEO.displayForFilterKey(key));
      const remove = element("button", "", "×");
      remove.type = "button";
      remove.title = `Remove ${label.textContent}`;
      remove.addEventListener("click", () => {
        settings = { ...settings, blocked: settings.blocked.filter(item => item !== key) };
        syncChecks();
        saveSoon();
      });
      chip.append(label, remove);
      els.selectionSummary.append(chip);
    }
  }

  function applySearch() {
    const term = els.search.value.trim().toLowerCase();
    for (const label of document.querySelectorAll(".country")) {
      label.hidden = !!term && !label.dataset.search.includes(term);
    }
    for (const label of els.regionChips.querySelectorAll(".chip")) {
      label.hidden = !!term && !label.dataset.search.includes(term);
    }
    updateGroupCounts();
    if (term) {
      for (const details of els.countryGroups.querySelectorAll("details")) {
        if (!details.hidden) details.open = true;
      }
    }
  }

  function visibleKeys() {
    const keys = [];
    for (const label of document.querySelectorAll(".country")) {
      if (label.hidden || label.closest("details").hidden) continue;
      const input = label.querySelector("input[data-key]");
      if (input) keys.push(input.value);
    }
    for (const label of els.regionChips.querySelectorAll(".chip")) {
      if (label.hidden) continue;
      const input = label.querySelector("input[data-key]");
      if (input) keys.push(input.value);
    }
    return keys;
  }

  function updateSpeedHint() {
    els.speedHint.textContent = SPEED_HINTS[settings.lookupSpeed] || SPEED_HINTS.normal;
  }

  function applySettings(next) {
    settings = next;
    lastSaved = JSON.stringify(settings);

    els.enabled.checked = !!settings.enabled;

    for (const control of document.querySelectorAll("[data-setting]")) {
      const key = control.dataset.setting;
      const value = settings[key];
      if (control.type === "checkbox") control.checked = !!value;
      else control.value = value == null ? "" : value;
    }

    els.allowlist.value = settings.allowlist.join("\n");
    els.forceHide.value = settings.forceHide.join("\n");
    updateSpeedHint();
    syncChecks();
  }

  function saveSoon() {
    setSaveState("Saving…");
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  async function saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = 0;
    }
    try {
      settings = await SETTINGS.save(settings);
      lastSaved = JSON.stringify(settings);
      setSaveState("Saved locally");
      els.statBlocked.textContent = settings.blocked.length;
    } catch (error) {
      setSaveState("Not saved");
      toast(`Could not save: ${error.message}`, true);
    }
  }

  function readHandleList(textarea) {
    return normalizeHandleList(textarea.value.split(/[\s,]+/));
  }

  function bind() {
    els.enabled.addEventListener("change", () => {
      settings = { ...settings, enabled: els.enabled.checked };
      saveSoon();
    });

    document.addEventListener("change", event => {
      const control = event.target;
      if (control.matches("input[data-key]")) {
        const blocked = new Set(settings.blocked);
        if (control.checked) blocked.add(control.value);
        else blocked.delete(control.value);
        settings = { ...settings, blocked: [...blocked] };
        syncChecks();
        saveSoon();
        return;
      }

      if (control.matches("[data-setting]") && control.type !== "checkbox" && control.tagName !== "TEXTAREA") {
        settings = { ...settings, [control.dataset.setting]: control.value };
        if (control.dataset.setting === "lookupSpeed") updateSpeedHint();
        saveSoon();
      }
    });

    document.addEventListener("input", event => {
      const control = event.target;
      if (control.matches('input[data-setting]:not([type="checkbox"])')) {
        settings = { ...settings, [control.dataset.setting]: control.value };
        saveSoon();
      }
    });

    document.addEventListener("change", event => {
      const control = event.target;
      if (control.matches('[data-setting][type="checkbox"]')) {
        settings = { ...settings, [control.dataset.setting]: control.checked };
        saveSoon();
      }
    });

    els.allowlist.addEventListener("input", () => {
      settings = { ...settings, allowlist: readHandleList(els.allowlist) };
      saveSoon();
    });
    els.forceHide.addEventListener("input", () => {
      settings = { ...settings, forceHide: readHandleList(els.forceHide) };
      saveSoon();
    });
    els.allowlist.addEventListener("blur", () => {
      els.allowlist.value = settings.allowlist.join("\n");
    });
    els.forceHide.addEventListener("blur", () => {
      els.forceHide.value = settings.forceHide.join("\n");
    });

    els.search.addEventListener("input", applySearch);

    els.selectShown.addEventListener("click", () => {
      const blocked = new Set(settings.blocked);
      for (const key of visibleKeys()) blocked.add(key);
      settings = { ...settings, blocked: [...blocked] };
      syncChecks();
      saveSoon();
    });

    els.clearShown.addEventListener("click", () => {
      const remove = new Set(visibleKeys());
      settings = { ...settings, blocked: settings.blocked.filter(key => !remove.has(key)) };
      syncChecks();
      saveSoon();
    });

    els.rescan.addEventListener("click", async () => {
      try {
        const result = await chrome.runtime.sendMessage({ type: "XRG_BROADCAST", action: "rescan" });
        toast(result && result.tabs ? `Rescan sent to ${result.tabs} open tab(s).` : "No open x.com tabs found.");
      } catch {
        toast("Could not reach the extension worker.", true);
      }
    });

    els.clear.addEventListener("click", async () => {
      if (!confirm("Clear cached account regions and today’s counters?")) return;
      try {
        await chrome.runtime.sendMessage({ type: "XRG_BROADCAST", action: "clear" });
      } catch {
        await SETTINGS.clearCache();
      }
      await refreshStats();
      toast("Cache cleared.");
    });

    els.clearTokens.addEventListener("click", async () => {
      if (!confirm("Clear the saved auth and CSRF tokens?")) return;
      settings = await SETTINGS.save({ ...settings, authToken: "", csrfToken: "" });
      applySettings(settings);
      toast("Saved tokens cleared.");
    });

    els.exportBtn.addEventListener("click", () => {
      const payload = SETTINGS.exportSettings(settings);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "x-region-filter-settings.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Settings exported.");
    });

    els.importBtn.addEventListener("click", () => els.importFile.click());
    els.importFile.addEventListener("change", async () => {
      const file = els.importFile.files && els.importFile.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const next = SETTINGS.importSettings(parsed, settings);
        settings = await SETTINGS.save(next);
        applySettings(settings);
        await refreshStats();
        toast("Settings imported.");
      } catch (error) {
        toast(`Import failed: ${error.message}`, true);
      } finally {
        els.importFile.value = "";
      }
    });

    els.reset.addEventListener("click", async () => {
      if (!confirm("Reset all filters, account lists, saved auth tokens, and cached data?")) return;
      try {
        await chrome.runtime.sendMessage({ type: "XRG_BROADCAST", action: "clear" });
      } catch {
        await SETTINGS.clearCache();
      }
      settings = await SETTINGS.save(cloneDefaults());
      applySettings(settings);
      await refreshStats();
      toast("Everything reset.");
    });

    SETTINGS.onChange(next => {
      if (JSON.stringify(next) === JSON.stringify(settings)) return;
      applySettings(next);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.stats) refreshStats();
    });
  }

  async function refreshStats() {
    try {
      const local = await chrome.storage.local.get(["stats", "aboutCache"]);
      const stats = local.stats || {};
      els.statHidden.textContent = Number(stats.hidden) || 0;
      els.statChecked.textContent = Number(stats.checked) || 0;
      els.statCache.textContent = local.aboutCache && typeof local.aboutCache === "object"
        ? Object.keys(local.aboutCache).length
        : 0;
      els.statBlocked.textContent = settings.blocked.length;
    } catch {
      /* The options page can survive an extension reload; numbers will refresh later. */
    }
  }

  async function boot() {
    buildRegions();
    buildCountries();
    settings = await SETTINGS.load();
    applySettings(settings);
    bind();
    await refreshStats();
  }

  boot().catch(error => {
    setSaveState("Could not start");
    toast(`Options error: ${error.message}`, true);
  });
})();
