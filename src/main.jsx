import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DEFAULTS, dayLabel, loadMarkets, rankMarkets, recommend } from "./engine.js";
import { Bars, DotMap, Sparkline, rupees } from "./charts.jsx";
import { TEXT } from "./i18n.js";
import Farmer from "./Farmer.jsx";
import "./style.css";

// [key in DEFAULTS, display scale]
const ASSUMPTIONS = [
  ["dailyLossAt25", 100], ["q10", 1], ["ratePerKm", 1], ["truckTonnes", 1],
  ["roadFactor", 1], ["speedKmph", 1], ["handlingHours", 1], ["maxKm", 1],
];
const START = "Karnataka|Kolar";

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [lang, setLang] = useState(() => localStorage.getItem("lang") ?? "hi");
  const [mode, setMode] = useState(() => (location.hash === "#details" ? "details" : "simple"));
  const [place, setPlace] = useState(START);
  const [here, setHere] = useState(null); // device location, if the user asks
  const [tonnes, setTonnes] = useState(3);
  const [temp, setTemp] = useState(28);
  const [liveTemp, setLiveTemp] = useState(false);
  const [delay, setDelay] = useState(0);
  const [params, setParams] = useState(DEFAULTS);
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);

  // Light or dark: the saved choice, otherwise the device setting.
  const [theme, setTheme] = useState(
    () => localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    setTheme(next);
  };

  useEffect(() => {
    fetch("./data.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then(setData)
      .catch((e) => setError(`Could not load prices (${e.message}). Reload the page.`));
  }, []);

  const model = useMemo(() => {
    if (!data) return null;
    const markets = loadMarkets(data);
    const today = markets.reduce((max, m) => Math.max(max, m.points.at(-1).day), 0);
    const states = {};
    for (const key of Object.keys(data.districts).sort()) {
      const [s, d] = key.split("|");
      (states[s] ??= []).push(d);
    }
    return { markets, today, states };
  }, [data]);

  const [state, district] = place.split("|");
  const origin = useMemo(() => {
    if (here) return here;
    const at = data?.districts[place];
    return at && { lat: at[0], lon: at[1] };
  }, [data, place, here]);

  // Current temperature where the lot starts (Open-Meteo, no key).
  const weather = useRef(null);
  useEffect(() => {
    if (!origin) return undefined;
    const stop = new AbortController();
    weather.current = stop; // the slider aborts this so a late reply cannot overwrite the user
    setLiveTemp(false);
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${origin.lat.toFixed(2)}&longitude=${origin.lon.toFixed(2)}&current=temperature_2m`, { signal: stop.signal })
      .then((r) => r.json())
      .then((w) => {
        const now = w?.current?.temperature_2m;
        if (Number.isFinite(now)) {
          setTemp(Math.round(Math.min(45, Math.max(10, now))));
          setLiveTemp(true);
        }
      })
      .catch(() => {}); // the slider still works without weather
    return () => stop.abort();
  }, [origin]);

  const ranked = useMemo(() => {
    const qty = Number(tonnes);
    if (!model || !origin || !(qty > 0 && params.truckTonnes > 0 && params.speedKmph > 0)) return [];
    return rankMarkets({ markets: model.markets, origin, tonnes: qty, tempC: Number(temp), delayHours: Number(delay), today: model.today }, params)
      .map((r) => ({ ...r, tonnesQ: qty * 10 }));
  }, [model, origin, tonnes, temp, delay, params]);

  // Best market for today, tomorrow and the day after, for "what if I wait?".
  const byDay = useMemo(() => {
    const qty = Number(tonnes);
    if (!model || !origin || !(qty > 0 && params.truckTonnes > 0 && params.speedKmph > 0)) return [];
    return [0, 24, 48].map((delayHours) =>
      recommend(rankMarkets({ markets: model.markets, origin, tonnes: qty, tempC: Number(temp), delayHours, today: model.today }, params)));
  }, [model, origin, tonnes, temp, params]);

  const best = recommend(ranked);
  const nearest = ranked.length ? ranked.reduce((a, b) => (b.km < a.km ? b : a)) : null;

  const share = best && t.shareText({
    tonnes, market: best.market, district: best.district, km: Math.round(best.km), price: rupees(best.price),
    date: dayLabel(best.day), net: rupees(best.net), freight: rupees(best.freight), loss: (best.loss * 100).toFixed(1),
  });
  // How old the snapshot is for someone opening the demo later.
  const staleDays = model ? Math.floor(Date.now() / 86400000) - model.today : 0;

  const locate = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) => setHere({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => setError(t.noLocation),
    );
  const choose = (value) => {
    setHere(null);
    setError("");
    setPlace(value);
  };

  return (
    <>
      <header className="top">
        <div>
          <h1>Shelf<span>Route</span></h1>
          <p>{t.tagline}</p>
        </div>
        <div className="lang">
          <button onClick={() => setMode(mode === "simple" ? "details" : "simple")}>{mode === "simple" ? t.details : t.simple}</button>
          <button onClick={toggleTheme}>{theme === "dark" ? `☀ ${t.light}` : `☾ ${t.dark}`}</button>
          <span role="group" aria-label="Language">
            <button aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
            <button aria-pressed={lang === "hi"} onClick={() => setLang("hi")}>हिन्दी</button>
          </span>
        </div>
      </header>

      {mode === "simple" ? (
        <>
          {error && <p className="farmer card" role="alert">{error}</p>}
          {!data && !error && <p className="farmer card">{t.loading}</p>}
          {staleDays > 2 && <p className="farmer card" role="status">{t.old(dayLabel(model.today), staleDays)}</p>}
          <Farmer
            lang={lang} model={model} place={place} choosePlace={choose} tonnes={tonnes} setTonnes={setTonnes}
            delay={delay} setDelay={setDelay} best={best} nearest={nearest} truckKg={params.truckTonnes * 1000} share={share} ranked={ranked} byDay={byDay} temp={temp}
          />
        </>
      ) : (
      <main>
        <aside className="card">
          <h2>{t.lot}</h2>
          {model && (
            <>
              <label>
                <span>{t.state}</span>
                <select value={state} onChange={(e) => choose(`${e.target.value}|${model.states[e.target.value][0]}`)}>
                  {Object.keys(model.states).map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label>
                <span>{t.district}</span>
                <select value={district} onChange={(e) => choose(`${state}|${e.target.value}`)}>
                  {model.states[state]?.map((d) => <option key={d}>{d}</option>)}
                </select>
              </label>
              <button className="ghost" aria-pressed={!!here} onClick={locate}>◎ {t.locate}</button>
            </>
          )}
          <label>
            <span>{t.tonnes}</span>
            <input type="number" min="0.1" step="0.5" value={tonnes} onChange={(e) => setTonnes(e.target.value)} />
          </label>
          <label>
            <span>{t.temp}: <b>{temp} °C</b></span>
            <input type="range" min="10" max="45" value={temp} onChange={(e) => { weather.current?.abort(); setTemp(Number(e.target.value)); setLiveTemp(false); }} />
            <small>{liveTemp ? t.liveTemp : t.manualTemp}</small>
          </label>
          <label>
            <span>{t.delay}: <b>{delay} {t.hours}</b></span>
            <input type="range" min="0" max="72" step="6" value={delay} onChange={(e) => setDelay(Number(e.target.value))} />
          </label>
          {model && <DotMap markets={model.markets} origin={origin} best={best} label={t.map} />}
          {model && <small>{model.markets.length} {t.map} · {dayLabel(model.today)} · Agmarknet (data.gov.in)</small>}
        </aside>

        <div className="results">
          {error && <p className="card" role="alert">{error}</p>}
          {staleDays > 2 && <p className="card" role="status">{t.old(dayLabel(model.today), staleDays)}</p>}
          {!data && !error && <p className="card">{t.loading}</p>}
          {data && !best && <p className="card">{t.none}</p>}

          {best && (
            <>
              <section className="answer" aria-live="polite">
                <p className="kicker">{t.best}</p>
                <h2>{best.market}</h2>
                <p className="where">{best.district}, {best.state}</p>
                <p className="big">{rupees(best.net)} <small>{t.kept}</small></p>
                <p className="gain">
                  {nearest.id === best.id ? t.nearestBest : `+${rupees(best.net - nearest.net)} ${t.more} (${nearest.market})`}
                </p>
                <dl>
                  <div><dt>{t.distance}</dt><dd>{Math.round(best.km)} km</dd></div>
                  <div><dt>{t.price}</dt><dd>{rupees(best.price)} <small>{dayLabel(best.day)}</small></dd></div>
                  <div><dt>{t.freight}</dt><dd>{rupees(best.freight)}</dd></div>
                  <div><dt>{t.spoilage}</dt><dd>{(best.loss * 100).toFixed(1)}%</dd></div>
                  <div><dt>{t.cautious}</dt><dd>{rupees(best.cautious)}</dd></div>
                  <div><dt>{t.confidence}</dt><dd>{t[best.confidence]}</dd></div>
                </dl>
                {best.confidence === "low" && <p className="warn" role="note">⚠ {t.check}</p>}
                <a className="share" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">{t.share}</a>
              </section>

              <section className="card">
                <h2>{t.compare}</h2>
                <Bars rows={ranked.slice(0, 5)} labels={t} />
              </section>

              <section className="card">
                <h2>{t.all} ({ranked.length})</h2>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr><th>{t.market}</th><th>{t.keptShort}</th><th>{t.price}</th><th>{t.trend}</th><th>{t.distance}</th><th>{t.reported}</th><th>{t.confidence}</th></tr>
                    </thead>
                    <tbody>
                      {ranked.slice(0, 15).map((r) => (
                        <tr key={r.id}>
                          <th scope="row">{r.market}<small>{r.district}, {r.state}</small></th>
                          <td><b>{rupees(r.net)}</b></td>
                          <td>{rupees(r.price)}</td>
                          <td>
                            <Sparkline history={r.history} />
                            <small>{r.trend > 0.02 ? "▲" : r.trend < -0.02 ? "▼" : "▬"} {Math.abs(r.trend * 100).toFixed(0)}%</small>
                          </td>
                          <td>{Math.round(r.km)} km</td>
                          <td>{dayLabel(r.day)}</td>
                          <td><span className={`pill ${r.confidence}`}>{t[r.confidence]}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          <details className="card">
            <summary>{t.assumptions}</summary>
            <div className="grid">
              {ASSUMPTIONS.map(([key, scale]) => (
                <label key={key}>
                  <span>{t.fields[key]}</span>
                  <input type="number" min="0" step="any" value={+(params[key] * scale).toFixed(4)}
                    onChange={(e) => setParams((p) => ({ ...p, [key]: Math.max(0, Number(e.target.value)) / scale }))} />
                </label>
              ))}
            </div>
            <button className="ghost" onClick={() => setParams(DEFAULTS)}>{t.reset}</button>
          </details>
          <p className="note">{t.advice}</p>
        </div>
      </main>
      )}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
