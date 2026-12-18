# Caffeine Calculator

Track your caffeine and see how much is in your system now, and how much will still be there at bedtime.

Live: https://caffeinecalculator.github.io

## Features

- **Now, today and bedtime at a glance.** Current level, today's total against your daily limit, and a projection for bedtime.
- **Sleep tips.** Tells you when you'll drop below your sleep level and the latest time for another coffee.
- **Timeline chart.** 24 or 48 hours, with now and bedtime marked. Drag or hover to read any point.
- **50+ drinks** across coffee, tea, energy drinks, soft drinks and more, plus search. Every amount can be edited before adding.
- **My drinks.** Save custom drinks. Recent drinks appear as one-tap quick adds.
- **Edit and delete** any entry, with undo.
- **Last 7 days** totals and history.
- **Settings.** Bedtime, daily limit (400 mg or 200 mg for pregnancy), sleep level, caffeine half-life, 12/24 h clock.
- **Backup.** Export and import your data as JSON.
- **Works offline** and can be added to your home screen. Light and dark mode.
- **Private.** Data stays in your browser's local storage. No tracking, no external requests.

## How it works

Each drink is absorbed over roughly 45 minutes and then cleared exponentially:

```
amount(t) = dose × ka / (ka − ke) × (e^(−ke·t) − e^(−ka·t))
ke = ln 2 / half-life    ka = 5 per hour
```

The total is the sum over all drinks. Half-life defaults to 5 hours and can be changed in settings (2 to 10 hours).

It's a rough model and not medical advice. Weight, genetics, pregnancy, medication, smoking and liver function all affect how fast you clear caffeine.

## Run locally

No build step and no dependencies.

```bash
git clone https://github.com/caffeinecalculator/caffeinecalculator.github.io.git
cd caffeinecalculator.github.io
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly also works, but the offline service worker only runs over http(s).

## Files

- `index.html` markup
- `styles.css` styles
- `app.js` app logic, drink list and chart
- `sw.js` offline cache
- `manifest.webmanifest`, `icon*.png`, `icon.svg` install metadata and icons

## Licence

MIT, see [LICENSE](LICENSE).
