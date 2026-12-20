// Reads text aloud with the browser's own voices.

// Short pieces: some browser voices stop partway through a longer utterance.
export const chunks = (text) => String(text).split(/(?<=[।.?!,])\s+/).filter(Boolean);

// Prefer a natural-sounding voice over the robotic default.
export function pickVoice(voices, lang) {
  const score = (v) => (/natural/i.test(v.name) ? 2 : /google/i.test(v.name) ? 1 : 0);
  return voices.filter((v) => v.lang.replace("_", "-").startsWith(lang)).sort((a, b) => score(b) - score(a))[0];
}

let queue = []; // kept referenced, or Chrome can drop an utterance before it ends

export function hush() {
  queue = [];
  globalThis.speechSynthesis?.cancel();
}

// onDone runs when the last piece has been spoken, not when speech is cancelled.
export function speak(text, lang, onDone) {
  if (!globalThis.speechSynthesis) return onDone?.();
  speechSynthesis.cancel();
  const voice = pickVoice(speechSynthesis.getVoices(), lang);
  queue = chunks(text).map((part) => {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = lang === "hi" ? "hi-IN" : "en-IN";
    if (voice) u.voice = voice;
    return u;
  });
  const last = queue.at(-1);
  if (last && onDone) last.onend = () => queue.includes(last) && onDone();
  queue.forEach((u) => speechSynthesis.speak(u));
}

globalThis.speechSynthesis?.getVoices(); // the list loads lazily; ask early
