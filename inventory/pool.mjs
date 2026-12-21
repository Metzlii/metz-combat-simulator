import { catalogSlots, catalogConsumables, catalogAbilities } from "../server/zoneCatalog.mjs";
import { COMBAT_ACTION } from "../server/zoneImport.mjs";

const short = (h) => h?.split("/").pop();
const baseItem = (h) => h.replace(/_refined$/, "");
const slotOf = (item) => short(item.equipmentDetail.type);
const skillOf = (item) => short(item.equipmentDetail.levelRequirements?.[0]?.skillHrid);
const stats = (item) => item.equipmentDetail.combatStats || {};

// A weapon line is defined by its hand use, style and element. Armor, charms and
// off-hands progress within a skill. Keep different builds at the same top tier
// (e.g. Royal Fire and Royal Water robes) and distinct drop-finding gear.
export function gearFamily(item) {
  const slot = slotOf(item),
    s = stats(item);
  if (s.combatStyleHrids?.length) return [slot, ...s.combatStyleHrids, s.damageType].join(":");
  if (s.combatDropRate) return slot + ":loot";
  return slot + ":" + (skillOf(item) || "");
}

function gearPool(player, data) {
  const { owned, levels } = player.record;
  const groups = new Map();
  const slots = catalogSlots(data).map((s) => short(s.hrid));
  const bySlot = Object.fromEntries(slots.map((s) => [s, []]));
  let scanned = 0,
    locked = 0;
  for (const row of owned.equipment || []) {
    const item = data.itemDetailMap[row.itemHrid];
    if (
      !item?.equipmentDetail ||
      !slots.includes(slotOf(item)) ||
      row.count <= 0 ||
      !Object.values(stats(item)).some(Boolean)
    )
      continue;
    scanned++;
    const wearable = item.equipmentDetail.levelRequirements.every(({ skillHrid, level }) => {
      // Helper exports can omit total level. Trust an equipped pouch in that case.
      if (skillHrid === "/skills/total_level") {
        return owned.totalLevel != null
          ? owned.totalLevel >= level
          : row.equipped || Object.values(levels).reduce((a, b) => a + b, 0) >= level;
      }
      return levels[short(skillHrid)] >= level;
    });
    if (!wearable) {
      locked++;
      continue;
    }
    const family = gearFamily(item);
    if (!groups.has(family)) groups.set(family, new Map());
    const group = groups.get(family);
    const base = baseItem(row.itemHrid);
    const old = group.get(base);
    // Resolve refinement before enhancements, even for +0 refined vs +10 base.
    if (!old || (old.itemHrid === row.itemHrid ? row.enhancementLevel > old.enhancementLevel : old.itemHrid === base)) {
      group.set(base, {
        itemHrid: row.itemHrid,
        enhancementLevel: row.enhancementLevel || 0,
        itemLocationHrid: "/item_locations/" + slotOf(item),
      });
    }
  }
  const itemLevel = (row) => data.itemDetailMap[row.itemHrid].itemLevel;
  const replacements = new Map();
  for (const [family, group] of groups) {
    const best = Math.max(...Array.from(group.values(), itemLevel));
    const keep = [...group.values()].filter((x) => itemLevel(x) === best);
    bySlot[family.split(":")[0]].push(...keep);
    replacements.set(family, keep);
  }
  // Imported sets are suggestions. Even an edited, outdated or unequippable
  // selection must resolve to an actual shortlisted stack before any simulation.
  function resolve(row) {
    const item = data.itemDetailMap[row.itemHrid];
    if (!item?.equipmentDetail) return;
    const options = replacements.get(gearFamily(item));
    return options?.find((x) => baseItem(x.itemHrid) === baseItem(row.itemHrid)) || options?.[0];
  }
  return { bySlot, resolve, scanned, locked, kept: Object.values(bySlot).flat().length };
}

export function inventoryPool(player, data) {
  const { owned, levels } = player.record;
  if (!owned?.equipment?.length) throw new Error("Import a character with owned equipment first.");
  const gear = gearPool(player, data);
  if (!gear.kept) throw new Error("No wearable combat gear found.");
  const details = data.abilityDetailMap;
  const learnable = new Set(catalogAbilities(data).map((a) => a.abilityHrid));
  const abilities = new Map();
  for (const { abilityHrid, level } of owned.abilities || []) {
    if (learnable.has(abilityHrid) && level > 0) abilities.set(abilityHrid, { hrid: abilityHrid, level });
  }
  const limit = data.abilitySlotsLevelRequirementList.slice(2).filter((n) => levels.intelligence >= n).length;
  const specials = [...abilities.keys()].filter((h) => details[h].isSpecialAbility);
  const normals = [...abilities.keys()].filter((h) => !details[h].isSpecialAbility);
  const supplies = catalogConsumables(data);
  const hasBag = Array.isArray(owned.consumables);
  const held = new Set(
    hasBag
      ? owned.consumables.filter((x) => x.count > 0).map((x) => x.itemHrid)
      : ["food", "drinks"].flatMap((k) => player.loadout[k]?.[COMBAT_ACTION] || []).map((x) => x.itemHrid),
  );
  const family = new Map();
  for (const k of ["food", "drinks"]) {
    supplies[k] = supplies[k]
      .filter((x) => held.has(x.itemHrid))
      .map((x) => {
        family.set(x.itemHrid, x.family);
        return x.itemHrid;
      });
  }
  const item = (row) => data.itemDetailMap[row.itemHrid];
  function capacity(build, kind) {
    const pouch = build.gear.pouch;
    return 1 + (pouch ? stats(item(pouch))[kind === "food" ? "foodSlots" : "drinkSlots"] || 0 : 0);
  }
  const order = (list) =>
    [...list].sort((a, b) => Number(details[a].cooldownDuration === 0) - Number(details[b].cooldownDuration === 0));
  function seed(loadout) {
    const equipped = {};
    for (const x of loadout.equipment || []) {
      const row = gear.resolve(x);
      if (row) equipped[slotOf(item(row))] = row;
    }
    if (equipped.two_hand) {
      delete equipped.main_hand;
      delete equipped.off_hand;
    }
    const chosen = [...new Set(loadout.abilities.map((a) => a.hrid))];
    const build = {
      gear: equipped,
      special: chosen.find((h) => specials.includes(h)),
      normal: order(chosen.filter((h) => normals.includes(h)).slice(0, limit)),
      triggers: loadout.abilityTriggers || {},
    };
    for (const k of ["food", "drinks"]) {
      const use = hasBag ? loadout : player.loadout;
      const seen = new Set();
      build[k] = (use[k]?.[COMBAT_ACTION] || [])
        .map((x) => x.itemHrid)
        .filter((h) => supplies[k].includes(h) && !seen.has(family.get(h)) && seen.add(family.get(h)))
        .slice(0, capacity(build, k));
    }
    return build;
  }
  const baseline = seed(player.loadout);
  const saved = (player.record.loadouts || []).map((x) => seed(x.loadout));
  const weapons = [...gear.bySlot.main_hand, ...gear.bySlot.two_hand];
  const hands = weapons.length ? weapons : [null];

  // Give each weapon a coherent starting set even when all presets use a
  // different style. These preferences only seed the search, never score a run.
  function starter(weapon) {
    const w = weapon ? stats(item(weapon)) : {};
    const style = short(w.combatStyleHrids?.[0]) || "smash";
    const skill = ["magic", "ranged"].includes(style) ? style : "melee";
    const element = short(w.damageType);
    const build = { ...baseline, gear: {} };
    for (const [slot, rows] of Object.entries(gear.bySlot)) {
      if (!rows.length || slot.endsWith("_hand")) continue;
      const score = (row) => {
        const d = item(row),
          s = stats(d);
        const match = skillOf(d) === skill || (skill === "melee" && skillOf(d) === "defense");
        return (
          50 * Number(match) +
          20 * Number(!!s[element + "Amplify"]) +
          10 * Number(!!s[style + "Damage"]) +
          row.enhancementLevel
        );
      };
      build.gear[slot] = rows.reduce((a, b) => (score(a) >= score(b) ? a : b));
    }
    if (weapon) build.gear[slotOf(item(weapon))] = weapon;
    const attacks = normals.filter((h) =>
      details[h].abilityEffects?.some(
        (e) => e.effectType === "/ability_effect_types/damage" && short(e.combatStyleHrid) === style,
      ),
    );
    const rank = (h) =>
      abilities.get(h).level + (details[h].abilityEffects.some((e) => short(e.damageType) === element) ? 1000 : 0);
    attacks.sort((a, b) => rank(b) - rank(a));
    const filler = attacks.find((h) => !details[h].cooldownDuration);
    const picks = attacks.filter((h) => details[h].cooldownDuration);
    if (filler) picks.unshift(filler);
    build.normal = order([...new Set([...picks, ...baseline.normal, ...normals])].slice(0, limit));
    build.special ||= specials[0];
    for (const k of ["food", "drinks"]) {
      const first = k === "drinks" ? supplies[k].filter((h) => h.endsWith("_" + skill + "_coffee")) : [];
      build[k] = [];
      for (const h of [...first, ...baseline[k], ...supplies[k]]) {
        if (build[k].length >= capacity(build, k)) break;
        if (!build[k].some((a) => family.get(a) === family.get(h))) build[k].push(h);
      }
    }
    return build;
  }

  function* handChoices(build, weapon) {
    const { main_hand, two_hand, off_hand, ...other } = build.gear;
    if (weapon && slotOf(item(weapon)) === "two_hand") {
      yield { ...build, gear: { ...other, two_hand: weapon } };
    } else {
      if (weapon) other.main_hand = weapon;
      yield { ...build, gear: other };
      for (const off_hand of gear.bySlot.off_hand) yield { ...build, gear: { ...other, off_hand } };
    }
  }
  function* starts() {
    yield baseline;
    yield* saved;
    for (const w of hands) yield* handChoices(starter(w), w);
  }

  // Search one independent slot at a time. A complete pair of hands is one
  // decision. Pouch changes also adjust both consumable capacities.
  const steps = [
    {
      name: "Weapons",
      choices: function* (b) {
        for (const w of hands) yield* handChoices(b, w);
      },
    },
  ];
  for (const [slot, rows] of Object.entries(gear.bySlot)) {
    if (!rows.length || slot.endsWith("_hand")) continue;
    steps.push({
      name: slot,
      choices: function* (b) {
        for (const row of rows) {
          const alt = { ...b, gear: { ...b.gear, [slot]: row } };
          if (slot === "pouch") {
            for (const k of ["food", "drinks"]) alt[k] = b[k].slice(0, capacity(alt, k));
          }
          yield alt;
        }
      },
    });
  }
  if (specials.length)
    steps.push({
      name: "Special",
      choices: function* (b) {
        for (const special of [undefined, ...specials]) yield { ...b, special };
      },
    });
  for (let i = 0; i < limit && normals.length; i++) {
    steps.push({
      name: "Ability " + (i + 1),
      choices: function* (b) {
        if (i > b.normal.length) return;
        for (const h of [null, ...normals]) {
          const list = [...b.normal];
          const j = list.indexOf(h);
          if (j >= 0 && i < list.length) [list[i], list[j]] = [list[j], list[i]];
          else if (j >= 0) continue;
          else if (h) list[i] = h;
          else list.splice(i, 1);
          yield { ...b, normal: order(list) };
        }
      },
    });
  }
  for (const k of ["food", "drinks"]) {
    for (let i = 0; i < 3 && supplies[k].length; i++) {
      steps.push({
        name: k + " " + (i + 1),
        choices: function* (b) {
          if (i >= capacity(b, k) || i > b[k].length) return;
          for (const h of [null, ...supplies[k]]) {
            const list = [...b[k]];
            if (!h) list.splice(i, 1);
            else {
              if (list.some((a, j) => j !== i && family.get(a) === family.get(h))) continue;
              list[i] = h;
            }
            yield { ...b, [k]: list };
          }
        },
      });
    }
  }
  function materialize(b) {
    const cast = b.special ? [b.special, ...b.normal] : b.normal;
    const active = [...cast, ...b.food, ...b.drinks];
    const entries = (list) => ({ [COMBAT_ACTION]: list.map((itemHrid) => ({ itemHrid })) });
    return {
      equipment: Object.keys(gear.bySlot)
        .map((slot) => b.gear[slot])
        .filter(Boolean),
      abilities: cast.map((h) => abilities.get(h)),
      abilityTriggers: Object.fromEntries(
        active.filter((h) => Object.hasOwn(b.triggers, h)).map((h) => [h, b.triggers[h]]),
      ),
      food: entries(b.food),
      drinks: entries(b.drinks),
      ...(player.loadout.belt ? { belt: player.loadout.belt, talismans: player.loadout.talismans } : {}),
    };
  }
  return { gear, abilities, supplies, hasBag, baseline, saved, starts, steps, materialize };
}
