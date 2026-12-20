import { describe, expect, it } from "vitest";
import { DEFAULTS, confidence, loadMarkets, lossFraction, netReturn, rankMarkets, recommend, roadKm, trend } from "../src/engine.js";

const TODAY = 20806;
const districts = { "K|near": [13.0, 78.0], "K|far": [13.0, 79.0] };
const origin = { lat: 13.0, lon: 78.05 };
// prices: [daysBeforeToday, price]
const mk = (d, prices, m = d) => ({ s: "K", d, m, p: prices.map(([ago, price]) => [TODAY - ago, price]) });
const load = (...markets) => loadMarkets({ districts, markets });
const lot = { origin, tonnes: 3, tempC: 25, today: TODAY };

describe("lossFraction", () => {
  it("is the daily rate after one day at 25 °C", () => expect(lossFraction(25, 24)).toBeCloseTo(0.05));
  it("doubles the rate at +10 °C", () => expect(lossFraction(35, 24)).toBeCloseTo(0.1));
  it("is zero with no time and never reaches 1", () => {
    expect(lossFraction(25, 0)).toBe(0);
    expect(lossFraction(60, 2400)).toBeLessThanOrEqual(1);
  });
});

describe("distance and money", () => {
  it("never counts a trip shorter than the minimum", () => {
    expect(roadKm(origin, origin)).toBe(DEFAULTS.minKm);
  });
  it("is revenue on sellable quintals minus freight", () => {
    const r = netReturn(2000, 3, 100, 25, 0);
    expect(r.freight).toBe(100 * DEFAULTS.ratePerKm);
    expect(r.net).toBeCloseTo(2000 * 30 * (1 - r.loss) - r.freight);
  });
  it("needs a second truck above capacity", () => {
    expect(netReturn(2000, 4, 100, 25, 0).freight).toBe(2 * 100 * DEFAULTS.ratePerKm);
  });
});

describe("loadMarkets", () => {
  it("drops a market whose district has no location", () => {
    expect(load(mk("nowhere", [[0, 2000]]))).toEqual([]);
  });
  it("drops retail farmers' bazaars, which cannot take a truckload", () => {
    expect(load(mk("near", [[0, 9000]], "Chengalpet(Uzhavar Sandhai )"), mk("near", [[0, 9000]], "Rythu Bazar"))).toEqual([]);
  });
  it("keeps same-named markets in different districts apart", () => {
    const ids = load(mk("near", [[0, 1]], "Main"), mk("far", [[0, 1]], "Main")).map((x) => x.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("trend and confidence", () => {
  const pts = (...p) => p.map((price) => ({ price }));
  it("compares the latest price with the earlier median", () => {
    expect(trend(pts(1000, 1000, 1000, 1200))).toBeCloseTo(0.2);
    expect(trend(pts(1000))).toBe(0);
  });
  it("is low for thin or old data and high for fresh long data", () => {
    expect(confidence(pts(1, 2), 0)).toBe("low");
    expect(confidence(pts(1, 2, 3), 5)).toBe("low");
    expect(confidence(pts(1, 2, 3), 0)).toBe("medium");
    expect(confidence(pts(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), 1)).toBe("high");
  });
});

describe("rankMarkets", () => {
  const top = (markets, extra = {}) => rankMarkets({ ...lot, markets, ...extra })[0].market;
  it("prefers the nearer market when the far price is only slightly higher", () => {
    expect(top(load(mk("near", [[0, 2000]]), mk("far", [[0, 2100]])))).toBe("near");
  });
  it("switches to the nearer market when the day gets hot", () => {
    const markets = load(mk("near", [[0, 2000]]), mk("far", [[0, 2170]]));
    expect(top(markets, { tempC: 20 })).toBe("far");
    expect(top(markets, { tempC: 42 })).toBe("near");
  });
  it("ignores future and stale prices", () => {
    expect(rankMarkets({ ...lot, markets: load(mk("near", [[-1, 9000]]), mk("far", [[18, 9000]])) })).toEqual([]);
  });
  it("gives a cautious value below the typical one when prices have been lower", () => {
    const [r] = rankMarkets({ ...lot, markets: load(mk("near", [[2, 1000], [1, 2000], [0, 2000]])) });
    expect(r.cautious).toBeLessThan(r.net);
  });
  it("recommends the best market with enough data, not a higher one with little", () => {
    const markets = load(mk("near", [[2, 1900], [1, 1950], [0, 2000]]), mk("far", [[0, 9000]]));
    const ranked = rankMarkets({ ...lot, markets });
    expect(ranked[0].market).toBe("far");
    expect(recommend(ranked).market).toBe("near");
  });
  it("never shows a cautious value above the typical one", () => {
    const [r] = rankMarkets({ ...lot, markets: load(mk("near", [[2, 3000], [1, 3000], [0, 1000]])) });
    expect(r.cautious).toBeLessThanOrEqual(r.net);
  });
  it("skips a price that never changes, and a market beyond the distance limit", () => {
    const same = load(mk("near", [[2, 4166], [1, 4166], [0, 4166]]));
    expect(rankMarkets({ ...lot, markets: same })).toEqual([]);
    expect(rankMarkets({ ...lot, markets: load(mk("far", [[0, 2000]])) }, { ...DEFAULTS, maxKm: 100 })).toEqual([]);
  });
});
