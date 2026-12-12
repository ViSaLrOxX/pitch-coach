import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateAgenda,
  compareSplits,
  formatCues,
  nextPractice,
  timingTrend
} from "../report/rehearsal-tools.mjs";

function sections(weights) {
  return weights.map((weight, index) => ({
    name: `Part ${index + 1}`,
    weight
  }));
}

function durations(total, weights) {
  return allocateAgenda(total, sections(weights)).map(item => item.seconds);
}

function approximately(actual, expected, tolerance = 1e-12) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `Expected ${actual} to be approximately ${expected}`
  );
}

test("agenda distributes largest remainders", () => {
  assert.deepEqual(durations(11, [5, 3, 2]), [6, 3, 2]);
  assert.deepEqual(durations(10, [1, 2, 3]), [2, 3, 5]);
});

test("agenda resolves ties in input order", () => {
  assert.deepEqual(durations(2, [1, 1, 1]), [1, 1, 0]);
  assert.deepEqual(durations(1, [1, 1, 1]), [1, 0, 0]);
  assert.deepEqual(durations(7, [1, 1, 1]), [3, 2, 2]);
});

test("agenda handles zero and fractional weights", () => {
  assert.deepEqual(durations(5, [0, 1, 0, 1]), [0, 3, 0, 2]);
  assert.deepEqual(durations(7, [0.1, 0.2, 0.3]), [1, 2, 4]);
  assert.deepEqual(durations(3, [0.1, 0.1, 0.1]), [1, 1, 1]);
  assert.deepEqual(durations(1, [1e-10, 1e-10]), [1, 0]);
  assert.deepEqual(durations(0, [0, 0]), [0, 0]);
  assert.deepEqual(allocateAgenda(0, []), []);
});

test("agenda rejects impossible and malformed allocations", () => {
  assert.throws(() => durations(1, []), RangeError);
  assert.throws(() => durations(1, [0, 0]), RangeError);
  assert.throws(() => durations(-1, [1]), RangeError);
  assert.throws(() => durations(1.5, [1]), TypeError);
  assert.throws(() => durations(86401, [1]), RangeError);
  assert.throws(() => durations(1, [-1]), RangeError);
  assert.throws(() => durations(1, [NaN]), TypeError);
  assert.throws(() => durations(1, [Infinity]), TypeError);
  assert.throws(() => durations(1, [true]), TypeError);
  assert.throws(() => durations(1, [1000001]), RangeError);
  assert.throws(() => allocateAgenda(1, [null]), TypeError);
  assert.throws(() => allocateAgenda(1, new Array(2)), TypeError);
});

test("agenda produces contiguous integer boundaries", () => {
  const agenda = allocateAgenda(10, sections([1, 0, 2]));

  assert.deepEqual(agenda, [
    { name: "Part 1", weight: 1, seconds: 3, start: 0, end: 3 },
    { name: "Part 2", weight: 0, seconds: 0, start: 3, end: 3 },
    { name: "Part 3", weight: 2, seconds: 7, start: 3, end: 10 }
  ]);
});

test("agenda conserves total across varied inputs", () => {
  for (let total = 0; total <= 100; total++) {
    for (let size = 1; size <= 20; size++) {
      const weights = Array.from(
        { length: size },
        (_, index) => (index * 7 + 1) % 11
      );

      const result = allocateAgenda(total, sections(weights));
      const sum = result.reduce((acc, item) => acc + item.seconds, 0);

      assert.equal(sum, total);
      assert.equal(result[0].start, 0);
      assert.equal(result.at(-1).end, total);

      result.forEach((item, index) => {
        assert.ok(Number.isInteger(item.seconds));
        assert.ok(item.seconds >= 0);
        assert.equal(item.end - item.start, item.seconds);

        if (index > 0) {
          assert.equal(item.start, result[index - 1].end);
        }

        if (weights[index] === 0) {
          assert.equal(item.seconds, 0);
        }
      });
    }
  }
});

test("splits compare individual durations instead of cumulative marks", () => {
  const result = compareSplits([10, 30, 60], [12, 27, 62]);

  assert.deepEqual(
    result.parts.map(part => part.beforeSeconds),
    [10, 20, 30]
  );

  assert.deepEqual(
    result.parts.map(part => part.afterSeconds),
    [12, 15, 35]
  );

  assert.deepEqual(
    result.parts.map(part => part.deltaSeconds),
    [2, -5, 5]
  );

  assert.equal(result.comparableParts, 3);
  assert.deepEqual(result.missingParts, []);
});

test("splits preserve missing boundaries without inventing durations", () => {
  const result = compareSplits(
    [10, null, 40, 60],
    [12, 25, 45, 65]
  );

  assert.deepEqual(
    result.parts.map(part => part.beforeSeconds),
    [10, null, null, 20]
  );

  assert.deepEqual(
    result.parts.map(part => part.deltaSeconds),
    [2, null, null, 0]
  );

  assert.deepEqual(result.missingParts, [2, 3]);
  assert.equal(result.parts[1].beforeMark, null);
  assert.equal(result.parts[2].beforeMark, 40);
  assert.match(result.ambiguity, /missing boundary/i);
});

test("splits retain zero-duration parts and unequal lengths", () => {
  const result = compareSplits([0, 0, 5], [0, 2]);

  assert.deepEqual(
    result.parts.map(part => part.deltaSeconds),
    [0, 2, null]
  );

  assert.equal(result.sameLength, false);
  assert.equal(result.parts[2].afterSeconds, null);
  assert.equal(compareSplits([], []).parts.length, 0);
  assert.equal(compareSplits([null], [0]).comparableParts, 0);
});

test("splits reject decreasing known marks and invalid values", () => {
  assert.throws(() => compareSplits([10, null, 9], []), RangeError);
  assert.throws(() => compareSplits([-1], []), RangeError);
  assert.throws(() => compareSplits([NaN], []), TypeError);
  assert.throws(() => compareSplits([undefined], []), TypeError);
  assert.throws(() => compareSplits([false], []), TypeError);
  assert.throws(() => compareSplits(new Array(2), []), TypeError);
  assert.throws(() => compareSplits(null, []), TypeError);
});

test("cues format timestamps and preserve equal-time ordering", () => {
  assert.equal(
    formatCues([
      { at: 0, text: "  Begin  " },
      { at: 65, text: "Pause" },
      { at: 65, text: "Look up" },
      { at: 3601, text: "Close" },
      { at: 86400, text: "End" }
    ]),
    [
      "[00:00] Begin",
      "[01:05] Pause",
      "[01:05] Look up",
      "[01:00:01] Close",
      "[24:00:00] End"
    ].join("\n")
  );

  assert.equal(formatCues([]), "");
});

test("cues retain literal text without generating markup", () => {
  assert.equal(
    formatCues([{ at: 5, text: "<b>Pause</b> & breathe" }]),
    "[00:05] <b>Pause</b> & breathe"
  );
});

test("cues reject malformed, unordered and multiline records", () => {
  assert.throws(() => formatCues([null]), TypeError);
  assert.throws(() => formatCues([{ at: 0, text: " " }]), RangeError);
  assert.throws(() => formatCues([{ at: 1.5, text: "A" }]), TypeError);
  assert.throws(() => formatCues([{ at: -1, text: "A" }]), RangeError);
  assert.throws(() => formatCues([{ at: true, text: "A" }]), TypeError);
  assert.throws(() => formatCues([{ at: 1, text: "A\nB" }]), TypeError);
  assert.throws(() => formatCues([{ at: 1, text: "A\u202eB" }]), TypeError);
  assert.throws(
    () => formatCues([{ at: 1, text: "x".repeat(2001) }]),
    RangeError
  );

  assert.throws(
    () => formatCues([{ at: 5, text: "A" }, { at: 4, text: "B" }]),
    RangeError
  );
});

test("practice plan reflects only speaker notes and unchecked items", () => {
  const result = nextPractice({
    improvement: "Paused after the opening question",
    missedTarget: "Finish within two minutes",
    outline: [
      { name: "Opening", checked: true },
      { name: "Evidence", checked: false },
      { name: "Closing request", checked: false }
    ]
  });

  assert.match(result, /speaker self-report/i);
  assert.match(result, /No automated assessment/);
  assert.match(result, /Paused after the opening question/);
  assert.match(result, /Finish within two minutes/);
  assert.match(result, /Checked: 1\/3/);
  assert.match(result, /Practice and manually check: Evidence/);
  assert.match(result, /Practice and manually check: Closing request/);
  assert.doesNotMatch(result, /Practice and manually check: Opening/);
});

test("practice plan handles absent notes and completed outlines", () => {
  const empty = nextPractice({});

  assert.match(empty, /Improvement noted: Not recorded/);
  assert.match(empty, /Missed target: Not recorded/);
  assert.match(empty, /No outline recorded/);
  assert.match(empty, /Choose one rehearsal target/);

  const completed = nextPractice({
    improvement: null,
    missedTarget: "",
    outline: [{ name: "Introduction", checked: true }]
  });

  assert.match(completed, /All listed items were manually checked/);
  assert.doesNotMatch(completed, /Unchecked items:/);
});

test("practice plan rejects malformed checklist values", () => {
  assert.throws(() => nextPractice(null), TypeError);
  assert.throws(() => nextPractice({ improvement: 42 }), TypeError);
  assert.throws(() => nextPractice({ missedTarget: "A\nB" }), TypeError);
  assert.throws(() => nextPractice({ outline: null }), TypeError);

  assert.throws(
    () => nextPractice({ outline: [{ name: "A", checked: "false" }] }),
    TypeError
  );

  assert.throws(
    () => nextPractice({ outline: [{ name: "A" }] }),
    TypeError
  );

  assert.throws(
    () => nextPractice({ outline: [{ name: "", checked: false }] }),
    RangeError
  );
});

test("trend compares ratios across different targets", () => {
  const result = timingTrend([
    { elapsed: 150, target: 100 },
    { elapsed: 220, target: 200 }
  ]);

  assert.equal(result.count, 2);
  approximately(result.meanRatio, 1.3);
  approximately(result.ratioChange, -0.4);
  approximately(result.deviationChange, -0.4);
  assert.equal(result.direction, "lower-ratio");
  assert.equal(result.targetDistance, "closer-to-target");
  assert.match(result.scope, /No assessment/);
});

test("trend distinguishes ratio direction from target distance", () => {
  const result = timingTrend([
    { elapsed: 90, target: 100 },
    { elapsed: 70, target: 100 }
  ]);

  assert.equal(result.direction, "lower-ratio");
  assert.equal(result.targetDistance, "farther-from-target");

  const symmetric = timingTrend([
    { elapsed: 90, target: 100 },
    { elapsed: 110, target: 100 }
  ]);

  assert.equal(symmetric.direction, "higher-ratio");
  assert.equal(symmetric.targetDistance, "unchanged-distance");
});

test("trend keeps zero elapsed and excludes missing or zero targets", () => {
  const result = timingTrend([
    { elapsed: 0, target: 60 },
    { elapsed: 20, target: 0 },
    { elapsed: null, target: 60 },
    { elapsed: 35, target: null },
    { elapsed: 60, target: 60 }
  ]);

  assert.equal(result.count, 2);
  assert.equal(result.samples[0].ratio, 0);
  assert.equal(result.samples[1].ratio, 1);
  assert.equal(result.meanRatio, 0.5);
  assert.equal(result.ratioChange, 1);
  assert.equal(result.targetDistance, "closer-to-target");

  assert.deepEqual(result.excluded, [
    { index: 1, reason: "zero-target" },
    { index: 2, reason: "missing-elapsed" },
    { index: 3, reason: "missing-target" }
  ]);
});

test("trend uses the latest five comparable takes", () => {
  const takes = Array.from({ length: 7 }, (_, index) => ({
    elapsed: index + 1,
    target: 10
  }));

  takes.push({ elapsed: 0, target: 0 });

  const result = timingTrend(takes);

  assert.equal(result.count, 5);
  assert.equal(result.olderComparableCount, 2);
  assert.deepEqual(result.samples.map(sample => sample.index), [2, 3, 4, 5, 6]);
  assert.equal(result.excluded.length, 1);
  approximately(result.meanRatio, 0.5);
  approximately(result.ratioChange, 0.4);
});

test("trend reports insufficient data without fabricated changes", () => {
  const empty = timingTrend([]);
  assert.equal(empty.meanRatio, null);
  assert.equal(empty.ratioChange, null);
  assert.equal(empty.deviationChange, null);
  assert.equal(empty.direction, "insufficient-data");

  const single = timingTrend([{ elapsed: 30, target: 60 }]);
  assert.equal(single.meanRatio, 0.5);
  assert.equal(single.ratioChange, null);
  assert.equal(single.targetDistance, "insufficient-data");

  const same = timingTrend([
    { elapsed: 30, target: 60 },
    { elapsed: 60, target: 120 }
  ]);

  assert.equal(same.direction, "unchanged-ratio");
  assert.equal(same.targetDistance, "unchanged-distance");
});

test("trend rejects malformed measurements", () => {
  assert.throws(() => timingTrend([null]), TypeError);
  assert.throws(() => timingTrend([{}]), TypeError);

  for (const elapsed of [NaN, Infinity, true, "30", undefined]) {
    assert.throws(() => timingTrend([{ elapsed, target: 60 }]), TypeError);
  }

  assert.throws(
    () => timingTrend([{ elapsed: -1, target: 60 }]),
    RangeError
  );

  assert.throws(
    () => timingTrend([{ elapsed: 1, target: -1 }]),
    RangeError
  );

  assert.throws(
    () => timingTrend([{ elapsed: 60, target: Number.MIN_VALUE }]),
    RangeError
  );
});

test("collection limits reject oversized inputs", () => {
  assert.throws(() => durations(1, Array(201).fill(1)), RangeError);
  assert.throws(() => compareSplits(Array(201).fill(0), []), RangeError);
  assert.throws(() => formatCues(Array(1001).fill(null)), RangeError);
  assert.throws(() => nextPractice({ outline: Array(201).fill(null) }), RangeError);
  assert.throws(() => timingTrend(Array(1001).fill(null)), RangeError);
});

test("functions accept frozen input without mutation", () => {
  const agenda = Object.freeze([
    Object.freeze({ name: "A", weight: 1 }),
    Object.freeze({ name: "B", weight: 2 })
  ]);

  const marks = Object.freeze([0, 10, null, 30]);
  const cues = Object.freeze([Object.freeze({ at: 0, text: "Begin" })]);
  const outline = Object.freeze([
    Object.freeze({ name: "A", checked: false })
  ]);
  const takes = Object.freeze([
    Object.freeze({ elapsed: 30, target: 60 })
  ]);

  assert.deepEqual(allocateAgenda(9, agenda).map(item => item.seconds), [3, 6]);
  assert.equal(compareSplits(marks, marks).comparableParts, 2);
  assert.equal(formatCues(cues), "[00:00] Begin");
  assert.match(nextPractice(Object.freeze({ outline })), /check: A/);
  assert.equal(timingTrend(takes).meanRatio, 0.5);
});
