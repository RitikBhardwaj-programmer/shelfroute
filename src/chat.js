// What Gemini is told when the farmer asks an open question, and the check on
// what it says back. Every figure here comes from the ranking engine.

const OPEN = /(क्यों|क्यूँ|कैसे|क्या|कितना|कितनी|सही|अच्छा|बेहतर|दूसर|अगर|फायदा|नुकसान|\bwhy\b|\bhow\b|\bwhat\b|\bwhich\b|\bshould\b|\bbetter\b|\bother\b|\bif\b|\bkyu|\bkyon|\bkaise|\bkya\b|\bkitn)/i;
export const isOpen = (text) => OPEN.test(String(text));

const n = (x) => Math.round(x);
const line = (r, nearest) =>
  `${r.market} (${r.district}): ${n(r.km)} km, price Rs ${n(r.price / 100)} per kg, transport Rs ${n(r.freight)}, ` +
  `spoiled ${(r.loss * 100).toFixed(1)}%, money in hand Rs ${n(r.net)}` +
  (nearest && r.id !== nearest.id ? ` (Rs ${Math.abs(n(r.net - nearest.net))} ${r.net >= nearest.net ? "more" : "less"} than the closest market)` : "") +
  (r.confidence === "low" ? ", price data is old or thin so phone first" : ", price data is reliable");

export function buildFacts({ district, state, crates, delay, temp, ranked, best, nearest, byDay, told }) {
  const lines = [
    `Farmer's lot: ${crates} crates (25 kg each) of tomatoes from ${district}, ${state}, sending ${["today", "tomorrow", "day after tomorrow"][delay / 24] ?? `after ${delay} hours`}, ${temp} degrees C.`,
  ];
  if (!told.key) lines.push("The farmer has NOT yet said their district; the one above is only a default.");
  if (!told.kg) lines.push("The farmer has NOT yet said how many crates; the number above is only a default.");
  if (best) lines.push(`Recommended: ${line(best, nearest)}.`);
  if (nearest) lines.push(`Closest market: ${line(nearest)}.`);
  lines.push("Other markets:", ...ranked.filter((r) => r !== best && r !== nearest).slice(0, 4).map((r) => line(r, nearest)));
  byDay.forEach((r, i) => r && lines.push(`Best if sent ${["today", "tomorrow", "day after"][i]}: ${r.market}, money in hand Rs ${n(r.net)}${i && byDay[0] ? ` (Rs ${Math.abs(n(byDay[0].net - r.net))} ${r.net < byDay[0].net ? "less" : "more"} than sending today)` : ""}.`));
  lines.push("Transport is the price of hiring a whole truck that carries up to 120 crates. If neighbours share the truck, they share that cost, so each pays less.");
  lines.push("Prices are the latest reported ones, not forecasts. A later day changes only spoilage, not the price.");
  return lines.join("\n");
}

const numbers = (text) =>
  (String(text).replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).replace(/(\d),(?=\d)/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number);

// False if the reply states a sizeable figure that is not in the facts.
export function grounded(answer, facts) {
  const known = new Set(numbers(facts));
  return numbers(answer).every((x) => x < 100 || known.has(x));
}
