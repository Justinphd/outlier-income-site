# outlierincome.com

Static Astro site. `scripts/build_data.py` turns the raw NEOS and SEC files into JSON, and every chart is drawn to SVG at build time.

## Run it
```bash
npm install
npm run dev        # run `npm run data` once first
npm run build      # data, then site, into dist/
npm run screens    # screenshots of dist/ into screens/
```
Tests need pytest: `python3.11 -m venv .venv && .venv/bin/pip install pytest`, then `npm test`.

## Update the data
Put each new file in `data/raw/neos/daily/` as `NEOS YYYY-MM-DD.csv`. Payouts use the newest `data/raw/neos/distributions*.csv`, so dated copies such as `distributions 2027-01-20.csv` work. The build stops on bad data and warns about missing trading days.

## Turn on another fund
Set `page: true` in `data/funds.yaml`. The page wording and ladder are written for SPYI, so other funds need their own copy first.

## Rules
- No EODHD or Yahoo data, and nothing computed from it.
- Index levels are implied from NEOS's own option marks (SPX from XSPI, NDX from XQQI).
- `YOUTUBE_URL` in `src/lib/config.ts` switches on the subscribe button.
