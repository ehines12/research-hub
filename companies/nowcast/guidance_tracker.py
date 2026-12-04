"""Guidance tracker: build data/guidance-tracker.json and data/guidance-tracker.xlsx from the curated
store companies/guidance/items.json. Each item is one piece of management guidance with its verbatim quote
(or a labeled paraphrase), source link, the period it applies to, the reported actual and a verdict
(beat / met / missed / pending). To extend each quarter, append items to items.json and re-run:
    python3 companies/nowcast/guidance_tracker.py
No network access; scorecards are recomputed from the items."""
import json, re, pathlib, datetime, collections
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "companies/guidance/items.json"
OUT = ROOT / "data/guidance-tracker.json"
XLSX = ROOT / "data/guidance-tracker.xlsx"
VERDICTS = ["beat", "met", "missed", "pending"]

def period_key(p):
    """Sortable end-of-period key, e.g. Q4'25 -> 2025-12, FY26 -> 2026-12, 2H26 -> 2026-12, 1Q27 -> 2027-03."""
    p = p or ""
    m = re.match(r"Q([1-4])'(\d\d)", p) or re.match(r"([1-4])Q(\d\d)", p)
    if m: return f"20{m.group(2)}-{int(m.group(1))*3:02d}"
    m = re.match(r"FY(\d\d)", p)
    if m: return f"20{m.group(1)}-12"
    m = re.match(r"([12])H(\d\d)", p)
    if m: return f"20{m.group(2)}-{6 if m.group(1)=='1' else 12:02d}"
    return "9999-99"

def bias(c):
    s = c["beat"] + c["met"] + c["missed"]
    if s < 4: return "Insufficient data"
    net = (c["beat"] - c["missed"]) / s
    return ("Conservative (sandbags)" if net >= 0.4 else "Leans conservative" if net >= 0.1 else
            "Balanced" if net > -0.1 else "Aggressive (over-promises)")

def score(items):
    c = collections.Counter(x["verdict"] for x in items)
    c = {v: c.get(v, 0) for v in VERDICTS}
    s = c["beat"] + c["met"] + c["missed"]
    return dict(c, items=len(items), scored=s,
                hit_rate=round((c["beat"] + c["met"]) / s, 3) if s else None,
                beat_rate=round(c["beat"] / s, 3) if s else None,
                miss_rate=round(c["missed"] / s, 3) if s else None,
                at_risk=sum(1 for x in items if x.get("at_risk")), bias=bias(c))

def first_sentence(t):
    m = re.match(r"(.+?[.!?])(\s|$)", (t or "").strip())
    return m.group(1) if m else (t or "").strip()

def split_gaps(gaps, tickers):
    """Gaps that open with a ticker (e.g. 'UBSI: ...', 'CFR: ...', 'UMBF guides ...') belong to that name's
    drill-down; the rest stay as cross-name caveats on the summary."""
    own, general = collections.defaultdict(list), []
    for g in gaps:
        m = re.match(r"([A-Z]{2,5})\b", g)
        (own[m.group(1)] if m and m.group(1) in tickers else general).append(g)
    return own, general

def main():
    S = json.loads(SRC.read_text())
    items = S["items"]
    for x in items:
        x["period_key"] = period_key(x["period"])
        x["at_risk"] = x["verdict"] == "pending" and "at risk" in (x.get("note") or "").lower()
    by = collections.defaultdict(list)
    for x in items: by[x["ticker"]].append(x)
    cards = []
    own_gaps, general_gaps = split_gaps(S["gaps"], {n["ticker"] for n in S["names"]})
    for n in S["names"]:
        t = n["ticker"]; sc = score(by[t])
        cats = collections.Counter(x["category"] for x in by[t] if x["verdict"] == "missed")
        by_c = [dict(category=k, **score([x for x in by[t] if x["category"] == k])) for k in sorted({x["category"] for x in by[t]})]
        cards.append(dict(n, takeaway=n.get("takeaway") or first_sentence(n.get("evolution")), **sc, miss_categories=dict(cats),
                          by_category=by_c, caveats=own_gaps.get(t, []),
                          last_given=max((x["given_q"] for x in by[t]), default=None)))
    cats = sorted({x["category"] for x in items})
    by_cat = [dict(category=k, **score([x for x in items if x["category"] == k])) for k in cats]
    tot = score(items)
    scored = [c for c in cards if c["scored"] >= 4]
    rank = sorted(scored, key=lambda c: (c["beat"] - c["missed"]) / c["scored"], reverse=True)
    summary = dict(tot, names=len(cards),
                   most_conservative=[c["ticker"] for c in rank[:4]],
                   least_reliable=[c["ticker"] for c in sorted(scored, key=lambda c: (c["hit_rate"], -c["missed"]))[:3]],
                   third_party_quotes=sum(1 for x in items if x["third_party"]),
                   paraphrases=sum(1 for x in items if x["quote_type"].startswith("paraphrase")))
    outstanding = sorted([x for x in items if x["verdict"] == "pending"], key=lambda x: (not x["at_risk"], x["period_key"], x["ticker"]))
    doc = dict(generated=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M"),
               about=S["about"], verdict_rules=S["verdict_rules"], gaps=general_gaps,
               through="Q3 2026 results (reported Oct 2026)", summary=summary, scorecards=cards,
               by_category=by_cat, items=items, outstanding_ids=[x["id"] for x in outstanding])
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    write_xlsx(doc, outstanding, S["gaps"])
    print(f"guidance-tracker: {len(items)} items, {len(cards)} names, hit rate {tot['hit_rate']}")

def write_xlsx(doc, outstanding, all_gaps):
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment
    wb = Workbook()
    cols = [("ticker","Ticker"),("given","Given"),("category","Category"),("metric","Metric"),("guidance","Guidance (range / value)"),
            ("quote","Quote"),("quote_type","Quote type"),("period","Applies to"),("actual","Actual"),("verdict","Verdict"),
            ("at_risk","At risk"),("note","Note"),("source","Source"),("source_type","Source type"),("actual_source","Actual source")]
    def sheet(ws, rows, freeze="E2", widths=None):
        ws.append([c[1] for c in cols])
        for x in rows: ws.append(["Y" if (k == "at_risk" and x.get(k)) else "" if k == "at_risk" else x.get(k) for k, _ in cols])
        for c in ws[1]: c.font = Font(bold=True); c.alignment = Alignment(wrap_text=True, vertical="top")
        ws.freeze_panes = freeze
        W = dict(ticker=7, given=9, category=14, metric=28, guidance=34, quote=60, quote_type=18, period=9, actual=40, verdict=9, at_risk=7, note=40, source=40, source_type=22, actual_source=40)
        for i, (k, _) in enumerate(cols): ws.column_dimensions[ws.cell(1, i + 1).column_letter].width = W[k]
        for r in ws.iter_rows(min_row=2):
            for c in r: c.alignment = Alignment(wrap_text=True, vertical="top")
    ws = wb.active; ws.title = "Items"
    sheet(ws, sorted(doc["items"], key=lambda x: (x["ticker"], x["given_q"], x["period_key"])))
    sc = wb.create_sheet("Scorecard")
    h = ["Ticker","Name","Items","Scored","Beat","Met","Missed","Pending","Hit rate","Beat rate","Miss rate","Bias","At-risk pending","How guidance changed"]
    sc.append(h)
    for c in doc["scorecards"]:
        sc.append([c["ticker"], c["name"], c["items"], c["scored"], c["beat"], c["met"], c["missed"], c["pending"], c["hit_rate"], c["beat_rate"], c["miss_rate"], c["bias"], c["at_risk"], c["evolution"]])
    s = doc["summary"]
    sc.append([]); sc.append(["All", f"{s['names']} names", s["items"], s["scored"], s["beat"], s["met"], s["missed"], s["pending"], s["hit_rate"], s["beat_rate"], s["miss_rate"], "", s["at_risk"], ""])
    for c in sc[1]: c.font = Font(bold=True)
    for r in sc.iter_rows(min_row=2):
        for c in r[8:11]: c.number_format = "0%"
        r[13].alignment = Alignment(wrap_text=True, vertical="top")
    for k, w in zip("ABCDEFGHIJKLMN", [7, 26, 7, 7, 6, 6, 7, 8, 8, 8, 8, 24, 9, 90]): sc.column_dimensions[k].width = w
    sc.freeze_panes = "C2"
    bc = wb.create_sheet("By category")
    bc.append(["Category","Items","Scored","Beat","Met","Missed","Pending","Hit rate","Beat rate","Miss rate"])
    for c in doc["by_category"]: bc.append([c["category"], c["items"], c["scored"], c["beat"], c["met"], c["missed"], c["pending"], c["hit_rate"], c["beat_rate"], c["miss_rate"]])
    for c in bc[1]: c.font = Font(bold=True)
    for r in bc.iter_rows(min_row=2):
        for c in r[7:10]: c.number_format = "0%"
    bc.column_dimensions["A"].width = 20
    sheet(wb.create_sheet("Outstanding"), outstanding)
    n = wb.create_sheet("Notes & sources")
    n.append(["Notes"]); n["A1"].font = Font(bold=True)
    n.append([doc["about"]]); n.append([f"Coverage: through {doc['through']}. Built {doc['generated']} UTC."])
    for k, v in doc["verdict_rules"].items(): n.append([f"{k}: {v}"])
    n.append([]); n.append(["Gaps and caveats"]); n.cell(n.max_row, 1).font = Font(bold=True)
    for g in all_gaps: n.append([g])
    n.column_dimensions["A"].width = 140
    for r in n.iter_rows():
        for c in r: c.alignment = Alignment(wrap_text=True, vertical="top")
    wb.save(XLSX)

if __name__ == "__main__":
    main()
