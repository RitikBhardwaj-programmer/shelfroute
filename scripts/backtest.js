// Walk-forward backtest: choose a market using only earlier prices, then score the
// choice with the price that market actually reported on the day.
// Compared with "always sell at the nearest market that reported".
import { readFileSync, writeFileSync } from "node:fs";
import { DEFAULTS, loadMarkets, netReturn, quantile, rankMarkets, recommend } from "../src/engine.js";

const data = JSON.parse(readFileSync(new URL("../public/data.json", import.meta.url)));
const markets = loadMarkets(data);
const days = [...new Set(markets.flatMap((m) => m.points.map((x) => x.day)))].sort((a, b) => a - b);
const tonnes = 3, tempC = 28, ORIGIN_COUNT = 60;

// Starting points: the districts with the most tomato price records.
const records = {};
for (const m of markets) records[`${m.state}|${m.district}`] = (records[`${m.state}|${m.district}`] ?? 0) + m.points.length;
const origins = Object.entries(records).sort((a, b) => b[1] - a[1]).slice(0, ORIGIN_COUNT)
  .map(([key]) => ({ lat: data.districts[key][0], lon: data.districts[key][1] }));

const onDay = new Map(days.map((d) => [d, new Map()]));
for (const m of markets) for (const x of m.points) onDay.get(x.day).set(m.id, x.price);

const gains = [];
let replaced = 0;
for (const day of days.slice(7)) { // the first week is history only
  for (const origin of origins) {
    const actual = onDay.get(day);
    // Only markets that traded on the scoring day can be chosen, for both strategies.
    const ranked = rankMarkets({ markets, origin, tonnes, tempC, today: day - 1 });
    const open = ranked.filter((r) => actual.has(r.id));
    if (open.length < 2) continue;
    if (!actual.has(recommend(ranked).id)) replaced++; // app's real pick did not report that day
    const realised = (r) => netReturn(actual.get(r.id), tonnes, r.km, tempC, 0, DEFAULTS).net;
    const nearest = open.reduce((a, b) => (b.km < a.km ? b : a));
    gains.push({ day, perTonne: (realised(recommend(open)) - realised(nearest)) / tonnes });
  }
}

const g = gains.map((x) => x.perTonne);
const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const result = {
  lots: g.length,
  days: new Set(gains.map((x) => x.day)).size,
  from: iso(gains[0].day),
  to: iso(gains.at(-1).day),
  startDistricts: origins.length,
  pickDidNotReport: replaced,
  lotTonnes: tonnes,
  temperatureC: tempC,
  meanGainPerTonne: Math.round(g.reduce((a, b) => a + b, 0) / g.length),
  medianGainPerTonne: Math.round(quantile(g, 0.5)),
  better: g.filter((x) => x > 0).length,
  same: g.filter((x) => x === 0).length,
  worse: g.filter((x) => x < 0).length,
};
writeFileSync(new URL("../public/backtest.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
console.log(result);
