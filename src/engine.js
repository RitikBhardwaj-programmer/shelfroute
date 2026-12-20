// ShelfRoute ranking engine. Pure functions, no browser or network code.
// Prices are in rupees per quintal (100 kg). Every constant in DEFAULTS is an
// assumption the user can edit; none is a measured value.

export const DEFAULTS = {
  dailyLossAt25: 0.05, // fraction of a lot lost per day at 25 °C
  q10: 2, // loss rate multiplies by this for every +10 °C
  roadFactor: 1.3, // road km per straight-line km
  speedKmph: 35,
  handlingHours: 6, // loading, queueing and auction time
  truckTonnes: 3,
  ratePerKm: 30, // rupees per truck-km, one way
  maxAgeDays: 7,
  maxKm: 300, // markets further than this are not considered
  minKm: 15, // locations are district points, so no trip counts as shorter
};

export const dayLabel = (day) =>
  new Date(day * 86400000).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export function lossFraction(tempC, hours, p = DEFAULTS) {
  const daily = Math.min(0.95, p.dailyLossAt25 * p.q10 ** ((tempC - 25) / 10));
  return 1 - (1 - daily) ** (Math.max(0, hours) / 24);
}

export function roadKm(a, b, p = DEFAULTS) {
  const rad = (x) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.max(p.minKm, 2 * 6371 * Math.asin(Math.sqrt(h)) * p.roadFactor);
}

export function netReturn(price, tonnes, km, tempC, delayHours, p = DEFAULTS) {
  const hours = km / p.speedKmph + p.handlingHours + delayHours;
  const loss = lossFraction(tempC, hours, p);
  const revenue = price * tonnes * 10 * (1 - loss);
  const freight = Math.ceil(tonnes / p.truckTonnes) * km * p.ratePerKm;
  return { net: revenue - freight, revenue, freight, loss, hours };
}

export function quantile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}

// data.json -> markets with coordinates and a price series, oldest first
// Farmers' retail bazaars: local registered growers selling to households at retail
// prices. A grower group cannot send a truckload there.
const RETAIL = /uzhavar\s*sandhai|r[yi]thu\s*ba[zj]ar|apni\s*mandi|kisan\s*(mandi|bazar)/i;

export function loadMarkets(data) {
  return data.markets.flatMap(({ s, d, m, p }) => {
    const at = data.districts[`${s}|${d}`];
    if (!at || RETAIL.test(m)) return [];
    return [{ id: `${s}|${d}|${m}`, market: m, district: d, state: s, lat: at[0], lon: at[1], points: p.map(([day, price]) => ({ day, price })) }];
  });
}

// How far the latest price is from the typical earlier one, as a fraction.
export function trend(known) {
  const before = known.slice(-8, -1).map((x) => x.price);
  return before.length ? known.at(-1).price / quantile(before, 0.5) - 1 : 0;
}

export function confidence(known, age) {
  if (known.length < 3 || age > 3) return "low";
  return known.length >= 10 && age <= 1 ? "high" : "medium";
}

// The market to recommend: the best one whose price can be trusted.
export const recommend = (ranked) => ranked.find((r) => r.confidence !== "low") ?? ranked[0];

// Rank markets for one lot, using only prices dated on or before `today`.
export function rankMarkets({ markets, origin, tonnes, tempC, delayHours = 0, today }, p = DEFAULTS) {
  const out = [];
  for (const m of markets) {
    const km = roadKm(origin, m, p);
    if (km > p.maxKm) continue;
    const known = m.points.filter((x) => x.day <= today && x.day > today - 30);
    const last = known.at(-1);
    if (!last || today - last.day > p.maxAgeDays) continue;
    // A price that never moves over 3+ reported days is probably not being updated.
    if (known.length >= 3 && known.every((x) => x.price === last.price)) continue;
    const typical = netReturn(last.price, tonnes, km, tempC, delayHours, p);
    // never above the latest price, so the cautious case is never the rosier one
    const lowPrice = Math.min(last.price, quantile(known.map((x) => x.price), 0.1));
    const cautious = netReturn(lowPrice, tonnes, km, tempC, delayHours, p).net;
    const age = today - last.day;
    out.push({ ...m, km, price: last.price, day: last.day, age, days: known.length, history: known, lowPrice, cautious, trend: trend(known), confidence: confidence(known, age), ...typical });
  }
  return out.sort((a, b) => b.net - a.net);
}
