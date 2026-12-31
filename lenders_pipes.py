"""Lenders vs. Pipes: 3-Month Rolling Total Return & Spread Study (research hub tile #/lenders-pipes).

Inspired by Bid's Substack post "The Great Lender Sell-Off of 2026" (Dec 23, 2026).
Reads customizable basket constituents from data/lenders-pipes-baskets.json.
Fetches Yahoo Finance daily dividend/split-adjusted closes (keyless, via curl).
Computes daily-rebalanced equal-weight total-return indices for Lenders and Pipes,
rolling 63-trading-day (3M) returns and spread (Lenders minus Pipes) back to 2000,
extreme historical episodes, YTD cumulative performance, and calendar-year gaps.
Also stores compact per-ticker adjusted close series so the Research Hub page can
toggle individual constituents on/off and recompute everything live in the browser.

Run: /usr/bin/python3 lenders_pipes.py
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime as dt
import json
import math
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CFG_PATH = ROOT / "data" / "lenders-pipes-baskets.json"
OUT_PATH = ROOT / "data" / "lenders-pipes.json"
SIG_PATH = ROOT / "data" / "lenders-pipes-signal.json"


def yahoo_fetch(sym: str, start_iso: str):
    p1 = int(dt.datetime.fromisoformat(start_iso).replace(tzinfo=dt.timezone.utc).timestamp())
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}"
        f"?period1={p1}&period2=9999999999&interval=1d&events=div%2Csplit"
    )
    last_err = None
    for i in range(4):
        r = subprocess.run(
            ["curl", "-sSfL", "--max-time", "45", "-A", "Mozilla/5.0 (research-hub data refresh)", url],
            capture_output=True,
            text=True,
        )
        try:
            if r.returncode:
                raise RuntimeError(f"curl exit {r.returncode}: {r.stderr.strip()[:120]}")
            payload = json.loads(r.stdout)
            res_list = payload.get("chart", {}).get("result")
            if not res_list:
                raise RuntimeError(f"empty chart result: {payload.get('chart', {}).get('error')}")
            res = res_list[0]
            meta = res.get("meta", {})
            off = meta.get("gmtoffset", 0) or 0
            ts = res.get("timestamp") or []
            adj_list = (res.get("indicators", {}).get("adjclose") or [{}])[0].get("adjclose")
            if not adj_list:
                adj_list = (res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
            obs = {}
            for t, v in zip(ts, adj_list):
                if v is not None and math.isfinite(v) and v > 0:
                    d = dt.datetime.fromtimestamp(t + off, dt.timezone.utc).date().isoformat()
                    obs[d] = float(v)
            if len(obs) < 60:
                raise RuntimeError(f"too few observations ({len(obs)})")
            intraday = bool(
                meta.get("regularMarketTime")
                and meta.get("currentTradingPeriod", {}).get("regular", {}).get("end")
                and meta["regularMarketTime"] < meta["currentTradingPeriod"]["regular"]["end"]
                and dt.datetime.fromtimestamp(meta["regularMarketTime"] + off, dt.timezone.utc).date().isoformat() == max(obs)
            )
            short_name = meta.get("shortName") or meta.get("longName") or sym
            return {"ticker": sym, "obs": obs, "intraday": intraday, "name": short_name, "url": url}
        except Exception as e:
            last_err = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{sym}: {last_err}")


def build_ew_index(dates, series_map, tickers):
    """Daily-rebalanced equal-weight total-return index starting at 100.0."""
    n = len(dates)
    idx = [None] * n
    counts = [0] * n
    level = None
    for t in range(n):
        if t == 0:
            active = sum(1 for sym in tickers if series_map[sym][0] is not None)
            if active > 0:
                level = 100.0
                idx[0] = level
                counts[0] = active
            continue
        rets = []
        for sym in tickers:
            p0 = series_map[sym][t - 1]
            p1 = series_map[sym][t]
            if p0 is not None and p1 is not None and p0 > 0:
                rets.append(p1 / p0 - 1.0)
        if rets:
            if level is None:
                level = 100.0
            else:
                level = level * (1.0 + sum(rets) / len(rets))
            idx[t] = level
            counts[t] = len(rets)
        elif level is not None:
            idx[t] = level
            counts[t] = 0
    return idx, counts


def find_episodes(dates, spread, l3m, p3m, min_gap=126, top_n=10):
    """Find the most negative non-overlapping 3M spread troughs (separated by >= min_gap trading days)."""
    candidates = [
        (spread[i], i)
        for i in range(len(dates))
        if spread[i] is not None
    ]
    candidates.sort(key=lambda x: x[0])
    picked = []
    for val, i in candidates:
        if all(abs(i - j) >= min_gap for _, j in picked):
            picked.append((val, i))
            if len(picked) >= top_n:
                break
    out = []
    for val, i in picked:
        out.append({
            "date": dates[i],
            "spread_3m": round(val, 2),
            "lenders_3m": round(l3m[i], 2) if l3m[i] is not None else None,
            "pipes_3m": round(p3m[i], 2) if p3m[i] is not None else None,
        })
    return out



def compute_turn_signal(dates, l_idx, p_idx, sp_3m, display_start="2000-01-01"):
    """Zero-lookahead two-level Lender Turn signal + historical backtest.

    Levels:
      - Early warning (unchanged): 21-day (1M) Lenders minus Pipes > 0 AND 63-day (3M) spread >= +10 pp above cycle trough.
      - Confirmed (tightened, V4): 3M spread closes above its 50-day SMA for 5 consecutive trading days following a prior
        below-MA50 period AND the cycle trough reached <= -15.0 pp (filtering out shallow/positive-spread chop).
    Trough: minimum 3M spread during the current below-MA50 cycle (starting from the 5-day below-MA50 reset stretch).
    Reset rule:
      - Confirmed resets to unconfirmed (re-armed) after 5 consecutive closes below the 50-day SMA.
      - Early warning keeps its independent cycle reset: resets after 5 consecutive closes above the 50D MA + 5 consecutive
        closes below, or if the 3M spread falls below the 50D MA and sets a new cycle low below its prior trough.
    Forward relative returns: measured strictly from close t to t+21 (1M), t+63 (3M), t+126 (6M) with zero lookahead.
    """
    n = len(dates)
    sp_1m = [None] * n
    for t in range(21, n):
        if l_idx[t] and l_idx[t - 21] and p_idx[t] and p_idx[t - 21]:
            sp_1m[t] = (l_idx[t] / l_idx[t - 21] - 1.0) * 100.0 - (p_idx[t] / p_idx[t - 21] - 1.0) * 100.0

    ma50 = [None] * n
    for t in range(49, n):
        window = sp_3m[t - 49 : t + 1]
        if all(v is not None for v in window):
            ma50[t] = sum(window) / 50.0

    disp_i = next((i for i, d in enumerate(dates) if d >= display_start), 0)

    def fwd_rel(t, k):
        if t + k >= n or not (l_idx[t] and l_idx[t + k] and p_idx[t] and p_idx[t + k]):
            return None
        return round((l_idx[t + k] / l_idx[t] - 1.0) * 100.0 - (p_idx[t + k] / p_idx[t] - 1.0) * 100.0, 2)

    # Independent trackers so Early warning is 100% unchanged while Confirmed enforces trough <= -15 pp
    e_state = "none"   # none | early | done
    e_since = None
    e_armed = False
    c_state = "none"   # none | confirmed
    c_since = None
    c_armed = False

    below_streak = 0
    above_streak = 0
    trough = math.inf
    trough_date = None
    c_trough = math.inf
    c_trough_date = None
    signals = []

    for t in range(disp_i, n):
        s3, m5, s1 = sp_3m[t], ma50[t], sp_1m[t]
        if s3 is None or m5 is None or s1 is None:
            continue
        if s3 < m5:
            below_streak += 1
            above_streak = 0
        else:
            above_streak += 1
            below_streak = 0

        # --- Early warning tracker (unchanged) ---
        if e_state == "done":
            if below_streak >= 5:
                e_state = "none"
                e_since = None
                e_armed = True
                trough = math.inf
                trough_date = None
                for k in range(t - below_streak + 1, t + 1):
                    if sp_3m[k] < trough:
                        trough = sp_3m[k]
                        trough_date = dates[k]
        elif not e_armed:
            if below_streak >= 5:
                e_armed = True
                trough = math.inf
                trough_date = None
                for k in range(t - below_streak + 1, t + 1):
                    if sp_3m[k] < trough:
                        trough = sp_3m[k]
                        trough_date = dates[k]
        else:
            if e_state == "early" and s3 < m5 and s3 < trough:
                e_state = "none"
                e_since = None
            if s3 < trough:
                trough = s3
                trough_date = dates[t]
            if above_streak >= 5:
                e_state = "done"
                e_armed = False
            elif e_state == "none" and s1 > 0 and (s3 - trough) >= 10.0:
                e_state = "early"
                e_since = dates[t]
                signals.append({
                    "level": "early",
                    "date": dates[t],
                    "spread_3m": round(s3, 2),
                    "ma50": round(m5, 2),
                    "rel_1m": round(s1, 2),
                    "off_trough": round(s3 - trough, 2),
                    "trough": round(trough, 2),
                    "trough_date": trough_date,
                    "fwd_1m": fwd_rel(t, 21),
                    "fwd_3m": fwd_rel(t, 63),
                    "fwd_6m": fwd_rel(t, 126),
                })

        # --- Confirmed tracker (tightened: >MA50 for 5d AND cycle trough <= -15 pp) ---
        if c_state == "confirmed":
            if below_streak >= 5:
                c_state = "none"
                c_since = None
                c_armed = True
                c_trough = math.inf
                c_trough_date = None
                for k in range(t - below_streak + 1, t + 1):
                    if sp_3m[k] < c_trough:
                        c_trough = sp_3m[k]
                        c_trough_date = dates[k]
        elif not c_armed:
            if below_streak >= 5:
                c_armed = True
                c_trough = math.inf
                c_trough_date = None
                for k in range(t - below_streak + 1, t + 1):
                    if sp_3m[k] < c_trough:
                        c_trough = sp_3m[k]
                        c_trough_date = dates[k]
        else:
            if s3 < c_trough:
                c_trough = s3
                c_trough_date = dates[t]
            if above_streak >= 5 and c_trough <= -15.0:
                c_state = "confirmed"
                c_since = dates[t]
                c_armed = False
                signals.append({
                    "level": "confirmed",
                    "date": dates[t],
                    "spread_3m": round(s3, 2),
                    "ma50": round(m5, 2),
                    "rel_1m": round(s1, 2),
                    "off_trough": round(s3 - c_trough, 2),
                    "trough": round(c_trough, 2),
                    "trough_date": c_trough_date,
                    "fwd_1m": fwd_rel(t, 21),
                    "fwd_3m": fwd_rel(t, 63),
                    "fwd_6m": fwd_rel(t, 126),
                })

    def summarize(sub):
        def st(vals):
            if not vals:
                return {"n": 0, "median": None, "avg": None, "hit_rate": None}
            s = sorted(vals)
            m = s[len(s) // 2] if len(s) % 2 else (s[len(s) // 2 - 1] + s[len(s) // 2]) / 2.0
            return {
                "n": len(s),
                "median": round(m, 2),
                "avg": round(sum(s) / len(s), 2),
                "hit_rate": round(100.0 * sum(1 for v in s if v > 0) / len(s), 1),
            }
        v1 = [x["fwd_1m"] for x in sub if x["fwd_1m"] is not None]
        v3 = [x["fwd_3m"] for x in sub if x["fwd_3m"] is not None]
        v6 = [x["fwd_6m"] for x in sub if x["fwd_6m"] is not None]
        false_3m = round(100.0 * sum(1 for v in v3 if v < 0) / len(v3), 1) if v3 else None
        return {
            "count": len(sub),
            "fwd_1m": st(v1),
            "fwd_3m": st(v3),
            "fwd_6m": st(v6),
            "false_rate_3m": false_3m,
        }

    # Overall current state: Confirmed > Early warning > No signal
    if c_state == "confirmed":
        state, state_since = "confirmed", c_since
    elif e_state == "early":
        state, state_since = "early", e_since
    else:
        state, state_since = "none", None

    last = n - 1
    cur_s3 = round(sp_3m[last], 2) if sp_3m[last] is not None else None
    cur_m5 = round(ma50[last], 2) if ma50[last] is not None else None
    cur_s1 = round(sp_1m[last], 2) if sp_1m[last] is not None else None
    active_tr = c_trough if math.isfinite(c_trough) else trough
    active_tr_date = c_trough_date if math.isfinite(c_trough) else trough_date
    cur_tr = round(active_tr, 2) if math.isfinite(active_tr) else None
    off_tr = round(cur_s3 - cur_tr, 2) if (cur_s3 is not None and cur_tr is not None) else None
    label = (
        f"Confirmed (since {state_since})" if state == "confirmed"
        else f"Early warning (since {state_since})" if state == "early"
        else "No signal"
    )
    last_early = next((x for x in reversed(signals) if x["level"] == "early"), None)
    last_conf = next((x for x in reversed(signals) if x["level"] == "confirmed"), None)

    backtest = {
        "early_all": summarize([x for x in signals if x["level"] == "early"]),
        "early_2007": summarize([x for x in signals if x["level"] == "early" and x["date"] >= "2007-01-01"]),
        "confirmed_all": summarize([x for x in signals if x["level"] == "confirmed"]),
        "confirmed_2007": summarize([x for x in signals if x["level"] == "confirmed" and x["date"] >= "2007-01-01"]),
    }

    conditions = {
        "spread_3m_pp": cur_s3,
        "ma50_pp": cur_m5,
        "spread_vs_ma50_pp": round(cur_s3 - cur_m5, 2) if (cur_s3 is not None and cur_m5 is not None) else None,
        "rel_1m_pp": cur_s1,
        "rel_1m_met": bool(cur_s1 is not None and cur_s1 > 0),
        "trough_3m_pp": cur_tr,
        "trough_date": active_tr_date,
        "off_trough_pp": off_tr,
        "off_trough_met": bool(off_tr is not None and off_tr >= 10.0),
        "dislocation_threshold_pp": -15.0,
        "dislocation_met": bool(cur_tr is not None and cur_tr <= -15.0),
        "above_ma50_streak": above_streak,
        "above_ma50_needed": 5,
        "below_ma50_streak": below_streak,
        "confirmed_met": state == "confirmed",
    }

    return {
        "state": state,
        "label": label,
        "since": state_since,
        "armed": bool(e_armed or c_armed),
        "conditions": conditions,
        "last_signals": {"early": last_early, "confirmed": last_conf},
        "backtest": backtest,
        "signals": signals,
    }

def main():
    cfg = json.loads(CFG_PATH.read_text())
    start_date = cfg.get("start_date", "1999-09-01")
    display_start = cfg.get("display_start", "2000-01-01")
    win = int(cfg.get("rolling_days", 63))

    def norm_list(items):
        out = []
        seen = set()
        for it in items:
            if isinstance(it, str):
                sym = it.strip().upper()
                item = {"ticker": sym, "name": sym, "group": "Other"}
            else:
                sym = it["ticker"].strip().upper()
                item = {"ticker": sym, "name": it.get("name") or sym, "group": it.get("group") or "Other"}
            if sym and sym not in seen:
                seen.add(sym)
                out.append(item)
        return out

    lenders_cfg = norm_list(cfg["lenders"])
    pipes_cfg = norm_list(cfg["pipes"])
    all_items = lenders_cfg + pipes_cfg
    all_syms = [x["ticker"] for x in all_items]

    results = {}
    failed = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(yahoo_fetch, sym, start_date): sym for sym in all_syms}
        for fut in as_completed(futs):
            sym = futs[fut]
            try:
                results[sym] = fut.result()
            except Exception as e:
                failed.append((sym, str(e)))
                print(f"WARN: failed {sym}: {e}", file=sys.stderr)

    if len(failed) > len(all_syms) * 0.25:
        raise RuntimeError(f"Too many failed tickers ({len(failed)}/{len(all_syms)}): {failed[:5]}")

    # Build common US trading calendar: dates present in at least 5 fetched tickers
    date_counts = {}
    for res in results.values():
        for d in res["obs"]:
            if d >= start_date:
                date_counts[d] = date_counts.get(d, 0) + 1
    min_req = max(3, min(10, len(results) // 3))
    dates = sorted(d for d, c in date_counts.items() if c >= min_req)
    n = len(dates)
    asof = dates[-1]
    intraday = any(r["intraday"] for r in results.values())

    # Align prices onto calendar (forward-fill up to 3 days for single-day Yahoo gaps, never before IPO or after delist)
    series_map = {}
    compact_prices = {}
    for sym in all_syms:
        if sym not in results:
            continue
        obs = results[sym]["obs"]
        arr = [None] * n
        first_i = None
        last_i = None
        for i, d in enumerate(dates):
            v = obs.get(d)
            if v is not None:
                arr[i] = v
                if first_i is None:
                    first_i = i
                last_i = i
        # Fill tiny interior gaps (<= 3 trading days)
        if first_i is not None and last_i is not None:
            gap = 0
            for i in range(first_i + 1, last_i):
                if arr[i] is None:
                    gap += 1
                    if gap <= 3 and arr[i - 1] is not None:
                        arr[i] = arr[i - 1]
                else:
                    gap = 0
            series_map[sym] = arr
            # Compact representation: start index + rounded prices
            trimmed = [
                None if v is None else (round(v, 3) if v < 10 else round(v, 2))
                for v in arr[first_i : last_i + 1]
            ]
            compact_prices[sym] = {"s": first_i, "p": trimmed}

    l_syms = [x["ticker"] for x in lenders_cfg if x["ticker"] in series_map]
    p_syms = [x["ticker"] for x in pipes_cfg if x["ticker"] in series_map]

    l_idx, l_cnt = build_ew_index(dates, series_map, l_syms)
    p_idx, p_cnt = build_ew_index(dates, series_map, p_syms)

    # Rolling 63-trading-day returns & spread
    l_3m = [None] * n
    p_3m = [None] * n
    sp_3m = [None] * n
    for i in range(win, n):
        if l_idx[i] and l_idx[i - win] and p_idx[i] and p_idx[i - win]:
            l_3m[i] = (l_idx[i] / l_idx[i - win] - 1.0) * 100.0
            p_3m[i] = (p_idx[i] / p_idx[i - win] - 1.0) * 100.0
            sp_3m[i] = l_3m[i] - p_3m[i]

    disp_i = next((i for i, d in enumerate(dates) if d >= display_start), 0)
    valid_spreads = [(sp_3m[i], i) for i in range(disp_i, n) if sp_3m[i] is not None]
    cur_sp = sp_3m[-1]
    pctile_all = 100.0 * sum(1 for v, _ in valid_spreads if v <= cur_sp) / len(valid_spreads)
    rank_all = sum(1 for v, _ in valid_spreads if v < cur_sp) + 1

    since_2007 = [v for v, i in valid_spreads if dates[i] >= "2007-01-01"]
    pctile_2007 = 100.0 * sum(1 for v in since_2007 if v <= cur_sp) / len(since_2007)

    # Dec 18, 2026 snapshot for Bid comparison
    dec18_i = None
    for i in range(n - 1, -1, -1):
        if dates[i] <= "2026-12-18":
            dec18_i = i
            break
    dec18_snap = None
    if dec18_i is not None and sp_3m[dec18_i] is not None:
        dec18_snap = {
            "date": dates[dec18_i],
            "lenders_3m": round(l_3m[dec18_i], 2),
            "pipes_3m": round(p_3m[dec18_i], 2),
            "spread_3m": round(sp_3m[dec18_i], 2),
        }

    # Extreme episodes (from display_start onwards)
    episodes = find_episodes(
        dates[disp_i:], sp_3m[disp_i:], l_3m[disp_i:], p_3m[disp_i:], min_gap=126, top_n=10
    )

    # Calendar year returns (2000..latest year)
    year_last = {}
    for i, d in enumerate(dates):
        y = int(d[:4])
        year_last[y] = i
    cal_years = []
    cur_year = int(asof[:4])
    for y in sorted(year_last):
        if y < int(display_start[:4]):
            continue
        prev_i = year_last.get(y - 1)
        end_i = year_last[y]
        if prev_i is not None and l_idx[prev_i] and l_idx[end_i] and p_idx[prev_i] and p_idx[end_i]:
            lr = (l_idx[end_i] / l_idx[prev_i] - 1.0) * 100.0
            pr = (p_idx[end_i] / p_idx[prev_i] - 1.0) * 100.0
            cal_years.append({
                "year": y,
                "ytd": y == cur_year,
                "lenders": round(lr, 2),
                "pipes": round(pr, 2),
                "gap": round(lr - pr, 2),
            })

    # Per-constituent 3M and YTD returns
    prev_yr_i = year_last.get(cur_year - 1)

    def build_meta(cfg_list):
        out = []
        for item in cfg_list:
            sym = item["ticker"]
            if sym not in series_map:
                continue
            arr = series_map[sym]
            p_now = arr[-1]
            p_3m = arr[-1 - win] if n > win else None
            p_ytd = arr[prev_yr_i] if prev_yr_i is not None else None
            r3 = round((p_now / p_3m - 1.0) * 100.0, 2) if (p_now and p_3m) else None
            ry = round((p_now / p_ytd - 1.0) * 100.0, 2) if (p_now and p_ytd) else None
            first_d = dates[compact_prices[sym]["s"]]
            out.append({
                "ticker": sym,
                "name": item["name"] if item["name"] != sym else results[sym]["name"],
                "group": item["group"],
                "first_date": first_d,
                "last_price": round(p_now, 2) if p_now else None,
                "ret_3m": r3,
                "ret_ytd": ry,
            })
        return out

    ytd_row = next((r for r in cal_years if r["year"] == cur_year), None)
    turn_sig = compute_turn_signal(dates, l_idx, p_idx, sp_3m, display_start=display_start)

    out = {
        "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"),
        "asof": asof,
        "latest_is_intraday": intraday,
        "rolling_days": win,
        "display_start": display_start,
        "config_path": "data/lenders-pipes-baskets.json",
        "failed_tickers": [sym for sym, _ in failed],
        "baskets": {
            "lenders": build_meta(lenders_cfg),
            "pipes": build_meta(pipes_cfg),
        },
        "summary": {
            "lenders_3m": round(l_3m[-1], 2),
            "pipes_3m": round(p_3m[-1], 2),
            "spread_3m": round(sp_3m[-1], 2),
            "pctile_all": round(pctile_all, 1),
            "rank_all": rank_all,
            "n_obs_all": len(valid_spreads),
            "pctile_2007": round(pctile_2007, 1),
            "dec18": dec18_snap,
            "ytd": ytd_row,
            "episodes": episodes,
            "calendar_years": cal_years,
        },
        "signal": turn_sig,
        "dates": dates,
        "prices": compact_prices,
    }

    OUT_PATH.write_text(json.dumps(out, separators=(",", ":")))
    c = turn_sig["conditions"]
    summary_line = (
        f"{turn_sig['label']} · 1M rel: {c['rel_1m_pp']:+.1f} pp (needs >0); "
        f"off trough: {c['off_trough_pp']:+.1f} pp (needs >=10); "
        f"trough: {c['trough_3m_pp']:+.1f} pp (needs <=-15); above 50D MA: {c['above_ma50_streak']}/{c['above_ma50_needed']} days"
        if (c["rel_1m_pp"] is not None and c["off_trough_pp"] is not None) else turn_sig["label"]
    )
    sig_out = {
        "generated": out["generated"],
        "asof": asof,
        "latest_is_intraday": intraday,
        "state": turn_sig["state"],
        "label": turn_sig["label"],
        "since": turn_sig["since"],
        "armed": turn_sig["armed"],
        "conditions": c,
        "last_signals": turn_sig["last_signals"],
        "summary_line": summary_line,
    }
    SIG_PATH.write_text(json.dumps(sig_out, indent=2) + "\n")
    print(f"Wrote {SIG_PATH} · {summary_line}")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"Wrote {OUT_PATH} ({size_kb:.1f} KB) · asof {asof} · {len(l_syms)} lenders, {len(p_syms)} pipes")
    print(f"Current 3M ({win}d): Lenders {out['summary']['lenders_3m']:+.2f}%, Pipes {out['summary']['pipes_3m']:+.2f}%, Spread {out['summary']['spread_3m']:+.2f} pp (pctile {pctile_all:.1f}%, rank {rank_all}/{len(valid_spreads)})")
    if dec18_snap:
        print(f"Dec 18 3M: Lenders {dec18_snap['lenders_3m']:+.2f}%, Pipes {dec18_snap['pipes_3m']:+.2f}%, Spread {dec18_snap['spread_3m']:+.2f} pp")
    if ytd_row:
        print(f"YTD {cur_year}: Lenders {ytd_row['lenders']:+.2f}%, Pipes {ytd_row['pipes']:+.2f}%, Gap {ytd_row['gap']:+.2f} pp")
    print("Top 8 most negative 3M spread episodes:")
    for ep in episodes[:8]:
        print(f"  {ep['date']}: spread {ep['spread_3m']:+.2f} pp (Lenders {ep['lenders_3m']:+.2f}%, Pipes {ep['pipes_3m']:+.2f}%)")
    if failed:
        print("FAILED:", failed)


if __name__ == "__main__":
    main()
