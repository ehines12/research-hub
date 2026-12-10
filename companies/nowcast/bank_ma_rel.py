"""Acquirer total return minus KRE total return after each Bank M&A announcement -> deal["rel"] in data/bank-ma.json.

Called from bank_ma.py (warn-only in the weekday refresh). Price source: Yahoo Finance chart API (free, no login),
dividend- and split-adjusted daily closes ("adjclose"), acquirer ticker vs KRE (SPDR S&P Regional Banking ETF).

Definitions (all computed figures are labelled "(calc)" on the page):
  release time   earliest of the deal's announcement-document EDGAR acceptance times (Eastern), unless a documented
                 override in companies/bank_ma/rel_timing.json gives an earlier explicit press-release timestamp.
  reaction day   first NYSE session whose 4:00 pm ET close is after the release time (same day if released before the close,
                 else the next session; weekends/holidays roll to the next session). Weekday/holiday calendar = KRE's own trading days.
  base           close of the last trading session BEFORE the reaction day (= t0). For a pre-open release this is the close
                 before the announcement date; for an after-close release it is the announcement-day close.
  t+1            close of the reaction day.        t+10  close of the 10th session after the base (reaction day = session 1).
  t+63           close of the 63rd session after the base (~90 calendar days).  Trading-day count, not calendar days.
  relative       acquirer total return - KRE total return, in percentage points, each = adjclose(end)/adjclose(base) - 1.
  blank          window not yet elapsed (no completed session), or price data missing at the base/end date. Never estimated.
Run:  python3 companies/nowcast/bank_ma_rel.py [--full]   (rebuilds data/bank-ma.json rel fields via bank_ma.main)
"""
import datetime as dt, json, pathlib, re, statistics, time, urllib.request
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parents[2]
OVR = ROOT / "companies" / "bank_ma" / "rel_timing.json"
ET = ZoneInfo("America/New_York")
BENCH = "KRE"
WINDOWS = [("t1", 1, "t+1 (announcement day)"), ("t10", 10, "t+10 trading days"), ("t63", 63, "t+63 trading days (~90 calendar days)")]
# Yahoo symbol changes: Berkshire Hills Bancorp (BHLB) became Beacon Financial (BBT) on the Brookline merger close (Sep 2025);
# Yahoo carries the full BHLB price history under BBT and returns 404 for BHLB.
SYM = {"BHLB": "BBT"}
SYM_NOTE = {"BHLB": "Ticker changed BHLB -> BBT (Beacon Financial) after the Brookline merger; Yahoo serves the continuous history under BBT."}
YH = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1={p1}&period2={p2}&interval=1d&events=div%7Csplit&includeAdjustedClose=true"
YH_PAGE = "https://finance.yahoo.com/quote/{sym}/history/"
SOURCE = ("Yahoo Finance chart API (free, no login): daily closes adjusted for dividends and splits (\"adjclose\"), acquirer vs KRE "
          "(State Street SPDR S&P Regional Banking ETF). Announcement times: EDGAR acceptance time of each deal's announcement 8-K / Form 425 "
          "(links in the row detail), or the press-release timestamp where the release states one.")


def _get(url, ua, tries=4):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=ua), timeout=40) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            last = e; time.sleep(2 * (i + 1))
    raise RuntimeError(f"{url}: {last}")


def series(sym, start="2023-12-01"):
    """date(str) -> adjclose, for completed sessions only."""
    p1 = int(dt.datetime.fromisoformat(start).replace(tzinfo=dt.timezone.utc).timestamp()); p2 = int(time.time()) + 86400
    r = json.loads(_get(YH.format(sym=sym, p1=p1, p2=p2), {"User-Agent": "Mozilla/5.0"}))["chart"]["result"][0]
    ts, ad = r["timestamp"], r["indicators"]["adjclose"][0]["adjclose"]
    now = dt.datetime.now(ET); out = {}
    for t, a in zip(ts, ad):
        d = dt.datetime.fromtimestamp(t + r["meta"].get("gmtoffset", -18000), dt.timezone.utc).date()  # exchange-local session date
        if d == now.date() and now.time() < dt.time(16, 30): continue  # today's session not final yet
        out[d.isoformat()] = a  # may be None (missing bar) -> window blank, never filled
    return out


def accepted_et(url, ua):
    """EDGAR acceptance time (Eastern) of the filing an exhibit URL belongs to."""
    m = re.search(r"/data/(\d+)/(\d{10})(\d{2})(\d{6})/", url)
    if not m: return None
    cik, a, b, c = m.groups()
    t = _get(f"https://www.sec.gov/Archives/edgar/data/{cik}/{a}{b}{c}/{a}-{b}-{c}-index.htm", ua)
    mm = re.search(r'Accepted</div>\s*<div class="info">(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)<', t)
    time.sleep(0.25)
    return dt.datetime.strptime(mm.group(1), "%Y-%m-%d %H:%M:%S") if mm else None


def timing(d, prev, ua, offline):
    """Return the timing record: release_et, basis, srcs. Reused from the previous build once resolved."""
    ovr = json.loads(OVR.read_text()).get(d["id"]) if OVR.exists() else None
    if ovr: return {"release_et": ovr["release_et"], "basis": ovr["basis"], "src": ovr["src"], "q": ovr.get("q")}
    if prev and prev.get("release_et"): return {k: prev.get(k) for k in ("release_et", "basis", "src", "q", "accepted")}
    if offline: return None
    acc = {}
    for lab, u in d["sources"].items():
        a = accepted_et(u, ua)
        if a: acc[u] = a
    if not acc: return None
    u = min(acc, key=acc.get)
    return {"release_et": acc[u].strftime("%Y-%m-%d %H:%M"), "basis": "Earliest EDGAR acceptance time (ET) among the announcement filings", "src": u,
            "accepted": {k: v.strftime("%Y-%m-%d %H:%M:%S") for k, v in acc.items()}}


def reaction(rel_et, dates, announced):
    """Reaction session for a release at rel_et (naive Eastern 'YYYY-MM-DD HH:MM'), given the sorted KRE session dates."""
    r = max(dt.datetime.strptime(rel_et, "%Y-%m-%d %H:%M"), dt.datetime.fromisoformat(announced))
    day = r.date().isoformat()
    if day in dates and r.time() < dt.time(16, 0): return day, "same session (released before the 4:00 pm ET close)"
    nxt = next((x for x in dates if x > day), None)
    return nxt, ("next session (released after the close)" if day in dates else "next session (market closed on the release date)")


def compute(d, S, K, dates, tm):
    """windows for one deal; S = acquirer adj closes, K = KRE adj closes, dates = sorted KRE sessions."""
    out = {"timing": tm, "windows": {}}
    if not tm: out["why"] = "announcement time not determined"; return out
    rd, why = reaction(tm["release_et"], dates, d["announced"])
    out["rule"] = why
    if rd is None: out["why"] = "reaction session not yet traded"; return out
    i = dates.index(rd)
    if i == 0: out["why"] = "no prior close in the price history"; return out
    base = dates[i - 1]
    out.update(reaction_date=rd, base_date=base)
    sa, sk = S.get(base), K.get(base)
    if sa is None or sk is None: out["why"] = f"missing adjusted close for {d['acq_ticker'] if sa is None else BENCH} on the base date {base}"; return out
    out["base"] = {"acq": round(sa, 4), "kre": round(sk, 4)}
    for key, n, lab in WINDOWS:
        j = (i - 1) + n
        if j >= len(dates): out["windows"][key] = {"why": "not yet elapsed"}; continue
        e = dates[j]; ea, ek = S.get(e), K.get(e)
        if ea is None or ek is None: out["windows"][key] = {"end": e, "why": f"missing adjusted close for {d['acq_ticker'] if ea is None else BENCH} on {e}"}; continue
        ra, rk = 100 * (ea / sa - 1), 100 * (ek / sk - 1)
        out["windows"][key] = {"end": e, "acq": round(ra, 3), "kre": round(rk, 3), "rel": round(ra - rk, 3)}
    return out


def summarize(deals):
    """Stats per window over deals with a value. Also 'post-reaction' legs measured from the t+1 close."""
    def stat(xs):
        n = len(xs)
        if not n: return {"n": 0}
        return {"n": n, "mean": round(statistics.fmean(xs), 3), "median": round(statistics.median(xs), 3), "under": sum(1 for x in xs if x < 0),
                "pct_under": round(100 * sum(1 for x in xs if x < 0) / n, 1), "min": round(min(xs), 3), "max": round(max(xs), 3)}
    W = {k: [d["rel"]["windows"][k]["rel"] for d in deals if d.get("rel") and "rel" in d["rel"]["windows"].get(k, {})] for k, _, _ in WINDOWS}
    out = {k: stat(v) for k, v in W.items()}
    post = {"t1_t10": [], "t1_t63": []}
    for d in deals:
        w = (d.get("rel") or {}).get("windows", {}); a1 = w.get("t1", {})
        if "rel" not in a1: continue
        for k, kk in (("t1_t10", "t10"), ("t1_t63", "t63")):
            b = w.get(kk, {})
            if "rel" in b: post[k].append(100 * ((1 + b["acq"] / 100) / (1 + a1["acq"] / 100) - (1 + b["kre"] / 100) / (1 + a1["kre"] / 100)))
    out["post"] = {k: stat(v) for k, v in post.items()}
    return out


def build(deals, prev_by_id, ua, offline=False, full=False):
    """Fill d['rel'] for every deal; return (warnings, summary). Deals whose three windows are already complete are frozen unless full."""
    warnings = []
    need = [d for d in deals if full or not (prev_by_id.get(d["id"], {}).get("rel") or {}).get("complete")]
    data = {}
    if not offline and need:
        try:
            data[BENCH] = series(BENCH)
        except Exception as e:  # noqa: BLE001
            warnings.append(f"KRE price fetch failed: {e}"); offline = True
    for d in deals:
        p = (prev_by_id.get(d["id"]) or {}).get("rel")
        if p and p.get("complete") and not full: d["rel"] = p; continue
        if offline or BENCH not in data:
            if p: d["rel"] = p
            continue
        tk = d.get("acq_ticker"); sym = SYM.get(tk, tk)
        try:
            if sym not in data: data[sym] = series(sym); time.sleep(0.2)
            tm = timing(d, (p or {}).get("timing"), ua, False)
            K = data[BENCH]; dates = sorted(K)
            r = compute(d, data[sym], K, dates, tm)
            r.update(ticker=sym, ticker_src=YH_PAGE.format(sym=sym), kre_src=YH_PAGE.format(sym=BENCH))
            if tk in SYM_NOTE: r["note"] = SYM_NOTE[tk]
            if tk == "SAN": r["note"] = "Acquirer is Banco Santander (NYSE ADR, USD); the ADR trades US hours, so the Madrid line is not used. Target is ~$12bn against a much larger acquirer."
            r["complete"] = all("rel" in r["windows"].get(k, {}) for k, _, _ in WINDOWS)
            r["asof"] = dates[-1]
            d["rel"] = r
        except Exception as e:  # noqa: BLE001
            warnings.append(f"{d['id']}: KRE-relative prices failed: {e}")
            if p: d["rel"] = p
    return warnings, summarize(deals)


def meta():
    return {"source": SOURCE, "benchmark": BENCH, "windows": [{"key": k, "n": n, "label": l} for k, n, l in WINDOWS],
            "rules": [
                "Relative return = acquirer total return minus KRE total return, in percentage points (calc). Total return = dividend- and split-adjusted close (Yahoo adjclose) at the window end divided by the adjusted close at the base, minus 1.",
                "Base (t0) = the last close before the first trading session in which the market could react. A release before the 4:00 pm ET close is reacted to the same day, so the base is the prior session's close; an after-close release is reacted to the next session, so the base is the announcement-day close. Weekend/holiday releases roll to the next session.",
                "Release time = earliest EDGAR acceptance time (ET) of the deal's announcement 8-K / Form 425 (shown in the row detail), or the press release's own timestamp where it states one (FirstSun/First Foundation: 1:58 pm ET). The EDGAR time is an upper bound on the release time, so filings accepted before 4:00 pm ET are treated as released before the close; those accepted after 4:00 pm ET are treated as after-close (confirmed against the call times in the releases where stated).",
                "t+1 = the reaction session's close; t+10 = the close of the 10th session after the base (the reaction session counts as session 1); t+63 = the close of the 63rd session after the base, about 90 calendar days. The 90-day window uses trading days, not calendar days.",
                "A window is blank until its end session has closed, and also where an adjusted close is missing for the acquirer or KRE on the base or end date. Nothing is estimated or filled.",
                "Scope: the deals in the $500M+ table above (announced since 2024-01-01). The 'All announced bank deals' list is not included. KRE is an equal-weighted ~140-bank ETF, so any one acquirer is a small share of it. Relative returns are not beta-adjusted.",
            ]}
