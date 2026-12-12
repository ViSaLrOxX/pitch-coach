import test from "node:test";
import assert from "node:assert/strict";

import {
  LIMITS,
  createDrill,
  markAnswer,
  prepareFollowUp
} from "../report/judge-logic.mjs";

test("empty input and blank rows produce no invented questions", () => {
  for (const rows of [[], [{ claim: " \n", evidence: "\t" }]]) {
    const d = createDrill(rows);

    assert.deepEqual(d.claims, []);
    assert.deepEqual(d.questions, []);
    assert.match(prepareFollowUp(d), /Add a claim/);
  }

  assert.throws(
    () => createDrill([{ claim: "", evidence: "Note" }]),
    RangeError
  );
});

test("merge normalized triples and retain all source rows", () => {
  const rows = [
    { claim: "A  fits", evidence: "Sketch" },
    { claim: "A fits" },
    { claim: " A fits ", evidence: "Sketch\n" },
    {
      claim: "A fits",
      evidence: "Sketch",
      limitation: "Small frame"
    }
  ];

  const d = createDrill(rows);

  assert.deepEqual(d, createDrill(rows));

  assert.deepEqual(
    d.claims.map(c => c.sourceRows),
    [[1, 3], [2], [4]]
  );

  assert.deepEqual(
    d.questions.map(q => q.claimId),
    ["C1", "C1", "C2", "C2", "C4", "C4"]
  );

  assert.match(prepareFollowUp(d), /input #1, #3/);
});

test("Unicode is normalized and line breaks collapse to spaces", () => {
  const d = createDrill([
    {
      claim: "Cafe\u0301\r\n東京 🧑🏽‍🔧",
      evidence: "\u200b",
      limitation: "室内\u2028のみ"
    },
    {
      claim: "Café 東京 🧑🏽‍🔧",
      limitation: "室内 のみ"
    }
  ]);

  assert.equal(d.claims.length, 1);
  assert.equal(d.claims[0].evidenceState, "unverified");

  assert.ok(d.questions[0].text.includes("Café 東京 🧑🏽‍🔧"));
  assert.ok(d.questions[1].text.includes("室内 のみ"));
});

test("the sheet prioritizes an open evidence gap and keeps supplied notes unchecked", () => {
  const d = createDrill([
    {
      claim: "A fits",
      evidence: "Trace A",
      limitation: "Round frames"
    },
    {
      claim: "B fits",
      evidence: "  "
    }
  ]);

  assert.deepEqual(
    d.claims.map(c => c.evidenceState),
    ["speaker-supplied", "unverified"]
  );

  assert.deepEqual(
    d.questions.map(q => q.kind),
    ["support", "scope", "gap", "exception"]
  );

  assert.match(d.questions[0].text, /Trace A/);
  assert.match(d.questions[1].text, /Round frames/);
  assert.match(d.questions[2].text, /B fits/);

  const sheet = prepareFollowUp(d);

  assert.equal(prepareFollowUp(d), sheet);
  assert.match(sheet, /Practice next: C2\.gap/);
  assert.match(sheet, /speaker-supplied, unchecked/);
  assert.match(sheet, /Evidence: unverified/);
  assert.ok(sheet.includes(d.questions[2].practice));
});

test("marks are reversible, local to one question and independent of evidence", () => {
  const start = createDrill([{ claim: "A fits" }]);
  const one = markAnswer(start, "C1.gap", "rehearsed");

  assert.equal(start.questions[0].status, "open");
  assert.equal(one.questions[1].status, "open");

  assert.match(
    prepareFollowUp(one),
    /\[rehearsed\] C1\.gap/
  );

  assert.match(
    prepareFollowUp(one),
    /Practice next: C1\.exception/
  );

  assert.deepEqual(
    markAnswer(one, "C1.gap", "open"),
    start
  );

  const done = markAnswer(one, "C1.exception", "rehearsed");

  assert.match(prepareFollowUp(done), /All answers marked rehearsed/);
  assert.match(prepareFollowUp(done), /Evidence: unverified/);

  assert.throws(() => {
    done.questions[0].status = "open";
  }, TypeError);
});

test("limits apply before trimming and merging, with two questions per claim", () => {
  const rows = Array.from(
    { length: LIMITS.rows },
    (_, i) => ({ claim: String(i) })
  );

  const d = createDrill(rows);

  assert.equal(d.questions.length, 2 * LIMITS.rows);

  assert.equal(
    new Set(d.questions.map(q => q.id)).size,
    d.questions.length
  );
  assert.throws(
    () => createDrill([...rows, rows[0]]),
    RangeError
  );

  for (const key of ["claim", "evidence", "limitation"]) {
    const value = "x".repeat(LIMITS[key]);
    const make = s => createDrill([{ claim: "A", [key]: s }]);

    assert.equal(make(value).claims[0][key], value);
    assert.throws(() => make(value + " "), RangeError);
  }
  assert.throws(
    () => createDrill([{ claim: "\u0344".repeat(LIMITS.claim) }]),
    RangeError
  );
});

test("reject malformed inputs, unknown IDs and unsupported states", () => {
  const invalid = [
    null,
    "A",
    {},
    [null],
    [[]],
    [{}],
    [{ claim: 1 }],
    [{ claim: "A", evidence: false }],
    [{ claim: "A", limitation: [] }]
  ];

  for (const rows of invalid) {
    assert.throws(() => createDrill(rows), TypeError);
  }

  const d = createDrill([{ claim: "A" }]);

  assert.throws(() => prepareFollowUp({}), TypeError);

  assert.throws(
    () => markAnswer(null, "C1.gap", "open"),
    TypeError
  );

  assert.throws(
    () => markAnswer(d, 1, "open"),
    TypeError
  );

  assert.throws(
    () => markAnswer(d, "C1.gap", true),
    TypeError
  );

  assert.throws(
    () => markAnswer(d, "C1.support", "open"),
    RangeError
  );

  assert.throws(
    () => markAnswer(d, "C1.gap", "verified"),
    RangeError
  );
});
