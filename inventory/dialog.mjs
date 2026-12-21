import { COMBAT_ACTION } from "../server/zoneImport.mjs";
import { withTestServer } from "../server/testServer.mjs";
import { inventoryPool } from "./pool.mjs";
import { loadData } from "./snapshot.mjs";
import { optimize, presets, simulator, weaponOf } from "./search.mjs";

const labels = { xp: "XP / h", profit: "Profit / h", encounters: "Encounters / h" };
const num = (n, digits = 0) => (n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits }));
const when = (date) => (date ? new Date(date).toLocaleString() : "unknown");
const element = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
function describeGear(data, rows) {
  const list = document.createElement("dl");
  for (const row of rows) {
    const slot = data.itemLocationDetailMap[row.itemLocationHrid].name;
    const item = data.itemDetailMap[row.itemHrid];
    list.append(element("dt", slot), element("dd", item.name + " +" + row.enhancementLevel));
  }
  return list;
}

function displayResults(root, data, result, { name, zone, tier, preset, apply, save }) {
  const { baseline, byWeapon } = result;
  const weaponName = (hrid) => (hrid ? data.itemDetailMap[hrid].name : "Unarmed");
  const groups = byWeapon.map(({ weaponHrid, winners }) => ({ name: weaponName(weaponHrid), winners }));
  groups.sort((a, b) => a.name.localeCompare(b.name));
  groups.unshift({ name: "", winners: result.winners });
  const title = zone.name + " T" + tier;
  root.innerHTML = `
    <div class="inv-row"><strong></strong><span class="inv-meta"></span></div>
    <label class="inv-weapon">Weapon <select class="input"></select></label>
    <div class="inv-scroll"><table>
      <thead><tr><th>Loadout</th><th>Weapon</th><th>XP / h</th><th>Profit / h</th><th>Encounters / h</th><th>Deaths / h</th></tr></thead>
      <tbody></tbody></table></div>
    <div class="inv-notes"></div>
    <div class="inv-row inv-actions">
      <button class="btn btn-primary">Use in Setup</button>
      <button class="btn btn-secondary">Save winners to loadouts</button>
      <span role="status"></span>
    </div>
    <div class="inv-details"></div>`;
  root.querySelector("strong").textContent = title + " · " + name;
  root.querySelector(".inv-meta").textContent =
    `${num(result.builds)} builds · ${result.finalists} finalists · ${preset.seeds} × ${preset.confirmHours} h each`;
  const notes = root.querySelector(".inv-notes");
  const details = root.querySelector(".inv-details");
  const status = root.querySelector('[role="status"]');
  const use = root.querySelector(".btn-primary"),
    saveAll = root.querySelector(".btn-secondary");
  const picker = root.querySelector(".inv-weapon select");
  for (const group of groups) picker.add(new Option(group.name || "All weapons"));
  picker.parentElement.hidden = byWeapon.length < 2;
  const buttons = new Map();
  let selectedGoal = "xp";
  function show(goal) {
    selectedGoal = goal;
    const { loadout } = groups[picker.selectedIndex].winners[goal];
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", key === goal);
    use.textContent = "Use " + labels[goal] + " in Setup";
    use.onclick = () => {
      try {
        apply(name, loadout, zone, tier);
      } catch (error) {
        status.textContent = error.message;
      }
    };
    const gear = element("div", "");
    gear.append(element("h3", "Equipment"), describeGear(data, loadout.equipment));
    const bar = element("div", "");
    bar.append(element("h3", "Cast order"));
    const skills = element("ol", "");
    for (const a of loadout.abilities)
      skills.append(element("li", data.abilityDetailMap[a.hrid].name + " · Lv " + a.level));
    bar.append(skills);
    for (const k of ["food", "drinks"]) {
      bar.append(
        element("h3", k),
        element("div", loadout[k][COMBAT_ACTION].map((x) => data.itemDetailMap[x.itemHrid].name).join(", ") || "None"),
      );
    }
    details.replaceChildren(gear, bar);
  }
  function renderGroup() {
    const group = groups[picker.selectedIndex];
    const { winners } = group;
    root.querySelector("tbody").replaceChildren();
    buttons.clear();
    notes.replaceChildren();
    saveAll.disabled = !!group.saved;
    status.textContent = group.saved || "";
    const entries = [];
    for (const [key, row] of Object.entries({ baseline, ...winners })) {
      const tr = element("tr", "");
      const first = element("th", "");
      if (key === "baseline") first.textContent = "Starting set";
      else {
        const button = element("button", "Best " + labels[key]);
        button.disabled = !row;
        button.onclick = () => show(key);
        buttons.set(key, button);
        first.append(button);
        if (row)
          tr.onclick = (event) => {
            if (event.target !== button) show(key);
          };
        if (row) entries.push({ name: [title, group.name, labels[key]].filter(Boolean).join(" · "), loadout: row.loadout });
      }
      tr.append(first, element("td", row ? weaponName(weaponOf(row.loadout)) : "—"));
      for (const column of ["xp", "profit", "encounters", "deaths"]) {
        const td = element("td", num(row?.[column], column === "deaths" ? 2 : column === "encounters" ? 1 : 0));
        if (column === key) td.className = "inv-best";
        tr.append(td);
      }
      root.querySelector("tbody").append(tr);
    }
    show(winners[selectedGoal] ? selectedGoal : "xp");
    if (!winners.profit)
      notes.append(element("p", "Profit unavailable. Check the market feed and consumable prices in Setup."));
    if (winners.profit && [baseline, ...Object.values(winners)].some((r) => r?.incomplete)) {
      notes.append(element("p", "Some drops have no price and contribute zero to the profit estimate."));
    }
    notes.append(
      element(
        "div",
        "Starting set uses the same tier and ownership filters. " +
          (baseline.market ? "Market prices from " + when(baseline.market) + "." : ""),
      ),
    );
    saveAll.onclick = () => {
      const stamp = Date.now();
      try {
        save(
          name,
          entries.map((e, i) => ({ ...structuredClone(e), site: true, id: "inventory-" + stamp + "-" + i })),
        );
        group.saved = "Saved " + entries.length + " sets in this browser.";
        status.textContent = group.saved;
        saveAll.disabled = true;
      } catch (error) {
        status.textContent = error.message;
      }
    };
  }
  picker.onchange = renderGroup;
  renderGroup();
}

export async function showInventory({
  client,
  players,
  zones,
  zone,
  tier,
  settings,
  development,
  seed,
  goSetup,
  apply,
  save,
}) {
  if (document.querySelector("dialog.inventory")) return;
  const source = await loadData();
  const data = development ? withTestServer(source) : source;
  const dialog = document.createElement("dialog");
  dialog.className = "inventory";
  dialog.setAttribute("aria-labelledby", "inv-title");
  dialog.innerHTML = `
    <div class="inv-row">
      <h2 id="inv-title">Inventory loadouts</h2>
      <button class="btn btn-ghost" id="inv-close">Close</button>
    </div>
    <p id="inv-about">Find the best builds for one zone. XP and net profit are for the selected player. Encounters count fights started by the party.</p>
    <fieldset>
      <label>Player<select class="input" id="inv-player"></select></label>
      <label>Zone<select class="input" id="inv-zone"></select></label>
      <label>Tier<select class="input" id="inv-tier"></select></label>
      <label>Search<select class="input" id="inv-depth"><option value="quick">Quick</option><option value="balanced" selected>Balanced</option><option value="thorough">Thorough</option></select></label>
    </fieldset>
    <details><summary></summary><div class="inv-filter"></div></details>
    <p id="inv-info"></p>
    <div class="inv-row">
      <button id="inv-run" class="btn btn-primary">Find all three loadouts</button>
      <button id="inv-stop" class="btn btn-secondary" hidden>Stop</button>
      <span role="status" id="inv-status"></span>
    </div>
    <progress hidden></progress>
    <section></section>`;
  const get = (selector) => dialog.querySelector(selector);
  const player = get("#inv-player"),
    zoneInput = get("#inv-zone"),
    tierInput = get("#inv-tier"),
    depth = get("#inv-depth");
  const start = get("#inv-run"),
    stop = get("#inv-stop"),
    status = get("#inv-status");
  const bar = get("progress"),
    results = get("section");
  let controller, pool;
  function close() {
    controller?.abort();
    dialog.close();
  }
  get("#inv-close").onclick = close;
  dialog.onclose = () => {
    controller?.abort();
    dialog.remove();
  };
  document.body.append(dialog);
  players.forEach((p, i) => {
    if (p.record.owned?.equipment?.length) player.add(new Option(p.record.name, i));
  });
  if (!player.length) {
    get("#inv-about").textContent =
      "On Setup, use Scan Market Books or import a character with owned equipment. Make sure that player is seated.";
    get("fieldset").remove();
    get("details").remove();
    start.textContent = "Go to Setup";
    start.onclick = () => {
      close();
      goSetup?.();
    };
    dialog.showModal();
    return;
  }
  const current = () => players[Number(player.value)];
  const eligible = zones.filter((z) => !z.maxPartySize || players.length <= z.maxPartySize);
  for (const z of eligible) zoneInput.add(new Option(z.name, z.hrid));
  if (eligible.some((z) => z.hrid === zone)) zoneInput.value = zone;
  const selectedZone = () => eligible[zoneInput.selectedIndex];
  function tiers(n) {
    const max = selectedZone()?.maxDifficulty ?? 0;
    tierInput.replaceChildren(...Array.from({ length: max + 1 }, (_, i) => new Option("T" + i, i)));
    tierInput.value = Math.min(max, Number(n) || 0);
  }
  tiers(tier);
  function refresh() {
    results.replaceChildren();
    get("#inv-info").hidden = false;
    status.textContent = "";
    start.disabled = true;
    get("details").hidden = true;
    try {
      if (!selectedZone()) throw new Error("No eligible zone. Check party size and zone data.");
      pool = inventoryPool(current(), data);
      const { gear, abilities, supplies, saved, hasBag } = pool;
      const weaponCount = gear.bySlot.main_hand.length + gear.bySlot.two_hand.length;
      const date = current().record.owned.capturedAt;
      get("summary").textContent =
        `${gear.kept} of ${gear.scanned} gear stacks · ${abilities.size} abilities · ${supplies.food.length + supplies.drinks.length} consumables · ${saved.length} saved sets`;
      get(".inv-filter").replaceChildren(
        element(
          "p",
          `Highest wearable item tier per weapon style, hand configuration and element, or per slot and skill. Drop-rate gear stays separate. Tied designs stay in. Refined beats base, then highest enhancement wins. ${gear.locked} locked by level.`,
        ),
        describeGear(data, Object.values(gear.bySlot).flat()),
      );
      get("details").hidden = false;
      const p = presets[depth.value];
      get("#inv-info").textContent = [
        date ? "Inventory captured " + when(date) + "." : "",
        !hasBag ? "No bag counts in this export. Only Setup food and drinks are available." : "",
        players.length > 1 ? "Other seated players stay fixed." : "",
        "Uses Setup buffs and prices. Assumes you restock consumables.",
        weaponCount > 1 ? `Searches all ${weaponCount} weapons separately. More weapons take longer.` : "",
        `Simulates ${p.hours} h per build and rechecks finalists on ${p.seeds} fresh seeds of ${p.confirmHours} h. Estimates can vary, especially for close results.`,
      ]
        .filter(Boolean)
        .join(" ");
      start.disabled = false;
    } catch (error) {
      status.textContent = error.message;
    }
  }
  zoneInput.onchange = () => {
    tiers(0);
    refresh();
  };
  player.onchange = depth.onchange = tierInput.onchange = refresh;
  stop.onclick = () => {
    controller?.abort();
    stop.disabled = true;
    status.textContent = "Stopping…";
  };
  start.onclick = async () => {
    const preset = presets[depth.value],
      zone = selectedZone(),
      tier = Number(tierInput.value);
    const name = current().record.name;
    results.replaceChildren();
    get("details").open = false;
    get("#inv-info").hidden = false;
    get("fieldset").disabled = start.disabled = true;
    stop.hidden = stop.disabled = bar.hidden = false;
    bar.value = 0;
    controller = new AbortController();
    const { signal } = controller;
    try {
      status.textContent = "Checking market prices…";
      await client.zoneMarket();
      signal.throwIfAborted();
      const candidates = [{ zone: zone.hrid, difficultyTier: tier }];
      const evaluate = simulator(client, { ...settings, players, candidates }, Number(player.value));
      const result = await optimize(pool, evaluate, {
        seed,
        preset,
        workers: client.zoneLanes || 1,
        signal,
        progress({ stage, total, label, done, count, runs }) {
          bar.value = (stage + done / Math.max(1, count)) / total;
          status.textContent = label + " · " + done + " / " + count + " · " + num(runs) + " sims";
        },
      });
      get("#inv-info").hidden = true;
      status.textContent = "Select a winner below to see its loadout.";
      displayResults(results, data, result, {
        name,
        zone,
        tier,
        preset,
        save,
        apply: (...args) => {
          apply(...args);
          close();
        },
      });
    } catch (error) {
      status.textContent = signal.aborted ? "Stopped." : error.message;
    } finally {
      get("fieldset").disabled = start.disabled = false;
      stop.hidden = bar.hidden = true;
      controller = null;
    }
  };
  refresh();
  dialog.showModal();
}
