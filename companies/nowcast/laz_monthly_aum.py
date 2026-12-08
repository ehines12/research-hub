"""Lazard (LAZ) monthly AUM rollforward -> data/laz_monthly_aum.json (+ data/company-LAZ-monthly-aum.xlsx).

Store: companies/raw/laz_monthly_raw.json, one record per month ($ millions): beginning AUM, net flows, market, FX,
acquisitions/(divestitures), ending AUM, with source URLs. Nov 2024 - Oct 2026 come from Lazard's "Monthly Assets Under
Management" historical table (exact $M; every month ties and chains). Lazard's IR site (lazardinvestorrelations.com /
gcs-web) refuses scripted fetches, so new months are added from the monthly press release on PR Newswire:
  "Lazard Reports {Month} {Year} Assets Under Management" -> ending AUM by asset class is exact ($M, table); the market / FX /
  net flow / acquisition components are stated in the text rounded to $0.1 billion, so such months are flagged rounded=True.
Usage:
  python3 companies/nowcast/laz_monthly_aum.py            # check PR Newswire for a newer month, append it, rebuild json/xlsx
  python3 companies/nowcast/laz_monthly_aum.py --offline  # rebuild json/xlsx from the store only
  python3 companies/nowcast/laz_monthly_aum.py --set 2026-11 --net -873 --mkt -3071 --fx -3311 [--acq 0] --src URL
      # manual update: replace a month's components with exact $M figures (e.g. from the Historical AUM PDF on
      # lazardinvestorrelations.com/results-and-reports/monthly-aum/, opened in a browser); clears the rounded flag.
      # The beginning AUM (prior ending) + components must equal the stored ending AUM within $2M or the update is refused.
Warn-only in the weekday refresh. Derived values (labelled calculated on the page): % of beginning AUM, annualized organic
growth (x12), trailing 12/24-month sums, ranks, mean/median.
"""
import html, json, pathlib, re, statistics as st, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = ROOT / "companies" / "raw" / "laz_monthly_raw.json"
OUT = ROOT / "data" / "laz_monthly_aum.json"
XLSX = ROOT / "data" / "company-LAZ-monthly-aum.xlsx"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 research-hub (research@example.com)"}
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
LIST = "https://www.prnewswire.com/search/news/?keyword=Lazard%20Reports%20Assets%20Under%20Management&pagesize=100"


def get(url):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)
    time.sleep(0.5)
    return r.read().decode("utf-8", "ignore")


def text(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", "", h)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h)))


def nxt(m):
    y, mo = int(m[:4]), int(m[5:7]) + 1
    return f"{y + (mo > 12)}-{(mo - 1) % 12 + 1:02d}"


def parse_release(url, month, beg):
    t = text(get(url))
    mname = MONTHS[int(month[5:7]) - 1]
    i = t.find("reported today that its preliminary assets under management")
    if i < 0 or not re.search(rf"as of {mname} \d+, {month[:4]}", t[i:i + 300]):
        raise ValueError("release text not recognised")
    s = t[i:i + 900]
    bn = lambda x: round(float(x) * 1000)
    def comp(rx):
        m = re.search(rx, s)
        return None if not m else (bn(m.group(2)) if m.group(1) in ("appreciation", "inflows") else -bn(m.group(2)))
    mkt = comp(r"market (appreciation|depreciation) of \$([\d.]+) billion")
    fx = comp(r"(?:FX|foreign exchange) (appreciation|depreciation) of \$([\d.]+) billion")
    net = comp(r"net (inflows|outflows) of \$([\d.]+) billion")
    if mkt is None or fx is None or net is None:
        raise ValueError("could not find market / FX / net flow components")
    acq, note = 0, None
    m = re.search(r"(?:an? )?(increase|decrease) of \$([\d.]+) billion (?:related to|attributable to) ([^.]+?)(?: and net| \.|\.)", s)
    if m:
        acq = bn(m.group(2)) * (1 if m.group(1) == "increase" else -1); note = "Acquisition/divestiture: " + m.group(0).strip()
    else:
        m = re.search(r"(?:a |an )?\$([\d.]+) billion (increase|decrease) (?:related to|attributable to) ([^,.]+?)(?= and net|,|\.)", s)
        if m:
            acq = bn(m.group(1)) * (1 if m.group(2) == "increase" else -1); note = "Acquisition/divestiture: " + m.group(0).strip()
    m = re.search(r"Total AUM \$?\s?([\d,]+) \$?\s?([\d,]+)", t[i:])
    if not m:
        raise ValueError("Total AUM table row not found")
    end, prev_end = int(m.group(1).replace(",", "")), int(m.group(2).replace(",", ""))
    checks = []
    if prev_end != beg:
        checks.append(f"prior-month column {prev_end:,} differs from stored ending AUM {beg:,} (prior month revised); stored beginning kept")
    gap = end - (beg + net + mkt + fx + acq)
    if abs(gap) > 300:
        raise ValueError(f"components miss the AUM change by {gap}M (> rounding)")
    rd = re.search(r"(?:NEW YORK, )?(\w{3,9}\.? \d{1,2}, \d{4}) /PRNewswire/", t)
    return {"month": month, "beg": beg, "net": net, "mkt": mkt, "fx": fx, "acq": acq, "end": end, "rounded": True,
            "rounding_gap": gap, "comp_src": url, "rel_src": url, "release_date": rd.group(1) if rd else None,
            "note": note, "checks": checks or None}


def check_new(raw):
    M = raw["months"]; last = M[-1]["month"]; want = nxt(last)
    links = sorted(set(re.findall(r'href="(/news-releases/lazard-reports-([a-z]+)-(\d{4})-assets-under-management-\d+\.html)"', get(LIST))))
    found = {f"{y}-{MONTHS.index(m.capitalize()) + 1:02d}": "https://www.prnewswire.com" + u for u, m, y in links if m.capitalize() in MONTHS}
    added = []
    while want in found:
        rec = parse_release(found[want], want, M[-1]["end"])
        M.append(rec); added.append(want); print("LAZ monthly: added", want, rec)
        want = nxt(want)
    return added


def build(raw):
    M = raw["months"]
    for r in M:
        r["chg"] = r["end"] - r["beg"]
        for k in ("net", "mkt", "fx"):
            r[k + "_pct"] = round(r[k] / r["beg"] * 100, 3)
        r["og_ann_pct"] = round(r["net"] / r["beg"] * 1200, 2)
    for i, r in enumerate(M):
        r["t12_net"] = sum(x["net"] for x in M[i - 11:i + 1]) if i >= 11 else None
        r["t24_net"] = sum(x["net"] for x in M[i - 23:i + 1]) if i >= 23 else None
    L, P = M[-1], M[-25:-1] if len(M) >= 25 else M[:-1]
    def rank(k):  # 1 = most negative among the prior months + latest
        return 1 + sum(1 for x in P if x[k] < L[k])
    stats = {"n_prior": len(P), "prior_from": P[0]["month"], "prior_to": P[-1]["month"]}
    for k in ("net", "mkt", "fx", "net_pct", "mkt_pct", "fx_pct"):
        v = [x[k] for x in P]
        stats[k] = {"latest": L[k], "mean": round(st.mean(v), 3), "median": round(st.median(v), 3), "min": min(v), "max": max(v),
                    "rank_worst": rank(k), "of": len(P) + 1}
    stats["outflow_months_prior"] = sum(1 for x in P if x["net"] < 0)
    w12, w24 = M[-12:], M[-24:]
    stats["t12"] = {"from": w12[0]["month"], "net": sum(x["net"] for x in w12), "mkt": sum(x["mkt"] for x in w12), "fx": sum(x["fx"] for x in w12),
                    "acq": sum(x["acq"] for x in w12), "beg": w12[0]["beg"]}
    stats["t24"] = {"from": w24[0]["month"], "net": sum(x["net"] for x in w24), "mkt": sum(x["mkt"] for x in w24), "fx": sum(x["fx"] for x in w24),
                    "acq": sum(x["acq"] for x in w24), "beg": w24[0]["beg"]}
    for k in ("t12", "t24"):
        s = stats[k]; s["net_pct_beg"] = round(s["net"] / s["beg"] * 100, 2); s["net_pct_ann"] = round(s["net"] / s["beg"] * 100 * 12 / (12 if k == "t12" else 24), 2)
    ex = [x["net"] for x in P if not (x.get("note") or "").startswith("Outflows included $16.8B")]
    stats["prior_ex_nov25"] = {"mean": round(st.mean(ex)), "median": st.median(ex), "n": len(ex)}
    notes = [
        "Source: Lazard 'Monthly Assets Under Management' historical table (exact $ millions) for " + M[0]["month"] + " onward, and Lazard's monthly AUM press release (PR Newswire) for months flagged ROUNDED: the release states market, FX and net flows only to $0.1 billion, while ending AUM is exact. Rounded months are replaced with exact figures via the --set manual update once Lazard posts the Historical AUM table (Lazard's IR site blocks scripted downloads).",
        "Other = acquisitions/(divestitures) as footnoted by Lazard: Feb 2026 −$1.5B sale of the stake in the Edgewater Funds management vehicles; Jun 2026 +$1.0B from acquiring a controlling interest in Elaia Partners.",
        "Named one-offs in the releases: Dec 2024 outflows included $3.3B from two concentrated sub-advisory relationships; May 2025 included $4.3B from a single sub-advised relationship; Nov 2025 included $16.8B from the closure of one U.S. sub-advised relationship.",
        "* Calculated, not reported: % of beginning AUM = component ÷ beginning-of-month AUM; organic growth ann. = net flows ÷ beginning AUM × 12; trailing 12M / 24M = sum of monthly net flows; ranks, mean and median over the 24 months before the latest month.",
    ]
    return {"generated": time.strftime("%Y-%m-%d %H:%M", time.gmtime()), "hist_src": raw.get("hist_src"),
            "coverage": {"from": M[0]["month"], "to": L["month"]}, "months": M, "stats": stats, "notes": notes}


def xlsx(D):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font
    except ImportError:
        print("openpyxl missing; xlsx skipped"); return
    wb = Workbook(); ws = wb.active; ws.title = "Monthly AUM"
    ws.append(["Month", "Beginning AUM ($M)", "Market ($M)", "FX ($M)", "Net flows ($M)", "Acq./(div.) ($M)", "Ending AUM ($M)",
               "Net flows % beg. AUM (calc.)", "Market % beg. (calc.)", "FX % beg. (calc.)", "Trailing 12M net flows (calc.)", "Trailing 24M net flows (calc.)",
               "Components rounded to $0.1B?", "Components source", "Release", "Note"])
    for c in ws[1]: c.font = Font(bold=True)
    for r in D["months"]:
        ws.append([r["month"], r["beg"], r["mkt"], r["fx"], r["net"], r["acq"], r["end"], r["net_pct"], r["mkt_pct"], r["fx_pct"], r["t12_net"], r["t24_net"],
                   "yes" if r.get("rounded") else "no", r["comp_src"], r["rel_src"], r.get("note") or ""])
    n = wb.create_sheet("Notes"); [n.append([t]) for t in D["notes"]]
    wb.save(XLSX)


def main():
    raw = json.loads(RAW.read_text())
    a = sys.argv[1:]
    if "--set" in a:
        g = lambda k, d=None: (a[a.index(k) + 1] if k in a else d)
        mo = g("--set"); M = raw["months"]; i = next(j for j, r in enumerate(M) if r["month"] == mo)
        r = M[i]; new = {k: int(g("--" + k, r[k])) for k in ("net", "mkt", "fx", "acq")}
        if abs(r["beg"] + sum(new.values()) - r["end"]) > 2:
            sys.exit(f"refused: {r['beg']} + {new} != ending {r['end']}")
        r.update(new); r["rounded"] = False; r.pop("rounding_gap", None); r["comp_src"] = g("--src", r["comp_src"])
        RAW.write_text(json.dumps(raw, indent=1)); print("updated", mo)
    elif "--offline" not in a:
        try:
            added = check_new(raw)
        except Exception as e:
            print(f"::warning::LAZ monthly AUM check failed ({e}); previous data kept"); added = []
        if added:
            RAW.write_text(json.dumps(raw, indent=1))
        elif OUT.exists():
            print("LAZ monthly: no new month"); return
    D = build(raw)
    OUT.write_text(json.dumps(D, indent=1)); xlsx(D)
    print("wrote", OUT, D["coverage"])


if __name__ == "__main__":
    main()
