// The zone client, alone. This module is what the public zone document (Zones.dc.html) loads, so it carries
// nothing else: no guild endpoints, no demo dataset, no static import of mockServer.js — only the dynamic
// import of the browser zone client. api.js re-exports connectZoneOnly from here, so the full application's
// single import of api.js still reaches it and the zone wiring lives in one place.
//
// No server and no demo fallback: the seven zone methods are answered in the page by the same modules the job
// server's /zone-sim/* routes run (zone-web/zoneClient.js), with the kernel as wasm in Web Workers. The zone
// tab needs nothing else, so this client carries only those methods, and a zone feature added to the
// server's modules reaches the page with the next site build.

// The visitor's Workers setting (Setup > Advanced), kept in this browser. Absent: every core but one.
const WORKERS_KEY = "mwi.zone.workers";
const savedWorkers = () => { try { const v = Number(localStorage.getItem(WORKERS_KEY)); return v >= 1 ? Math.floor(v) : null; } catch { return null; } };

// DEV-1: the visitor's Development opt-in (About tab), read at each request. With it, a run carries
// `development: true` and the imported belt and talismans fight; without it they are dropped before the kernel.
// DEV-2: with it every request follows the test server: its rules in the kernel, and its zones, monsters, drinks
// and trigger conditions in the zone list, the catalog and an import. Without it nothing of the test server is read.
// PATCH-1 (operator, 2026-12-23): once the game's patch is live, every visitor follows it, option or not. The page
// learns it from the market feed (server/testServer.mjs patchLiveIn: the feed lists the test server's new items), or
// from the Metz Combat Sim Helper, which sees talismans in a live login and sets the same key. The key holds when it
// was first seen; "off" holds the switch back by hand and is never overwritten.
// PATCH-3 (operator, 2026-12-24): the patch of 2026-12-23 is the site's own data and rules now, with nothing left to
// follow. The key is a new one, so what was stored for that patch is not read as the next one, and the option's key
// is new too (Zones.dc.html DEVELOPMENT_KEY): today it turns on the 15 s respawn and nothing else.
const PATCH_KEY = "mwi.zone.patchLive.2";
const patchValue = () => { try { return localStorage.getItem(PATCH_KEY) || ""; } catch { return ""; } };
const patchLive = () => { const v = patchValue(); return !!v && v !== "off"; };
const devOn = () => { try { return patchLive() || localStorage.getItem("mwi.zone.testServer") === "1"; } catch { return false; } };
const withDev = body => (devOn() && body && typeof body === "object" ? { ...body, development: true } : body);

const announcePatch = () => globalThis.dispatchEvent?.(new CustomEvent("zone-patch-live"));
/** A market answer that shows the patch live sets the switch, once; the answer is passed on as it came. */
const seePatch = m => {
  if (m?.patchLive && !patchValue()) { try { localStorage.setItem(PATCH_KEY, new Date().toISOString()); } catch { /* this visit only */ } announcePatch(); }
  return m;
};

export async function connectZoneOnly() {
  const { createBrowserZoneClient } = await import("./zone-web/zoneClient.js?v=ed661694c0a9");
  let cores = Math.max(1, globalThis.navigator?.hardwareConcurrency || 2);
  const zone = await createBrowserZoneClient({ workers: Math.min(cores, savedWorkers() || Math.max(1, cores - 1)), maxWorkers: cores });
  // The visitor's own lane count (every core but one) stands in for the server's worker pool.
  let lanes = null;
  try { lanes = Number((await zone.zoneLimits())?.concurrency) || null; } catch (e) { console.warn("zone limits unavailable", e); }
  const client = {
    source: "browser", workers: lanes || 1, zoneLanes: lanes, base: null, data: {},
    // Setup > Advanced > Workers. `defaultWorkers` is what an unset field means; the header's lane count follows.
    maxWorkers: zone.maxWorkers, defaultWorkers: Math.max(1, cores - 1), savedWorkers: savedWorkers(),
    setZoneWorkers(n) {
      const w = zone.setWorkers(n == null || n === "" ? Math.max(1, cores - 1) : n);   // empty: back to the default
      try { if (n == null || n === "") localStorage.removeItem(WORKERS_KEY); else localStorage.setItem(WORKERS_KEY, String(w)); } catch { /* not kept */ }
      client.workers = client.zoneLanes = w; client.savedWorkers = savedWorkers();
      globalThis.dispatchEvent?.(new CustomEvent("zone-lanes", { detail: w }));
      return w;
    },
    subscribe() { return () => {}; },
    zones: () => zone.zones({ development: devOn() }),
    zoneImport: payload => zone.zoneImport(payload, { development: devOn() }),
    zoneCatalog: () => zone.zoneCatalog({ development: devOn() }),
    zoneTipData: () => zone.zoneTipData({ development: devOn() }),
    zoneDerive: body => zone.zoneDerive(withDev(body)),
    zoneRun: body => zone.zoneRun(withDev(body)),
    // REVALUE-1: a saved run's rows valued again at the prices the page holds now.
    zoneRevalue: body => zone.zoneRevalue(withDev(body)),
    zoneLimits: () => zone.zoneLimits(),
    zoneMarket: async () => seePatch(await zone.zoneMarket()),
    zoneMarketRefresh: async () => seePatch(await zone.zoneMarketRefresh()),
    // LIVE-1: prices seen in the player's own game, and the items a kept row's profit rides on.
    zoneLivePrices: async seen => seePatch(await zone.zoneLivePrices(seen)),
    zonePriceList: body => zone.zonePriceList(withDev(body)),
    zoneRunStream: (body, handlers) => zone.zoneRunStream(withDev(body), handlers),
    // ZONE-53 (1): the upgrade finder, passed through exactly as the rest are. Streamed is the form the page
    // uses — a search runs for minutes to hours, and the ranking fills in as rows land.
    zoneUpgrades: body => zone.zoneUpgrades(withDev(body)),
    zoneUpgradesStream: (body, handlers) => zone.zoneUpgradesStream(withDev(body), handlers),
    // 2026-09-25: what an Upgrades request would simulate, by kind, before it runs (the count line under the options).
    zoneUpgradeCount: body => zone.zoneUpgradeCount(withDev(body)),
    // ZONE-53 (2) and (3): the other two optimizers. Same streamed shape as the upgrade finder.
    zoneTriggers: body => zone.zoneTriggers(withDev(body)),
    zoneTriggersStream: (body, handlers) => zone.zoneTriggersStream(withDev(body), handlers),
    zoneSkills: body => zone.zoneSkills(withDev(body)),
    zoneSkillsStream: (body, handlers) => zone.zoneSkillsStream(withDev(body), handlers),
    // ZONE-173: the loadout sweep (every saved loadout against every planet and tier), streamed like the others.
    zoneLoadouts: body => zone.zoneLoadouts(withDev(body)),
    zoneLoadoutsStream: (body, handlers) => zone.zoneLoadoutsStream(withDev(body), handlers),
    zoneLoadoutCount: body => zone.zoneLoadoutCount(withDev(body)),
    zoneInventoryStream: (body, handlers) => zone.zoneInventoryStream(withDev(body), handlers),
    zoneInventoryCount: body => zone.zoneInventoryCount(withDev(body)),
    // DEV-1: the Development tab's talisman optimizer (unreleased game content).
    zoneTalismanChoices: () => zone.zoneTalismanChoices(),
    // ENH-1: the Enhancing tab.
    zoneEnhancingChoices: () => zone.zoneEnhancingChoices(),
    zoneEnhancingFromPlayer: player => zone.zoneEnhancingFromPlayer(player),
    zoneEnhancingFromExport: character => zone.zoneEnhancingFromExport(character),
    zoneEnhancing: body => zone.zoneEnhancing(body),
    zoneEnhancingLuck: body => zone.zoneEnhancingLuck(body),
    zoneTalismanRolls: body => zone.zoneTalismanRolls(body),
    zoneTalismanBelt: (body, options) => zone.zoneTalismanBelt(body, options),
    zoneTalismanTables: (body, options) => zone.zoneTalismanTables(body, options),
    zoneTalismanPrices: body => zone.zoneTalismanPrices(body),
    zoneTalismanKernel: () => zone.zoneTalismanKernel(),
    zoneTalismans: body => zone.zoneTalismans(body),
    zoneTalismansStream: (body, handlers) => zone.zoneTalismansStream(body, handlers),
    // RESUME-1: the runs kept for paused entries and for repricing (info, note, drop, prune).
    zoneRuns: zone.zoneRuns,
    close: () => zone.close(),
  };

  // PATCH-1: watch for the patch until it is seen. The copy of the feed the page already has is read first; the feed
  // itself is fetched again only when that copy is more than half an hour old (the game publishes it about hourly),
  // and the check repeats every twenty minutes while the page is open. Seen once, it is kept and never asked again.
  // Any reading of the feed can be the one that shows it, the page's own Refresh prices included.
  const watchPatch = async () => {
    if (patchValue()) return;
    try {
      let m = seePatch(await zone.zoneMarket());
      if (m && !m.patchPending) return;   // no test-server patch is waiting to go live: nothing to watch for
      if (!m?.patchLive && (m?.ageMs == null || m.ageMs > 30 * 60e3)) m = seePatch(await zone.zoneMarketRefresh());
      if (m?.patchLive) return;
    } catch (e) { console.warn("patch check unavailable", e); }
    setTimeout(watchPatch, 20 * 60e3);
  };
  watchPatch();
  // The Helper script set the key while the page was open.
  globalThis.document?.addEventListener?.("metz-patch-live", () => { if (patchLive()) announcePatch(); });

  // Firefox's fingerprinting protection under-reports navigator.hardwareConcurrency (4 on a 16-core machine,
  // bug 1630089), and Chrome can too; no API gives a page its machine's real core count. zoneProbe measures it
  // (from Star, 2026-09-19): how many lanes run the same CPU burn in parallel without slowing down, floored at
  // the browser's own report, so it can only ever RAISE the budget. It runs in the background -- the page is
  // usable immediately on the reported figure -- and when it finishes the ceiling, the default and the pool
  // follow, with the header's lane count updated through the same event the Workers setting uses.
  (async () => {
    try {
      const { probeLanes } = await import("./zone-web/zoneProbe.js?v=ed661694c0a9");
      const measured = Math.max(1, await probeLanes());
      if (measured <= cores) return;
      cores = measured;
      zone.setMaxWorkers(cores);
      client.maxWorkers = cores;
      client.defaultWorkers = Math.max(1, cores - 1);
      if (savedWorkers() == null) client.setZoneWorkers(null);   // no saved choice: take the wider default
      else globalThis.dispatchEvent?.(new CustomEvent("zone-lanes", { detail: client.workers }));
    } catch (e) { console.warn("core probe unavailable", e); }
  })();

  return client;
}
