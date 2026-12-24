import csv
import io
import zipfile

import pytest

from neu_scraper.scorecard import (
    REQUIRED_COLUMNS, Match, ScorecardLayoutError, ScorecardRow, load_rows, match, name_key, pick, summarize, tokens,
)


def row(opeid6, name, state="MA", main=True, operating=True, tuition_in=5000, iclevel=2, control=1, unitid=1):
    return ScorecardRow(unitid=unitid, opeid6=opeid6, name=name, city="X", state=state, control=control,
                        iclevel=iclevel, main=main, operating=operating, tuition_in=tuition_in, tuition_out=None)


def test_tokens_drop_generic_words_and_expand_aliases():
    assert tokens("UMASS - Lowell") == ["massachusetts", "lowell"]
    assert tokens("University of Massachusetts-Lowell") == ["massachusetts", "lowell"]
    assert tokens("Bunker Hill Community College") == ["bunker", "hill"]
    assert tokens("SUNY Orange CCC") == ["new", "york", "orange", "county"]
    assert name_key("The New School") == name_key("New School, The")


def test_code_match_when_names_share_a_word():
    insts = [("011210", "Bunker Hill Community College"), ("002161", "UMASS - Lowell")]
    rows = [row("011210", "Bunker Hill Community College"), row("002161", "University of Massachusetts-Lowell")]
    m = match(insts, rows)
    assert m["011210"].method == "opeid" and m["002161"].method == "opeid"


def test_code_match_rejected_when_names_share_nothing_then_name_fallback():
    # FICE 007106 is County College of Morris at NEU; in Scorecard that code is nobody, and CCM is OPEID 007729.
    insts = [("007106", "County College of Morris"), ("001544", "Berry College")]
    rows = [row("007729", "County College of Morris", state="NJ"), row("001544", "Albany State University", state="GA")]
    m = match(insts, rows)
    assert m["007106"].method == "name" and m["007106"].row.opeid6 == "007729"
    assert "001544" not in m  # wrong-school code match is dropped, no name match either


def test_confirmed_code_match_survives_zero_word_overlap():
    m = match([("007466", "Laboratory Institute of Merchandising")], [row("007466", "LIM College", state="NY")])
    assert m["007466"].method == "opeid"


def test_name_fallback_requires_unique_school():
    insts = [("999001", "Bethel University")]
    rows = [row("111111", "Bethel University", state="MN"), row("222222", "Bethel University", state="TN")]
    assert match(insts, rows) == {}


def test_pick_prefers_main_operating_campus_with_tuition():
    rows = [row("000100", "A", main=False, unitid=3), row("000100", "A", main=True, operating=False, unitid=2),
            row("000100", "A", main=True, tuition_in=None, unitid=4), row("000100", "A", main=True, unitid=1)]
    assert pick(rows).unitid == 1


def test_summarize():
    insts = [("1", "a"), ("2", "b"), ("3", "c")]
    m = {"1": Match("1", row("1", "a"), "opeid"), "2": Match("2", row("2", "b", tuition_in=None, iclevel=1), "name")}
    s = summarize(insts, m, total_institutions=10)
    assert s["matched"] == 2 and s["matched_by_code"] == 1 and s["matched_by_name"] == 1
    assert s["unmatched_us_coded"] == 1 and s["match_rate_us_coded"] == round(2 / 3, 4) and s["match_rate_all"] == 0.2
    assert s["matched_with_tuition"] == 1 and s["matched_by_sector"] == {"2-year": 1, "4-year": 1}


def _zip_with_csv(tmp_path, header, rows):
    buf = io.StringIO(newline="")
    w = csv.writer(buf); w.writerow(header); w.writerows(rows)
    p = tmp_path / "sc.zip"
    with zipfile.ZipFile(p, "w") as zf:
        zf.writestr("Most-Recent-Cohorts-Institution.csv", "\ufeff" + buf.getvalue())
    return p


def test_load_rows_parses_and_skips_short_opeids(tmp_path, monkeypatch):
    monkeypatch.setattr("neu_scraper.scorecard.MIN_ROWS", 1)
    header = REQUIRED_COLUMNS + ["EXTRA"]
    rows = [["165112", "011210", "Bunker Hill Community College", "Boston", "MA", "1", "2", "1", "1", "5160", "10104", "x"],
            ["1", "1234", "Short code school", "Y", "NY", "2", "1", "1", "1", "NULL", "NULL", "x"],
            ["2", "123456", "No tuition", "Z", "CA", "3", "3", "0", "0", "", "", "x"]]
    out = load_rows(_zip_with_csv(tmp_path, header, rows))
    assert [r.opeid6 for r in out] == ["011210", "123456"]
    assert out[0].tuition_in == 5160 and out[0].iclevel == 2 and out[0].main and out[0].operating
    assert out[1].tuition_in is None and out[1].control == 3 and not out[1].main


def test_load_rows_missing_column_is_layout_error(tmp_path):
    header = [c for c in REQUIRED_COLUMNS if c != "ICLEVEL"]
    with pytest.raises(ScorecardLayoutError):
        load_rows(_zip_with_csv(tmp_path, header, []))


def test_load_rows_too_few_rows_is_layout_error(tmp_path):
    with pytest.raises(ScorecardLayoutError):
        load_rows(_zip_with_csv(tmp_path, REQUIRED_COLUMNS, []))


class _FakeResponse:
    def __init__(self, payload: bytes):
        self._payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def raise_for_status(self):
        pass

    def iter_content(self, size):
        yield self._payload


def test_download_retries_then_succeeds(tmp_path, monkeypatch):
    import requests as rq
    from neu_scraper import scorecard as sc

    calls = {"n": 0}

    def fake_get(*args, **kwargs):
        calls["n"] += 1
        if calls["n"] < 3:
            raise rq.ConnectionError("connection reset by peer")
        return _FakeResponse(b"zipbytes")

    monkeypatch.setattr(sc.requests, "get", fake_get)
    monkeypatch.setattr(sc.time, "sleep", lambda s: None)
    out = sc.download(path=tmp_path / "sc.zip", force=True, attempts=4)
    assert out.read_bytes() == b"zipbytes"
    assert calls["n"] == 3
    assert not (tmp_path / "sc.part").exists()


def test_download_gives_up_with_download_error(tmp_path, monkeypatch):
    import requests as rq
    from neu_scraper import scorecard as sc

    def fake_get(*args, **kwargs):
        raise rq.HTTPError("403 Client Error")

    monkeypatch.setattr(sc.requests, "get", fake_get)
    monkeypatch.setattr(sc.time, "sleep", lambda s: None)
    with pytest.raises(sc.ScorecardDownloadError):
        sc.download(path=tmp_path / "sc.zip", force=True, attempts=2)
    assert not (tmp_path / "sc.zip").exists()


def test_trim_writes_required_columns_and_loads_back(tmp_path, monkeypatch):
    from neu_scraper import scorecard as sc

    monkeypatch.setattr(sc, "MIN_ROWS", 1)
    header = sc.REQUIRED_COLUMNS + ["EXTRA_COL"]
    row = {"UNITID": "1", "OPEID6": "001002", "INSTNM": "Alpha College", "CITY": "X", "STABBR": "MA", "CONTROL": "1",
           "ICLEVEL": "1", "MAIN": "1", "CURROPER": "1", "TUITIONFEE_IN": "100", "TUITIONFEE_OUT": "200", "EXTRA_COL": "junk"}
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=header)
    w.writeheader(); w.writerow(row)
    zp = tmp_path / "sc.zip"
    with zipfile.ZipFile(zp, "w") as zf:
        zf.writestr("Most-Recent-Cohorts-Institution.csv", buf.getvalue())
    out = tmp_path / "data" / "trimmed.csv"
    n = sc.trim(zp, out=out, source_note=tmp_path / "data" / "source.json")
    assert n == 1
    assert out.read_text().splitlines()[0] == ",".join(sc.REQUIRED_COLUMNS)  # EXTRA_COL dropped
    rows = sc.load_rows(out)  # plain .csv path works, same as the zip
    assert rows[0].name == "Alpha College" and rows[0].tuition_in == 100
    assert (tmp_path / "data" / "source.json").exists()


def test_committed_extract_is_present_and_usable():
    from neu_scraper import scorecard as sc

    rows = sc.load_rows(sc.TRIMMED_PATH)
    assert len(rows) >= sc.MIN_ROWS
