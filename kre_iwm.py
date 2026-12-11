"""Bank Underperformance Episodes: KRE vs Russell 2000 (research hub tile #/kre-iwm).

Source: Yahoo Finance chart API daily dividend/split-adjusted closes for KRE and IWM (keyless, via curl).
Historical episodes are FIXED (relative peak and trough dates in config/kre-iwm-episodes.csv, defined as the
peak and trough of the KRE/IWM ratio); their statistics are recomputed from the prices each run and must tie to
the fixed dates. Only the CURRENT episode moves: its relative peak is the highest KRE/IWM ratio on or after the
configured start date (it re-anchors only if the ratio makes a new high), and its drawdown, days, KRE / IWM
returns and rebased series are recomputed through the latest close. Everything computed here is a calculation (calc).
If the fetch fails, the previous data/kre-iwm.json is kept (exit 1).
Run: /usr/bin/python3 kre_iwm.py
"""
import csv, json, subprocess, sys, time, datetime as dt, bisect
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data" / "kre-iwm.json"
EPI = ROOT / "config" / "kre-iwm-episodes.csv"
OVERLAY_MAX = 400          # trading days from the relative peak shown on the overlay
START = "2006-06-01"
WINDOWS = [("1m", 21), ("3m", 63), ("6m", 126), ("12m", 252), ("24m", 504)]   # trading sessions


def yahoo(sym):
    p1 = int(dt.datetime.fromisoformat(START).replace(tzinfo=dt.timezone.utc).timestamp())
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1={p1}&period2=9999999999&interval=1d&events=div%2Csplit"
    last = None
    for i in range(4):
        r = subprocess.run(["curl", "-sSfL", "--max-time", "60", "-A", "Mozilla/5.0 (research-hub data refresh)", url],
                           capture_output=True, text=True)
        try:
            if r.returncode:
                raise RuntimeError(f"curl exit {r.returncode}: {r.stderr.strip()[:150]}")
            res = json.loads(r.stdout)["chart"]["result"][0]
            off = res["meta"].get("gmtoffset", 0)
            adj = res["indicators"]["adjclose"][0]["adjclose"]
            obs = {}
            for t, v in zip(res["timestamp"], adj):
                if v is not None:
                    obs[dt.datetime.fromtimestamp(t + off, dt.timezone.utc).date().isoformat()] = v
            if len(obs) < 4000:
                raise RuntimeError("too few observations")
            m = res["meta"]
            intraday = bool(m.get("regularMarketTime") and m.get("currentTradingPeriod", {}).get("regular", {}).get("end")
                            and m["regularMarketTime"] < m["currentTradingPeriod"]["regular"]["end"]
                            and dt.datetime.fromtimestamp(m["regularMarketTime"] + off, dt.timezone.utc).date().isoformat() == max(obs))
            return obs, intraday, url
        except Exception as e:  # noqa
            last = e
            time.sleep(3 * (i + 1))
    raise last


def pct(a, b):
    return (b / a - 1) * 100


def rank_pct(sample, x):
    return 100.0 * sum(1 for v in sample if v <= x) / len(sample)


def main():
    kre, k_intra, k_url = yahoo("KRE")
    iwm, i_intra, i_url = yahoo("IWM")
    dates = sorted(set(kre) & set(iwm))
    K = [kre[d] for d in dates]
    I = [iwm[d] for d in dates]
    R = [k / i for k, i in zip(K, I)]
    pos = {d: n for n, d in enumerate(dates)}
    last = len(dates) - 1
    asof = dates[last]
    intraday = bool(k_intra or i_intra)

    eps = []
    for row in csv.DictReader(open(EPI)):
        cur = row["type"] == "Current"
        p = pos[row["rel_peak"]]
        if cur:   # moving episode: highest ratio since the configured start; re-anchors only on a new high
            p = max(range(p, last + 1), key=lambda n: R[n])
            t = min(range(p, last + 1), key=lambda n: R[n])    # deepest point so far
            end = last
        else:
            end = t = pos[row["trough"]]
            seg = range(p, t + 1)
            assert max(seg, key=lambda n: R[n]) == p and min(seg, key=lambda n: R[n]) == t, f"{row['episode']}: peak/trough not extrema"
        e = {
            "name": row["episode"], "short": row["short"], "type": row["type"], "current": cur,
            "peak": dates[p], "end": dates[end], "days": (dt.date.fromisoformat(dates[end]) - dt.date.fromisoformat(dates[p])).days,
            "trading_days": end - p,
            "rel_dd": round(pct(R[p], R[end]), 2), "kre_tr": round(pct(K[p], K[end]), 2), "iwm_tr": round(pct(I[p], I[end]), 2),
            "ratio_peak": round(R[p], 5), "ratio_end": round(R[end], 5),
        }
        if cur:
            e["deepest"] = dates[t]; e["deepest_dd"] = round(pct(R[p], R[t]), 2)
        # rebased overlay: ratio / ratio at peak - 1, in %, T+0 .. T+400 (or latest close for the current episode)
        n_end = min(last, p + OVERLAY_MAX)
        e["series"] = [round(pct(R[p], R[n]), 2) for n in range(p, n_end + 1)]
        e["overlay_truncated"] = (not cur) and (end - p > OVERLAY_MAX)
        eps.append(e)

    hist = [e for e in eps if not e["current"]]
    avg = lambda xs: sum(xs) / len(xs)
    def grp(es):
        return {"n": len(es), "rel_dd": round(avg([e["rel_dd"] for e in es]), 2), "days": round(avg([e["days"] for e in es])),
                "trading_days": round(avg([e["trading_days"] for e in es])), "kre_tr": round(avg([e["kre_tr"] for e in es]), 2),
                "iwm_tr": round(avg([e["iwm_tr"] for e in es]), 2)}
    averages = {"all": grp(hist), "systemic": grp([e for e in hist if e["type"] == "Systemic"]),
                "credit": grp([e for e in hist if e["type"] == "Credit scare"])}

    # context: trailing 10 years of daily ratio
    d10 = (dt.date.fromisoformat(asof).replace(year=dt.date.fromisoformat(asof).year - 10)).isoformat()
    i10 = bisect.bisect_left(dates, d10)
    w = R[i10:]
    hi = max(range(i10, len(R)), key=lambda n: R[n]); lo = min(range(i10, len(R)), key=lambda n: R[n])
    ctx = {"window_from": dates[i10], "now": round(R[last], 5), "high": round(R[hi], 5), "high_date": dates[hi], "low": round(R[lo], 5),
           "low_date": dates[lo], "pctile_rank": round(rank_pct(w, R[last]), 1), "range_position": round(100 * (R[last] - R[lo]) / (R[hi] - R[lo]), 1)}
    rel = []
    for lab, n in WINDOWS:
        series = [pct(R[j - n], R[j]) for j in range(max(i10, n), len(R))]
        v = pct(R[last - n], R[last])
        rel.append({"window": lab, "sessions": n, "from": dates[last - n], "rel_return": round(v, 2), "pctile": round(rank_pct(series, v), 1), "n_obs": len(series)})
    ctx["relative_returns"] = rel

    doc = {
        "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"),
        "asof": asof, "latest_is_intraday": intraday,
        "source": "Yahoo Finance adjusted closes (dividend- and split-adjusted), KRE and IWM, daily chart API",
        "source_urls": [k_url.split("?")[0], i_url.split("?")[0]],
        "overlay_max": OVERLAY_MAX,
        "episodes": eps, "averages": averages, "context": ctx,
        "kre_last": round(K[last], 4), "iwm_last": round(I[last], 4),
        "ratio": {"d": dates, "v": [round(r, 5) for r in R]},
    }
    OUT.parent.mkdir(exist_ok=True)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, separators=(",", ":")))
    tmp.replace(OUT)
    c = [e for e in eps if e["current"]][0]
    print(f"kre-iwm: asof {asof}{' (intraday)' if intraday else ''} ratio {R[last]:.5f}; current peak {c['peak']} dd {c['rel_dd']}% over {c['days']}d (T+{c['trading_days']}); "
          f"avg all {averages['all']['rel_dd']}% / systemic {averages['systemic']['rel_dd']}% / credit {averages['credit']['rel_dd']}%; "
          f"10y pctile {ctx['pctile_rank']}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa
        print("kre-iwm FAILED:", e, file=sys.stderr)
        sys.exit(1)
