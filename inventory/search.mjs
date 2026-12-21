export const presets = {
  quick: { hours: 2, passes: 1, width: 1, finalists: 3, confirmHours: 24, seeds: 2 },
  balanced: { hours: 10, passes: 2, width: 2, finalists: 5, confirmHours: 150, seeds: 3 },
  thorough: { hours: 40, passes: 3, width: 3, finalists: 8, confirmHours: 500, seeds: 5 },
};

export function rates(result, index) {
  const c = result.candidates[0];
  if (!c?.ok) throw new Error(c?.error || "Simulation failed.");
  const p = c.players[index];
  const market = result.marketTimestamp;
  const incomplete = p.loot?.income?.unpriced || c.lootNotes?.some((n) => /unpriced|not valued/.test(n));
  // Missing costs can otherwise turn the most expensive ration into the winner.
  const priced = (market || c.pricing?.mode === "iron") && !p.loot?.expenses?.unpriced;
  return {
    xp: p.experiencePerHour.total,
    profit: priced ? p.profitPerHour : null,
    encounters: c.encountersPerHour,
    deaths: p.deathsPerHour,
    incomplete: !!incomplete,
    market,
  };
}

export function simulator(client, body, index) {
  const players = body.players.map(({ record, loadout }) => {
    const { owned, loadouts, skilling, ...combat } = record;
    return { record: combat, loadout };
  });
  return async (loadout, hours, seed) => {
    const party = players.slice();
    party[index] = { ...players[index], loadout };
    return rates(await client.zoneRun({ ...body, players: party, hours, seed }), index);
  };
}

const goals = ["xp", "profit", "encounters"];
function ranked(rows, goal) {
  return rows
    .filter((r) => Number.isFinite(r[goal]))
    .sort((a, b) => b[goal] - a[goal] || a.deaths - b.deaths || b.xp - a.xp || b.encounters - a.encounters);
}
// Off-hands compete within the same weapon's group. A starting set without
// a weapon can still be evaluated.
export function weaponOf(loadout) {
  const weapon = loadout.equipment?.find(
    (x) => x.itemLocationHrid === "/item_locations/main_hand" || x.itemLocationHrid === "/item_locations/two_hand",
  );
  return weapon?.itemHrid ?? null;
}
function groupByWeapon(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = weaponOf(row.loadout);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}
function leadersByWeapon(rows, width) {
  const leaders = new Set();
  for (const group of groupByWeapon(rows).values()) {
    for (const goal of goals) {
      for (const row of ranked(group, goal).slice(0, width)) leaders.add(row);
    }
  }
  return [...leaders];
}
function winnersFor(rows) {
  return Object.fromEntries(goals.map((goal) => [goal, ranked(rows, goal)[0] || null]));
}

// Each weapon and goal keeps its own leaders. All share simulations. The cache
// includes cast order and triggers. Worker completion order never breaks ties.
export async function optimize(
  pool,
  simulate,
  { preset = presets.balanced, workers = 1, seed = 1, signal, progress = () => {} } = {},
) {
  const cache = new Map();
  let runs = 0;
  const total = 2 + pool.steps.length * preset.passes;
  let stage = 0;
  async function batch(label, jobs, hours) {
    let next = 0,
      done = 0,
      failed = false;
    const update = () => progress({ stage, total, label, done, count: jobs.length, runs, builds: cache.size });
    update();
    async function worker() {
      while (!failed && next < jobs.length) {
        signal?.throwIfAborted();
        const job = jobs[next++];
        try {
          job.row = await simulate(job.loadout, hours, job.seed);
          signal?.throwIfAborted();
          runs++;
          done++;
          update();
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, worker));
    signal?.throwIfAborted();
    stage++;
  }
  async function screen(label, builds) {
    const entries = new Set(),
      jobs = [];
    for (const build of builds) {
      const loadout = pool.materialize(build);
      const key = JSON.stringify(loadout);
      if (!cache.has(key)) {
        const entry = { build, loadout, seed };
        cache.set(key, entry);
        jobs.push(entry);
      }
      entries.add(cache.get(key));
    }
    await batch(label, jobs, preset.hours);
    for (const entry of jobs) Object.assign(entry, entry.row);
    return [...entries];
  }
  const starts = await screen("Starting sets", pool.starts());
  let beam = leadersByWeapon(starts, preset.width);
  for (let pass = 0; pass < preset.passes; pass++) {
    // Reverse the walk on alternate passes so later choices can change the
    // best earlier slots. Keep an incumbent even if all swaps are worse.
    const steps = pass % 2 ? [...pool.steps].reverse() : pool.steps;
    for (const step of steps) {
      // Offer every incumbent first so an equal-scoring swap from another
      // weapon cannot displace a weapon's own starting setup on a tie.
      const builds = beam.map((x) => x.build);
      for (const { build } of beam) builds.push(...step.choices(build));
      beam = leadersByWeapon(await screen(`Pass ${pass + 1} · ${step.name}`, builds), preset.width);
    }
  }

  // Re-check every leader on identical fresh seeds, plus the tier-filtered
  // starting set and the best starting alternatives to guard against noise.
  const finalists = [
    ...new Set([starts[0], ...leadersByWeapon(starts, 1), ...leadersByWeapon(cache.values(), preset.finalists)]),
  ];
  const jobs = finalists.map((x) =>
    Array.from({ length: preset.seeds }, (_, i) => ({ loadout: x.loadout, seed: seed + 1 + i })),
  );
  await batch("Confirming finalists", jobs.flat(), preset.confirmHours);
  const rows = jobs.map((group) => {
    const results = group.map((j) => j.row);
    const mean = (k) =>
      results.every((r) => Number.isFinite(r[k])) ? results.reduce((n, r) => n + r[k], 0) / results.length : null;
    return {
      loadout: group[0].loadout,
      xp: mean("xp"),
      profit: mean("profit"),
      encounters: mean("encounters"),
      deaths: mean("deaths"),
      incomplete: results.some((r) => r.incomplete),
      market: results[0].market,
    };
  });
  const byWeapon = Array.from(groupByWeapon(rows), ([weaponHrid, group]) => ({
    weaponHrid,
    winners: winnersFor(group),
  }));
  return { winners: winnersFor(rows), byWeapon, baseline: rows[0], builds: cache.size, finalists: rows.length, runs };
}
