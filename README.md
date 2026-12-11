# Research Hub

Central financials research hub: a home page of tiles, one per research area, with config-driven dashboards behind them.

- `index.html` + `assets/hub.js` + `assets/hub.css`: static front end (hash router: `#/`, `#/macro`, `#/banks`, ...). Add `?r=1Y|5Y|10Y|Max` to set the lookback.
- `config/hub.json`: tile registry (title, icon, status `live` / `coming_soon`, description, planned views).
- `config/dashboards/<id>.json`: dashboard definition (FRED series + transform + format, sections and chart panels).
- `fetch_data.py`: pulls every series (series with `"source": "gdpnow"` come from the Atlanta Fed GDPNow tracking workbook, GDPTrackingModelDataAndForecasts.xlsx; needs `openpyxl`) for every live dashboard from the FRED fredgraph CSV (keyless; ALFRED fallback) into `data/<id>.json`. If a pull fails, the last good copy is kept and flagged STALE. Nothing is ever made up.
- `build_export.py`: writes `research-hub.html`, one self-contained file with all data inlined.
- `refresh.sh`: fetch + export, logs to `logs/refresh.log` (use this for scheduled refreshes).
- `serve.sh [port]`: serves locally in the background (default 8077).

## Prediction Markets (#/predictions)

`predictions.py` (called by `fetch_data.py` for configs with `"kind": "predictions"`) picks the top 12 most liquid macro / markets / geopolitical markets across Kalshi (public trade API v2) and Polymarket (Gamma + CLOB), recomputed every run: category/tag candidates, keyword allow-groups plus a deny-list, live outcomes only, ranked by 7-day volume (open interest tiebreak), with the same question on both venues merged. If either venue fails, the last good list is kept and flagged stale. Odds-only Action runs at 9:52 AM, 12:52 PM and 2:52 PM CT on weekdays, in addition to the 3 full runs.

## H.8 / H.6 Quarterly Data

H.8 uses domestically chartered commercial banks only (domestic total / large / small, FRED ...DCBW / ...LCBW / ...SCBW; large-bank C&I = domestic − small since FRED has no large C&I weekly series). Quarterly groups and growth5y rows carry a `bank` tag (D/L/S) and the page shows one group at a time via a shared Banks toggle; downloads include all three. `"quarterly"` in `config/dashboards/h8.json` drives the Quarterly Data table on #/h8, computed in `fetch_data.py` (`calc.quarter_averages`) from the series already pulled: quarter-average levels ($bn) of the weekly H.8 / monthly H.6 data, YoY vs the same quarter a year earlier, and compounded LQA ((avg_q/avg_q-1)^4 - 1). Partial quarters are flagged QTD per cell. Each data change also writes `data/h8-quarterly.csv` and `data/h8-quarterly.xlsx` (openpyxl), committed by the Action.

## Macro: non-FRED sources

Set per series with `"source"` in `config/dashboards/macro.json` (all keyless, fetched with curl):
- `gdpnow`: Atlanta Fed GDPNow tracking workbook (daily nowcast history).
- `clevnow`: Cleveland Fed Inflation Nowcasting chart JSON (`/-/media/files/webcharts/inflationnowcasting/nowcast_{month,quarter,year}.json`), the files the public page itself loads. One obs per target month/quarter = latest nowcast (final pre-release value for past targets); `obs_meta` carries the target, as-of date, m/m and pending flag. `"mode": "actual"` gives the released print. `nowcast_table` in a section renders every target still being nowcast.
- `tsa` (fetcher kept, NOT used: tsa.gov returns HTTP 403 to GitHub Actions runners, so it cannot refresh on schedule): TSA checkpoint travel numbers HTML table (current year plus 3 prior year pages); `avg7` = trailing 7-day average, `yoy` = vs the same 7 weekdays 364 days earlier.
- `dts`: Treasury Fiscal Data DTS API, deposits 'Taxes - Withheld Individual/FICA' (since 2023-02); `sum20` = rolling N-business-day sum (`window`, default 20), `yoy` = vs the window ending on the same date a year earlier.
A section's `"kpis"` list puts those KPI cards inside the section (and keeps them out of the top grid).

## Adding a dashboard
1. Create `config/dashboards/<id>.json` (copy `macro.json`). Transforms: `level`, `yoy`, `diff`, `div1000`. Formats: `pct1`, `pct2`, `pp2`, `k0`. Change units: `pp`, `bp`, `k`.
2. In `config/hub.json`, set that area's `status` to `live` and add `"dashboard": "config/dashboards/<id>.json"`.
3. Run `./refresh.sh`. No front-end code changes are needed for FRED-based dashboards.

## Publishing (GitHub Pages)
This folder is the git working copy of https://github.com/ehines12/research-hub, served at https://ehines12.github.io/research-hub/.
- `./publish.sh "message"`: pull any data commits from the Action, refresh, commit, push. Pages rebuilds in about 1-2 minutes.
- `.github/workflows/refresh-data.yml`: runs `fetch_data.py` on weekdays at 13:47, 16:07 and 21:17 UTC, and on demand (`gh workflow run refresh-data.yml`). It commits `data/*.json` only when something changed. `data/<id>.json` is rewritten only when FRED numbers change; `data/status.json` records each check time and series status.

## Embedded links
In `config/hub.json`, a link with `"embed": true` opens inside the hub at `#/<id>` in a full-height iframe, with an "Open in new tab" button. Only use this when the target site allows framing (no `X-Frame-Options: DENY/SAMEORIGIN` and no CSP `frame-ancestors` that excludes us). The FDIC QBP sends `X-Frame-Options: SAMEORIGIN`, so it stays an external link.

## H.8 / H.6 dashboard (#/h8)
`config/dashboards/h8.json`: Fed H.8 weekly bank balance sheet (deposits, loans by type, large/small domestic banks, deposit mix, securities, cash, total assets, borrowings) and H.6 monthly deposit mix / retail MMFs, all via FRED.
Moved from the Financials Dashboard on 2026-10-09 (rollback there: tag `pre-h8-move`). Derived series (`derived`), KPI tiles (`kpis`) and the summary table (`summary`) use `calc.py`, which uses the same formulas as the Financials Dashboard: YoY with on-or-before lookback, shares, contribution to YoY, H.6 savings+OCD -> MDLM splice, and 1W/1M/3M/1Y changes.
H.8 is released Fridays around 4:15 PM ET; the 21:17 UTC (4:17 PM CDT / 3:17 PM CST) weekday run is the first to catch it in CDT. In CST it falls just after the release.

## Geopolitics & Global Risk (`config/dashboards/geo.json`)

- **GPR** (Caldara-Iacoviello): daily (`data_gpr_daily_recent.xls`: GPRD, GPRD_ACT, GPRD_THREAT) and monthly (`data_gpr_export.xls`: GPR, GPRT, GPRA) from matteoiacoviello.com; source `gpr`, needs `xlrd`.
- **TPU** (Caldara et al.): `tpu_web_latest.xlsx`, sheets TPU_DAILY / TPU_MONTHLY; source `tpu`.
- **EPU** via FRED: USEPUINDXD, USEPUINDXM, GEPUCURRENT (global), EPUTRADE (trade-policy category).
- Cards (`stats: "risk"`): latest, 30-day (daily) / 3-month (monthly) average vs. trailing 1Y average, percentile of that average vs. full history.
- **IMF PortWatch** chokepoints: public ArcGIS `Daily_Chokepoints_Data` feature service (paged, 1000 rows/call); source `portwatch`. 7-day averages (`ma7`), last-year overlay (`ma7_ly`, +364 days); cards (`stats: "chokepoint"`) vs same dates last year and vs 2019-2022 same-date average. ~1 week publication lag.

## Treasury auctions (Macro, `auctions` block)

Fiscal Data `auctions_query` (notes/bonds incl. TIPS and FRNs) + TreasuryDirect `TA_WS/securities/upcoming`. Each auction is compared with the prior 6 of the same tenor (reopenings under original tenor) and flagged weak/strong on bid-to-cover (±0.10) and dealer takedown (±3 pp). No tails: when-issued yields are not freely available.

## WT monthly net flows (#/companies/WT)

`companies/nowcast/wt_monthly_flows.py` parses WisdomTree's "Reports Monthly Metrics for <Month>" press releases (ir.wisdomtree.com; found via the press-release listing, source URL stored per month) into `data/wt_monthly_flows.json` and `data/company-WT-monthly-flows.xlsx`, from Jan 2024. Stored as reported ($M, MTD column of the AUM rollforward: beginning AUM, net flows by asset class and total, market move, acquired AUM, ending/average AUM, WT's own annualized flow rate). Derived and labelled: organic growth = net flows / beginning AUM x 12, trailing 6-month averages (only when all 6 months are disclosed). Months without a release are left blank and listed. WisdomTree does not furnish these monthly releases on 8-K. Incremental and warn-only in the weekday refresh; output files are rewritten only when the data changes. `--full` re-fetches every month.

## LAZ quarterly KPIs and monthly AUM (#/companies/LAZ)

Quarterly (`companies/nowcast/laz_quarterly.py`, from Q1 2024): finds Lazard's Item 2.02 8-Ks on EDGAR (submissions API, User-Agent "Research Hines research@example.com"), parses the earnings release (Exhibit 99.1: Financial Advisory / Asset Management / Corporate adjusted net revenue, management, incentive and other fees, average AUM, adjusted comp and non-comp ratios, adjusted operating margin, adjusted EPS) and the matching 10-Q / 10-K MD&A (AUM rollforward by asset class: gross inflows/outflows, net flows, market, FX, acquisitions; managing-director headcount by segment; count of FA clients paying > $1M). Q4 flows by class = 10-K full year minus the Q3 10-Q nine months (calculated and flagged). A quarter is stored only if FA + AM + Corporate = firm adjusted revenue, each rollforward ties and classes sum to the total, and fees tie to AM adjusted revenue. Writes `companies/raw/laz_raw.json` and rebuilds `data/companies.json` / `data/company-LAZ.xlsx`. Incremental; `--full` re-parses every quarter. Calculated fields (fee rate in bps of average AUM, organic growth, FA LTM revenue, revenue per MD) are marked `*` / "calc" on the page. Known gaps: no FA split by practice (M&A vs restructuring vs private capital) is disclosed; asset classes changed in 2026 (Equity / FI / Other to Equity / FI / Multi Asset / Alternatives) without recast history; "management fees ex other" exists only for 2026 and the recast Q1-Q3 2025 comparatives; Q4 FA client counts are full-year only in the 10-K (blank).

Monthly (`companies/nowcast/laz_monthly_aum.py`, Nov 2024 onward): store `companies/raw/laz_monthly_raw.json` was seeded from Lazard's historical AUM table (exact $M). The weekday refresh checks PR Newswire for the next "Lazard Reports <Month> <Year> Assets Under Management" release and appends it: market, FX and net flows are stated only to $0.1B (stored with `rounded: true`, shown as ROUNDED), ending AUM is exact, and the month is rejected if components miss the change in ending AUM by more than $300M. Builds `data/laz_monthly_aum.json` and `data/company-LAZ-monthly-aum.xlsx` (flows % of beginning AUM, annualized organic growth, trailing 12/24-month sums, ranks). When Lazard posts the exact figures (IR site blocks scripts), update manually:

    python3 companies/nowcast/laz_monthly_aum.py --set 2026-11 --net -912 --mkt -3071 --fx -3329 [--acq 0] --src <url>

(example numbers; the command refuses values that don't tie to the change in ending AUM within $2M). `--offline` rebuilds the outputs from the store only.

## Bank M&A (#/bank-ma)
US bank & thrift whole-company acquisitions with aggregate deal value > $500M at announcement, **announced 2024-01-01 through 2026-11-11** (30 deals). Pre-2024 deals are deliberately held off the page (the builder asserts this).
- **Data**: `companies/bank_ma/deals_2024.json` and `companies/bank_ma/deals_2025_2026.json` are the curated deal files (all `deals_*.json` are loaded). Every field is `{v, src, q}`: value, the SEC EDGAR URL of the announcement-day 8-K exhibit / Rule 425 filing (merger press release, investor presentation, call transcript), and the verbatim snippet it was read from. Undisclosed metrics are simply absent (shown blank), never estimated. Metrics are as announced. Two decks (PNC/FirstBank, HBAN/Cadence) were filed as slide images; those values are transcribed and flagged in the field note.
- **Build / refresh**: `python3 companies/nowcast/bank_ma.py` writes `data/bank-ma.json` and `data/bank-ma.xlsx` (Deals, Provenance, Review candidates and Notes sheets). It re-checks deals still marked pending against EDGAR 8-Ks from the acquirer and, where it files with the SEC, the target (Item 2.01 completion / 1.02 termination; latest "expected to close" statement kept as an update), and records the close date with its source; `--full` re-verifies all deals, `--offline` rebuilds without network. It also lists **review candidates**: bank/thrift 8-Ks (Item 1.01) from the last 45 days announcing a merger with a stated value >= $500M or no parsable value. Candidates are shown on the page but never added to the table. Runs warn-only in the weekday refresh. EDGAR requests use a descriptive User-Agent and are throttled.
- **Acquirer vs KRE after announcement** (`companies/nowcast/bank_ma_rel.py`, called from `bank_ma.py`; section `#bma-rel` on the page, own sheet in the Excel): per deal, acquirer total return minus KRE total return (percentage points, dividend/split-adjusted daily closes from the free Yahoo Finance chart API) over t+1 (reaction-day close), t+10 and t+63 trading sessions (~90 calendar days), all measured from the close before the first session the market could react in. The release time is the earliest EDGAR acceptance time of the deal's announcement filings (ET) unless `companies/bank_ma/rel_timing.json` documents an explicit earlier press-release timestamp; before the 4:00 pm ET close = same-day reaction, after = next session. Windows stay blank until their end session has closed or where an adjusted close is missing; nothing is estimated. Deals with all three windows filled are frozen; the rest are recomputed in the weekday refresh (the 4:17 PM CT run picks up the day's close), and new deals the weekly scan adds get windows automatically. `BHLB` is priced as `BBT` (ticker change, `SYM` map in the module). `python3 companies/nowcast/bank_ma.py --rel-full` recomputes every deal.
- **Page**: sortable columns, status (all/pending/closed/terminated) and announce-year filters (incl. a 2025–26 combined view), median/average rows recomputed for the filtered set, click a row for per-field provenance, CSV (filtered view) and Excel (all deals) downloads.
- **Adding deals**: append to a curated file (same `{v, src, q}` shape), then run the script.


## Bank Underperformance Episodes: KRE vs Russell 2000 (#/kre-iwm)
`kre_iwm.py` pulls KRE and IWM dividend/split-adjusted daily closes from the free Yahoo Finance chart API (curl, keyless) and writes `data/kre-iwm.json`: the KRE/IWM ratio, seven fixed historical episodes (relative peak and trough dates in `config/kre-iwm-episodes.csv`; peak = highest and trough = lowest ratio in the window, asserted on every run), each episode rebased to 0% at its relative peak for the T+0..400 trading-day overlay, ranked-by-depth table, simple-mean averages (all / systemic / credit scares), and the context panel (10-year high/low, percentile rank of the daily ratio, and 1m/3m/6m/12m/24m relative returns = ratio change over 21/63/126/252/504 sessions with their percentile among overlapping windows in the last 10 years). Only the current episode moves: its relative peak is the highest ratio on or after the configured start (re-anchors only on a new high); drawdown, days, KRE/IWM returns and the rebased series are recomputed to the latest price. The latest point is flagged intraday when Yahoo's last bar is still open. All derived figures are labeled (calc). Wired into `.github/workflows/refresh-data.yml` (warn-only step, every weekday run; the 4:17 PM CT run picks up the close). Run locally: `/usr/bin/python3 kre_iwm.py`.

## Guidance Tracker (#/guidance-tracker)
Management guidance vs reported results for the 18 owned SMID bank names (SSB, FBNC, GBCI, ABCB, UCB, WTFC, CFR, PEBO, WSBC, CBU, EWBC, NBHC, SBCF, HWC, COLB, UBSI, UMBF, CBSH), guidance given Q4 2024 through Q3 2026 results.
- **Data**: `companies/guidance/items.json` is the curated, extendable store. Each item has ticker, quarter given, category, metric, guided value or range, a short quote with its `quote_type` (verbatim primary filing / verbatim third-party transcript / paraphrase of a third-party AI summary), the period it applies to, the actual, a verdict (`beat` / `met` / `missed` / `pending`), the guidance source URL and type, the actual's source, and a note. Pending items whose note says "at risk" are flagged. Figures are never estimated: actuals come from the 8-K release or deck, XBRL companyfacts (GAAP, labeled) or the call, and anything undisclosed is blank or "—".
- **Build**: `python3 companies/nowcast/guidance_tracker.py` (offline) recomputes per-name scorecards (hit rate = (beat + met) / scored; bias from (beats − misses) / scored), category roll-ups and the outstanding list. It writes `data/guidance-tracker.json` and `data/guidance-tracker.xlsx` (Items, Scorecard, By category, Outstanding, Notes & sources sheets).
- **Extending each quarter**: append new items to `items.json`, then flip resolved `pending` items to a verdict and fill in `actual` / `actual_source`. Keep the `id` unique (`TICKER-givenQ-nn`) and re-run the script. Per-name "how guidance changed" text lives in `names[].evolution`.
- **Page**: KPI summary, a per-name scorecard (click a name to filter), a category roll-up, outstanding Q4'26 / FY26 and FY27+ guidance (at-risk first), and the full item table. The table filters by name, metric category, verdict (including at risk) and free text, and sorts by any column. Click a row for the quote, source type and links. CSV (filtered view) and Excel downloads.

## EVR quarterly KPIs (#/companies/EVR)

`companies/nowcast/evr_quarterly.py` finds Evercore's Item 2.02 8-Ks on EDGAR (submissions API, descriptive User-Agent), parses each Exhibit 99.1 earnings release (current-quarter column, as first reported) into `companies/raw/evr_raw.json`, then re-runs `companies/build_companies.py` to rebuild `data/companies.json` and `data/company-EVR.xlsx`. Fields: GAAP net revenues by line (advisory, underwriting, commissions, asset management & admin fees, other), adjusted net revenues, IM segment adjusted net revenues, number of advisory + underwriting client fees (total and >= $1M), period-end IB and IB&E SMD headcount, adjusted comp / non-comp ratios, adjusted operating margin, adjusted and GAAP diluted EPS, adjusted diluted shares, Wealth Management AUM. A quarter is accepted only if the revenue lines sum to net revenues and adjusted operating income / adjusted revenue ties to the reported margin. Incremental and warn-only in the weekday refresh (most runs are a no-op); `--full` re-parses all releases from Q4 2021.

## HLI quarterly KPIs (#/companies/HLI)

`companies/nowcast/hli_quarterly.py` checks EDGAR for new Houlihan Lokey Item 2.02 8-Ks, parses Exhibit 99.1 (segment revenues, Corporate Finance MDs and closed transactions, adjusted comp / non-comp %, adjusted EPS) into `companies/raw/hli_raw.json` (fiscal-quarter labels, FY ends March 31) and re-runs `companies/build_companies.py`, which recomputes per-MD productivity (quarter and LTM) and rewrites `data/companies.json` and `data/company-HLI.xlsx`. A quarter is accepted only if segments sum to total revenues, CF segment revenue matches the segment table, adjusted op income = revenues - adjusted comp - adjusted non-comp, the reported adjusted % match the dollar amounts and adjusted EPS = adjusted net income / adjusted diluted shares; otherwise it warns and keeps the old data. `--check` re-parses every stored quarter and diffs it against `hli_raw.json` (all 20 reproduce exactly; FY22-FY23 releases have no adjusted share count, so their EPS tie-out is n/a). Warn-only in the weekday refresh.
