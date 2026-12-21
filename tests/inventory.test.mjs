import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initSync, simulate } from "../kernel-zone/wasm/pkg/mwi_zone_wasm.js";
import { createZoneApi } from "../server/zoneApi.mjs";
import { COMBAT_ACTION as combat, parseTeam } from "../server/zoneImport.mjs";
import { importSnapshot, restoreInventory, includeWorn } from "../inventory/snapshot.mjs";
import { inventoryPool } from "../inventory/pool.mjs";
import { optimize, presets, simulator, rates } from "../inventory/search.mjs";

const file = (path) => readFileSync(new URL("../" + path, import.meta.url));
const data = JSON.parse(file("init_client_data.json"));
const gear = (key, enhancementLevel = 0, slot = "inventory") => ({
  itemHrid: "/items/" + key,
  enhancementLevel,
  count: 1,
  itemLocationHrid: "/item_locations/" + slot,
});
function character() {
  const skills = ["attack", "stamina", "melee", "defense", "ranged", "magic", "intelligence", "total_level"];
  return {
    type: "init_character_data",
    server: "standard",
    capturedAt: 1700000000000,
    character: { name: "Test", id: 12345 },
    characterSetting: { private: "private-value" },
    characterSkills: skills.map((k) => ({ skillHrid: "/skills/" + k, level: k === "total_level" ? 1500 : 120 })),
    characterItems: [
      gear("wooden_bow", 15, "two_hand"),
      gear("cursed_bow", 10),
      gear("cursed_bow_refined"),
      gear("vampiric_bow", 17),
      gear("arcane_crossbow", 5),
      gear("arcane_crossbow", 8),
      gear("arcane_shield", 3),
      gear("holy_spear"),
      gear("guzzling_pouch", 7, "pouch"),
      gear("royal_water_robe_top"),
      gear("royal_fire_robe_top"),
      gear("silk_robe_top", 15),
      gear("spaceberry_donut"),
      gear("mooberry_donut"),
      gear("spaceberry_cake"),
      gear("attack_coffee"),
      gear("ultra_attack_coffee"),
      gear("critical_coffee"),
      gear("coin"),
      gear("holy_enhancer"),
      { ...gear("sundering_crossbow"), count: 0 },
    ],
    characterAbilities: ["mystic_aura", "precision", "water_strike", "poke", "ice_spear", "speed_aura"].map(
      (key, i) => ({ abilityHrid: "/abilities/" + key, level: i + 5, slotNumber: i < 3 ? i + 1 : 0 }),
    ),
    actionTypeFoodSlotsMap: { [combat]: [{ itemHrid: "/items/spaceberry_donut" }, null] },
    actionTypeDrinkSlotsMap: { [combat]: [{ itemHrid: "/items/attack_coffee" }] },
    abilityCombatTriggersMap: { "/abilities/precision": null },
    consumableCombatTriggersMap: { "/items/attack_coffee": [] },
    mooPassBuffs: [{}],
    characterGuildBuffMap: { "/guild_buffs/force_combat": { level: 3 } },
    characterHouseRoomMap: { "/house_rooms/archery_range": { level: 3 } },
    characterLoadoutMap: {
      10: {
        actionTypeHrid: combat,
        name: "old",
        wearableMap: {
          "/item_locations/two_hand": "12345::/item_locations/inventory::/items/wooden_bow::0",
        },
        abilityMap: { 1: "/abilities/speed_aura", 2: "/abilities/poke" },
        foodItemHrids: ["/items/apple_gummy"],
      },
      11: { actionTypeHrid: "/action_types/alchemy" },
    },
  };
}
function player(s = character()) {
  return importSnapshot(s, data).players[0];
}

test("snapshot brings combat settings and positive owned stacks into Setup and round-trips its inventory", () => {
  const p = player(),
    { record, loadout } = p;
  assert.deepEqual(
    loadout.abilities.map((a) => a.level),
    [5, 6, 7],
  );
  assert.equal(loadout.abilityTriggers["/abilities/precision"], null);
  assert.deepEqual(loadout.abilityTriggers["/items/attack_coffee"], []);
  assert.deepEqual(loadout.food[combat], [{ itemHrid: "/items/spaceberry_donut" }]);
  assert.equal(record.rooms["/house_rooms/archery_range"], 3);
  assert.equal(record.mooPass, true);
  assert.equal(record.guildCombatBuffLevels.force, 3);
  assert.equal(record.loadouts.length, 1);
  assert.equal(record.loadouts[0].loadout.abilities[1].level, 8);
  assert.equal(record.owned.totalLevel, 1500);
  assert.equal(record.owned.consumables.length, 6);
  assert.equal(record.owned.abilities.length, 6);
  assert.doesNotMatch(JSON.stringify(p), /private-value|12345::|holy_enhancer|sundering_crossbow/);
  const roundTrip = restoreInventory(parseTeam([p], { initData: data }), [p]);
  assert.deepEqual(roundTrip.players[0].record.owned, record.owned);
  assert.throws(() => importSnapshot({ ...character(), server: "test" }, data), /standard/);
  assert.throws(() => importSnapshot({ ...character(), characterItems: null }, data), /full character/);
});

test("highest tier first, refined over +10 base in either order, best plus per copy, bow and crossbow separate", () => {
  for (const reverse of [false, true]) {
    const s = character();
    if (reverse) s.characterItems.reverse();
    const pool = inventoryPool(player(s), data);
    const bySlot = pool.gear.bySlot;
    assert.deepEqual(bySlot.two_hand, [
      { itemHrid: "/items/cursed_bow_refined", enhancementLevel: 0, itemLocationHrid: "/item_locations/two_hand" },
    ]);
    assert.equal(bySlot.main_hand.length, 2);
    assert.equal(bySlot.main_hand.find((x) => x.itemHrid.endsWith("crossbow")).enhancementLevel, 8);
    assert.deepEqual(bySlot.body.map((x) => x.itemHrid).sort(), [
      "/items/royal_fire_robe_top",
      "/items/royal_water_robe_top",
    ]);
    for (const b of [pool.baseline, ...pool.saved]) assert.equal(b.gear.two_hand.itemHrid, "/items/cursed_bow_refined");
  }
});

test("a locked refinement falls back to an equippable copy before pruning", () => {
  const s = character();
  const ranged = s.characterSkills.find((x) => x.skillHrid.endsWith("ranged"));
  ranged.level = 100;
  assert.equal(inventoryPool(player(s), data).gear.bySlot.two_hand[0].itemHrid, "/items/cursed_bow");
  ranged.level = 20;
  assert.equal(inventoryPool(player(s), data).gear.bySlot.two_hand[0].itemHrid, "/items/wooden_bow");
});

test("actual simulations use shortlisted gear and valid hands, slots, learned levels and supplies", async () => {
  const s = character();
  s.characterSkills.find((x) => x.skillHrid.endsWith("intelligence")).level = 25;
  s.characterSkills.find((x) => x.skillHrid.endsWith("total_level")).level = 600;
  const pool = inventoryPool(player(s), data);
  const checked = new Set();
  await optimize(
    pool,
    async (loadout) => {
      const { equipment, abilities, food, drinks } = loadout;
      const slots = new Set(equipment.map((x) => x.itemLocationHrid.split("/").pop()));
      assert.equal(slots.size, equipment.length);
      if (slots.has("two_hand")) assert.ok(!slots.has("off_hand") && !slots.has("main_hand"));
      assert.doesNotMatch(JSON.stringify(loadout), /wooden_bow|vampiric_bow|silk_robe_top|apple_gummy|guzzling_pouch/);
      const special = abilities.filter((a) => data.abilityDetailMap[a.hrid].isSpecialAbility);
      assert.ok(special.length <= 1 && abilities.length - special.length <= 2);
      assert.equal(new Set(abilities.map((a) => a.hrid)).size, abilities.length);
      if (special.length) assert.equal(abilities[0], special[0]);
      for (const a of abilities) assert.equal(a.level, pool.abilities.get(a.hrid).level);
      assert.ok(food[combat].length <= 1 && drinks[combat].length <= 1);
      equipment.forEach((x) => checked.add(x.itemHrid));
      return { xp: 1, profit: -1, encounters: 1, deaths: 0 };
    },
    { preset: presets.quick },
  );
  assert.ok(checked.has("/items/arcane_shield"));
  assert.ok(checked.has("/items/cursed_bow_refined"));
});

test("no duplicate food families or coffee lines with a full pouch", () => {
  const pool = inventoryPool(player(), data);
  for (const step of pool.steps) {
    for (const b of step.choices(pool.baseline)) {
      assert.ok(b.drinks.filter((h) => h.endsWith("attack_coffee")).length <= 1);
      assert.ok(b.food.filter((h) => h.endsWith("donut")).length <= 1);
    }
  }
});

test("shared screen, fresh confirmation, independent goals, negative profit and reproducibility", async () => {
  const pool = { starts: () => [0, 1, 2, 3, 3], steps: [], materialize: (n) => ({ n }) };
  const calls = [];
  const result = await optimize(
    pool,
    async ({ n }, hours, seed) => {
      calls.push([n, hours, seed]);
      return {
        xp: seed === 42 ? 1000 - n : Number(n === 1),
        profit: n === 2 ? -3 : -4,
        encounters: Number(n === 3),
        deaths: 0,
      };
    },
    { workers: 3, seed: 42, preset: presets.quick },
  );
  assert.equal(result.builds, 4);
  assert.equal(result.byWeapon.length, 1);
  assert.equal(result.byWeapon[0].weaponHrid, null);
  assert.deepEqual(result.byWeapon[0].winners, result.winners);
  assert.deepEqual(
    Object.values(result.winners).map((r) => r.loadout.n),
    [1, 2, 3],
  );
  assert.equal(result.winners.profit.profit, -3);
  for (const n of [0, 1, 2, 3])
    assert.deepEqual(
      calls.filter((c) => c[0] === n).map((c) => c.slice(1)),
      [
        [2, 42],
        [24, 43],
        [24, 44],
      ],
    );
});

test("a weapon's profit candidate survives into the reverse pass even when its XP leader is different", async () => {
  const pool = {
    starts: () => [
      { equipment: [gear("griffin_bulwark", 7, "two_hand")] },
      { equipment: [gear("rippling_trident", 7, "main_hand")] },
    ],
    steps: [
      { name: "Armor", choices: (b) => [{ ...b, plate: true }] },
      { name: "Drinks", choices: (b) => [{ ...b, coffee: true }] },
    ],
    materialize: (b) => b,
  };
  const result = await optimize(
    pool,
    async ({ equipment, plate, coffee }) => {
      if (equipment[0].itemHrid === "/items/griffin_bulwark") return { xp: 100, profit: 100, encounters: 10, deaths: 0 };
      // Plate alone loses every goal. Coffee only survives on the trident's profit score.
      const profit = coffee ? (plate ? 120 : 50) : plate ? 10 : 20;
      return { xp: coffee || plate ? 30 : 60, profit, encounters: 5, deaths: 0 };
    },
    { preset: { ...presets.quick, passes: 2 } },
  );
  assert.equal(result.winners.profit.profit, 120);
  assert.equal(result.winners.xp.xp, 100);
});

test("each weapon keeps its own candidates through swaps and fresh-seed confirmation", async () => {
  const s = character();
  s.characterItems = [
    gear("griffin_bulwark", 7, "two_hand"),
    gear("blooming_trident", 7),
    gear("blazing_trident", 7),
    gear("rippling_trident", 7),
    gear("bishops_codex", 7),
    gear("anchorbound_plate_legs", 7),
    gear("royal_nature_robe_bottoms", 7),
    gear("royal_nature_robe_top", 7),
    gear("anchorbound_plate_body", 7),
  ];
  s.characterLoadoutMap = {};
  s.characterAbilities.push({ abilityHrid: "/abilities/invincible", level: 45, slotNumber: 0 });
  const pool = inventoryPool(player(s), data);
  const seen = new Set();
  const weapon = (l) => l.equipment.find((x) => /\/(main_hand|two_hand)$/.test(x.itemLocationHrid)).itemHrid;
  const result = await optimize(
    pool,
    async (l, hours, seed) => {
      const has = (item) => l.equipment.some((x) => x.itemHrid === "/items/" + item);
      const key = JSON.stringify([l, hours, seed]);
      assert.ok(!seen.has(key), "a loadout shared across goals should only run once per seed");
      seen.add(key);
      // The Bulwark dominates the starts. Blooming needs both swaps before it can win.
      const hybrid = has("royal_nature_robe_top") && has("anchorbound_plate_legs");
      const codex = has("bishops_codex");
      const invincible = l.abilities.some((x) => x.hrid === "/abilities/invincible");
      const bulwark = has("griffin_bulwark");
      const xp = bulwark ? 100 : (hybrid ? 10 : 0) + (codex ? 1 : 0);
      return {
        xp: has("blooming_trident") && hybrid && codex && invincible ? 120 : xp,
        profit: has("blazing_trident") ? null : -1,
        // Rippling is outside the global shortlist until the fresh seeds.
        encounters: has("rippling_trident") && seed !== 1 ? 30 : bulwark ? 20 : 10,
        deaths: 0,
      };
    },
    { preset: { ...presets.quick, finalists: 1 }, workers: 3 },
  );
  assert.equal(weapon(result.baseline.loadout), "/items/griffin_bulwark");
  assert.equal(weapon(result.winners.xp.loadout), "/items/blooming_trident");
  assert.equal(weapon(result.winners.encounters.loadout), "/items/rippling_trident");
  assert.equal(result.runs, seen.size);
  assert.equal(result.runs, result.builds + result.finalists * presets.quick.seeds);
  assert.equal(result.byWeapon.length, 4);
  for (const { weaponHrid, winners } of result.byWeapon) {
    assert.equal(weapon(winners.xp.loadout), weaponHrid);
    assert.equal(weapon(winners.encounters.loadout), weaponHrid);
    if (weaponHrid === "/items/blazing_trident") assert.equal(winners.profit, null);
    else assert.equal(weapon(winners.profit.loadout), weaponHrid);
  }
});

test("stop ends a search and missing prices never count as free supplies", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(
    optimize(
      inventoryPool(player(), data),
      async () => {
        calls++;
        controller.abort();
      },
      { signal: controller.signal },
    ),
    { name: "AbortError" },
  );
  assert.equal(calls, 1);
  const c = {
    ok: true,
    encountersPerHour: 23,
    players: [{ experiencePerHour: { total: 100 }, profitPerHour: 200, loot: { expenses: { unpriced: 1 } } }],
  };
  assert.equal(rates({ marketTimestamp: 3, candidates: [c] }, 0).profit, null);
  c.players[0].loot.expenses.unpriced = 0;
  assert.equal(rates({ candidates: [c] }, 0).profit, null);
  assert.equal(rates({ marketTimestamp: 3, candidates: [c] }, 0).profit, 200);
});

test("the shipped WASM engine scores the chosen player, with the rest of the party fixed", async () => {
  initSync({ module: file("kernel-zone/wasm/pkg/mwi_zone_wasm_bg.wasm") });
  const api = createZoneApi({
    initData: data,
    getPool: async () => ({
      size: 1,
      run: async (job) => JSON.parse(simulate(JSON.stringify(job))),
    }),
  });
  const p = player(),
    other = structuredClone(p);
  other.record.name = "Other";
  const pool = inventoryPool(p, data);
  const body = { players: [other, p], candidates: [{ zone: "/actions/combat/twilight_zone", difficultyTier: 0 }] };
  const before = JSON.stringify(body);
  const run = simulator({ zoneRun: api.run }, body, 1);
  const loadout = pool.materialize([...pool.starts()].at(-1));
  const actual = await run(loadout, 1, 123);
  const direct = await api.run({ ...body, players: [other, { ...p, loadout }], hours: 1, seed: 123 });
  assert.equal(actual.xp, direct.candidates[0].players[1].experiencePerHour.total);
  assert.equal(actual.encounters, direct.candidates[0].encountersPerHour);
  assert.ok(actual.xp > 0 && actual.encounters > 0);
  assert.equal(JSON.stringify(body), before);
  await assert.rejects(
    simulator({ zoneRun: api.run }, { ...body, candidates: [{ zone: "/actions/combat/fly", difficultyTier: 99 }] }, 0)(
      loadout,
      1,
      1,
    ),
    /tier/,
  );
});

test("helper spares include the original equipped items and abilities without trusting later edits", () => {
  const result = parseTeam(
    {
      player: { equipment: [gear("cursed_bow", 7), gear("guzzling_pouch", 10)], staminaLevel: 100, rangedLevel: 100 },
      skilling: { enhancingLevel: 100 },
      owned: { equipment: [gear("wooden_bow", 10)], abilities: [{ abilityHrid: "/abilities/precision", level: 23 }] },
      abilities: [{ abilityHrid: "/abilities/quick_shot", level: 50 }],
      food: ["/items/spaceberry_cake"],
    },
    { initData: data },
  );
  const [p] = includeWorn(result).players;
  p.loadout.equipment = [gear("cursed_bow", 20)];
  p.loadout.abilities = [{ hrid: "/abilities/insanity", level: 200 }];
  const pool = inventoryPool(p, data);
  assert.deepEqual(
    pool.gear.bySlot.two_hand.map((x) => x.enhancementLevel),
    [7],
  );
  assert.equal(pool.gear.bySlot.pouch.length, 1);
  assert.equal(pool.abilities.get("/abilities/quick_shot").level, 50);
  assert.ok(!pool.abilities.has("/abilities/insanity"));
  assert.deepEqual(pool.supplies.food, ["/items/spaceberry_cake"]);
});
