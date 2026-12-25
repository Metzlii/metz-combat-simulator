// TIP-1 (2026-12-06): hover cards for the game's own things on the zone site -- gear, abilities, food and drinks,
// house rooms, guild shrines and scrolls -- in the pickers and the editor's rows.
//
// Anything carrying `data-tip="<kind>|<hrid>|<level>"` gets a card while the pointer is on it. The kinds are
// item, ability, room and shrine (and talmod, a talisman's special modifier: see talismanModCard); the level is the enhancement level of an item, the level of an ability, room or
// shrine (empty means the base). One listener on the document serves every row the page will ever render, so a
// component only has to write the attribute.
//
// THE WORDING IS THE GAME'S. Each card fills the game's own tooltip templates (zone-page/game-text/<lang>.json,
// pulled by scripts/pull-game-text.mjs) with the game's own data (server/zoneTips.mjs), formatted by the rules
// the game's tooltip code applies: which stats are percentages, which buffs are flat, how a level scales a value.
// So a card reads like the player's own screen, in their language.
//
// The card carries `sc-interp`, the runtime's marker for data, so i18n.js never re-translates what is already in
// the visitor's language.
import { current, t as uiT } from "./i18n.js?v=3be5e5c3b9a3";

let data = null;
// TIP-2: two sets of the game's wording, by folder. The test server's is read while the data is the test server's
// (its new stats have no sentence in the live game's files until the patch is released).
const sets = { "game-text": {}, "game-text-test": {} };
const dirOf = () => (data?.testServer ? "game-text-test" : "game-text");
let text = sets["game-text"];
let lang = "en";
let syncing = 0;
let card = null, anchor = null;

/**
 * A card kind the page builds itself (LEVEL-TIP: the skill levels, from the derived stats). `fn(hrid, level)` gets the
 * two later fields of the row's `data-tip` and returns `{ title, blocks }` or null.
 */
const providers = {};
export function setTipProvider(kind, fn) { providers[kind] = fn; if (anchor) show(anchor); }

/** The game data slice from the client (zoneTipData); a new one replaces the old (the Development switch). */
export function setTipData(d) { const was = dirOf(); data = d || null; if (dirOf() !== was) syncLanguage(); else if (anchor) show(anchor); }

async function loadText(dir, code) {
  const set = sets[dir];
  if (set[code]) return set[code];
  let got = null;
  try {
    const v = globalThis.__siteVersion;
    const res = await fetch(`${dir}/${code}.json${v ? `?v=${v}` : ""}`);
    if (res.ok) got = await res.json();
  } catch { got = null; }
  // A language the test server's set lacks reads the live game's.
  set[code] = got || (dir === "game-text" ? {} : await loadText("game-text", code));
  return set[code];
}
async function syncLanguage() {
  const dir = dirOf(), code = current() || "en", mine = ++syncing;
  await Promise.all([loadText(dir, "en"), loadText(dir, code)]);
  if (mine !== syncing) return;
  text = sets[dir];
  lang = code;
  if (anchor) show(anchor);
}

// ---- the game's text ---------------------------------------------------------------------------------------
const pathOf = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
/** The game's template for `key` in the visitor's language (English where that language lacks it), filled. */
function g(key, vars = {}) {
  let s = pathOf(text[lang], key);
  if (typeof s !== "string") s = pathOf(text.en, key);
  if (typeof s !== "string") return "";
  return s.replace(/\{\{(\w+)\}\}/g, (m, k) => (vars[k] ?? ""));
}
/** A game noun by hrid: the visitor's language, else the game data's English. */
const noun = (section, hrid, fallback) => {
  const v = pathOf(text[lang], `${section}.${hrid}`) || uiT(hrid);
  return v && v !== hrid ? v : (pathOf(text.en, `${section}.${hrid}`) || fallback || hrid);
};

// ---- the game's number formats (its W.formatLocale / formatPercentLocale / formatDurationSecondsLocale) -------
const fmt = (v, dec = 2) => (v || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: dec });
const num = (v, sign = false, dec = 2) => `${sign && v >= 0 ? "+" : ""}${fmt(v, dec)}`;
const pct = (v, sign = false, dec = 2) => `${sign && v >= 0 ? "+" : ""}${fmt(100 * (v || 0), dec)}%`;
const secs = ns => `${fmt((ns || 0) / 1e9)}s`;

// formatStatValue: the stats written as a sentence of their own, then the percentage and plain-number sets.
const UNIQUE = new Set(["weaken", "fury", "parry", "mayhem", "curse", "pierce", "ripple", "bloom", "blaze", "finisher", "smite",
  "shatter", "overkill", "echo", "fortify", "consistency"]);
// The game's getUniqueStatDescriptionValues: the fixed numbers a sentence carries besides the stat's own value.
const UNIQUE_VALUES = { smite: () => ({ maxHitpoints: num(1e4) }), finisher: () => ({ hitpointsThreshold: pct(0.5) }),
  parry: () => ({ healHitpoints: num(100) }), mayhem: () => ({ lastTargetDamage: pct(0.05) }),
  pierce: () => ({ lastTargetArmorPenetration: pct(0.1) }) };
const PCT_PLAIN = new Set(["criticalRate", "criticalDamage", "hpRegenPer10", "mpRegenPer10", "lifeSteal", "physicalAmplify",
  "waterAmplify", "natureAmplify", "fireAmplify", "healingAmplify", "armorPenetration", "waterPenetration",
  "naturePenetration", "firePenetration"]);
const NUM_PLAIN = new Set(["abilityHaste", "maxHitpoints", "maxManapoints", "armor", "waterResistance", "natureResistance",
  "fireResistance", "tenacity", "threat"]);
const NUM_SIGNED = new Set(["foodSlots", "drinkSlots", "talismanSlots"]);

function statLine(key, v) {
  if (UNIQUE.has(key)) return { sentence: g(`equipmentStatsText.${key}`, { value: pct(v), ...(UNIQUE_VALUES[key]?.() || {}) }) };
  let value;
  if (key === "primaryTraining" || key === "focusTraining") value = noun("skillNames", v, data?.skills?.[v]);
  else if (key === "combatStyleHrids") value = (v || []).map(h => noun("combatStyleNames", h, data?.combatStyles?.[h])).join(", ");
  else if (key === "damageType") value = noun("damageTypeNames", v, data?.damageTypes?.[v]);
  else if (key === "attackInterval") value = secs(v);
  else if (PCT_PLAIN.has(key)) value = pct(v);
  else if (NUM_PLAIN.has(key)) value = num(v);
  else if (NUM_SIGNED.has(key)) value = num(v, true);
  else value = pct(v, true);
  return { name: g(`combatStats.${key}`) || key, value };
}

// The buff line of a food, drink, scroll, room or shrine (the game's BuffText): flat boosts of these types are
// percentages, every other flat boost is a number.
const FLAT_PCT_BUFFS = new Set(["cast_speed", "critical_rate", "critical_damage", "physical_amplify", "water_amplify",
  "nature_amplify", "fire_amplify", "healing_amplify", "life_steal", "physical_thorns", "elemental_thorns", "retaliation",
  "hp_regen", "mp_regen", "combat_drop_rate", "combat_drop_quantity", "gathering", "efficiency", "action_speed",
  "task_action_speed", "gourmet", "wisdom", "processing", "artisan", "blessed", "abundance", "prosperity",
  "invigoration", "conservation", "epiphany", "essence_find", "rare_find", "damage"].map(k => `/buff_types/${k}`));
function buffLine(b, level = 1) {
  const l = Math.max(1, level) - 1;
  const r = b.ratioBoost + l * (b.ratioBoostLevelBonus || 0), f = b.flatBoost + l * (b.flatBoostLevelBonus || 0);
  if (!r && !f) return null;
  let v = "";
  if (b.ratioBoost) v += pct(r, true);
  if (b.flatBoost) v += FLAT_PCT_BUFFS.has(b.typeHrid) ? pct(f, true) : num(f, true);
  const debuff = r < 0 && f < 0;
  return { name: noun("buffTypeNames", b.typeHrid, data?.buffTypes?.[b.typeHrid]), value: v,
    duration: b.duration ? `${g("buffText.duration")}: ${Math.round(b.duration / 1e9)}s` : "",
    detail: pathOf(text[lang], `${debuff ? "buffTypeDebuffDescriptions" : "buffTypeDescriptions"}.${b.typeHrid}`) || "" };
}

// The ability's effect sentences (the game's AbilityTooltip). makeBuffEffectText's flat-percentage set is smaller
// than BuffText's: only these.
const ABILITY_FLAT_PCT = new Set(["cast_speed", "critical_rate", "critical_damage", "physical_amplify", "water_amplify",
  "nature_amplify", "fire_amplify", "healing_amplify", "life_steal", "physical_thorns", "elemental_thorns", "retaliation",
  "damage_taken"].map(k => `/buff_types/${k}`));
function abilityBuffText(b, t, target) {
  const r = b.ratioBoost + t * b.ratioBoostLevelBonus, f = b.flatBoost + t * b.flatBoostLevelBonus;
  let s = "";
  if (r) s += pct(r);
  if (f) { if (r) s += "+"; s += ABILITY_FLAT_PCT.has(b.typeHrid) ? pct(f) : num(f); }
  const expose = b.typeHrid === "/buff_types/expose";
  if (b.isPerDamageDealt) s = g("abilityTooltipText.perDamageDealtText", { boostText: pct(f) });
  else if (expose) s = g("abilityTooltipText.perOverallResistanceText", { boostText: s,
    boostCapText: b.ratioBoostCap ? g("abilityTooltipText.boostCapText", { boostCap: pct(b.ratioBoostCap) }) : "" });
  return g(expose ? "abilityTooltipText.exposeEffectText" : "abilityTooltipText.buffEffectText", {
    increaseOrDecrease: g(r >= 0 && f >= 0 ? "abilityTooltipText.increases" : "abilityTooltipText.decreases"),
    targetType: target === "self" ? "" : g(`abilityTooltipText.possessive.${target}`),
    buffName: noun("buffTypeNames", b.typeHrid, data?.buffTypes?.[b.typeHrid]).toLowerCase(),
    boostText: s, duration: secs(b.duration) });
}
const DOT_VERB = { "/damage_types/physical": "bleeds", "/damage_types/water": "soaks", "/damage_types/nature": "poisons", "/damage_types/fire": "burns" };
function effectText(a, t) {
  const n = k => (a[k] || 0) + t * (a[`${k}LevelBonus`] || 0);
  let s = "";
  const kind = a.effectType?.split("/").pop();
  if (kind === "damage" || kind === "heal" || kind === "revive") {
    const flat = n("baseDamageFlat"), ratio = n("baseDamageRatio"), acc = n("bonusAccuracyRatio"), armor = n("armorDamageRatio"),
      res = n("overallResistanceDamageRatio");
    s = g("abilityTooltipText.damageHealReviveEffectText", {
      effectType: g(kind === "damage" ? "abilityTooltipText.attacks" : kind === "heal" ? "abilityTooltipText.heals" : "abilityTooltipText.revivesAndHeals"),
      effectTarget: g(`abilityTooltipText.${a.targetType}`),
      combatStyle: noun("combatStyleNames", a.combatStyleHrid, data?.combatStyles?.[a.combatStyleHrid]).toLowerCase(),
      asDamageType: a.damageType && a.damageType !== "/damage_types/dragonbreath"
        ? g("abilityTooltipText.asDamageType", { damageType: noun("damageTypeNames", a.damageType, data?.damageTypes?.[a.damageType]) }).toLowerCase() : "",
      accuracyBonusText: acc ? g("abilityTooltipText.accuracyBonusText", { accuracyBonus: pct(1 + acc) }) : "",
      baseDamageFlat: flat ? g("abilityTooltipText.baseDamageFlat", { baseDamageFlat: num(flat, false, 0) }) : "",
      maybePlus: flat && ratio ? "+" : "",
      baseDamageRatio: ratio ? pct(ratio) : "",
      dotText: a.damageOverTimeRatio ? g("abilityTooltipText.dotText", { dotVerb: g(`abilityTooltipText.${DOT_VERB[a.damageType] || "takesDamageOverTime"}`),
        dotRatio: pct(a.damageOverTimeRatio), dotDuration: secs(a.damageOverTimeDuration) }) : "",
      armorDamageText: armor ? g("abilityTooltipText.armorDamageText", { armorDamageRatio: pct(armor) }) : "",
      overallResistanceDamageText: res ? g("abilityTooltipText.overallResistanceDamageText", { overallResistanceDamageRatio: pct(res) }) : "",
      hpDrainText: a.hpDrainRatio ? g("abilityTooltipText.hpDrainText", { hpDrainRatio: pct(a.hpDrainRatio) }) : "",
      pierceText: a.pierceChance ? g("abilityTooltipText.pierceText", { pierceChance: pct(a.pierceChance) }) : "",
      stunText: a.stunChance ? g("abilityTooltipText.stunText", { stunChance: pct(a.stunChance), stunDuration: secs(a.stunDuration) }) : "",
      blindText: a.blindChance ? g("abilityTooltipText.blindText", { blindChance: pct(a.blindChance), blindDuration: secs(a.blindDuration) }) : "",
      silenceText: a.silenceChance ? g("abilityTooltipText.silenceText", { silenceChance: pct(a.silenceChance), silenceDuration: secs(a.silenceDuration) }) : "",
    });
  } else if (kind === "spend_hp") s = g("abilityTooltipText.spendHpEffectText", { hpCost: pct(a.spendHpRatio) });
  for (const b of a.buffs || []) { if (s) s += "\n"; s += abilityBuffText(b, t, kind === "buff" ? a.targetType : "target"); }
  return g("abilityTooltipText.effect", { effectText: s.trim() });
}

// ---- the cards -------------------------------------------------------------------------------------------
// A card is a title and a list of blocks: { kv: [name, value] } | { text } | { muted } | { head }.
function itemCard(hrid, enh) {
  const it = data?.items?.[hrid];
  if (!it) return null;
  const blocks = [];
  if (it.type) {
    blocks.push({ text: g("itemTooltipText.equipmentType", { type: noun("equipmentTypeNames", it.type, data?.equipmentTypes?.[it.type]) }) });
    for (const [skill, level] of it.req || []) blocks.push({ text: g("itemTooltipText.requiresLevel", { level, skill: noun("skillNames", skill, data?.skills?.[skill]) }) });
    const mult = enh >= 1 ? (data.enhance?.[enh] || 0) : 0;
    const sentences = [];
    for (const [k, v0] of Object.entries(it.stats || {})) {
      const v = typeof v0 === "number" ? v0 + mult * (it.bonuses?.[k] || 0) : v0;
      if (!v) continue;
      const line = statLine(k, v);
      if (line.sentence) sentences.push({ text: line.sentence, accent: true });
      else blocks.push({ kv: [line.name, line.value] });
    }
    blocks.push(...sentences);
  }
  if (it.cons) {
    const c = it.cons;
    if (c.cd) blocks.push({ text: g("itemTooltipText.cooldownInCombat", { seconds: (c.cd / 1e9).toFixed(0) }) });
    const over = c.over > 0 ? ` ${g("itemTooltipText.overDuration", { duration: secs(c.over) })}` : "";
    if (c.hp > 0) blocks.push({ text: g("itemTooltipText.hpRestore", { amount: num(c.hp) }) + over });
    if (c.mp > 0) blocks.push({ text: g("itemTooltipText.mpRestore", { amount: num(c.mp) }) + over });
    for (const b of c.buffs || []) pushBuff(blocks, buffLine(b, 1));
  }
  if (it.scroll) pushBuff(blocks, buffLine(it.scroll, 1));
  const name = noun("itemNames", hrid, it.name);
  return { title: enh ? `${name} +${enh}` : name, blocks };
}
function pushBuff(blocks, line) {
  if (!line) return;
  blocks.push({ kv: [line.name, line.value] });
  if (line.duration) blocks.push({ muted: line.duration });
  if (line.detail) blocks.push({ muted: line.detail });
}
function abilityCard(hrid, level) {
  const a = data?.abilities?.[hrid];
  if (!a) return null;
  const t = Math.max(1, level || 1) - 1;
  const desc = pathOf(text[lang], `abilityDescriptions.${hrid}`) || pathOf(text.en, `abilityDescriptions.${hrid}`) || a.description;
  const blocks = [
    ...(desc ? [{ text: g("abilityTooltipText.description", { description: desc }) }] : []),
    { text: g("abilityTooltipText.cooldown", { duration: secs(a.cd) }) },
    { text: g("abilityTooltipText.castTime", { duration: secs(a.cast) }) },
    { text: g("abilityTooltipText.mpCost", { cost: a.mana }) },
    ...a.effects.map(e => ({ text: effectText(e, t), accent: true })),
  ];
  const name = noun("abilityNames", hrid, a.name);
  return { title: level ? `${name} · ${uiT("Level")} ${level}` : name, blocks };
}
function roomCard(hrid, level) {
  const r = data?.rooms?.[hrid];
  if (!r) return null;
  const lv = Number(level) || 0, at = Math.max(1, lv);
  const blocks = [];
  if (!lv) blocks.push({ muted: uiT("Not built. Level 1 shown.") });
  if (r.action.length) { blocks.push({ head: uiT("In combat") }); for (const b of r.action) pushBuff(blocks, { ...buffLine(b, at), detail: "" }); }
  if (r.global.length) { blocks.push({ head: uiT("Everywhere") }); for (const b of r.global) pushBuff(blocks, { ...buffLine(b, at), detail: "" }); }
  return { title: `${noun("houseRoomNames", hrid, r.name)} · ${uiT("Level")} ${lv}`, blocks };
}
function shrineCard(hrid, level) {
  const s = data?.shrines?.[hrid];
  if (!s) return null;
  const lv = Number(level) || 0;
  const blocks = [];
  if (!lv) blocks.push({ muted: uiT("Not built. Level 1 shown.") });
  for (const b of s.buffs) pushBuff(blocks, buffLine(b, Math.max(1, lv)));
  return { title: `${uiT(s.name)} · ${uiT("Level")} ${lv}`, blocks };
}
// TIP-3 (operator, 2026-12-24): a talisman's special modifier (Smite, Overkill, Echo, Shatter, Fortify, Consistency),
// as `talmod|<stat key>|<value>|<note>`: the game's own sentence for that stat, filled with the value the row gives
// (a line's value on a belt), under the game's name for it. The note is the page's own line saying what the value is.
function talismanModCard(key, value, note) {
  if (!UNIQUE.has(key)) return null;
  const title = g(`combatStats.${key}`) || key;
  let sentence = statLine(key, Number(value) || 0).sentence || "";
  // The game's sentence opens with the name, which is the card's title here.
  for (const sep of [": ", "：", " : ", ":"]) if (sentence.startsWith(title + sep)) { sentence = sentence.slice(title.length + sep.length).trim(); break; }
  if (!sentence) return null;
  return { title, blocks: [{ text: sentence }, ...(note ? [{ muted: note }] : [])] };
}

function model(spec) {
  const [kind, hrid, lv, note] = String(spec || "").split("|");
  if (providers[kind]) return providers[kind](hrid, lv);
  if (kind === "talmod") return talismanModCard(hrid, lv, note);
  const level = lv === "" || lv === undefined ? 0 : Number(lv) || 0;
  if (!hrid) return null;
  return kind === "item" ? itemCard(hrid, level) : kind === "ability" ? abilityCard(hrid, level)
    : kind === "room" ? roomCard(hrid, level) : kind === "shrine" ? shrineCard(hrid, level) : null;
}

// ---- the DOM ---------------------------------------------------------------------------------------------
function el(tag, style, txt) { const e = document.createElement(tag); if (style) e.style.cssText = style; if (txt != null) e.textContent = txt; return e; }
function render(m) {
  if (!card) {
    card = el("div", "position:fixed;z-index:1000;pointer-events:none;max-width:min(340px,86vw);background:var(--color-surface);" +
      "border:1px solid var(--color-accent-700);border-radius:var(--radius-sm);box-shadow:var(--shadow-lg);padding:7px 9px;" +
      "display:flex;flex-direction:column;gap:3px;font-size:12.5px;line-height:1.35;color:var(--color-text, inherit)");
    card.className = "sc-interp game-tip";
    card.setAttribute("role", "tooltip");
    document.body.appendChild(card);
  }
  card.replaceChildren();
  card.appendChild(el("div", "font-weight:600;color:var(--color-accent-300);margin-bottom:2px", m.title));
  for (const b of m.blocks) {
    if (b.kv) { const row = el("div", "display:flex;gap:10px;justify-content:space-between");
      row.append(el("span", "", b.kv[0]), el("span", "font-variant-numeric:tabular-nums;white-space:nowrap", b.kv[1])); card.appendChild(row); }
    else if (b.head) card.appendChild(el("div", "font-size:11px;letter-spacing:0.05em;text-transform:uppercase;margin-top:3px;opacity:0.7", b.head));
    else if (b.muted) card.appendChild(el("div", "font-size:11.5px;opacity:0.7;white-space:pre-line", b.muted));
    else if (b.text) card.appendChild(el("div", `white-space:pre-line;${b.accent ? "color:var(--color-accent-2-300, inherit)" : ""}`, b.text));
  }
  card.style.display = "flex";
}
function place(target) {
  const r = target.getBoundingClientRect(), c = card.getBoundingClientRect(), gap = 8, vw = innerWidth, vh = innerHeight;
  // Beside the row (right, else left), so the list stays readable; below or above it when neither side has room
  // (a phone).
  let left, top = r.top;
  if (r.right + gap + c.width <= vw - 4) left = r.right + gap;
  else if (r.left - gap - c.width >= 4) left = r.left - gap - c.width;
  else {
    left = Math.max(4, Math.min(vw - c.width - 4, r.left));
    top = r.bottom + gap + c.height <= vh - 4 ? r.bottom + gap : r.top - gap - c.height;
  }
  top = Math.max(4, Math.min(vh - c.height - 4, top));
  card.style.left = `${Math.round(left)}px`; card.style.top = `${Math.round(top)}px`;
}
function show(target) {
  anchor = target;
  const spec = target.getAttribute("data-tip") || "";
  const m = (data && text.en) || providers[spec.split("|")[0]] ? model(spec) : null;
  if (!m || !m.blocks.length) { hide(); anchor = target; return; }
  render(m); place(target);
}
function hide() { anchor = null; if (card) card.style.display = "none"; }

let installed = false;
/** Start listening. Safe to call more than once. */
export function installTips() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  syncLanguage();
  globalThis.addEventListener?.("zone-language", () => syncLanguage());
  document.addEventListener("mouseover", e => {
    const t = e.target instanceof Element ? e.target.closest("[data-tip]") : null;
    if (t && t.getAttribute("data-tip")) { if (t !== anchor) show(t); }
    else if (anchor) hide();
  }, true);
  document.addEventListener("mousedown", () => hide(), true);
  addEventListener("scroll", () => { if (anchor) hide(); }, true);
  addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, true);
  // A row that re-renders away under the pointer (a pick closing the list) takes its card with it.
  new MutationObserver(() => { if (anchor && !anchor.isConnected) hide(); }).observe(document.body, { childList: true, subtree: true });
}
