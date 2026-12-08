"""Lazard (LAZ) quarterly KPIs -> companies/raw/laz_raw.json, then rebuilds data/companies.json (+ data/company-LAZ.xlsx).

Sources (SEC EDGAR, found via the submissions API with a descriptive User-Agent):
  * Quarterly earnings release, Form 8-K Item 2.02 Exhibit 99.1 (laz{YYYY}q{N}pr.htm), current-quarter column, as first reported:
      - "Selected Summary Financial Information (Adjusted Basis)" ($ thousands): Financial Advisory / Asset Management / Corporate
        adjusted net revenue, adjusted net revenue, adjusted comp + non-comp ratios, adjusted operating margin, adjusted diluted EPS.
      - Asset Management text: management fees (and other revenue), incentive fees, other revenue on an adjusted basis ($ millions, rounded).
      - AUM table: Average AUM ($ millions) for the quarter.
  * Form 10-Q (Q1-Q3) / 10-K (Q4), MD&A:
      - "Summary of changes in AUM by asset class": beginning, inflows, outflows, net flows, acquisitions/(divestitures), market,
        FX, ending ($ millions) per asset class. Q4 is not printed in the 10-K (full year only): Q4 = full year (10-K) minus nine
        months (Q3 10-Q) and is flagged as calculated.
      - Headcount table: period-end Managing Directors by segment.
      - "Number of clients with fees greater than $1 million: Financial Advisory" (quarter column; the 10-K gives the full year only,
        so Q4 is left blank).
Validation per quarter (quarter rejected otherwise): FA + AM + Corporate adjusted revenue = adjusted net revenue (+-$2K);
AUM rollforward per class ties (beg + net + acq + mkt + fx = end, +-$2M) and classes sum to the total.
Incremental and warn-only in the weekday refresh; --full re-parses every quarter from Q1 2024.
"""
import gzip, html, json, pathlib, re, subprocess, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = ROOT / "companies" / "raw" / "laz_raw.json"
CIK = 1311370
UA = {"User-Agent": "Research Hines research-hub LAZ quarterly KPIs research@example.com", "Accept-Encoding": "gzip"}
PAUSE = 0.25
FIRST_END = "2024-03-31"
QN = {"first": 1, "second": 2, "third": 3, "fourth": 4}
_cache = {}


def get(url):
    if url in _cache:
        return _cache[url]
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)
    b = r.read()
    if r.headers.get("Content-Encoding") == "gzip":
        b = gzip.decompress(b)
    time.sleep(PAUSE)
    _cache[url] = b
    return b


def to_lines(h):
    t = re.sub(r"(?is)<(script|style).*?</\1>", "", h)
    t = re.sub(r"(?i)<(td|th)[^>]*>", " | ", t)
    t = re.sub(r"(?i)</tr>|<br[^>]*>|</p>|</div>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", "", t)).replace("\xa0", " ")
    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r"( \| )+( ?\|)*", " | ", t)
    t = re.sub(r"\n\s*\n+", "\n", t)
    return t.split("\n")


def nums(line):
    """Numeric cells of a table row (skips the label, '$' and '%' cells); (x) -> -x; '–' -> 0."""
    out = []
    for p in [p.strip() for p in line.split("|")[2:]]:
        p = p.replace("$", "").replace(",", "").replace("%", "").strip()
        if p in ("", ):
            continue
        if p in ("–", "-", "—"):
            out.append(0.0); continue
        m = re.fullmatch(r"\(?(-?\d+(?:\.\d+)?)\)?", p)
        if m:
            v = float(m.group(1)); out.append(-v if p.startswith("(") else v)
    return out


def row(lines, label, start=0, end=None, mn=1):
    rx = re.compile(r"^\s*\|\s*" + label + r"\s*\|")
    for i in range(start, end or len(lines)):
        if rx.search(lines[i]):
            v = nums(lines[i])
            if len(v) >= mn:
                return v, i
    return None, None


def submissions():
    j = json.loads(get(f"https://data.sec.gov/submissions/CIK{CIK:010d}.json"))
    r = j["filings"]["recent"]
    return [dict(form=r["form"][i], filed=r["filingDate"][i], acc=r["accessionNumber"][i], doc=r["primaryDocument"][i],
                 items=r["items"][i], period=r["reportDate"][i]) for i in range(len(r["form"]))]


def arch(acc, name):
    return f"https://www.sec.gov/Archives/edgar/data/{CIK}/{acc.replace('-', '')}/{name}"


def release_url(f):
    idx = json.loads(get(arch(f["acc"], "index.json")))
    for it in idx["directory"]["item"]:
        if re.fullmatch(r"laz\d{4}q\dpr\.htm", it["name"]):
            return arch(f["acc"], it["name"]), it["name"]
    return None, None


def parse_release(url):
    L = to_lines(get(url).decode("utf-8", "ignore"))
    T = "\n".join(L)
    head = re.search(r"for the quarter ended (\w+ \d+, \d{4})", T)
    # selected summary (adjusted), three-month table = first table in $ thousands
    s = next(i for i, l in enumerate(L) if "SELECTED SUMMARY FINANCIAL INFORMATION" in l)
    fa, _ = row(L, "Financial Advisory", s); am, _ = row(L, "Asset Management", s); co, _ = row(L, "Corporate", s)
    F = r"(?: \([a-z]\))?"
    tot, _ = row(L, "Adjusted net revenue" + F, s)
    comp, _ = row(L, "Adjusted compensation ratio" + F, s); nc, _ = row(L, "Adjusted non-compensation ratio" + F, s)
    opm, _ = row(L, "Adjusted operating margin" + F, s); eps, _ = row(L, r"Adjusted diluted net income(?: \(loss\))? per share", s)
    a = next(i for i, l in enumerate(L) if l.strip().startswith("ASSETS UNDER MANAGEMENT"))
    avg, _ = row(L, "Average AUM", a)
    out = {"fa_adj": fa[0] / 1000, "am_adj": am[0] / 1000, "corp_adj": co[0] / 1000, "adj_rev": tot[0] / 1000,
           "adj_comp": comp[0], "adj_noncomp": nc[0], "opm_adj": opm[0] if opm else None, "adj_eps": eps[0], "aum_avg": avg[0]}
    chk = abs(fa[0] + am[0] + co[0] - tot[0])
    if chk > 2:
        raise ValueError(f"{url}: FA+AM+Corp {fa[0]+am[0]+co[0]} != adjusted net revenue {tot[0]}")
    num = lambda s: float(s.replace(",", ""))
    q = r"for the (first|second|third|fourth) quarter of (\d{4})"
    m = re.search(r"Management fees and other revenue,? on an adjusted basis\d?,? were \$([\d,.]+) million", T)
    if m:
        out["mfo_adj"] = num(m.group(1))
    m = re.search(r"Management fees,? on an adjusted basis\d?,? were \$([\d,.]+) million", T)
    if m:
        out["mf_adj"] = num(m.group(1))
    m = re.search(r"Incentive fees,? on an adjusted basis\d?,? (?:during the period )?were \$([\d,.]+) million", T)
    if m:
        out["inc_adj"] = num(m.group(1))
    m = re.search(r"Other revenue\d? on an adjusted basis\d? was \$([\d,.]+) million " + q + r", compared to \$([\d,.]+) million " + q, T)
    if m:
        out["oth_adj"] = num(m.group(1)); out["_oth_prior"] = (num(m.group(4)), int(m.group(6)), QN[m.group(5)])
    mfo = out.get("mfo_adj", out.get("mf_adj", 0) + out.get("oth_adj", 0) if "mf_adj" in out else None)
    if mfo is None or "inc_adj" not in out:
        raise ValueError(f"{url}: management / incentive fee sentence not found")
    if abs(out["am_adj"] - mfo - out["inc_adj"]) > 1.5:  # text figures are rounded to $1M
        raise ValueError(f"{url}: fees {mfo}+{out['inc_adj']} do not tie to AM adjusted revenue {out['am_adj']}")
    return out


def parse_rollforward(L, title_rx):
    """Find the table whose title matches title_rx; return {class: [beg, in, out, net, acq, mkt, fx, end]} + total."""
    rx = re.compile(title_rx)
    for i, l in enumerate(L):
        if rx.search(l):
            res = {}
            for j in range(i + 1, min(i + 40, len(L))):
                m = re.match(r"^\s*\|\s*(Equity|Fixed Income|Other|Multi Asset|Alternative Investments|Total)\s*\|", L[j])
                if not m:
                    continue
                v = nums(L[j])
                if len(v) == 7:  # no acquisitions column (2024-2025 filings)
                    v = v[:4] + [0.0] + v[4:]
                if len(v) != 8:
                    continue
                res[m.group(1)] = v
                if m.group(1) == "Total":
                    return res
    return None


def parse_periodic(url, end, nine=False):
    L = to_lines(get(url).decode("utf-8", "ignore"))
    y, mo = int(end[:4]), int(end[5:7])
    mname = {3: "March 31", 6: "June 30", 9: "September 30", 12: "December 31"}[mo]
    out = {}
    if mo == 12:
        out["rf_fy"] = parse_rollforward(L, rf"^\s*\|\s*Year Ended December 31, {y}")
    else:
        out["rf_q"] = parse_rollforward(L, rf"^\s*\|\s*Three Months Ended {mname}, {y}")
        if mo == 9:
            out["rf_9m"] = parse_rollforward(L, rf"^\s*\|\s*Nine Months Ended {mname}, {y}")
    # headcount: first 'Financial Advisory' row after 'Managing Directors:'
    k = next((i for i, l in enumerate(L) if re.search(r"\|\s*Managing Directors:", l)), None)
    if k is not None:
        fa, _ = row(L, "Financial Advisory", k, k + 6); am, _ = row(L, "Asset Management", k, k + 6)
        tt, _ = row(L, "Total Managing Directors", k, k + 8)
        out["md_fa"], out["md_am"], out["md_tot"] = fa[0], am[0], tt[0]
    k = next((i for i, l in enumerate(L) if "Number of clients with fees greater than $1 million" in l), None)
    if k is not None and mo != 12:
        fa, _ = row(L, "Financial Advisory", k, k + 4); out["clients_1m"] = fa[0]
    T = "\n".join(L)
    m = re.search(r"Three Months Ended[^\n]*\n(?:.*\n){0,40}?.*?Management fees, on an adjusted basis, were \$([\d,]+) million, an? (?:increase|decrease) of \$[\d,]+ million, or \d+%, as compared to \$([\d,]+) million in the 2025 period", T)
    if m:
        out["_mf_prior"] = float(m.group(2).replace(",", ""))
    return out


def tie(rf, tag):
    for c, v in rf.items():
        beg, inn, outf, net, acq, mkt, fx, end = v
        if abs(beg + net + acq + mkt + fx - end) > 2 or abs(inn + outf - net) > 2:
            raise ValueError(f"{tag}: {c} rollforward does not tie {v}")
    for i in (0, 3, 7):
        s = sum(v[i] for c, v in rf.items() if c != "Total")
        if abs(s - rf["Total"][i]) > 3:
            raise ValueError(f"{tag}: classes do not sum to total (col {i}: {s} vs {rf['Total'][i]})")


def main():
    full = "--full" in sys.argv
    raw = json.loads(RAW.read_text()) if RAW.exists() and not full else {"quarters": []}
    have = {q["end"] for q in raw["quarters"]}
    subs = submissions()
    rel = [f for f in subs if f["form"] == "8-K" and "2.02" in f["items"]]
    per = {f["period"]: f for f in subs if f["form"] in ("10-Q", "10-K")}
    ends = sorted(e for e in per if e >= FIRST_END)
    new = []
    for end in ends:
        if end in have:
            continue
        y, mo = int(end[:4]), int(end[5:7]); qn = mo // 3
        # earnings release: first Item 2.02 8-K filed after the quarter end whose exhibit is laz{y}q{qn}pr.htm
        rurl = None
        for f in sorted(rel, key=lambda f: f["filed"]):
            if f["filed"] > end:
                u, name = release_url(f)
                if name == f"laz{y}q{qn}pr.htm":
                    rurl, rfiled = u, f["filed"]; break
        if not rurl:
            print(f"LAZ: no earnings release found for {end}; skipped"); continue
        pf = per[end]; purl = arch(pf["acc"], pf["doc"])
        try:
            r = parse_release(rurl)
            p = parse_periodic(purl, end)
            if mo == 12:
                q3 = f"{y}-09-30"; p3 = parse_periodic(arch(per[q3]["acc"], per[q3]["doc"]), q3)
                fy, n9 = p["rf_fy"], p3["rf_9m"]; tie(fy, end + " FY"); tie(n9, q3 + " 9M")
                rf = {c: [n9[c][7]] + [fy[c][k] - n9[c][k] for k in range(1, 7)] + [fy[c][7]] for c in fy}
                q4calc = True; p9url = arch(per[q3]["acc"], per[q3]["doc"])
            else:
                rf = p["rf_q"]; q4calc = False; p9url = None
            tie(rf, end)
        except Exception as e:
            print(f"::warning::LAZ {end}: parse failed, quarter skipped: {e}"); continue
        rec = {"q": f"Q{qn} {y}", "end": end, "src": rurl, "filed": rfiled, "src2": purl, "src2_form": pf["form"], "src2_filed": pf["filed"],
               "q4_flows_calc": q4calc, "src3": p9url, "rf": rf}
        rec.update({k: v for k, v in r.items()})
        rec.update({k: v for k, v in p.items() if not k.startswith("rf_")})
        new.append(rec); print("LAZ: parsed", rec["q"])
    if not new:
        print("LAZ: no new quarters"); return
    allq = {q["end"]: q for q in raw["quarters"]}
    for r in new:
        allq[r["end"]] = r
    Q = [allq[k] for k in sorted(allq)]
    # recast 2025 comparatives published in 2026 filings (management fees ex other revenue; other revenue)
    byq = {(int(q["end"][:4]), int(q["end"][5:7]) // 3): q for q in Q}
    for q in Q:
        y, n = int(q["end"][:4]), int(q["end"][5:7]) // 3
        prior = byq.get((y - 1, n))
        if not prior:
            continue
        if q.get("_oth_prior"):
            v, py, pn = q["_oth_prior"]
            if (py, pn) == (y - 1, n):
                prior["oth_adj_recast"] = v; prior["recast_src"] = q["src"]
        if q.get("_mf_prior") is not None:
            prior["mf_adj_recast"] = q["_mf_prior"]; prior["recast_src2"] = q["src2"]
    raw["quarters"] = Q
    raw["generated"] = time.strftime("%Y-%m-%d %H:%M", time.gmtime())
    RAW.write_text(json.dumps(raw, indent=1))
    print("LAZ: wrote", RAW, len(Q), "quarters")
    subprocess.run([sys.executable, str(ROOT / "companies" / "build_companies.py")], check=True)


if __name__ == "__main__":
    main()
