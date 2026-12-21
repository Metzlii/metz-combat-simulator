import { COMBAT_ACTION, GUILD_COMBAT_BUFFS, SKILLS, parseTeam } from "../server/zoneImport.mjs";

export async function readLocalCharacter() {
  const url = "http://localhost:3001/api/character-data?server=standard";
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw new Error(`Market Books returned HTTP ${response.status}. Sync your standard character first.`);
  const data = await response.json();
  if (data.type !== "init_character_data" || data.server !== "standard") {
    throw new Error("No standard character snapshot found in Market Books.");
  }
  return data;
}

let gameData;
export function loadData() {
  return (gameData ??= fetch(new URL("../init_client_data.json?v=25d8eca1c2b9", import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error("Could not read the simulator's game data.");
      return response.json();
    })
    .catch((error) => {
      gameData = null;
      throw error;
    }));
}

// Map only combat fields into the same format as the site's helper. No raw snapshot,
// character IDs, inventory hashes, market listings or login data go into Setup.
export function importSnapshot(s, data) {
  if (
    s.type !== "init_character_data" ||
    !Array.isArray(s.characterItems) ||
    !Array.isArray(s.characterSkills) ||
    !Array.isArray(s.characterAbilities)
  ) {
    throw new Error("Expected a full character snapshot with items, skills and abilities.");
  }
  if (s.server && s.server !== "standard") throw new Error("Use a standard server inventory.");
  const skills = Object.fromEntries(s.characterSkills.map((a) => [a.skillHrid.split("/").pop(), a]));
  if (SKILLS.some((k) => !(skills[k]?.level > 0))) throw new Error("Incomplete combat skill levels.");
  const items = s.characterItems.filter((x) => x?.count > 0);
  const gear = items
    .filter((x) => data.itemDetailMap[x.itemHrid]?.equipmentDetail)
    .map((x) => ({
      itemHrid: x.itemHrid,
      enhancementLevel: x.enhancementLevel || 0,
      count: x.count,
      equipped:
        x.itemLocationHrid ===
        data.itemDetailMap[x.itemHrid].equipmentDetail.type.replace("equipment_types", "item_locations"),
    }));
  const combatItems = items.filter(
    (x) => data.itemDetailMap[x.itemHrid]?.consumableDetail?.usableInActionTypeMap?.[COMBAT_ACTION],
  );
  const abilities = s.characterAbilities
    .filter((a) => a?.level > 0)
    .map((a) => ({
      abilityHrid: a.abilityHrid,
      level: a.level,
      equipped: a.slotNumber > 0,
      slot: a.slotNumber,
    }));
  const learned = new Map(abilities.map((a) => [a.abilityHrid, a]));
  const triggers = (source) => ({ ...source.abilityCombatTriggersMap, ...source.consumableCombatTriggersMap });
  const supplies = (slots) =>
    (slots?.[COMBAT_ACTION] || [])
      .filter((x) => x?.itemHrid)
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((x) => x.itemHrid);
  const saved = Object.values(s.characterLoadoutMap || {}).filter((l) => l?.actionTypeHrid === COMBAT_ACTION);
  const loadouts = saved.map((l) => ({
    name: l.name,
    equipment: Object.entries(l.wearableMap || {})
      .filter(([slot, hash]) => !slot.endsWith("_tool") && typeof hash === "string" && hash)
      .map(([, hash]) => {
        const [, , hrid, level] = hash.split("::");
        // Non-exact presets often store +0 even after the player enhances the item.
        return gear
          .filter((x) => x.itemHrid === hrid && (!l.useExactEnhancement || x.enhancementLevel === Number(level)))
          .sort((a, b) => b.enhancementLevel - a.enhancementLevel)[0];
      })
      .filter(Boolean),
    abilities: Object.values(l.abilityMap || {})
      .map((h) => learned.get(h))
      .filter(Boolean),
    food: l.foodItemHrids || [],
    drinks: l.drinkItemHrids || [],
    triggerMap: triggers(l),
  }));
  const captured = new Date(s.capturedAt ?? s.currentTimestamp);
  const equippedTool = (skill) => items.find((x) => x.itemLocationHrid === `/item_locations/${skill}_tool`);
  const profile = {
    name: s.character?.name || "Player",
    player: {
      levels: Object.fromEntries(SKILLS.map((k) => [k, skills[k].level])),
      equipment: gear.filter(
        (x) => x.equipped && !data.itemDetailMap[x.itemHrid].equipmentDetail.type.endsWith("_tool"),
      ),
    },
    skillExperience: Object.fromEntries(SKILLS.map((k) => [k, skills[k].experience])),
    skilling: {
      enhancingLevel: skills.enhancing?.level,
      alchemyLevel: skills.alchemy?.level,
      enhancingTool: equippedTool("enhancing"),
      alchemyTool: equippedTool("alchemy"),
    },
    houseRooms: s.characterHouseRoomMap,
    achievements: Object.fromEntries((s.characterAchievements || []).map((a) => [a.achievementHrid, a.isCompleted])),
    guildCombatBuffLevels: Object.fromEntries(
      Object.entries(GUILD_COMBAT_BUFFS).map(([k, h]) => [k, s.characterGuildBuffMap?.[h]?.level || 0]),
    ),
    hasMooPass: !!s.mooPassBuffs?.length,
    abilities: abilities.filter((a) => a.equipped).sort((a, b) => a.slot - b.slot),
    food: supplies(s.actionTypeFoodSlotsMap),
    drinks: supplies(s.actionTypeDrinkSlotsMap),
    triggerMap: triggers(s),
    owned: { equipment: gear, abilities, capturedAt: Number.isFinite(+captured) ? captured.toISOString() : undefined },
    loadouts,
  };
  const result = parseTeam(profile, { initData: data });
  if (!result.players.length) throw new Error(result.errors[0] || "Could not read the character.");
  const record = result.players[0].record;
  record.owned ??= { equipment: [], abilities: [] };
  record.owned.totalLevel = skills.total_level?.level;
  record.owned.consumables = combatItems.map(({ itemHrid, count }) => ({ itemHrid, count }));
  result.format = "inventory";
  return result;
}

// The upstream kernel import strips unknown fields. Retain the two extra inventory
// fields when re-opening a Setup saved by this build.
export function restoreInventory(result, sources) {
  for (const { record } of result.players) {
    const source = sources.find((p) => p?.record?.name === record.name)?.record.owned;
    if (!source || !record.owned) continue;
    if (Number.isSafeInteger(source.totalLevel)) record.owned.totalLevel = source.totalLevel;
    if (Array.isArray(source.consumables))
      record.owned.consumables = source.consumables
        .filter((x) => typeof x?.itemHrid === "string" && Number.isSafeInteger(x.count) && x.count > 0)
        .map(({ itemHrid, count }) => ({ itemHrid, count }));
  }
  return result;
}

// The Combat Sim Helper lists only spares in owned. Capture the originally
// worn stacks and slotted skills once, before Setup edits or preset changes.
// Never infer ownership from an edited or re-opened kernel loadout.
export function includeWorn(result) {
  for (const { record, loadout } of result.players) {
    const owned = record.owned;
    if (!owned) continue;
    for (const row of loadout.equipment) {
      if (
        !owned.equipment.some(
          (x) => x.equipped && x.itemHrid === row.itemHrid && x.enhancementLevel === row.enhancementLevel,
        )
      ) {
        owned.equipment.push({ ...row, count: 1, equipped: true });
      }
    }
    for (const { hrid, level } of loadout.abilities) {
      if (!owned.abilities.some((x) => x.abilityHrid === hrid)) {
        owned.abilities.push({ abilityHrid: hrid, level, equipped: true });
      }
    }
  }
  return result;
}
