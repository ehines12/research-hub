#!/usr/bin/env python3
"""Build data/companies.json (+ per-ticker xlsx) from figures extracted from SEC 8-K Ex. 99.1 earnings releases.
Raw extracts live in companies/raw/. To add a ticker: add a builder function returning the same dict shape and list it in COMPANIES."""
import json
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "companies/raw"

def hli():
    raw = json.loads((RAW / "hli_raw.json").read_text())  # inputs in $M; new quarters appended by companies/nowcast/hli_quarterly.py
    Q, PR = raw["quarters"], raw["prior"]
    AR = [p["cf_rev"] for p in PR] + [q["cf_rev"] for q in Q]; AN = [p["cf_txn"] for p in PR] + [q["cf_txn"] for q in Q]
    rows = []
    for i, e in enumerate(Q):
        rev, n, md, k = e["cf_rev"], e["cf_txn"], e["cf_md"], i + len(PR)
        rows.append({"q": e["q"], "end": e["end"], "src": e["src"], "filed": e["filed"],
            "total_rev": round(e["total"], 3), "cf_rev": rev, "fr_rev": round(e["fr"], 3), "fva_rev": round(e["fva"], 3),
            "cf_txn": n, "cf_avg": round(rev / n, 3), "cf_md": md,
            "rev_md_q": round(rev / md, 3), "rev_md_ltm": round(sum(AR[k-3:k+1]) / md, 3),
            "txn_md_q": round(n / md, 3), "txn_md_ltm": round(sum(AN[k-3:k+1]) / md, 3),
            "adj_eps": e["eps"], "adj_comp": e["comp_tbl"], "adj_noncomp": e["nc_tbl"], "opm_adj": e.get("opm_adj")})
    rows = rows[-20:]  # page shows the latest 20 quarters
    return {"ticker": "HLI", "name": "Houlihan Lokey", "fiscal": "Fiscal year ends March 31 (FQ2'27 = quarter ended Sep 30, 2026).",
        "fields": [
            {"key": "total_rev", "label": "Total revenue", "fmt": "m1"}, {"key": "cf_rev", "label": "CF revenue", "fmt": "m1"},
            {"key": "fr_rev", "label": "FR revenue", "fmt": "m1"}, {"key": "fva_rev", "label": "FVA revenue", "fmt": "m1"},
            {"key": "cf_txn", "label": "CF closed txns", "fmt": "n0"}, {"key": "cf_avg", "label": "CF avg rev / txn*", "fmt": "m2"},
            {"key": "cf_md", "label": "CF MDs", "fmt": "n0"}, {"key": "rev_md_q", "label": "CF rev / MD (qtr)*", "fmt": "m2"},
            {"key": "rev_md_ltm", "label": "CF rev / MD (LTM)*", "fmt": "m2"}, {"key": "txn_md_q", "label": "Txns / MD (qtr)*", "fmt": "x2"},
            {"key": "txn_md_ltm", "label": "Txns / MD (LTM)*", "fmt": "x2"}, {"key": "adj_eps", "label": "Adj. diluted EPS", "fmt": "usd2"},
            {"key": "adj_comp", "label": "Adj. comp ratio", "fmt": "pct1", "invert": True}, {"key": "adj_noncomp", "label": "Adj. non-comp ratio", "fmt": "pct1", "invert": True},
            {"key": "opm_adj", "label": "Adj. operating margin*", "fmt": "pct1"}],
        "tiles": ["total_rev", "cf_rev", "cf_avg"],
        "kpis": ["total_rev", "cf_rev", "cf_txn", "cf_avg", "cf_md", "rev_md_ltm", "adj_eps", "adj_noncomp", "opm_adj"],
        "charts": [
            {"title": "Revenue by segment ($M)", "type": "bar", "stacked": True, "series": ["cf_rev", "fr_rev", "fva_rev"]},
            {"title": "CF revenue ($M) vs closed transactions", "type": "bar", "series": ["cf_rev", "cf_txn"], "y2": ["cf_txn"], "types": ["bar", "line"]},
            {"title": "CF avg revenue per closed transaction ($M)", "type": "line", "series": ["cf_avg"]},
            {"title": "CF productivity per MD (LTM)", "type": "line", "series": ["rev_md_ltm", "txn_md_ltm"], "y2": ["txn_md_ltm"]},
            {"title": "Adj. EPS", "type": "bar", "series": ["adj_eps"]},
            {"title": "Adj. comp, non-comp ratios and operating margin (%)", "type": "line", "series": ["adj_comp", "adj_noncomp", "opm_adj"]}],
        "rows": rows,
        "notes": ["Source: Houlihan Lokey quarterly earnings releases (SEC Form 8-K, Exhibit 99.1); one link per quarter. Refreshed automatically: the weekday workflow checks EDGAR for a new Item 2.02 8-K and adds the quarter only if it ties out (segments sum to total revenues; adjusted op income = revenues - adjusted comp - adjusted non-comp; reported adjusted % match the dollar amounts; adjusted EPS = adjusted net income / adjusted diluted shares).",
            "* Computed: avg rev/txn = CF revenue / closed transactions; per-MD = revenue or transactions / period-end CF MDs; LTM = trailing four quarters.",
            "Releases from FQ1'27 report in whole $M (rounded); earlier ones in $K.",
            "Adj. comp and non-comp ratios are the adjusted (non-GAAP) % of revenues in each release's expense table. * Adj. operating margin is computed = operating income (adjusted) / revenues from each release's GAAP-to-adjusted reconciliation (HLI does not print the margin); from FQ1'27 both inputs are rounded to whole $M, so it can differ from 100 − comp − non-comp by ~0.1pp.",
            "FQ3'22 includes GCA, acquired during that quarter. LTM for FQ3'22-FQ1'23 uses FQ3'21-FQ2'22 from prior-year columns."]}

# Fee rate ex performance fees (GAAP), as reported in the Jul and Oct 2026 releases' 5-quarter highlight tables
FEE_REP = {"2025-06-30": 59.1, "2025-09-30": 59.1, "2025-12-31": 58.7, "2026-03-31": 59.0, "2026-06-30": 58.5, "2026-09-30": 58.3}

PIPE = json.loads((RAW / "cns_pipeline.json").read_text())

def cns():
    raw = json.loads((RAW / "cns_raw.json").read_text())
    ends = ["2021-12-31","2022-03-31","2022-06-30","2022-09-30","2022-12-31","2023-03-31","2023-06-30","2023-09-30","2023-12-31","2024-03-31","2024-06-30","2024-09-30","2024-12-31","2025-03-31","2025-06-30","2025-09-30","2025-12-31","2026-03-31","2026-06-30","2026-09-30"]
    rows = []
    for r, end in zip(raw, ends):
        y, m = int(end[:4]), int(end[5:7]); T = r["tot"]
        og = lambda b: round(b["net"] * 4 / b["beg"] * 100, 1)
        rows.append({"q": f"Q{(m-1)//3+1} {y}", "end": end, "src": r["url"], "filed": r["filed"],
            "aum_end": round(T["end"] / 1000, 2), "aum_avg": round(T["avg"] / 1000, 2),
            "aum_oe": round(r["oe"]["end"] / 1000, 2), "aum_inst": round(r["inst"]["end"] / 1000, 2), "aum_cef": round(r["cef"]["end"] / 1000, 2),
            "flow_tot": round(T["net"] / 1000, 2), "flow_oe": round(r["oe"]["net"] / 1000, 2), "flow_inst": round(r["inst"]["net"] / 1000, 2), "flow_cef": round(r["cef"]["net"] / 1000, 2),
            "og": og(T), "rev": round(r["rev"], 1), "rev_adj": round(r["rev_adj"], 1),
            "fee_calc": round(r["rev_adj"] * 4 / (T["avg"] / 1000) * 10, 1),  # bps: $M*4 / $bn avg AUM -> bps
            "fee_rep": FEE_REP.get(end), "pipe": PIPE[end]["bn"], "opm_adj": r["opm"], "adj_eps": r["eps"]})
    return {"ticker": "CNS", "name": "Cohen & Steers", "fiscal": "Calendar fiscal year.",
        "fields": [
            {"key": "aum_end", "label": "Ending AUM", "fmt": "bn1"}, {"key": "aum_avg", "label": "Average AUM", "fmt": "bn1"},
            {"key": "aum_oe", "label": "Open-end / Wealth AUM", "fmt": "bn1"}, {"key": "aum_inst", "label": "Institutional AUM", "fmt": "bn1"},
            {"key": "aum_cef", "label": "Closed-end AUM", "fmt": "bn1"}, {"key": "flow_tot", "label": "Net flows", "fmt": "bnf"},
            {"key": "flow_oe", "label": "Net flows: open-end / Wealth", "fmt": "bnf"}, {"key": "flow_inst", "label": "Net flows: institutional", "fmt": "bnf"},
            {"key": "flow_cef", "label": "Net flows: closed-end", "fmt": "bnf"}, {"key": "pipe", "label": "Won-but-unfunded pipeline", "fmt": "bn2"}, {"key": "og", "label": "Organic growth (ann.)*", "fmt": "pct1"},
            {"key": "rev", "label": "Revenue (GAAP)", "fmt": "m1"}, {"key": "rev_adj", "label": "Revenue (adj.)", "fmt": "m1"},
            {"key": "fee_calc", "label": "Effective fee rate*", "fmt": "bps"}, {"key": "fee_rep", "label": "Reported fee rate ex perf.", "fmt": "bps"},
            {"key": "opm_adj", "label": "Op. margin (as adj.)", "fmt": "pct1"}, {"key": "adj_eps", "label": "Adj. diluted EPS", "fmt": "usd2"}],
        "tiles": ["aum_end", "flow_tot", "og"],
        "kpis": ["aum_end", "aum_avg", "flow_tot", "og", "pipe", "rev", "fee_calc", "opm_adj", "adj_eps"],
        "charts": [
            {"title": "AUM by vehicle ($bn)", "type": "bar", "stacked": True, "series": ["aum_oe", "aum_inst", "aum_cef"]},
            {"title": "Net flows by vehicle ($bn)", "type": "bar", "stacked": True, "series": ["flow_oe", "flow_inst", "flow_cef"]},
            {"title": "Institutional won-but-unfunded pipeline vs institutional net flows ($bn)", "type": "bar", "series": ["pipe", "flow_inst"], "zero": True},
            {"title": "Organic growth, annualized (%)", "type": "bar", "series": ["og"], "zero": True},
            {"title": "Effective fee rate (bps) and adj. operating margin (%)", "type": "line", "series": ["fee_calc", "opm_adj"], "y2": ["opm_adj"]},
            {"title": "Adj. EPS", "type": "bar", "series": ["adj_eps"]},
            {"title": "Revenue (adj., $M)", "type": "bar", "series": ["rev_adj"]}],
        "rows": rows,
        "notes": ["Source: Cohen & Steers quarterly earnings releases (SEC Form 8-K, Exhibit 99.2) incl. AUM-by-vehicle supplemental tables; one link per quarter. Each quarter is as first reported.",
            "Vehicle names: 'Open-end Funds' through Q2 2026; from Q3 2026 CNS reports 'Wealth' (mutual funds, ETFs, SICAVs, other wealth vehicles). Wealth AUM at Jun 30, 2026 equals the prior Open-end total, so the series is continuous.",
            "* Computed: organic growth = net flows x 4 / beginning AUM; effective fee rate = adjusted revenue x 4 / average AUM (includes performance fees).",
            "Won-but-unfunded pipeline: institutional mandates awarded but not yet funded, $bn at quarter end. Not in the 8-K exhibits (checked all 20 filings); taken from the CEO's prepared remarks on each earnings call (transcript links in companies/raw/cns_pipeline.json). Values are as stated on the call, often rounded (e.g. $1.1bn). Q1 2023, Q1 2024 and Q3 2024 come from the following quarter's call ('compared with $X last quarter').",
            "Reported fee rate (ex performance fees) is first disclosed in the Q2 2026 release (with history back to Q2 2025); earlier quarters n/a."]}

def wt():
    raw = json.loads((RAW / "wt_raw.json").read_text())
    rows = []
    for r in raw:
        # bps: adj revenue ($M) x 4 / avg AUM ($bn) x 10
        fee_calc = round(r["rev_adj"] * 4 / r["aum_avg"] * 10, 1)
        rows.append({
            "q": r["q"], "end": r["end"], "src": r["src"], "filed": r["filed"],
            "aum_end": r["aum_end"], "aum_avg": r["aum_avg"], "flow": r["flow"],
            "og": round(r["flow"] * 4 / (r["aum_end"] - r["flow"]) * 100, 1) if (r["aum_end"] - r["flow"]) else None,
            "fee_adv": r["fee_adv_bps"], "rev_yield_rep": r.get("rev_yield_rep"),
            "rev": r["rev"], "rev_adj": r["rev_adj"], "fee_calc": fee_calc,
            "opm_adj": r["opm_adj"], "adj_eps": r["adj_eps"],
        })
    return {"ticker": "WT", "name": "WisdomTree", "fiscal": "Calendar fiscal year.",
        "fields": [
            {"key": "aum_end", "label": "Ending AUM", "fmt": "bn1"},
            {"key": "aum_avg", "label": "Average AUM", "fmt": "bn1"},
            {"key": "flow", "label": "Net flows", "fmt": "bnf"},
            {"key": "og", "label": "Organic growth (ann.)*", "fmt": "pct1"},
            {"key": "fee_adv", "label": "Avg advisory fee", "fmt": "bps"},
            {"key": "rev_yield_rep", "label": "Reported revenue yield", "fmt": "bps"},
            {"key": "rev", "label": "Revenue (GAAP)", "fmt": "m1"},
            {"key": "rev_adj", "label": "Revenue (adj.)", "fmt": "m1"},
            {"key": "fee_calc", "label": "Effective revenue yield*", "fmt": "bps"},
            {"key": "opm_adj", "label": "Op. margin (as adj.)", "fmt": "pct1"},
            {"key": "adj_eps", "label": "Adj. diluted EPS", "fmt": "usd2"}],
        "tiles": ["aum_end", "flow", "adj_eps"],
        "kpis": ["aum_end", "aum_avg", "flow", "og", "fee_adv", "rev_adj", "fee_calc", "opm_adj", "adj_eps"],
        "charts": [
            {"title": "Ending AUM ($bn)", "type": "line", "series": ["aum_end"]},
            {"title": "Net flows ($bn)", "type": "bar", "series": ["flow"], "zero": True},
            {"title": "Organic growth, annualized (%)", "type": "bar", "series": ["og"], "zero": True},
            {"title": "Advisory fee and effective revenue yield (bps)", "type": "line", "series": ["fee_adv", "fee_calc"]},
            {"title": "Adj. operating margin (%)", "type": "line", "series": ["opm_adj"]},
            {"title": "Adj. EPS", "type": "bar", "series": ["adj_eps"]},
            {"title": "Revenue (adj., $M)", "type": "bar", "series": ["rev_adj"]}],
        "rows": rows,
        "notes": [
            "Source: WisdomTree quarterly earnings releases (IR press releases / SEC Form 8-K Exhibit 99.1). Figures as first reported in each release's consolidated operating and financial highlights.",
            "Ending AUM is company-reported total AUM (includes private assets managed by Ceres Partners once acquired in Q4 2025). The IR daily/weekly AUM spreadsheet on wisdomtree.com excludes those private assets; the earnings-power panel reconciles the two.",
            "* Computed: organic growth = net flows x 4 / beginning AUM (ending − flows); effective revenue yield = adjusted operating revenue x 4 / average AUM (bps). Reported revenue yield is WisdomTree's disclosed adjusted revenue yield when available (first regularly shown from 2024).",
            "Adj. operating margin and adj. diluted EPS are the non-GAAP figures from each release. Revenue (adj.) equals GAAP operating revenues except where the release disclosed a separate adjusted revenue (e.g. Q3–Q4 2024 ESG-settlement other-revenue items)."]}

def evr():
    raw = json.loads((RAW / "evr_raw.json").read_text())  # written by companies/nowcast/evr_quarterly.py
    m = lambda v: None if v is None else round(v / 1000, 3)  # $K -> $M
    adv = [r["adv"] / 1000 for r in raw]
    rows = []
    for i, r in enumerate(raw):
        # trailing four quarters of advisory fees; before the 4th row, earlier quarters come from the year-ago column
        # of the releases 4 quarters later (raw[i+4-k]["adv_py"])
        t4 = [adv[j] if j >= 0 else raw[j + 4]["adv_py"] / 1000 for j in range(i - 3, i + 1)]
        ib = r["smd_ib"]; fee_n = r["nfee"]
        rows.append({"q": r["q"], "end": r["end"], "src": r["src"], "filed": r["filed"],
            "net_rev": m(r["net"]), "adj_rev": m(r["rev_adj"]),
            "adv": m(r["adv"]), "uw": m(r["uw"]), "comm": m(r["comm"]), "amf": m(r["amf"]), "oth": m(r["oth"]), "im_adj": m(r["im_adj"]),
            "nfee": fee_n, "nfee1m": r["nfee1m"],
            "avg_fee": round((r["adv"] + r["uw"]) / 1000 / fee_n, 3) if fee_n else None,
            "smd_ib": ib, "smd_tot": r["smd_tot"],
            "adv_smd_q": round(adv[i] / ib, 3) if ib else None, "adv_smd_ltm": round(sum(t4) / ib, 3) if ib else None,
            "adj_comp": r["comp_adj"], "adj_noncomp": r["nc_adj"], "opm_adj": r["opm_adj"],
            "adj_eps": r["eps_adj"], "gaap_eps": r["eps_gaap"], "sh_adj": round(r["sh_adj"] / 1000, 2),
            "aum": round(r["aum"] / 1000, 2) if r.get("aum") else None})
    rows = rows[-20:]  # page shows the latest 20 quarters
    return {"ticker": "EVR", "name": "Evercore", "fiscal": "Calendar fiscal year.",
        "fields": [
            {"key": "net_rev", "label": "Net revenues (GAAP)", "fmt": "m1"}, {"key": "adj_rev", "label": "Net revenues (adj.)", "fmt": "m1"},
            {"key": "adv", "label": "Advisory fees", "fmt": "m1"}, {"key": "uw", "label": "Underwriting fees", "fmt": "m1"},
            {"key": "comm", "label": "Commissions & related", "fmt": "m1"}, {"key": "amf", "label": "Asset mgmt & admin fees (IM)", "fmt": "m1"},
            {"key": "oth", "label": "Other revenue, net", "fmt": "m1"}, {"key": "im_adj", "label": "IM segment net rev. (adj.)", "fmt": "m1"},
            {"key": "nfee", "label": "Client fees (adv. + UW)", "fmt": "n0"}, {"key": "nfee1m", "label": "Client fees >= $1M", "fmt": "n0"},
            {"key": "avg_fee", "label": "Avg fee per client fee*", "fmt": "m2"},
            {"key": "smd_ib", "label": "IB SMDs", "fmt": "n0"}, {"key": "smd_tot", "label": "IB&E SMDs (total)", "fmt": "n0"},
            {"key": "adv_smd_q", "label": "Advisory / IB SMD (qtr)*", "fmt": "m2"}, {"key": "adv_smd_ltm", "label": "Advisory / IB SMD (LTM)*", "fmt": "m2"},
            {"key": "adj_comp", "label": "Adj. comp ratio", "fmt": "pct1", "invert": True}, {"key": "adj_noncomp", "label": "Adj. non-comp ratio", "fmt": "pct1", "invert": True},
            {"key": "opm_adj", "label": "Adj. operating margin", "fmt": "pct1"},
            {"key": "adj_eps", "label": "Adj. diluted EPS", "fmt": "usd2"}, {"key": "gaap_eps", "label": "GAAP diluted EPS", "fmt": "usd2"},
            {"key": "sh_adj", "label": "Adj. diluted shares (M)", "fmt": "x2", "invert": True},
            {"key": "aum", "label": "Wealth Mgmt AUM", "fmt": "bn2"}],
        "tiles": ["adj_rev", "adv", "adv_smd_ltm"],
        "kpis": ["adj_rev", "adv", "nfee", "avg_fee", "smd_ib", "adv_smd_ltm", "adj_comp", "opm_adj", "adj_eps"],
        "charts": [
            {"title": "Net revenues by line ($M, GAAP)", "type": "bar", "stacked": True, "series": ["adv", "uw", "comm", "amf", "oth"]},
            {"title": "Advisory fees ($M) vs client fees earned", "type": "bar", "series": ["adv", "nfee"], "y2": ["nfee"], "types": ["bar", "line"]},
            {"title": "Avg fee per advisory + underwriting client fee ($M)", "type": "line", "series": ["avg_fee"]},
            {"title": "Advisory fees per IB SMD (LTM, $M) vs IB SMDs", "type": "line", "series": ["adv_smd_ltm", "smd_ib"], "y2": ["smd_ib"]},
            {"title": "Adj. and GAAP diluted EPS", "type": "bar", "series": ["adj_eps", "gaap_eps"]},
            {"title": "Adj. comp, non-comp ratios and operating margin (%)", "type": "line", "series": ["adj_comp", "adj_noncomp", "opm_adj"]},
            {"title": "Investment Management: Wealth AUM ($bn) vs segment adj. net revenues ($M)", "type": "line", "series": ["aum", "im_adj"], "y2": ["im_adj"]}],
        "rows": rows,
        "notes": ["Source: Evercore quarterly earnings releases (SEC Form 8-K, Exhibit 99.1); one link per quarter. Each quarter is as first reported in its own release (later recasts not applied). Refreshed automatically: the weekday workflow checks EDGAR for a new Item 2.02 8-K and adds the quarter only if it passes the checks below.",
            "Revenue lines are U.S. GAAP and sum to GAAP net revenues every quarter (checked). Advisory, Underwriting and Commissions are the Investment Banking & Equities segment; Asset Management & Administration Fees are the Investment Management segment (Wealth Management); Other revenue is mostly interest and investment-fund marks, net of interest expense. Adjusted net revenues add back mainly the Robey Warshaw / notes-related interest and equity-method reclasses; adjusted advisory fees differ from GAAP by < $1M a quarter.",
            "* Computed: avg fee = (advisory + underwriting fees) / number of advisory and underwriting client fees; per-SMD = advisory fees / period-end IB SMDs; LTM = trailing four quarters (Q4 2021-Q2 2022 use the year-ago advisory column of the releases a year later for Q1-Q3 2021).",
            "SMD headcount is as stated in each release and, per Evercore's footnote, includes SMDs who have committed to join and excludes known departures as of the release date. Label change: 'Advisory SMDs' through Q4 2023, 'Investment Banking SMDs' from Q1 2024 (same population: Q1 2024's year-ago figure equals the Q1 2023 Advisory count). Total is IB & Equities SMDs (incl. Equities/research). Hires and promotions are not disclosed on a consistent quarterly basis, so they are not tabulated; disclosed: 17 Advisory MDs promoted to SMD in Jan 2022, 7 Advisory SMDs hired in 2022, 7 Advisory promotions in Jan 2023 and Jan 2024, 8 IB promotions in Jan 2026, 14 IB SMD hires YTD 2026 (as of the Q3 2026 release).",
            "Segment labels: 'Investment Banking' renamed 'Investment Banking & Equities' from the Q4 2022 release; client-fee counts labelled 'from Advisory Client Transactions' through Q4 2022 and 'from Advisory and Underwriting Client Transactions' from Q1 2023 (year-ago comparatives unchanged, so treated as continuous).",
            "Adj. comp and non-comp ratios, adj. operating margin and EPS are Evercore's non-GAAP figures (A-2 reconciliation); adj. diluted shares include Evercore LP units. Wealth Mgmt AUM is period-end AUM of the consolidated Wealth Management business. First-quarter EPS is lifted by the tax deduction on employee share awards vesting above grant price (adj. effective tax rate 3.0% in Q1 2026 and (39.7%) in Q1 2025 vs ~25-29% in other quarters)."]}

def laz():
    raw = json.loads((RAW / "laz_raw.json").read_text())  # built by companies/nowcast/laz_quarterly.py from 8-K Ex. 99.1 + 10-Q / 10-K
    Q = raw["quarters"]; rows = []
    bn = lambda v: None if v is None else round(v / 1000, 2)
    for i, e in enumerate(Q):
        rf = e["rf"]; T = rf["Total"]; g = lambda c, k: bn(rf[c][k]) if c in rf else None
        mfo = e.get("mfo_adj"); mfo_calc = mfo is None and e.get("mf_adj") is not None
        if mfo_calc: mfo = e["mf_adj"] + e.get("oth_adj", 0)
        mf = e.get("mf_adj", e.get("mf_adj_recast")); oth = e.get("oth_adj", e.get("oth_adj_recast"))
        ltm = round(sum(x["fa_adj"] for x in Q[i-3:i+1]), 3) if i >= 3 else None
        flags = []
        if e.get("q4_flows_calc"): flags.append("Q4 AUM flows / market / FX by asset class = full year (10-K) minus nine months (Q3 10-Q): calculated")
        if mfo_calc: flags.append("Mgmt fees & other = management fees + other revenue (reported separately from 2026): calculated")
        if e.get("mf_adj_recast") is not None: flags.append("Mgmt fees ex other / other revenue for this 2025 quarter are the recast comparatives from the 2026 10-Q / release")
        rows.append({"q": e["q"], "end": e["end"], "src": e["src"], "filed": e["filed"], "src2": e["src2"], "src2_label": e["src2_form"],
            "src3": e.get("src3"), "src3_label": "Q3 10-Q" if e.get("src3") else None, "flags": flags,
            "aum_end": bn(T[7]), "aum_avg": bn(e["aum_avg"]),
            "aum_eq": g("Equity", 7), "aum_fi": g("Fixed Income", 7), "aum_oth": g("Other", 7), "aum_ma": g("Multi Asset", 7), "aum_alt": g("Alternative Investments", 7),
            "infl": bn(T[1]), "outfl": bn(T[2]), "flow_tot": bn(T[3]),
            "flow_eq": g("Equity", 3), "flow_fi": g("Fixed Income", 3), "flow_oth": g("Other", 3), "flow_ma": g("Multi Asset", 3), "flow_alt": g("Alternative Investments", 3),
            "acq": bn(T[4]), "mkt": bn(T[5]), "fx": bn(T[6]),
            "og": round(T[3] * 4 / T[0] * 100, 1),
            "am_adj": round(e["am_adj"], 1), "mfo_adj": mfo, "mf_adj": mf, "oth_adj": oth, "inc_adj": e.get("inc_adj"),
            "fee_mfo": round(mfo * 4 / e["aum_avg"] * 10000, 1), "fee_mf": None if mf is None else round(mf * 4 / e["aum_avg"] * 10000, 1),
            "fa_adj": round(e["fa_adj"], 1), "fa_ltm": ltm, "md_fa": e.get("md_fa"), "clients_1m": e.get("clients_1m"),
            "rev_md_q": round(e["fa_adj"] / e["md_fa"], 2) if e.get("md_fa") else None,
            "rev_md_ltm": round(ltm / e["md_fa"], 2) if ltm and e.get("md_fa") else None,
            "adj_rev": round(e["adj_rev"], 1), "adj_comp": e["adj_comp"], "adj_noncomp": e["adj_noncomp"], "opm_adj": e.get("opm_adj"),
            "adj_eps": e["adj_eps"], "md_tot": e.get("md_tot")})
    return {"ticker": "LAZ", "name": "Lazard", "fiscal": "Calendar fiscal year. Asset Management and Financial Advisory segments; monthly AUM rollforward below.",
        "monthly": "laz_monthly_aum",
        "fields": [
            {"key": "aum_end", "label": "Ending AUM", "fmt": "bn1", "grp": "Asset Management"}, {"key": "aum_avg", "label": "Average AUM", "fmt": "bn1", "grp": "Asset Management"},
            {"key": "aum_eq", "label": "AUM: Equity", "fmt": "bn1", "grp": "Asset Management"}, {"key": "aum_fi", "label": "AUM: Fixed Income", "fmt": "bn1", "grp": "Asset Management"},
            {"key": "aum_oth", "label": "AUM: Other (to 2025)", "fmt": "bn1", "grp": "Asset Management"}, {"key": "aum_ma", "label": "AUM: Multi Asset (2026+)", "fmt": "bn1", "grp": "Asset Management"},
            {"key": "aum_alt", "label": "AUM: Alternatives (2026+)", "fmt": "bn1", "grp": "Asset Management"},
            {"key": "infl", "label": "Gross inflows", "fmt": "bn2", "grp": "Asset Management"}, {"key": "outfl", "label": "Gross outflows", "fmt": "bnf", "grp": "Asset Management", "invert": True},
            {"key": "flow_tot", "label": "Net flows", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "flow_eq", "label": "Net flows: Equity", "fmt": "bnf", "grp": "Asset Management"}, {"key": "flow_fi", "label": "Net flows: Fixed Income", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "flow_oth", "label": "Net flows: Other (to 2025)", "fmt": "bnf", "grp": "Asset Management"}, {"key": "flow_ma", "label": "Net flows: Multi Asset (2026+)", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "flow_alt", "label": "Net flows: Alternatives (2026+)", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "mkt", "label": "Market apprec./(deprec.)", "fmt": "bnf", "grp": "Asset Management"}, {"key": "fx", "label": "FX apprec./(deprec.)", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "acq", "label": "Acquisitions/(divestitures)", "fmt": "bnf", "grp": "Asset Management"},
            {"key": "og", "label": "Organic growth, ann.*", "fmt": "pct1", "grp": "Asset Management"},
            {"key": "am_adj", "label": "AM adj. net revenue", "fmt": "m1", "grp": "Asset Management"},
            {"key": "mfo_adj", "label": "Mgmt fees & other rev. (adj.)", "fmt": "m1", "grp": "Asset Management"},
            {"key": "mf_adj", "label": "Mgmt fees ex other (adj.)", "fmt": "m1", "grp": "Asset Management"}, {"key": "oth_adj", "label": "AM other revenue (adj.)", "fmt": "m1", "grp": "Asset Management"},
            {"key": "inc_adj", "label": "Incentive fees (adj.)", "fmt": "m1", "grp": "Asset Management"},
            {"key": "fee_mfo", "label": "Fee rate: mgmt fees & other*", "fmt": "bps", "grp": "Asset Management"}, {"key": "fee_mf", "label": "Fee rate: mgmt fees ex other*", "fmt": "bps", "grp": "Asset Management"},
            {"key": "fa_adj", "label": "FA adj. net revenue", "fmt": "m1", "grp": "Financial Advisory"}, {"key": "fa_ltm", "label": "FA adj. revenue, LTM*", "fmt": "m1", "grp": "Financial Advisory"},
            {"key": "md_fa", "label": "FA managing directors", "fmt": "n0", "grp": "Financial Advisory"}, {"key": "rev_md_q", "label": "FA rev / MD (qtr)*", "fmt": "m2", "grp": "Financial Advisory"},
            {"key": "rev_md_ltm", "label": "FA rev / MD (LTM)*", "fmt": "m2", "grp": "Financial Advisory"}, {"key": "clients_1m", "label": "FA clients with fees > $1M", "fmt": "n0", "grp": "Financial Advisory"},
            {"key": "adj_rev", "label": "Firm adj. net revenue", "fmt": "m1", "grp": "Firm-wide"}, {"key": "adj_comp", "label": "Adj. comp ratio", "fmt": "pct1", "invert": True, "grp": "Firm-wide"},
            {"key": "adj_noncomp", "label": "Adj. non-comp ratio", "fmt": "pct1", "invert": True, "grp": "Firm-wide"}, {"key": "opm_adj", "label": "Adj. operating margin", "fmt": "pct1", "grp": "Firm-wide"},
            {"key": "adj_eps", "label": "Adj. diluted EPS", "fmt": "usd2", "grp": "Firm-wide"}, {"key": "md_tot", "label": "Total managing directors", "fmt": "n0", "grp": "Firm-wide"}],
        "tiles": ["aum_end", "fa_adj", "adj_comp"],
        "kpis": ["aum_end", "aum_avg", "flow_tot", "og", "am_adj", "fee_mfo", "fa_adj", "md_fa", "rev_md_ltm", "adj_comp", "adj_noncomp", "opm_adj"],
        "charts": [
            {"title": "Asset Management: AUM by asset class ($bn, period end)", "type": "bar", "stacked": True, "series": ["aum_eq", "aum_fi", "aum_oth", "aum_ma", "aum_alt"]},
            {"title": "Asset Management: quarterly AUM change ($bn)", "type": "bar", "stacked": True, "series": ["flow_tot", "mkt", "fx", "acq"]},
            {"title": "Asset Management: net flows by asset class ($bn)", "type": "bar", "stacked": True, "series": ["flow_eq", "flow_fi", "flow_oth", "flow_ma", "flow_alt"]},
            {"title": "Asset Management: adj. revenue mix ($M)", "type": "bar", "stacked": True, "series": ["mfo_adj", "inc_adj"]},
            {"title": "Asset Management: fee rate (bps of average AUM, annualized, calculated)", "type": "line", "series": ["fee_mfo", "fee_mf"]},
            {"title": "Financial Advisory: adj. revenue ($M) vs managing directors", "type": "bar", "series": ["fa_adj", "md_fa"], "y2": ["md_fa"], "types": ["bar", "line"]},
            {"title": "Financial Advisory: revenue per MD ($M, calculated)", "type": "line", "series": ["rev_md_q", "rev_md_ltm"]},
            {"title": "Firm-wide: adj. comp, non-comp ratios and operating margin (%)", "type": "line", "series": ["adj_comp", "adj_noncomp", "opm_adj"]}],
        "rows": rows,
        "notes": ["Sources (one set of links per quarter in the table): the quarterly earnings release (SEC Form 8-K Item 2.02, Exhibit 99.1) for segment adjusted net revenue, adjusted comp / non-comp ratios, adjusted operating margin, adjusted EPS, average AUM and the adjusted management / incentive / other fee figures; the Form 10-Q (Q1-Q3) or 10-K (Q4) MD&A for AUM by asset class, gross inflows / outflows, net flows by asset class, market and FX, managing-director headcount and the count of Financial Advisory clients paying > $1M. Each quarter is as first reported. Refreshed automatically: the weekday workflow checks EDGAR for a new 10-Q / 10-K with its earnings release and adds the quarter only if FA + AM + Corporate adjusted revenue = adjusted net revenue, each asset-class rollforward ties and classes sum to the total, and management + incentive fees tie to AM adjusted revenue within rounding.",
            "* Calculated, not reported: organic growth = quarterly net flows x 4 / beginning AUM; fee rate = adjusted fees x 4 / average AUM (bps); FA LTM = sum of the last four quarters (blank until four quarters are loaded); revenue per MD = FA adjusted revenue (quarter or LTM) / period-end Financial Advisory managing directors.",
            "Q4 rows: the 10-K shows only the full-year AUM rollforward, so Q4 inflows, outflows, net flows, market and FX (total and by class) = full year minus nine months from the Q3 10-Q (calculated; the Q4 total net flows match the Q4 earnings release). The 10-K reports the count of FA clients paying > $1M for the full year only, so Q4 is blank.",
            "Fee definitions changed in 2026: through Q4 2025 Lazard reported 'management fees and other revenue' on an adjusted basis; from Q1 2026 it reports management fees and other revenue (commissions, net interest, investment gains) separately. For 2026 'Mgmt fees & other rev.' = the two added together (calculated) to keep one consistent series. 'Mgmt fees ex other' for Q1-Q3 2025 are the recast comparatives in the 2026 10-Qs / releases; Q4 2025 and 2024 have no recast and are blank. Fee figures are in the release text, rounded to $1M.",
            "Asset classes changed in 2026: 2024-2025 quarters use Equity / Fixed Income / Other as first reported; from Q1 2026 Lazard reports Equity / Fixed Income / Multi Asset / Alternative Investments (with recast comparatives not applied here), so the 'Other' and 'Multi Asset' / 'Alternatives' columns are not comparable across the break.",
            "Gaps: Lazard does not publish Financial Advisory revenue by practice (M&A vs restructuring / liability management vs private capital vs capital solutions); the 10-Q says it measures revenue by practice area internally but discloses only segment totals, so no split is shown. Headcount is period end. Lazard CL (Campbell Lutyens, closed Nov 2026) will first appear in Q4 2026 results."]}

COMPANIES = [hli, cns, wt, evr, laz]


def xlsx(c):
    wb = Workbook(); ws = wb.active; ws.title = "Data"
    F = c["fields"]; ws.append(["Quarter", "Period end"] + [f["label"] for f in F] + ["Source"])
    for x in ws[1]: x.font = Font(bold=True)
    for r in c["rows"]:
        ws.append([r["q"], r["end"]] + [r.get(f["key"]) if r.get(f["key"]) is not None else "n/a" for f in F] + [r["src"]] + ([r["src2"]] if r.get("src2") else []) + ([r["src3"]] if r.get("src3") else []))
    ws.freeze_panes = "C2"
    n = wb.create_sheet("Notes"); [n.append([t]) for t in c["notes"]]
    wb.save(ROOT / "data" / f"company-{c['ticker']}.xlsx")

def main():
    cs = [f() for f in COMPANIES]
    for c in cs: xlsx(c)
    (ROOT / "data/companies.json").write_text(json.dumps({"companies": cs}, indent=1))
    print("wrote data/companies.json:", [(c["ticker"], len(c["rows"])) for c in cs])

if __name__ == "__main__":
    main()
