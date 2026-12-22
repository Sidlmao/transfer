"""A few unreachable schools must not turn the weekly run red; a real outage or a layout change must."""
from neu_scraper.main import exit_code, failures_tolerated


def test_tolerance_floor_and_percentage():
    assert failures_tolerated(3) == 3
    assert failures_tolerated(100) == 3
    assert failures_tolerated(2786) == 56  # ceil(2%)


def test_ok_and_layout_change():
    assert exit_code("ok") == 0
    assert exit_code("layout_changed", failed=0, attempted=10) == 2


def test_partial_within_tolerance_is_green():
    assert exit_code("partial", failed=1, attempted=3) == 0      # the smoke run
    assert exit_code("partial", failed=3, attempted=2786) == 0


def test_partial_beyond_tolerance_is_red():
    assert exit_code("partial", failed=4, attempted=3) == 1
    assert exit_code("partial", failed=57, attempted=2786) == 1


def test_partial_without_fetch_failures_is_red():
    # "partial" with failed=0 means something else stopped the run (e.g. interrupted): keep it red
    assert exit_code("partial", failed=0, attempted=10) == 1
    assert exit_code("failed", failed=0, attempted=10) == 1
