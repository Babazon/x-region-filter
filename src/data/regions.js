/*
 * X's own region labels for "Account based in". These are matched exactly,
 * separately from countries. A region label is not expanded into its countries;
 * select the countries too if you want that behaviour.
 */
(() => {
  const RAW = `
Africa|africa|🌍
Asia|asia|🌏
Australasia|australasia|🌏
Caribbean|caribbean|🌎
Central Asia|central asia|🌏
East Asia|east asia|🌏
East Asia & Pacific|east asia & pacific|🌏
Eastern Europe (Non-EU)|eastern europe (non-eu)|🌍
Europe|europe|🌍
North Africa|north africa|🌍
North America|north america|🌎
Oceania|oceania|🌏
South America|south america|🌎
South Asia|south asia|🌏
Southeast Asia|southeast asia|🌏
West Asia|west asia|🌍
`;

  const regions = RAW.trim().split("\n").map(line => {
    const [name, key, icon] = line.split("|");
    return { name: name.trim(), key: key.trim(), icon: icon.trim() };
  });

  globalThis.XRG_REGIONS = regions;
})();
