"""Turn the raw NEOS and SEC files into the JSON the site is built from.

Standard library only. Run: python3 scripts/build_data.py
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MULT = 100
ROOTS = {"SPX", "SPXW", "NDX", "RUT", "MXEA", "CBTX", "IYR", "AMLP", "ETHA", "GLD", "SLV"}
UNDERLYING = {"SPXW": "SPX"}  # weekly and monthly S&P options share one index
SEC_UNDERLYING = {"S&P 500 INDEX": "SPX", "Nasdaq-100 Index": "NDX"}
LOOKS_LIKE_OPTION = re.compile(r"\d{6}[CP]\d{8}$")
OPTION = re.compile(r"^2?([A-Z]+) (\d{6})([CP])(\d{8})$")
HOLIDAYS = {dt.date.fromisoformat(d) for d in (
    "2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 "
    "2027-07-05 2027-09-06 2027-11-25 2027-12-24").split()}


class BuildError(Exception):
    """Data is wrong enough that the site must not be published."""


warnings: list[str] = []


def warn(msg: str) -> None:
    warnings.append(msg)
    print(f"warning: {msg}", file=sys.stderr)


# ---------- readers ----------

def read_csv(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def num(s: str | None) -> float | None:
    s = (s or "").strip().replace(",", "")
    return float(s) if s else None


def load_funds(path: Path) -> list[dict]:
    """Reads the flat list-of-maps YAML in data/funds.yaml."""
    funds: list[dict] = []
    for line in path.read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        if line.startswith("- "):
            funds.append({})
        key, _, value = line[2:].partition(":")
        value = value.strip()
        funds[-1][key.strip()] = {"true": True, "false": False}.get(value, value)
    return funds


def parse_option(ticker: str) -> dict | None:
    """None if the row isn't an option; BuildError if it is one we can't read."""
    if not LOOKS_LIKE_OPTION.search(ticker):
        return None
    m = OPTION.match(ticker)
    if not m or m[1] not in ROOTS:
        raise BuildError(f"cannot parse option ticker {ticker!r}")
    try:
        expiry = dt.datetime.strptime(m[2], "%y%m%d").date()
    except ValueError as e:
        raise BuildError(f"bad expiry in {ticker!r}") from e
    return {"root": m[1], "underlying": UNDERLYING.get(m[1], m[1]), "expiry": expiry,
            "type": "Call" if m[3] == "C" else "Put", "strike": int(m[4]) / 1000}


def load_daily(path: Path) -> tuple[dt.date, dict[str, dict]]:
    funds: dict[str, dict] = defaultdict(lambda: {"legs": [], "holdings": [], "cash": 0.0})
    dates = set()
    for r in read_csv(path):
        date = dt.datetime.strptime(r["date"], "%m/%d/%Y").date()
        dates.add(date)
        f, ticker = funds[r["fund"]], r["ticker"].strip()
        mv, shares = num(r["market_value"]) or 0.0, num(r["shares"])
        if ticker == "FUND_TOTALS":
            f["net_assets"], f["shares"] = mv, shares or 0.0
            continue
        opt = parse_option(ticker)
        if opt:
            if opt["expiry"] < date:
                raise BuildError(f"{path.name}: {r['fund']} {ticker} expired before the file date")
            if not shares:
                raise BuildError(f"{path.name}: {r['fund']} {ticker} has no contract count")
            # market_value is the source of truth; the printed price is rounded.
            f["legs"].append({**opt, "ticker": ticker, "contracts": shares, "market_value": mv,
                              "mark": abs(mv / (shares * MULT))})
        elif ticker == "Cash&Other":
            f["cash"] += mv
        else:
            f["holdings"].append({"ticker": ticker, "name": r["name"], "market_value": mv})
    if len(dates) != 1:
        raise BuildError(f"{path.name}: expected one date, found {sorted(dates)}")
    date = dates.pop()
    for t, f in funds.items():
        if not f.get("net_assets", 0) > 0 or not f.get("shares", 0) > 0:
            raise BuildError(f"{path.name}: {t} has no net assets or shares outstanding")
        total = f["cash"] + sum(x["market_value"] for x in f["legs"] + f["holdings"])
        gap = total / f["net_assets"] - 1
        if abs(gap) > 0.005:
            warn(f"{path.name}: {t} rows sum to {gap:+.2%} of net assets away from the total")
    return date, dict(funds)


def load_distributions(path: Path) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = defaultdict(list)
    for r in read_csv(path):
        row = {"ex": r["ex_date"], "pay": r["payable_date"], "amount": num(r["amount_usd"]),
               "as_published": False}
        if row["pay"] < row["ex"]:
            row["as_published"] = True
            warn(f"{r['fund']}: payable date {row['pay']} is before ex-date {row['ex']} (as published by NEOS)")
        out[r["fund"]].append(row)
    for rows in out.values():
        rows.sort(key=lambda x: x["ex"])
    return out


# ---------- calculations ----------

def implied_levels(legs_by_fund: dict[str, list[dict]]) -> dict[str, dict]:
    """Underlying level from any bought call + written put at one strike and expiry."""
    levels: dict[str, dict] = {}
    for fund, legs in legs_by_fund.items():
        calls = {(x["underlying"], x["strike"], x["expiry"]): x for x in legs
                 if x["type"] == "Call" and x["contracts"] > 0}
        for p in legs:
            if p["type"] != "Put" or p["contracts"] >= 0:
                continue
            c = calls.get((p["underlying"], p["strike"], p["expiry"]))
            if c:
                levels.setdefault(p["underlying"], {
                    "level": p["strike"] + c["mark"] - p["mark"], "from_fund": fund})
    return levels


def coverage(legs: list[dict], levels: dict, net_assets: float, label: str) -> dict | None:
    """Notional by leg type as % of net assets; None if any level is unknown."""
    out = {"short_calls": 0.0, "long_calls": 0.0, "short_puts": 0.0, "long_puts": 0.0}
    for x in legs:
        if x["underlying"] not in levels:
            return None
        key = ("short" if x["contracts"] < 0 else "long") + ("_calls" if x["type"] == "Call" else "_puts")
        out[key] += abs(x["contracts"]) * MULT * levels[x["underlying"]]["level"] / net_assets * 100
    for k, v in out.items():
        if not 0 <= v <= 250:
            raise BuildError(f"{label}: {k} coverage is {v:.0f}%")
    return {k: round(v, 2) for k, v in out.items()}


def day_pnl(prev: dict, cur: dict, cur_date: dt.date, levels: dict) -> dict:
    """Yesterday's contracts x change in mark x 100.

    Using the change in market value instead would book newly sold calls as a loss.
    """
    now = {x["ticker"]: x for x in cur["legs"]}
    pnl, estimated = 0.0, False
    for x in prev["legs"]:
        if x["ticker"] in now:
            end = now[x["ticker"]]["mark"]
        else:
            estimated = True
            end = x["mark"]  # closed: the last mark is the best price we have
            if x["expiry"] <= cur_date and x["underlying"] in levels:
                gap = levels[x["underlying"]]["level"] - x["strike"]
                end = max(gap if x["type"] == "Call" else -gap, 0.0)
        pnl += x["contracts"] * MULT * (end - x["mark"])
    return {"pnl": round(pnl, 2), "estimated": estimated}


def trading_days(a: dt.date, b: dt.date) -> list[dt.date]:
    """Trading days after a, up to and including b."""
    days = (a + dt.timedelta(n) for n in range(1, (b - a).days + 1))
    return [d for d in days if d.weekday() < 5 and d not in HOLIDAYS]


def money(v: float) -> str:
    a = abs(v)
    for size, unit in ((1e9, "bn"), (1e6, "m"), (1e3, "k")):
        if a >= size:
            n = a / size
            return f"${n:.1f}{unit}" if n < 10 or unit == "bn" else f"${n:.0f}{unit}"
    return f"${a:.0f}"


def pnl_headline(ticker: str, months: list[dict]) -> str:
    """Says the count and the total, because the count alone can mislead."""
    last = months[-12:]
    wins, opt, rest = (sum(m["options"] > 0 for m in last), sum(m["options"] for m in last),
                       sum(m["other"] for m in last))
    end = dt.date.fromisoformat(last[-1]["month"] + "-01").strftime("%B %Y")
    but = "but" if (wins * 2 > len(last)) != (opt > 0) else "and"
    return (f"In the {len(last)} months to {end}, {ticker}’s options made money in {wins}, {but} "
            f"{'made' if opt > 0 else 'lost'} {money(opt)} overall. "
            f"Everything else {'made' if rest > 0 else 'lost'} {money(rest)}.")


# ---------- assembly ----------

def build(root: Path = ROOT, today: dt.date | None = None) -> dict:
    warnings.clear()
    today = today or dt.date.today()
    raw, funds = root / "data/raw", load_funds(root / "data/funds.yaml")

    days = dict(sorted(load_daily(p) for p in (raw / "neos/daily").glob("NEOS *.csv")))
    if not days:
        raise BuildError("no daily files in data/raw/neos/daily")
    dates = list(days)
    asof = dates[-1]
    # A file is dated for the next session, so tomorrow's date is normal in the evening.
    if asof > today + dt.timedelta(days=4):
        raise BuildError(f"newest daily file is dated {asof}, in the future")
    gaps = [d for a, b in zip(dates, dates[1:]) for d in trading_days(a, b)[:-1]]
    if gaps:
        warn("missing daily files: " + ", ".join(map(str, gaps)))
    age = len(trading_days(asof, today))

    dist_files = sorted((raw / "neos").glob("distributions*.csv"))
    if not dist_files:
        raise BuildError("no distributions file")
    dists = load_distributions(dist_files[-1])

    levels = {d: implied_levels({t: f["legs"] for t, f in fs.items()}) for d, fs in days.items()}

    months: dict[str, list] = defaultdict(list)
    q_assets = {}
    for r in read_csv(raw / "sec/monthly_pnl.csv"):
        if r["month"] > today.strftime("%Y-%m"):
            raise BuildError(f"{r['fund']}: SEC month {r['month']} is in the future")
        months[r["fund"]].append({"month": r["month"], "ret": num(r["total_return_pct"]),
                                  "options": num(r["options_pnl"]), "other": num(r["other_pnl"])})
        if num(r["quarter_end_net_assets"]):
            q_assets[r["fund"], r["filing_period"]] = num(r["quarter_end_net_assets"])

    quarters: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for r in read_csv(raw / "sec/opts_quarter_ends.csv"):
        n, value, gain = num(r["contracts"]), num(r["value_usd"]), num(r["unrealized_usd"])
        units = abs(n) * num(r["multiplier"])
        quarters[r["period"]][r["fund"]].append({
            "type": r["type"], "strike": num(r["strike"]), "expiry": r["expiry"], "contracts": n,
            "underlying": SEC_UNDERLYING.get(r["underlying"], r["underlying"]),
            "mark": abs(value) / units, "gain": gain, "opened_at": abs(gain - value) / units})
    q_levels = {p: implied_levels(fs) for p, fs in quarters.items()}

    index = []
    for meta in funds:
        t = meta["ticker"]
        if t not in days[asof]:
            raise BuildError(f"{t} is missing from the {asof} daily file")
        f = days[asof][t]
        nav = f["net_assets"] / f["shares"]
        paid = [x for x in dists.get(t, []) if x["amount"] is not None]
        if not paid:
            raise BuildError(f"{t} has no payouts")
        if meta["name"] == "TODO":
            warn(f"{t}: fund name still missing")
        summary = {
            "ticker": t, "name": None if meta["name"] == "TODO" else meta["name"],
            "group": meta["group"], "holds": meta["holds"], "page": meta["page"],
            "net_assets": f["net_assets"], "nav": round(nav, 4), "latest_payout": paid[-1]["amount"],
            "current_rate": round(paid[-1]["amount"] * 12 / nav * 100, 2),
            "trailing_rate": round(sum(x["amount"] for x in paid[-12:]) / nav * 100, 2) if len(paid) >= 12 else None,
            "payouts_12": [x["amount"] for x in paid[-12:]]}
        index.append(summary)

        history = [(d, fs[t]) for d, fs in days.items() if t in fs]
        daily = [{"date": str(b[0]), **day_pnl(a[1], b[1], b[0], levels[b[0]]),
                  "net_assets": b[1]["net_assets"]} for a, b in zip(history, history[1:])]
        mtd = [x for x in daily if x["date"][:7] == str(asof)[:7]]

        first: dict[str, tuple] = {}
        for d, h in history:
            for x in h["legs"]:
                first.setdefault(x["ticker"], (str(d), x["mark"]))
        legs = []
        for x in sorted(f["legs"], key=lambda x: (x["type"], x["strike"])):
            lv = levels[asof].get(x["underlying"])
            legs.append({
                "type": x["type"], "side": "Written" if x["contracts"] < 0 else "Bought",
                "underlying": x["underlying"], "strike": x["strike"], "expiry": str(x["expiry"]),
                "contracts": abs(x["contracts"]), "mark": round(x["mark"], 2),
                "market_value": x["market_value"], "pct": round(x["market_value"] / f["net_assets"] * 100, 3),
                "distance": round((x["strike"] / lv["level"] - 1) * 100, 2) if lv else None,
                "first_date": first[x["ticker"]][0], "first_mark": round(first[x["ticker"]][1], 2)})

        cov = [{"date": p, **c} for p, fs in sorted(quarters.items()) if t in fs and (t, p) in q_assets
               and (c := coverage(fs[t], q_levels[p], q_assets[t, p], f"{t} {p}"))]
        for d, h in history:
            c = coverage(h["legs"], levels[d], h["net_assets"], f"{t} {d}")
            if c:
                cov.append({"date": str(d), **c})

        sec_q = max((p for p in quarters if t in quarters[p]), default=None)
        data = {
            **summary, "asof": str(asof), "tracking_since": str(history[0][0]),
            "book": meta["book"], "options_on": meta["options_on"],
            "shares_outstanding": f["shares"], "cash_pct": round(f["cash"] / f["net_assets"] * 100, 2),
            "holdings_pct": round(sum(x["market_value"] for x in f["holdings"]) / f["net_assets"] * 100, 2),
            "holdings_note": next((x["name"] for x in f["holdings"] if x["ticker"] == "OTHER_HOLDINGS_TOTAL"), None),
            "legs": legs, "levels": {x["underlying"]: levels[asof].get(x["underlying"]) for x in f["legs"]},
            "buyback_cost": round(-sum(x["market_value"] for x in f["legs"] if x["contracts"] < 0), 2),
            "payouts": dists[t], "months": months[t], "coverage": cov, "daily": daily,
            "mtd": round(sum(x["pnl"] for x in mtd), 2) if mtd else None,
            "pnl_headline": pnl_headline(t, months[t]) if months[t] else None,
            "sec_quarter": {"period": sec_q, "legs": quarters[sec_q][t]} if sec_q else None}
        if meta["page"]:
            write_fund(root, data, history)

    site = {"asof": str(asof), "age_trading_days": age, "stale": age > 5, "warnings": len(warnings)}
    out = root / "src/data"
    out.mkdir(parents=True, exist_ok=True)
    (out / "site.json").write_text(json.dumps(site, indent=1))
    (out / "funds.json").write_text(json.dumps(index, indent=1))
    return {"site": site, "funds": index}


def write_fund(root: Path, d: dict, history: list) -> None:
    t = d["ticker"]
    (root / "src/data/fund").mkdir(parents=True, exist_ok=True)
    (root / f"src/data/fund/{t}.json").write_text(json.dumps(d, indent=1))
    out = root / "public/downloads"
    out.mkdir(parents=True, exist_ok=True)

    def dump(name: str, head: list[str], rows: list[list], source: str) -> None:
        with open(out / f"{t.lower()}-{name}.csv", "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow([*head, "source"])
            w.writerows([*r, source] for r in rows)

    dump("positions", ["file_date", "type", "side", "underlying", "strike", "expiry", "contracts", "market_value_usd"],
         [[day, x["type"], "Written" if x["contracts"] < 0 else "Bought", x["underlying"], x["strike"],
           x["expiry"], abs(x["contracts"]), x["market_value"]] for day, h in history for x in h["legs"]],
         "NEOS daily holdings file")
    dump("payouts", ["ex_date", "pay_date", "amount_usd"],
         [[x["ex"], x["pay"], x["amount"]] for x in d["payouts"]], "NEOS distribution history")
    dump("monthly-pnl", ["month", "total_return_pct", "options_pnl_usd", "other_pnl_usd"],
         [[m["month"], m["ret"], m["options"], m["other"]] for m in d["months"]], "SEC Form N-PORT")


if __name__ == "__main__":
    try:
        result = build()
    except BuildError as e:
        sys.exit(f"BUILD STOPPED: {e}")
    print(f"built {len(result['funds'])} funds, data for {result['site']['asof']}, {len(warnings)} warnings")
