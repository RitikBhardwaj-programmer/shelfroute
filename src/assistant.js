// Understands a farmer's question and words the answer. No network code.
// It only extracts place, quantity and timing; every number in a reply comes
// from the ranking engine, never from a language model.

export const CRATE_KG = 25; // assumption: one tomato crate

// Spoken Hindi names for common tomato districts. Others are picked from the list
// or understood by the Gemini service.
export const HINDI_PLACES = {
  कोलार: "Kolar", मैसूर: "Mysuru", हासन: "Hassan", बेंगलुरु: "Bengaluru", बेलगाम: "Belagavi", चित्तूर: "Chittoor",
  मदनपल्ले: "Annamayya", नासिक: "Nashik", पुणे: "Pune", सोलन: "Solan", आगरा: "Agra", लखनऊ: "Lucknow",
  वाराणसी: "Varanasi", कानपुर: "Kanpur", जयपुर: "Jaipur", इंदौर: "Indore", भोपाल: "Bhopal", रांची: "Ranchi",
  पटना: "Patna", रायपुर: "Raipur", करनाल: "Karnal", लुधियाना: "Ludhiana", अमृतसर: "Amritsar", दिल्ली: "Delhi",
};

const DIGITS = "०१२३४५६७८९";
const WORDS = { एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, दस: 10, बीस: 20, तीस: 30, चालीस: 40, पचास: 50, सौ: 100, ek: 1, teen: 3, chaar: 4, paanch: 5, das: 10, bees: 20, tees: 30, chalis: 40, pachas: 50, sau: 100 };
const UNITS = [
  [/(क्रेट|कैरेट|पेटी|crates?|box(es)?)/, CRATE_KG],
  [/(क्विंटल|कुंटल|quintals?)/, 100],
  [/(टन|tonnes?|tons?)/, 1000],
  [/(किलो|kilos?|kgs?)/, 1],
];

// -> { key?: "State|District", kg?: number, delayHours?: number }
export function parseQuestion(text, placeKeys) {
  const q = String(text ?? "").toLowerCase().replace(/[०-९]/g, (d) => DIGITS.indexOf(d));
  const out = {};

  const spoken = Object.entries(HINDI_PLACES).find(([hi]) => q.includes(hi))?.[1];
  const key = placeKeys
    .map((k) => ({ k, name: k.split("|")[1].toLowerCase() }))
    .filter(({ name }) => (spoken && name === spoken.toLowerCase()) || q.includes(name))
    .sort((a, b) => b.name.length - a.name.length)[0]?.k;
  if (key) out.key = key;

  for (const [unit, kg] of UNITS) {
    const found = q.match(new RegExp(`(\\d+(?:\\.\\d+)?|${Object.keys(WORDS).join("|")})\\s*${unit.source}`));
    if (found) {
      out.kg = (WORDS[found[1]] ?? Number(found[1])) * kg;
      break;
    }
  }

  if (/(परसों|day after|\bparso)/.test(q)) out.delayHours = 48;
  else if (/(कल|tomorrow|\bkal\b)/.test(q)) out.delayHours = 24;
  else if (/(आज|अभी|\btoday\b|\bnow\b|\baaj\b|\babhi\b)/.test(q)) out.delayHours = 0;
  return out;
}

// What kind of message this is, when no place, quantity or day was found.
export function intent(text) {
  const q = String(text ?? "").toLowerCase();
  if (/(कहाँ|कहां|बेच|भाव|दाम|मंडी|\bwhere\b|\bsell|\bprice|\brate\b|\bmandi|\bkaha|\bbech|\bbhav|\bbhaav|\bdaam)/.test(q)) return "sell";
  if (/(नमस्ते|हेलो|सुन|आवाज़|आवाज|\bhello\b|\bhi\b|\bhear|\bnamaste|\baa?waa?z|\bsun)/.test(q)) return "hello";
  return "unknown";
}

// A bare number, as in the reply to "how many crates?".
export function parseCount(text) {
  const tokens = String(text ?? "").toLowerCase().replace(/[०-९]/g, (d) => DIGITS.indexOf(d)).split(/[\s,।.?!]+/);
  return tokens.map((w) => WORDS[w] ?? (/^\d+$/.test(w) ? Number(w) : 0)).find((n) => n > 0);
}

const STOP = /(^|\s)(बस|रुको|रुकिए|बंद|धन्यवाद|शुक्रिया|stop|bas|thanks|thank you)(\s|$|।|\.)/i;

// Whether to ask Gemini. Short replies the rules already understand are answered
// at once, and a bare count ("25") stays crates instead of being read as kilos.
export function needsAI(text, local, awaiting) {
  if (STOP.test(String(text).trim())) return false;
  if (awaiting === "kg" && (local.kg || parseCount(text))) return false;
  if ((awaiting === "key" && local.key) || (local.key && local.kg)) return false;
  const short = String(text).trim().split(/\s+/).length <= 5;
  const delayOnly = local.delayHours !== undefined && !local.kg;
  return !(short && (local.key || delayOnly || intent(text) === "hello"));
}

// One conversation turn. `known` is what the farmer has told us so far and
// `awaiting` is the detail we just asked for ("key", "kg" or undefined).
export function converse({ known, awaiting, found, text }) {
  if (STOP.test(String(text).trim())) return { kind: "stop", known };
  const next = { key: known.key || !!found.key, kg: known.kg || !!found.kg };
  const missing = !next.key ? "key" : !next.kg ? "kg" : undefined;
  const useful = found.key || found.kg || found.delayHours !== undefined || intent(text) === "sell";
  if (!useful) {
    if (intent(text) === "hello") return { kind: "hello", known: next, awaiting: missing };
    return { kind: "missed", known: next, awaiting };
  }
  return { kind: missing ? "ask" : "answer", known: next, awaiting: missing };
}

const money = (x) => `₹${Math.abs(Math.round(x)).toLocaleString("en-IN")}`;

// The spoken and written answer. `best` is one ranked market.
export function reply({ best, nearest, kg, truckKg }, lang) {
  const hi = lang === "hi";
  if (!best) return hi ? "पास में ताज़ा भाव वाली कोई मंडी नहीं मिली। दूसरा ज़िला चुनें।" : "No market with a recent price nearby. Choose another district.";
  const parts = [];
  if (best.net <= 0) {
    parts.push(hi ? "इस मात्रा पर भाड़ा कमाई से ज़्यादा है। ट्रक अकेले न भेजें।" : "For this quantity the truck costs more than you would earn. Do not hire a truck alone.");
  } else {
    parts.push(
      hi
        ? `${best.market} में बेचें, ${Math.round(best.km)} किलोमीटर दूर। भाव लगभग ${money(best.price / 100)} प्रति किलो। भाड़ा काटकर आपके हाथ में लगभग ${money(best.net)} आएँगे।`
        : `Sell at ${best.market}, ${Math.round(best.km)} kilometres away. About ${money(best.price / 100)} a kilo. After transport you keep about ${money(best.net)}.`,
    );
    if (nearest && nearest.id !== best.id && best.net - nearest.net > 0) {
      parts.push(hi ? `यह सबसे पास की मंडी से ${money(best.net - nearest.net)} ज़्यादा है।` : `That is ${money(best.net - nearest.net)} more than the closest market.`);
    }
  }
  if (kg < truckKg) parts.push(hi ? "ट्रक भरा नहीं है। पड़ोसियों के साथ ट्रक बाँटें तो भाड़ा घटेगा।" : "The truck is not full. Sharing it with neighbours lowers your cost.");
  if (best.confidence === "low") parts.push(hi ? "भेजने से पहले मंडी में फ़ोन करें।" : "Phone the market before you send.");
  return parts.join(" ");
}
