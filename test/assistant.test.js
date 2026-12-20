import { describe, expect, it } from "vitest";
import { converse, intent, needsAI, parseCount, parseQuestion, reply } from "../src/assistant.js";

const places = ["Karnataka|Kolar", "Karnataka|Bengaluru", "Karnataka|Bengaluru Rural", "Maharashtra|Nashik"];

describe("parseQuestion", () => {
  it("reads a Hindi question", () => {
    expect(parseQuestion("कोलार से २० क्रेट टमाटर कल कहाँ बेचूँ?", places)).toEqual({ key: "Karnataka|Kolar", kg: 500, delayHours: 24 });
  });
  it("reads an English question with quintals", () => {
    expect(parseQuestion("I have 5 quintal in Nashik today", places)).toEqual({ key: "Maharashtra|Nashik", kg: 500, delayHours: 0 });
  });
  it("reads number words and tonnes", () => {
    expect(parseQuestion("दो टन माल", places).kg).toBe(2000);
  });
  it("prefers the longer district name", () => {
    expect(parseQuestion("from bengaluru rural", places).key).toBe("Karnataka|Bengaluru Rural");
  });
  it("returns nothing it did not hear", () => {
    expect(parseQuestion("नमस्ते", places)).toEqual({});
  });
});

describe("Hinglish and small talk", () => {
  it("reads a romanised Hindi question", () => {
    expect(parseQuestion("kolar se bees crate kal", places)).toEqual({ key: "Karnataka|Kolar", kg: 500, delayHours: 24 });
  });
  it("does not read 'now' inside 'know'", () => {
    expect(parseQuestion("I want to know", places)).toEqual({});
  });
  it("tells a greeting from a selling question", () => {
    expect(intent("meri awaaz a rahi hai aapko")).toBe("hello");
    expect(intent("tamatar kahan bechu")).toBe("sell");
    expect(intent("what is your name")).toBe("unknown");
  });
});

describe("conversation", () => {
  const none = { key: false, kg: false };
  const turn = (text, known = none, awaiting) => converse({ known, awaiting, found: parseQuestion(text, places), text });
  it("asks for the district, then the crates, then answers", () => {
    const a = turn("मुझे टमाटर बेचना है");
    expect(a).toMatchObject({ kind: "ask", awaiting: "key" });
    const b = turn("कोलार", a.known, a.awaiting);
    expect(b).toMatchObject({ kind: "ask", awaiting: "kg" });
    expect(converse({ known: b.known, awaiting: "kg", found: { kg: 500 }, text: "बीस" }).kind).toBe("answer");
  });
  it("keeps the context for a follow-up", () => {
    expect(turn("और कल भेजूँ तो?", { key: true, kg: true }).kind).toBe("answer");
  });
  it("stops when asked and repeats the question when lost", () => {
    expect(turn("बस धन्यवाद").kind).toBe("stop");
    expect(turn("क्या हाल", none, "key")).toMatchObject({ kind: "missed", awaiting: "key" });
  });
  it("reads a bare number", () => {
    expect(parseCount("बीस")).toBe(20);
    expect(parseCount("२५ हैं")).toBe(25);
    expect(parseCount("पता नहीं")).toBeUndefined();
  });
});

describe("needsAI", () => {
  const need = (text, awaiting) => needsAI(text, parseQuestion(text, places), awaiting);
  it("answers short replies from the rules", () => {
    for (const [text, awaiting] of [["25 हैं", "kg"], ["कोलार", "key"], ["बस"], ["और कल भेजूँ तो?"], ["kolar se bees crate kal"]]) {
      expect(need(text, awaiting), text).toBe(false);
    }
  });
  it("asks Gemini when the rules miss something", () => {
    expect(need("I am near Ooty with 40 boxes, sending tomorrow")).toBe(true);
    expect(need("ऊटी", "key")).toBe(true);
    expect(need("40 boxes from Ooty")).toBe(true);
  });
});

describe("reply", () => {
  const best = { id: "a", market: "Kolar APMC", km: 20, price: 2000, net: 9000, confidence: "high" };
  const base = { best, nearest: best, kg: 3000, truckKg: 3000 };
  it("gives price per kilo and money in hand", () => {
    expect(reply(base, "en")).toContain("₹20 a kilo");
    expect(reply(base, "en")).toContain("₹9,000");
  });
  it("warns when transport costs more than the sale", () => {
    expect(reply({ ...base, best: { ...best, net: -50 } }, "en")).toContain("Do not hire a truck alone");
  });
  it("suggests sharing a half-empty truck and phoning on thin data", () => {
    const text = reply({ ...base, kg: 500, best: { ...best, confidence: "low" } }, "hi");
    expect(text).toContain("पड़ोसियों");
    expect(text).toContain("फ़ोन");
  });
});
