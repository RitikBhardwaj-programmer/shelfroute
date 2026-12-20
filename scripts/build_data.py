"""Build public/data.json: all-India tomato prices per mandi, with district locations.

Prices: data.gov.in (Agmarknet). Needs DATAGOV_API_KEY for 1,000 rows per call.
Locations: OpenStreetMap Nominatim, one district per second, cached in scripts/districts.json.
"""
import json, os, re, statistics, sys, time, urllib.parse, urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "scripts" / "raw.json"          # not committed
CACHE = ROOT / "scripts" / "districts.json"  # committed
OUT = ROOT / "public" / "data.json"
KEY = os.environ.get("DATAGOV_API_KEY", "")
BASE = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24"
DAYS = int(os.environ.get("DAYS", "60"))
AGENT = "ShelfRoute-hackathon-prototype/0.1"


def get(url, tries=4, timeout=60):
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=timeout) as r:
                return json.load(r)
        except Exception as e:  # never print the URL: it holds the key
            print("retry", attempt, type(e).__name__, flush=True)
            time.sleep(3 * (attempt + 1))
    return None


def day_of(s):
    d, m, y = s.split("/")
    return date(int(y), int(m), int(d))


def fetch_prices():
    if not KEY:
        sys.exit("Set DATAGOV_API_KEY first.")
    rows, offset, cutoff = [], 0, None
    while True:
        q = urllib.parse.urlencode({"api-key": KEY, "format": "json", "limit": 1000, "offset": offset,
                                    "filters[Commodity]": "Tomato", "sort[Arrival_Date]": "desc"})
        d = get(f"{BASE}?{q}")
        if d is None or not d.get("records"):
            break
        batch = d["records"]
        cutoff = cutoff or max(day_of(r["Arrival_Date"]) for r in batch) - timedelta(days=DAYS)
        rows += [[r["State"], r["District"], r["Market"], r["Arrival_Date"], r["Modal_Price"]]
                 for r in batch if day_of(r["Arrival_Date"]) > cutoff]
        offset += 1000
        print("rows", len(rows), "oldest", batch[-1]["Arrival_Date"], flush=True)
        if day_of(batch[-1]["Arrival_Date"]) <= cutoff:
            break
    if d is None or not rows:
        sys.exit("Download failed; kept the old files.")
    RAW.write_text(json.dumps(rows), encoding="utf-8")
    return rows


# Agmarknet spellings that the map service does not recognise.
ALIASES = {
    "Kaimur/Bhabhua": "Kaimur", "Munghair": "Munger", "West Chambaran": "Pashchim Champaran",
    "Banaskanth": "Banaskantha", "Jhajar": "Jhajjar", "Sirmore": "Sirmaur", "Thirssur": "Thrissur",
    "Badwani": "Barwani", "Singroli": "Singrauli", "Amarawati": "Amravati",
    "Chattrapati Sambhajinagar": "Aurangabad", "Delhi": "New Delhi", "Mayurbhanja": "Mayurbhanj",
    "Nowarangpur": "Nabarangpur", "Tarntaran": "Tarn Taran", "Kannyiakumari": "Kanyakumari",
    "Thiruchirappalli": "Tiruchirappalli", "Unokoti": "Kailashahar", "Ambedkarnagar": "Ambedkar Nagar",
    "Farukhabad": "Farrukhabad", "Khiri (Lakhimpur)": "Lakhimpur Kheri", "Pillibhit": "Pilibhit",
    "Dehradoon": "Dehradun", "Udhamsinghnagar": "Udham Singh Nagar", "Sounth 24 Parganas": "South 24 Parganas",
}


def geocode(state, district):
    state = "Kerala" if state == "Keralam" else "Delhi" if state == "NCT of Delhi" else state
    name = ALIASES.get(district) or re.sub(r"\(.*?\)", "", district).strip()
    for query in (f"{name} district, {state}, India", f"{name}, {state}, India"):
        q = urllib.parse.urlencode({"q": query, "format": "json", "limit": 1, "countrycodes": "in"})
        hit = get(f"https://nominatim.openstreetmap.org/search?{q}", tries=2, timeout=20)
        time.sleep(1.1)
        if hit:
            return [round(float(hit[0]["lat"]), 3), round(float(hit[0]["lon"]), 3)]
    return None


def main():
    rows = json.loads(RAW.read_text("utf-8")) if RAW.exists() and "--reuse" in sys.argv else fetch_prices()
    cache = json.loads(CACHE.read_text("utf-8")) if CACHE.exists() else {}
    wanted = sorted({(s, d) for s, d, *_ in rows})
    for i, (state, district) in enumerate(wanted):
        key = f"{state}|{district}"
        if not cache.get(key):
            cache[key] = geocode(state, district)
            if i % 20 == 0:
                print("geocoded", i, "of", len(wanted), flush=True)
                CACHE.write_text(json.dumps(cache), encoding="utf-8")
    CACHE.write_text(json.dumps(cache, indent=0, ensure_ascii=False), encoding="utf-8")

    markets = {}
    for state, district, market, when, price in rows:
        # Below Rs 200 a quintal (Rs 2 a kg) is assumed to be a unit or entry error.
        if float(price) >= 200 and cache.get(f"{state}|{district}"):
            markets.setdefault((state, district, market), {}).setdefault(day_of(when), []).append(float(price))
    out = {
        "districts": {k: v for k, v in cache.items() if v and tuple(k.split("|")) in wanted},
        "markets": [
            {"s": s, "d": d, "m": m,
             "p": [[(day - date(1970, 1, 1)).days, round(statistics.median(v))] for day, v in sorted(days.items())]}
            for (s, d, m), days in sorted(markets.items())
        ],
    }
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    missing = [f"{s}|{d}" for s, d in wanted if not cache.get(f"{s}|{d}")]
    print("markets", len(out["markets"]), "districts", len(out["districts"]), "unlocated", len(missing), missing[:10])


if __name__ == "__main__":
    main()
