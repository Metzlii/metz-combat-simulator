// SETS-1 (operator, 2026-12-25/26, from a player's ask for "dummy profiles"): premade endgame sets, one piece per slot.
// Read by Setup (Add premade player: a whole character wearing the set) and by the Loadout builder (a set added to a
// member's list, like gear typed in by hand). Every pick here is the operator's: Maelstrom for melee, Knight's Aegis
// in the off hand, two tanks in Anchorbound (Bulwark, and Regal Sword with the Aegis), Philosopher's jewellery three
// enhancements behind the set, Guzzling Pouch +10, a +5 Grandmaster charm for the main skill (Defense for the
// Bulwark, Melee for the sword tank), Orion's Belt +1 with three 4-line G1 talismans, an aura and four abilities
// (a mage always carries its element's no-cooldown spell), levels 160 main / 145 Attack / 135 the rest, and a total
// level of 1,500 so the belt can be worn. A premade player eats Spaceberry Cake, Star Fruit Gummy and Star Fruit
// Yogurt, drinks the Ultra coffee of its main skill, Swiftness (Channeling for a mage) and Ultra Attack, and has every
// combat house room at 6 (operator, 2026-12-26).
const melee = ["corsair_helmet", "maelstrom_plate_body", "maelstrom_plate_legs", "dodocamel_gauntlets", "pathbreaker_boots", "sinister_cape"];
const tank = ["corsair_helmet", "anchorbound_plate_body", "anchorbound_plate_legs", "dodocamel_gauntlets", "pathbreaker_boots", "sinister_cape"];
const ranged = ["acrobatic_hood", "kraken_tunic", "kraken_chaps", "marksman_bracers", "pathfinder_boots", "chimerical_quiver"];
const mage = el => ["bishops_codex", "magicians_hat", `royal_${el}_robe_top`, `royal_${el}_robe_bottoms`, "gemini_gloves", "pathseeker_boots", "enchanted_cloak"];

export const GEAR_SETS = [
  { key: "stab", label: "Stab", pieces: ["furious_spear", "knights_aegis", ...melee], charm: "melee", lines: "melee", main: "melee", special: "speed_aura", abilities: ["puncture", "penetrating_strike", "berserk", "frenzy"] },
  { key: "slash1", label: "Slash, 1h sword", pieces: ["regal_sword", "knights_aegis", ...melee], charm: "melee", lines: "melee", main: "melee", special: "fierce_aura", abilities: ["maim", "crippling_slash", "berserk", "frenzy"] },
  { key: "slash2", label: "Slash, 2h sword", pieces: ["taurus_slasher", ...melee], charm: "melee", lines: "melee", main: "melee", special: "fierce_aura", abilities: ["maim", "crippling_slash", "berserk", "frenzy"] },
  { key: "smash", label: "Smash", pieces: ["chaotic_flail", "knights_aegis", ...melee], charm: "melee", lines: "melee", main: "melee", special: "fierce_aura", abilities: ["fracturing_impact", "berserk", "frenzy", "precision"] },
  { key: "crossbow", label: "Crossbow", pieces: ["sundering_crossbow", "orions_shield", ...ranged], charm: "ranged", lines: "ranged", main: "ranged", special: "critical_aura", abilities: ["penetrating_shot", "pestilent_shot", "frenzy", "berserk"] },
  { key: "bow", label: "Bow", pieces: ["cursed_bow", ...ranged], charm: "ranged", lines: "ranged", main: "ranged", special: "critical_aura", abilities: ["penetrating_shot", "pestilent_shot", "frenzy", "berserk"] },
  { key: "water", label: "Water", pieces: ["rippling_trident", ...mage("water")], charm: "magic", lines: "magic", main: "magic", special: "mystic_aura", abilities: ["water_strike", "frost_surge", "mana_spring", "elemental_affinity"] },
  { key: "nature", label: "Nature", pieces: ["blooming_trident", ...mage("nature")], charm: "magic", lines: "magic", main: "magic", special: "mystic_aura", abilities: ["entangle", "toxic_pollen", "natures_veil", "life_drain"] },
  { key: "fire", label: "Fire", pieces: ["blazing_trident", ...mage("fire")], charm: "magic", lines: "magic", main: "magic", special: "mystic_aura", abilities: ["fireball", "flame_blast", "firestorm", "smoke_burst"] },
  { key: "healer", label: "Healer", pieces: ["blooming_trident", ...mage("nature")], charm: "magic", lines: "magic", main: "magic", special: "mystic_aura", abilities: ["entangle", "quick_aid", "toxic_pollen", "natures_veil"] },
  { key: "tank2", label: "Tank, Bulwark", pieces: ["griffin_bulwark", ...tank], charm: "defense", lines: "tank", main: "defense", special: "guardian_aura", abilities: ["provoke", "toughness", "spike_shell", "shield_bash"] },
  { key: "tank1", label: "Tank, sword and shield", pieces: ["regal_sword", "knights_aegis", ...tank], charm: "melee", lines: "tank", main: "defense", special: "guardian_aura", abilities: ["provoke", "toughness", "crippling_slash", "maim"] },
];
export const SET_LINES = { magic: ["magic_damage", "ability_damage", "cast_speed", "elemental_penetration"], melee: ["melee_damage", "ability_damage", "attack_speed", "armor_penetration"],
  ranged: ["ranged_damage", "critical_rate", "critical_damage", "attack_speed"], tank: ["max_hitpoints", "armor", "elemental_resistance", "damage_taken"] };
export const SET_TOTAL_LEVEL = 1500;

const clamp = (v, lo, hi, fb) => { const x = v == null || v === "" ? NaN : Math.floor(Number(v)); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fb; };
/** The operator's scale: "a baseline of level 60 + 2 levels per gear enhance level", so +17 gear sits beside level 94 abilities. */
export const abilityLevelFor = level => 60 + 2 * clamp(level, 0, 20, 0);
export const talSig = mods => (mods || []).map(m => `${String(m.hrid).split("/").pop()}.${Math.floor(Number(m.grade))}`).sort().join("+");

/** One set as what it holds. `level` is the set's enhancement; `refined` takes the ★ piece where `has` knows one. */
export function setContents(set, level, refined, has = () => true, abilityLevel = null) {
  const lv = clamp(level, 0, 20, 0), it = id => `/items/${id}`, al = clamp(abilityLevel, 1, 200, abilityLevelFor(lv));
  const gear = [...set.pieces.map(id => ({ itemHrid: refined && has(it(`${id}_refined`)) ? it(`${id}_refined`) : it(id), enhancementLevel: lv })),
    ...["philosophers_ring", "philosophers_earrings", "philosophers_necklace"].map(id => ({ itemHrid: it(id), enhancementLevel: Math.max(0, lv - 3) })),
    { itemHrid: it("guzzling_pouch"), enhancementLevel: 10 }, { itemHrid: it(`grandmaster_${set.charm}_charm`), enhancementLevel: 5 }];
  const belt = { itemHrid: it("orions_belt"), enhancementLevel: 1 };
  const talisman = () => ({ modifiers: SET_LINES[set.lines].map(m => ({ hrid: `/talisman_modifiers/${m}`, grade: 1 })) });
  // The special first, as the game's bar has it.
  const abilities = [set.special, ...set.abilities].map(id => ({ abilityHrid: `/abilities/${id}`, level: al }));
  const levels = Object.fromEntries(["stamina", "intelligence", "attack", "melee", "defense", "ranged", "magic"].map(k => [`${k}Level`, k === set.main ? 160 : k === "attack" ? 145 : 135]));
  const food = ["spaceberry_cake", "star_fruit_gummy", "star_fruit_yogurt"].map(it);
  const drinks = [`ultra_${set.main}_coffee`, set.main === "magic" ? "channeling_coffee" : "swiftness_coffee", "ultra_attack_coffee"].map(it);
  const houseRooms = Object.fromEntries(["dining_room", "library", "dojo", "gym", "armory", "archery_range", "mystical_study"].map(r => [`/house_rooms/${r}`, 6]));
  return { gear, belt, talismans: [talisman(), talisman(), talisman()], abilities, levels, totalLevel: SET_TOTAL_LEVEL, food, drinks, houseRooms };
}
