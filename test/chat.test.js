import { describe, expect, it } from "vitest";
import { buildFacts, grounded, isOpen } from "../src/chat.js";

const near = { id: "n", market: "Near APMC", district: "Kolar", km: 15, price: 2000, freight: 450, loss: 0.01, net: 9000, confidence: "high" };
const far = { ...near, id: "f", market: "Far APMC", km: 200, net: 12000, confidence: "low" };
const facts = buildFacts({
  district: "Kolar", state: "Karnataka", crates: 20, delay: 24, temp: 28,
  ranked: [far, near], best: far, nearest: near, byDay: [far, far, near], told: { key: true, kg: false },
});

describe("chat", () => {
  it("states the comparison and what is still unknown", () => {
    expect(facts).toContain("Rs 3000 more than the closest market");
    expect(facts).toContain("NOT yet said how many crates");
    expect(facts).toContain("sending tomorrow");
  });
  it("spots open questions, not plain slot replies", () => {
    expect(isOpen("वही मंडी क्यों?")).toBe(true);
    expect(isOpen("कोलार से 20 क्रेट कहाँ बेचूँ")).toBe(false);
  });
  it("rejects a figure the model made up", () => {
    expect(grounded("आपको ₹12,000 मिलेंगे, 3000 ज़्यादा", facts)).toBe(true);
    expect(grounded("You will get Rs 15,500", facts)).toBe(false);
  });
});
