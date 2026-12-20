# ShelfRoute

**Send the lot where it keeps the most money, not where the price looks highest.**

ShelfRoute ranks tomato mandis across India (those in the government price data) by the money a grower group is likely to keep after freight and spoilage. Built for Adaptics, the open innovation hackathon by Makers Need More (domain: agricultural supply chain).

**Live demo:** https://shelfroute-997806362407.asia-south1.run.app

![ShelfRoute on a desktop: the recommended market, what is likely kept, and where the money goes](docs/desktop.png)

![The farmer screen on a phone: speak, choose, and get one answer](docs/phone.png)

## The problem

A Farmer Producer Organisation (FPO) with a harvested lot must pick a market today. A far market with a higher price can earn less than a near one, because freight costs money and tomatoes spoil with heat and time. NABCONS (2022) puts tomato losses at 8.37% in farm operations and 3.25% at market level ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2151371)).

## For the farmer

- The first screen is in Hindi, with one speak button, crates instead of tonnes, price per kilo and one answer read aloud. "More details" shows the full table and assumptions.
- Hands-free conversation: it asks for a missing district or crate count, listens again after each reply, keeps context for follow-ups, and stops on "bas" or silence.
- Voice uses the browser's speech features (best in Chrome). Questions are understood by built-in rules, or by Gemini on Vertex AI when the server runs on Google Cloud.
- Open questions ("why that market?") go to Gemini with the calculated figures. A reply that states a figure of 100 or more that is not in them is thrown away.
- To understand a question, Gemini only extracts place, quantity and day. Every price and rupee figure comes from the ranking code, so the model cannot invent one.
- With Gemini on, the question text is sent to Google. The server stores nothing and limits requests per day.
- One crate is assumed to be 25 kg.

## Features

- Pick any state and district with tomato trade, or use your location. Sales across state borders are included.
- Today's temperature at the starting point is filled in from the weather.
- One clear answer: where to send the lot, and what you are likely to keep.
- Bars show what each market leaves you, and what freight and spoilage take.
- Price trend and a confidence label for every market, with a warning on thin or old data.
- Share the decision on WhatsApp.
- English and Hindi, light and dark.
- Every assumption is visible and editable.

## How it works

```
spoiled fraction = 1 - (1 - daily loss)^(hours / 24)
daily loss       = loss at 25 °C × Q10^((temp - 25) / 10)
net return       = latest modal price × quintals × (1 - spoiled fraction) - freight
```

The ranking runs in the browser on a stored price snapshot (`public/data.json`). No account. A small server (`server.js`) serves the app and, on Google Cloud, asks Gemini to understand free-form questions.

## Backtest

`npm run backtest` picks a market using only earlier prices, then scores the pick with the price that market actually reported on the day. It compares this with always selling at the nearest market.

Latest run: 3,120 three-tonne lots from 60 starting districts, 29 October to 19 December 2026, at 28 °C. The pick kept a mean of ₹10,562 more per tonne (median ₹10,259) than the nearest market. It did better in 2,481 lots, the same in 394 and worse in 245.

**One limit of this test:** only markets that reported a price on the scoring day could be chosen, which nobody knows in advance. In 875 of 3,120 lots (28%) the app's first pick did not report that day, and the test used the next market that did.

Read it with care: spoilage and freight are modelled, not measured. The stale-price and distance rules were added after looking at the data, and grade differences between markets may explain part of the gap.

## Data and services

- Prices: Variety-wise Daily Market Prices (Agmarknet, Directorate of Marketing and Inspection) through [data.gov.in](https://data.gov.in).
- District locations: © OpenStreetMap contributors, through Nominatim.
- Weather: [Open-Meteo](https://open-meteo.com). The starting point (rounded to about 1 km) is sent to get the temperature.

Refresh the data with your own data.gov.in key: set `DATAGOV_API_KEY`, then run `py -3 scripts/build_data.py`.

## Run it

```
npm install
npm run dev
npm test
```

## Limits

- Spoilage rate, Q10, freight rate and speed are assumptions that need field validation.
- Each market sits at its district's point. Distances are straight-line × a road factor, at least 15 km.
- A price is the latest reported one, up to 7 days old. It is not a forecast.
- Prices below ₹200 a quintal are dropped as likely unit or entry errors.
- The recommendation skips markets with little or old data; they stay in the table, marked low confidence.
- Markets whose price never changes over three or more days are left out, as they look like stale entries. Trips over 300 km are left out by default.
- Farmers' retail bazaars (Uzhavar Sandhai, Rythu Bazar and similar) are left out: they sell at retail prices to households and take only local growers.
- Grades and varieties are not separated, so price gaps between markets can overstate the real gain.
- No market capacity: if many lots go to one mandi, its price can fall.
- Tomato only.

The first idea deck planned a Python service. The prototype runs the ranking in the browser instead, and uses a small server only for the app files and the optional Gemini step.
