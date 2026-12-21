import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeCode, displayCode, splitCode, prettyCode, looksLikeCode, escapeLike } from "./normalize.ts";

test("variants collapse", () => {
  for (const raw of ["CS3200", "CS 3200", "cs-3200", "cs_3200", "CS  3200", " Cs 3200 ", "CS 3200"]) {
    assert.equal(normalizeCode(raw), "CS3200");
  }
  assert.equal(normalizeCode("MAT100﻿"), "MAT100");
  assert.equal(normalizeCode(""), "");
  assert.equal(normalizeCode(null), "");
});

test("display and split", () => {
  assert.equal(displayCode("CS  2500 "), "CS 2500");
  assert.deepEqual(splitCode("CS3200"), ["CS", "3200"]);
  assert.deepEqual(splitCode("ENGW1111H"), ["ENGW", "1111H"]);
  assert.deepEqual(splitCode("NOTRANSFER"), ["NOTRANSFER", ""]);
  assert.deepEqual(splitCode("3200"), ["", "3200"]);
  assert.equal(prettyCode("CS3200"), "CS 3200");
  assert.equal(prettyCode("NOTRANSFER"), "NOTRANSFER");
});

test("query heuristics", () => {
  assert.ok(looksLikeCode("cs 3200"));
  assert.ok(looksLikeCode("MATH1341"));
  assert.ok(looksLikeCode("cs-3"));
  assert.ok(!looksLikeCode("data structures"));
  assert.ok(!looksLikeCode("bunker hill"));
  assert.equal(escapeLike("100% a_b\\"), "100\\% a\\_b\\\\");
});
