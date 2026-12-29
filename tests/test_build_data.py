import datetime as dt
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_data as b  # noqa: E402

FIX = Path(__file__).parent / "fixtures"
TODAY = dt.date(2026, 12, 18)


@pytest.fixture
def repo(tmp_path):
    shutil.copytree(FIX, tmp_path / "data")
    return tmp_path


def daily(repo):
    return repo / "data/raw/neos/daily/NEOS 2026-12-17.csv"


def edit(path, old, new):
    text = path.read_text()
    assert old in text
    path.write_text(text.replace(old, new))


def fund(repo, t="SPYI"):
    import json
    return json.loads((repo / f"src/data/fund/{t}.json").read_text())


def test_parses_both_ticker_formats():
    a = b.parse_option("SPX 270115C07500000")
    assert (a["root"], a["strike"], a["type"], a["expiry"]) == ("SPX", 7500, "Call", dt.date(2027, 1, 15))
    assert b.parse_option("2SLV 270115P00055500")["strike"] == 55.5
    assert b.parse_option("SPXW 261224P06075000")["underlying"] == "SPX"
    assert b.parse_option("ENB CN") is None
    with pytest.raises(b.BuildError):
        b.parse_option("ZZZ 270115C07500000")


def test_spyi_numbers(repo):
    b.build(repo, TODAY)
    d = fund(repo)
    assert d["nav"] == pytest.approx(48.1111, abs=1e-3)
    assert d["current_rate"] == pytest.approx(12.14, abs=0.01)
    assert d["trailing_rate"] == pytest.approx(13.04, abs=0.01)
    assert d["buyback_cost"] == pytest.approx(6_140_760)
    assert d["levels"]["SPX"] == {"level": pytest.approx(6985.93, abs=0.2), "from_fund": "XSPI"}
    assert d["coverage"][-1]["short_calls"] == pytest.approx(63.9, abs=0.1)
    assert "In the 12 months to September 2026, SPYI’s options made money in 8, but lost $62m overall" in d["pnl_headline"]
    assert d["mtd"] is None and d["daily"] == []


def test_sale_price_from_sec_filing(repo):
    b.build(repo, TODAY)
    legs = {x["strike"]: x for x in fund(repo)["sec_quarter"]["legs"]}
    assert legs[7790]["opened_at"] == pytest.approx(93.34, abs=0.01)


def test_quirks_warn_but_build(repo):
    b.build(repo, TODAY)
    assert any("BNDI" in w and "as published" in w for w in b.warnings)


def test_new_contracts_are_not_a_loss():
    leg = dict(ticker="X", underlying="SPX", type="Call", strike=7500, expiry=dt.date(2027, 1, 15))
    prev = {"legs": [{**leg, "contracts": -100, "mark": 7.0}]}
    cur = {"legs": [{**leg, "contracts": -150, "mark": 6.0}]}
    r = b.day_pnl(prev, cur, dt.date(2026, 12, 18), {})
    assert r == {"pnl": 10_000, "estimated": False}


def test_expired_leg_settles_at_intrinsic():
    leg = dict(ticker="X", underlying="SPX", type="Call", strike=7500, expiry=dt.date(2027, 1, 15),
               contracts=-1, mark=5.0)
    r = b.day_pnl({"legs": [leg]}, {"legs": []}, dt.date(2027, 1, 19), {"SPX": {"level": 7520}})
    assert r == {"pnl": -1500, "estimated": True}


@pytest.mark.parametrize("old,new", [
    ("255020000,,12269292722.00", "0,,12269292722.00"),
    ("SPX 270115C07500000", "SPX 270115X07500000C07500000"),
    ("SPX 270115C07500000", "SPX 261201C07500000"),
    ("SPX US 01/15/27 C7500,-5608", "SPX US 01/15/27 C7500,-90000"),
    ("12/17/2026", "12/17/2028"),
])
def test_bad_data_stops_the_build(repo, old, new):
    edit(daily(repo), old, new)
    with pytest.raises(b.BuildError):
        b.build(repo, TODAY)


def test_stale_data_still_builds(repo):
    assert b.build(repo, TODAY)["site"]["stale"] is False
    assert b.build(repo, dt.date(2027, 1, 8))["site"]["stale"] is True


def test_missing_day_is_flagged(repo):
    p = daily(repo)
    (p.parent / "NEOS 2026-12-21.csv").write_text(p.read_text().replace("12/17/2026", "12/21/2026"))
    b.build(repo, dt.date(2026, 12, 21))
    assert any("missing daily files: 2026-12-18" in w for w in b.warnings)
    assert fund(repo)["mtd"] == 0
