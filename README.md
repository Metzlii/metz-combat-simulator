# Metz Combat Simulator

A combat simulator for [Milky Way Idle](https://www.milkywayidle.com/) planets and dungeons that runs entirely in
your browser: <https://metzlii.github.io/metz-combat-simulator/>

- **Simulate** a character or a whole party in any planet or dungeon, at any tier, for as many simulated hours as you
  like: kills, deaths, XP, loot and profit per hour.
- **Optimize:**
  - **Upgrades:** the gear and ability upgrades worth the most per coin, priced through enhancing, mirrors and books.
  - **Trigger values:** your abilities' enemy-HP thresholds, tuned two passes deep.
  - **Skill levelling:** which combat skill repays its levelling time, drawn as curves over the days it takes.
- **Import a whole party at once** with the [MWI Party Export](https://greasyfork.org/en/scripts/596494-mwi-party-export)
  userscript: open each member's profile once, then paste.

Nothing is sent to a server: the combat kernel is compiled to WebAssembly and every simulation runs on your machine.

## Local inventory optimizer

From this checkout, run `python3 -m http.server 9088 --bind 127.0.0.1` and open
[the local simulator](http://localhost:9088/). The upstream GitHub Pages link above runs the original release.

1. On **Setup**, choose **Scan Market Books**. This loads the latest standard character from
   `http://localhost:3001/api/character-data?server=standard` as a solo party. If you already have a party open,
   **Load solo from Market Books** replaces it. You can also open a saved Market Books character JSON file.
2. Open **Inventory loadouts** from Setup or Optimize. Pick a zone, tier and search depth. Expand the inventory
   summary to check eligible gear. With a Combat Sim Helper party export, only players with inventory are selectable.
   The other seats stay fixed. Helper exports have no bag counts for food and drinks, so only the current supplies
   are available. A full Market Books scan includes every stocked combat consumable.
3. Click **Find all three loadouts**. Results start on **All weapons**. Pick a weapon to see its own three winners
   without running another search. The starting set stays fixed for comparison. Select any winning row to inspect
   equipment, ability order, food and drinks.
   **Use in Setup** changes that player's simulator loadout and adds the chosen zone if the zone list was empty.
   **Save winners to loadouts** saves the displayed winners in the browser's loadout picker. Neither action equips
   anything in-game.

The search checks level requirements before retaining the highest item tier in each family. Weapons are grouped by
hand use, combat style and damage element, so bows compete with bows and crossbows compete with crossbows. Other
gear is grouped by slot and required skill, with drop-rate gear separate. Distinct top-tier designs stay available.
For each item, a wearable refined copy always beats its base version, even at +0 versus +10. Among copies of the
same variant the highest enhancement wins. The same filters apply to saved presets and the starting set.

The optimizer starts with your imported set, saved sets and builds for each shortlisted weapon. It simulates swaps
through the site's WebAssembly engine. Each weapon keeps its own leaders for total combat XP/h, net coins/h and
encounters started/h at every step. Off-hands compete within the same main weapon. Every weapon gets its own
finalists, and the overall winners are chosen after confirmation. More eligible weapons increase search time.
XP and profit are personal. The party shares its encounter rate. Setup buffs, pricing, tasks and wave delay apply.
Known triggers follow their saved sets and new choices use the simulator defaults. Consumables are assumed to be
restocked. Without prices the standard profit result is unavailable. Unpriced expenses disqualify a build from
profit ranking, and the results flag unpriced loot.

The search is heuristic. Quick makes one pass, Balanced two and Thorough three. Finalists and the filtered
starting set run again on the same fresh seeds. Narrow margins can change with more simulation time.
Run the regression suite with `node --test tests/*.test.mjs` on Node 22 or newer.

## This repository

This repository holds the **built site only**: what GitHub Pages serves. The source is kept in a private repository,
and each release replaces this one's contents with a new build. Issues and suggestions are welcome here.

## Found something wrong?

Mail Metzli in-game, or open an issue. Numbers that look off are worth reporting with your export and the zone you
ran: a seed makes a run reproducible.

## Credits

- The combat kernel is a Rust port of the community MWI Combat Simulator (AmVoidGuy, shykai, azhu949), by gragatrim,
  used with permission, and further optimized by Metzli without changing a result. A simulation here runs about 55
  times faster than the JavaScript original for one player, 55 times for a planet party of three and 85 times for a
  five-player dungeon (measured against shykai's simulator in December 2026: one thread, the same party).
- Weylan measured the gap between one fight ending and the next starting, on planets.
- Star wrote the core-count probe, so a browser that hides how many cores you have no longer costs you lanes.
- Kim, Mango and Zhiwen provided test data.
- Enhancement costs follow [Enhancelator](https://github.com/doh-nuts/Enhancelator) by doh-nuts.

Full licence texts are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Game data and art belong to Milky Way
Idle.

## Licence

MIT: see [LICENSE](LICENSE).
