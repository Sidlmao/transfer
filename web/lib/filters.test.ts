import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, facetsFor, filtersToQuery, formatTuition, parseFilters, sortRules } from "./filters.ts";

const R = (fice: string, name: string, o: Partial<{ state: string; sector: string; control: string; t: number | null; us: boolean }> = {}) => ({
  fice, school_name: name, is_us_code: o.us ?? true, state: o.state ?? null, sector: o.sector ?? null,
  control: o.control ?? null, tuition_in_state: o.t === undefined ? null : o.t, is_no_transfer: false,
});
const rules = [
  R("1", "Bunker Hill CC", { state: "MA", sector: "2-year", control: "public", t: 5160 }),
  R("2", "County College of Morris", { state: "NJ", sector: "2-year", control: "public", t: 5400 }),
  R("3", "Boston University", { state: "MA", sector: "4-year", control: "private nonprofit", t: 65000 }),
  R("4", "Unknown Closed College"),
  R("5", "Abu Dhabi University", { us: false }),
  R("1", "Bunker Hill CC", { state: "MA", sector: "2-year", control: "public", t: 5160 }), // second rule, same school
];

test("parseFilters accepts only known values and defaults sort to tuition", () => {
  assert.deepEqual(parseFilters({ state: "ma", sector: "2-year", control: "PUBLIC", sort: "name" }),
    { state: "MA", sector: "2-year", control: "public", sort: "name" });
  assert.deepEqual(parseFilters({ state: "Mass", sector: "3-year", control: "x", sort: "price" }),
    { state: undefined, sector: undefined, control: undefined, sort: "tuition" });
  assert.deepEqual(parseFilters({ state: ["NJ", "MA"] }).state, "NJ");
});

test("filtersToQuery round-trips and omits defaults", () => {
  assert.equal(filtersToQuery({ sort: "tuition" }), "");
  assert.equal(filtersToQuery({ state: "MA", sector: "2-year", sort: "name" }), "state=MA&sector=2-year&sort=name");
});

test("applyFilters narrows by state, sector and control", () => {
  assert.deepEqual(applyFilters(rules, parseFilters({ state: "MA" })).map((r) => r.fice), ["1", "3", "1"]);
  assert.deepEqual(applyFilters(rules, parseFilters({ sector: "2-year", control: "public" })).map((r) => r.fice), ["1", "2", "1"]);
  assert.equal(applyFilters(rules, parseFilters({})).length, rules.length);
});

test("sortRules: cheapest first, unmatched US schools before foreign, then name", () => {
  assert.deepEqual(sortRules(rules, "tuition").map((r) => r.fice), ["1", "1", "2", "3", "4", "5"]);
  assert.deepEqual(sortRules(rules, "name").map((r) => r.school_name)[0], "Abu Dhabi University");
});

test("facetsFor counts distinct schools over the unfiltered set", () => {
  const f = facetsFor(rules);
  assert.deepEqual(f.states, [{ value: "MA", count: 2 }, { value: "NJ", count: 1 }]);
  assert.deepEqual(f.sectors, [{ value: "2-year", count: 2 }, { value: "4-year", count: 1 }]);
  assert.deepEqual(f.controls, [{ value: "public", count: 2 }, { value: "private nonprofit", count: 1 }]);
  assert.equal(f.unmatched, 2);
  assert.equal(f.total, 5);
});

test("formatTuition", () => {
  assert.equal(formatTuition(5160), "$5,160");
  assert.equal(formatTuition(null), "\u2014");
});
