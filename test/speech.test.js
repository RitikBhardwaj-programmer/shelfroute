import { describe, expect, it } from "vitest";
import { chunks, pickVoice } from "../src/speech.js";

describe("speech", () => {
  it("splits into short pieces without losing the last words", () => {
    const text = "हाँ, आपकी आवाज़ आ रही है। कितने क्रेट हैं, बताइए।";
    expect(chunks(text).join(" ")).toBe(text);
    expect(chunks(text).at(-1)).toBe("बताइए।");
  });
  it("does not split a number", () => {
    expect(chunks("Keep ₹16,678 at 2.5 km")).toEqual(["Keep ₹16,678 at 2.5 km"]);
  });
  it("prefers a natural voice in the right language", () => {
    const voices = [
      { name: "Microsoft Kalpana", lang: "hi-IN" },
      { name: "Google हिन्दी", lang: "hi-IN" },
      { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
      { name: "Microsoft Neerja Online (Natural)", lang: "en-IN" },
    ];
    expect(pickVoice(voices, "hi").name).toContain("Swara");
    expect(pickVoice([], "hi")).toBeUndefined();
  });
});
