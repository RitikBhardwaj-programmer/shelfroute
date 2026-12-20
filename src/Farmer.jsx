import React, { useEffect, useRef, useState } from "react";
import { CRATE_KG, converse, needsAI, parseCount, parseQuestion, reply } from "./assistant.js";
import { rupees } from "./charts.jsx";
import { hush, speak } from "./speech.js";
import VoiceBars from "./VoiceBars.jsx";
import { buildFacts, grounded, isOpen } from "./chat.js";

const T = {
  hi: {
    ask: "बोलकर पूछें", example: "जैसे: “कोलार से 20 क्रेट टमाटर कल कहाँ बेचूँ?”",
    type: "या यहाँ लिखें", send: "पूछें", heard: "आपने कहा", thinking: "समझ रहा हूँ…",
    where: "आप कहाँ हैं?", howMuch: "कितने क्रेट?", when: "कब भेजेंगे?", today: "आज", tomorrow: "कल", dayAfter: "परसों",
    sellAt: "यहाँ बेचें", inHand: "हाथ में आएँगे", perKilo: "प्रति किलो", away: "किमी दूर",
    sure: "✔ पक्का भाव", call: "☎ पहले फ़ोन करें", listen: "🔊 सुनें", share: "WhatsApp पर भेजें", less: "एक कम", more: "एक ज़्यादा",
    stop: "रोकें", starting: "रुकिए…", speakNow: "अब बोलिए, सुन रहा हूँ", speaking: "मैं बोल रहा हूँ", interrupt: "🎤 अभी बोलें", bye: "ठीक है। आपकी फ़सल अच्छे दाम पर बिके।", askKey: "आप किस ज़िले में हैं?", askKg: "कितने क्रेट टमाटर हैं?", again: "माफ़ कीजिए, समझ नहीं आया।", noMic: "इस ब्राउज़र में आवाज़ नहीं चलती। नीचे लिखें या Chrome खोलें।", bot: "जवाब", hello: "हाँ, आपकी आवाज़ आ रही है। अपना ज़िला और कितने क्रेट हैं, बताइए।", missed: "मैं समझ नहीं पाया। ऐसे पूछें: कोलार से 20 क्रेट कहाँ बेचूँ?",
  },
  en: {
    ask: "Ask by voice", example: "For example: “Where do I sell 20 crates from Kolar tomorrow?”",
    type: "Or type here", send: "Ask", heard: "You said", thinking: "Understanding…",
    where: "Where are you?", howMuch: "How many crates?", when: "When will you send?", today: "Today", tomorrow: "Tomorrow", dayAfter: "Day after",
    sellAt: "Sell at", inHand: "money in hand", perKilo: "a kilo", away: "km away",
    sure: "✔ Reliable price", call: "☎ Phone first", listen: "🔊 Listen", share: "Share on WhatsApp", less: "One less", more: "One more",
    stop: "Stop", starting: "One moment…", speakNow: "Speak now, I am listening", speaking: "I am speaking", interrupt: "🎤 Talk now", bye: "All right. I hope you get a good price.", askKey: "Which district are you in?", askKg: "How many crates of tomatoes do you have?", again: "Sorry, I did not catch that.", noMic: "Voice does not work in this browser. Type below or open Chrome.", bot: "Answer", hello: "Yes, I can hear you. Tell me your district and how many crates.", missed: "I did not understand. Ask like this: where do I sell 20 crates from Kolar?",
  },
};


// Gemini understands free-form questions; the built-in rules are the fallback.
async function understand(text, places, awaiting) {
  const local = parseQuestion(text, places);
  if (!needsAI(text, local, awaiting)) return local;
  try {
    const r = await fetch("./api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return local;
    const ai = await r.json();
    const out = {};
    if (places.includes(ai.key)) out.key = ai.key;
    if (ai.kg > 0 && ai.kg <= 100000) out.kg = ai.kg;
    if ([0, 24, 48].includes(ai.delayHours)) out.delayHours = ai.delayHours;
    // What the rules read directly from the words wins over the model.
    return { ...out, ...local };
  } catch {
    return local;
  }
}

// Gemini's answer to an open question, or null so the set reply is used.
async function askChat(question, facts, history, lang) {
  try {
    const r = await fetch("./api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, facts, history, lang }),
      signal: AbortSignal.timeout(11000),
    });
    const { answer } = r.ok ? await r.json() : {};
    return answer && grounded(answer, facts) ? answer : null;
  } catch {
    return null;
  }
}

export default function Farmer({ ranked, byDay, temp, lang, model, place, choosePlace, tonnes, setTonnes, delay, setDelay, best, nearest, truckKg, share }) {
  const t = T[lang];
  const [phase, setPhase] = useState("idle"); // starting, listening, thinking, speaking
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [said, setSaid] = useState(""); // the spoken reply, also shown as text
  const [pending, setPending] = useState(false); // speak once the new answer is ready
  const rec = useRef(null);
  const [talking, setTalking] = useState(false); // hands-free: listen again after each reply
  const talk = useRef(false);
  const known = useRef({ key: false, kg: false });
  const awaiting = useRef(undefined);
  const listenRef = useRef(null);
  const turnId = useRef(0); // a newer turn or Stop cancels the one in progress
  const [open, setOpen] = useState(null); // an open question waiting for the new figures
  const history = useRef([]);
  const remember = (who, text) => (history.current = [...history.current, { who, text: text.slice(0, 300) }].slice(-6));
  const resume = () => talk.current && listenRef.current();
  const setTalk = (on) => { talk.current = on; setTalking(on); };
  const closeMic = () => {
    const r = rec.current;
    rec.current = null;
    r?.abort();
  };
  const say = (words, then = resume) => {
    closeMic(); // or it hears the app's own voice
    remember("app", words);
    setSaid(words);
    setPhase("speaking");
    speak(words, lang, () => { setPhase("idle"); then?.(); });
  };

  const [state, district] = place.split("|");
  const crates = Math.max(1, Math.round((Number(tonnes) * 1000) / CRATE_KG));
  const setCrates = (n) => (known.current.kg = true) && setTonnes((Math.max(1, n) * CRATE_KG) / 1000);
  const answer = model ? reply({ best, nearest, kg: Number(tonnes) * 1000, truckKg }, lang) : "";

  useEffect(() => {
    if (pending && answer) {
      say(answer);
      setPending(false);
    }
  }, [pending, answer, lang]);
  // Runs after the screen has the farmer's latest district, crates and day.
  useEffect(() => {
    if (!open) return;
    setOpen(null);
    const facts = buildFacts({
      district, state, crates, delay: Number(delay), temp, ranked, best, nearest, byDay, told: known.current,
    });
    askChat(open.text, facts, history.current, lang).then((words) => {
      if (open.id !== turnId.current) return;
      remember("farmer", open.text);
      say(words ?? open.fallback ?? answer);
    });
  }, [open]);
  useEffect(() => () => { talk.current = false; turnId.current++; closeMic(); hush(); }, []);

  const handle = async (text) => {
    if (!text.trim() || !model) return;
    setHeard(text);
    closeMic();
    const mine = ++turnId.current;
    setPhase("thinking");
    const places = Object.entries(model.states).flatMap(([s, ds]) => ds.map((d) => `${s}|${d}`));
    const found = await understand(text, places, awaiting.current);
    if (mine !== turnId.current) return;
    if (!found.kg && awaiting.current === "kg") {
      const n = parseCount(text);
      if (n) found.kg = n * CRATE_KG;
    }
    if (found.key) choosePlace(found.key);
    if (found.kg) setTonnes(found.kg / 1000);
    if (found.delayHours !== undefined) setDelay(found.delayHours);
    setNote("");
    const turn = converse({ known: known.current, awaiting: awaiting.current, found, text });
    known.current = turn.known;
    awaiting.current = turn.awaiting;
    const question = turn.awaiting === "key" ? t.askKey : turn.awaiting === "kg" ? t.askKg : "";
    if (turn.kind === "stop") { setTalk(false); return say(t.bye, undefined); }
    if (turn.kind === "missed" || isOpen(text)) {
      const fallback = turn.kind === "answer" ? null : turn.kind === "missed" ? (question ? `${t.again} ${question}` : t.missed) : question || t.hello;
      return setOpen({ text, id: mine, fallback });
    }
    remember("farmer", text);
    if (turn.kind === "answer") return setPending(true);
    if (turn.kind === "hello") return say(question ? `${t.hello.split(/[।.]/)[0]}. ${question}` : t.hello);
    if (turn.kind === "missed") return say(question ? `${t.again} ${question}` : t.missed);
    say(question);
  };

  const listen = () => {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) return setNote(t.noMic);
    hush();
    closeMic();
    turnId.current++;
    let got = false;
    const r = new Recognition();
    r.lang = lang === "hi" ? "hi-IN" : "en-IN";
    r.interimResults = true; // show the words while the farmer is still speaking
    r.onaudiostart = () => rec.current === r && setPhase("listening");
    r.onresult = (e) => {
      const result = e.results[e.results.length - 1];
      if (result.isFinal === false) return setHeard(result[0].transcript);
      got = true;
      handle(result[0].transcript);
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      setPhase("idle");
      setTalk(false);
      if (e.error !== "no-speech") setNote(t.noMic); // silence just ends the conversation
    };
    r.onend = () => {
      if (rec.current !== r || got) return;
      setPhase("idle"); // the microphone closed with nothing heard
      setTalk(false);
    };
    rec.current = r;
    setNote("");
    setHeard("");
    setPhase("starting");
    r.start();
  };
  listenRef.current = listen;

  const toggle = () => {
    if (talk.current) {
      setTalk(false);
      turnId.current++;
      closeMic();
      hush();
      setPhase("idle");
    } else if (window.SpeechRecognition ?? window.webkitSpeechRecognition) {
      setTalk(true);
      setSaid("");
      listen();
    } else setNote(t.noMic);
  };

  return (
    <div className="farmer">
      <section className="card talk">
        {talking ? (
          <div className={`rec ${phase}`}>
            <p className="state" role="status">
              <span className="dot" aria-hidden="true" />
              {{ listening: t.speakNow, thinking: t.thinking, speaking: t.speaking }[phase] ?? t.starting}
            </p>
            {phase === "listening" && <VoiceBars />}
            <div className="actions">
              {phase === "speaking" && <button onClick={listen}>{t.interrupt}</button>}
              <button onClick={toggle}>⏹ {t.stop}</button>
            </div>
          </div>
        ) : (
          <>
            <button className="mic" onClick={toggle}>
              <span aria-hidden="true">🎤</span> {t.ask}
            </button>
            <p className="note">{t.example}</p>
          </>
        )}
        {heard && <p>{t.heard}: <b>{heard}</b></p>}
        {said && <p className="said" aria-live="polite">🔊 {t.bot}: {said}</p>}
        {note && <p className="warn" role="alert">{note}</p>}
        <form onSubmit={(e) => { e.preventDefault(); handle(typed); }}>
          <input aria-label={t.type} placeholder={t.type} value={typed} maxLength={300} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit">{t.send}</button>
        </form>
      </section>

      {model && (
        <section className="card steps">
          <fieldset>
            <legend>📍 {t.where}</legend>
            <select aria-label="State" value={state} onChange={(e) => (known.current.key = true) && choosePlace(`${e.target.value}|${model.states[e.target.value][0]}`)}>
              {Object.keys(model.states).map((s) => <option key={s}>{s}</option>)}
            </select>
            <select aria-label="District" value={district} onChange={(e) => (known.current.key = true) && choosePlace(`${state}|${e.target.value}`)}>
              {model.states[state]?.map((d) => <option key={d}>{d}</option>)}
            </select>
          </fieldset>
          <fieldset>
            <legend>🧺 {t.howMuch}</legend>
            <button type="button" aria-label={t.less} onClick={() => setCrates(crates - 10)}>−</button>
            <input type="number" min="1" aria-label={t.howMuch} value={crates} onChange={(e) => setCrates(Number(e.target.value))} />
            <button type="button" aria-label={t.more} onClick={() => setCrates(crates + 10)}>+</button>
          </fieldset>
          <fieldset>
            <legend>🚚 {t.when}</legend>
            {[[0, t.today], [24, t.tomorrow], [48, t.dayAfter]].map(([hours, label]) => (
              <button type="button" key={hours} aria-pressed={Number(delay) === hours} onClick={() => setDelay(hours)}>{label}</button>
            ))}
          </fieldset>
        </section>
      )}

      {best && best.net > 0 && (
        <section className="answer big-answer" aria-live="polite">
          <p className="kicker">{t.sellAt}</p>
          <h2>{best.market}</h2>
          <p>{best.district} · {Math.round(best.km)} {t.away} · {rupees(best.price / 100)} {t.perKilo}</p>
          <p className="big">{rupees(best.net)} <small>{t.inHand}</small></p>
          <p className="badge">{best.confidence === "low" ? t.call : t.sure}</p>
          <div className="actions">
            <button className="share" onClick={() => speak(answer, lang)}>{t.listen}</button>
            <a className="share" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">{t.share}</a>
          </div>
        </section>
      )}
      {model && !(best && best.net > 0) && <p className="card warn" role="alert">{answer}</p>}
    </div>
  );
}
