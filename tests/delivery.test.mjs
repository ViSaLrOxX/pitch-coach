import test from "node:test";
import assert from "node:assert/strict";

import {
  estimateBenefit,
  coachingCard,
  createWarmup,
  advanceWarmup
} from "../report/delivery-logic.mjs";

function opener(text, benefitLine, locale = "en") {
  return { text, benefitLine, locale };
}

function routine() {
  return [
    { label: "Relax shoulders", durationMs: 1000 },
    { label: "Read slowly", durationMs: 2000 },
    { label: "Rehearse the opening", durationMs: 3000 }
  ];
}

function approximately(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-10,
    `Expected ${actual} to approximate ${expected}`
  );
}

test("estimates arrival at the start of the marked line", () => {
  const result = estimateBenefit(
    opener("One two three four.\nYou save time.", 2),
    120
  );

  assert.equal(result.marked, true);
  assert.equal(result.benefitLine, 2);
  assert.equal(result.benefitText, "You save time.");
  assert.equal(result.wordsBefore, 4);
  assert.equal(result.estimatedSeconds, 2);
  assert.equal(result.wpm, 120);
});

test("a first-line benefit arrives at zero seconds", () => {
  const result = estimateBenefit(
    opener("You save time.\nHere is how.", 1),
    150
  );

  assert.equal(result.estimatedSeconds, 0);
  assert.equal(result.wordsBefore, 0);
});

test("changing pace changes only the timing calculation", () => {
  const input = opener("One two three.\nYour benefit.", 2);
  const slow = estimateBenefit(input, 90);
  const fast = estimateBenefit(input, 180);

  assert.equal(slow.wordsBefore, fast.wordsBefore);
  assert.equal(slow.estimatedSeconds, 2);
  assert.equal(fast.estimatedSeconds, 1);
});

test("does not include the marked line or later text in the estimate", () => {
  const first = estimateBenefit(
    opener("One two.\nBenefit.", 2),
    120
  );

  const second = estimateBenefit(
    opener("One two.\nA much longer benefit statement.\nMore words.", 2),
    120
  );

  assert.equal(first.estimatedSeconds, second.estimatedSeconds);
});

test("handles multilingual Latin text and punctuation", () => {
  const result = estimateBenefit(
    opener("¡Hola, equipo! Café mañana.\nAhorras tiempo.", 2, "es"),
    120
  );

  assert.equal(result.wordsBefore, 4);
  assert.equal(result.estimatedSeconds, 2);
  assert.equal(result.benefitText, "Ahorras tiempo.");
});

test("supports Arabic text", () => {
  const result = estimateBenefit(
    opener("مرحبا بكم\nيمكنكم توفير الوقت", 2, "ar"),
    120
  );

  assert.equal(result.wordsBefore, 2);
  assert.equal(result.estimatedSeconds, 1);
  assert.equal(result.benefitText, "يمكنكم توفير الوقت");
});

test("segments Japanese without requiring spaces", () => {
  const result = estimateBenefit(
    opener("今日は良い天気です。\n時間を節約できます。", 2, "ja"),
    120
  );

  assert.ok(result.wordsBefore > 1);
  assert.equal(result.benefitText, "時間を節約できます。");

  approximately(
    result.estimatedSeconds,
    result.wordsBefore * 60 / 120
  );
});

test("handles emoji, punctuation and blank physical lines", () => {
  const result = estimateBenefit(
    opener("👋 !!!\r\n\r\nHello there.\r\nYou save time.", 4),
    120
  );

  assert.equal(result.wordsBefore, 2);
  assert.equal(result.estimatedSeconds, 1);
  assert.equal(result.benefitLine, 4);
});

test("preserves missing benefits without inferring one", () => {
  for (const benefitLine of [null, undefined]) {
    const result = estimateBenefit(
      opener("You save time.\nOther text.", benefitLine),
      120
    );

    assert.equal(result.marked, false);
    assert.equal(result.benefitLine, null);
    assert.equal(result.benefitText, null);
    assert.equal(result.wordsBefore, null);
    assert.equal(result.estimatedSeconds, null);
  }
});

test("rejects invalid opener records and line selections", () => {
  assert.throws(() => estimateBenefit(null, 120), TypeError);
  assert.throws(() => estimateBenefit([], 120), TypeError);
  assert.throws(() => estimateBenefit({ text: true }, 120), TypeError);
  assert.throws(() => estimateBenefit(opener(" ", 1), 120), RangeError);
  assert.throws(() => estimateBenefit(opener("A", 0), 120), RangeError);
  assert.throws(() => estimateBenefit(opener("A", 2), 120), RangeError);
  assert.throws(() => estimateBenefit(opener("A", 1.5), 120), TypeError);
  assert.throws(() => estimateBenefit(opener("A", true), 120), TypeError);
  assert.throws(() => estimateBenefit(opener("A\n ", 2), 120), RangeError);

  assert.throws(
    () => estimateBenefit(opener("x".repeat(12001), 1), 120),
    RangeError
  );

  assert.throws(
    () => estimateBenefit(opener("A\n".repeat(200) + "B", 1), 120),
    RangeError
  );

  assert.throws(
    () => estimateBenefit(opener("A", 1, "invalid_locale!"), 120),
    RangeError
  );
});

test("rejects invalid pace values", () => {
  const input = opener("Hello.\nBenefit.", 2);

  for (const value of [NaN, Infinity, -Infinity, true, "120", 120.5]) {
    assert.throws(() => estimateBenefit(input, value), TypeError);
  }

  for (const value of [-1, 0, 29, 601]) {
    assert.throws(() => estimateBenefit(input, value), RangeError);
  }

  assert.equal(estimateBenefit(input, 30).estimatedSeconds, 2);
  assert.equal(estimateBenefit(input, 600).estimatedSeconds, 0.1);
});

test("card produces one observation and one speaker-written practice task", () => {
  const change = "Move the benefit ahead of the background.";

  const card = coachingCard({
    before: opener("One two three four.\nSave time.", 2),
    after: opener("One two.\nSave time.", 2),
    wpm: 120,
    change
  });

  assert.match(card, /BEFORE/);
  assert.match(card, /AFTER/);
  assert.match(card, /Estimated arrival: 2\.0 s/);
  assert.match(card, /Estimated arrival: 1\.0 s/);
  assert.match(card, /1\.0 s earlier/);
  assert.match(card, /ONE PRACTICE TASK/);
  assert.match(card, /speaker-written change/);
  assert.match(card, /actual delivery are unmeasured/);
  assert.equal(card.split(change).length - 1, 1);
});

test("card describes later arrival without making a quality judgment", () => {
  const card = coachingCard({
    before: opener("Benefit.", 1),
    after: opener("One two.\nBenefit.", 2),
    wpm: 120,
    change: "Add a short introduction."
  });

  assert.match(card, /1\.0 s later/);
  assert.doesNotMatch(card, /\b(better|worse|score|improved)\b/i);
});

test("card handles identical estimated arrival times", () => {
  const card = coachingCard({
    before: opener("Hello.\nBenefit.", 2),
    after: opener("Welcome.\nBenefit.", 2),
    wpm: 120,
    change: "Use a different greeting."
  });

  assert.match(card, /same estimated arrival time/);
});

test("card handles missing marks without fabricated timing", () => {
  const card = coachingCard({
    before: opener("Hello.\nBenefit.", null),
    after: opener("Benefit.", 1),
    wpm: 120,
    change: "Lead with the audience benefit."
  });

  assert.match(card, /no line marked/);
  assert.match(card, /Estimated arrival: unavailable/);
  assert.match(card, /Estimated arrival: 0\.0 s/);
  assert.match(card, /Timing comparison unavailable/);
  assert.doesNotMatch(card, /NaN|Infinity/);
});

test("card preserves literal user text", () => {
  const card = coachingCard({
    before: opener("<example> & text", 1),
    after: opener("時間を節約できます。", 1, "ja"),
    wpm: 150,
    change: "Keep <example> as a reminder."
  });

  assert.match(card, /<example> & text/);
  assert.match(card, /時間を節約できます。/);
  assert.match(card, /Keep <example> as a reminder\./);
});

test("card rejects missing, multiline and oversized changes", () => {
  const input = {
    before: opener("A", 1),
    after: opener("B", 1),
    wpm: 120
  };

  assert.throws(() => coachingCard(input), TypeError);

  for (const change of ["", "   ", "x".repeat(501)]) {
    assert.throws(() => coachingCard({ ...input, change }), RangeError);
  }

  for (const change of [true, 10, "A\nB", "A\u2028B"]) {
    assert.throws(() => coachingCard({ ...input, change }), TypeError);
  }
});

test("warm-up starts ready with the first configured step", () => {
  const state = createWarmup(routine());

  assert.equal(state.status, "ready");
  assert.equal(state.index, 0);
  assert.equal(state.currentStep.label, "Relax shoulders");
  assert.equal(state.elapsedMs, 0);
  assert.equal(state.remainingMs, 6000);
  assert.equal(state.totalMs, 6000);
  assert.equal(state.stepElapsedMs, 0);
  assert.equal(state.stepRemainingMs, 1000);
  assert.equal(state.lastMs, null);
});

test("empty routine remains empty for every supported action", () => {
  let state = createWarmup([]);

  for (const [i, action] of [
    "start", "tick", "pause", "resume", "reset"
  ].entries()) {
    state = advanceWarmup(state, action, i * 100);

    assert.equal(state.status, "empty");
    assert.equal(state.index, null);
    assert.equal(state.currentStep, null);
    assert.equal(state.elapsedMs, 0);
    assert.equal(state.remainingMs, 0);
    assert.equal(state.stepRemainingMs, 0);
  }
});

test("start uses the supplied clock as its origin", () => {
  let state = createWarmup(routine());

  state = advanceWarmup(state, "start", 50000);

  assert.equal(state.status, "running");
  assert.equal(state.elapsedMs, 0);
  assert.equal(state.lastMs, 50000);

  state = advanceWarmup(state, "tick", 50250);

  assert.equal(state.elapsedMs, 250);
  assert.equal(state.stepElapsedMs, 250);
  assert.equal(state.stepRemainingMs, 750);
});

test("exact boundaries immediately select the next step", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 0);

  state = advanceWarmup(state, "tick", 1000);

  assert.equal(state.index, 1);
  assert.equal(state.currentStep.label, "Read slowly");
  assert.equal(state.stepElapsedMs, 0);
  assert.equal(state.stepRemainingMs, 2000);

  state = advanceWarmup(state, "tick", 3000);

  assert.equal(state.index, 2);
  assert.equal(state.stepRemainingMs, 3000);
});

test("a delayed tick crosses multiple steps and preserves overshoot", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 100);

  state = advanceWarmup(state, "tick", 3850);

  assert.equal(state.status, "running");
  assert.equal(state.index, 2);
  assert.equal(state.elapsedMs, 3750);
  assert.equal(state.stepElapsedMs, 750);
  assert.equal(state.stepRemainingMs, 2250);
  assert.equal(state.remainingMs, 2250);
});

test("a large clock jump completes without negative remaining time", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 100);

  state = advanceWarmup(state, "tick", 900000);

  assert.equal(state.status, "complete");
  assert.equal(state.elapsedMs, 6000);
  assert.equal(state.remainingMs, 0);
  assert.equal(state.stepRemainingMs, 0);
  assert.equal(state.index, null);
  assert.equal(state.currentStep, null);

  state = advanceWarmup(state, "tick", Number.MAX_SAFE_INTEGER);

  assert.equal(state.status, "complete");
  assert.equal(state.elapsedMs, 6000);
});

test("pause accounts for time since the previous tick", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 1000);

  state = advanceWarmup(state, "tick", 1200);
  state = advanceWarmup(state, "pause", 1750);

  assert.equal(state.status, "paused");
  assert.equal(state.elapsedMs, 750);
  assert.equal(state.stepRemainingMs, 250);
});

test("pause and resume exclude all paused time", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 0);

  state = advanceWarmup(state, "pause", 400);
  state = advanceWarmup(state, "tick", 100000);

  assert.equal(state.status, "paused");
  assert.equal(state.elapsedMs, 400);

  state = advanceWarmup(state, "resume", 200000);

  assert.equal(state.status, "running");
  assert.equal(state.elapsedMs, 400);

  state = advanceWarmup(state, "tick", 200600);

  assert.equal(state.elapsedMs, 1000);
  assert.equal(state.index, 1);
  assert.equal(state.stepRemainingMs, 2000);
});

test("pause after a completion boundary produces a completed routine", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 0);

  state = advanceWarmup(state, "pause", 8000);

  assert.equal(state.status, "complete");
  assert.equal(state.elapsedMs, 6000);
});

test("reset clears progress and allows a fresh start", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 0);

  state = advanceWarmup(state, "tick", 3500);
  state = advanceWarmup(state, "reset", 4000);

  assert.equal(state.status, "ready");
  assert.equal(state.index, 0);
  assert.equal(state.elapsedMs, 0);
  assert.equal(state.remainingMs, 6000);

  state = advanceWarmup(state, "start", 9000);
  state = advanceWarmup(state, "tick", 9250);

  assert.equal(state.elapsedMs, 250);
});

test("completed routines require reset before another start", () => {
  let state = advanceWarmup(createWarmup(routine()), "start", 0);

  state = advanceWarmup(state, "tick", 6000);
  state = advanceWarmup(state, "start", 7000);
  state = advanceWarmup(state, "resume", 8000);

  assert.equal(state.status, "complete");

  state = advanceWarmup(state, "reset", 9000);
  state = advanceWarmup(state, "start", 9000);

  assert.equal(state.status, "running");
  assert.equal(state.elapsedMs, 0);
});

test("repeated actions do not accidentally restart the timer", () => {
  let state = createWarmup(routine());

  state = advanceWarmup(state, "resume", 0);
  assert.equal(state.status, "ready");

  state = advanceWarmup(state, "start", 100);
  state = advanceWarmup(state, "start", 300);
  assert.equal(state.elapsedMs, 200);

  state = advanceWarmup(state, "pause", 400);
  state = advanceWarmup(state, "pause", 700);
  assert.equal(state.elapsedMs, 300);

  state = advanceWarmup(state, "resume", 900);
  state = advanceWarmup(state, "resume", 1000);
  assert.equal(state.elapsedMs, 400);

  state = advanceWarmup(state, "tick", 1000);
  assert.equal(state.elapsedMs, 400);
});

test("routine rejects malformed and out-of-bounds steps", () => {
  assert.throws(() => createWarmup(null), TypeError);
  assert.throws(() => createWarmup([null]), TypeError);
  assert.throws(() => createWarmup(new Array(2)), TypeError);

  assert.throws(
    () => createWarmup([{ label: "", durationMs: 100 }]),
    RangeError
  );

  assert.throws(
    () => createWarmup([{ label: "A\nB", durationMs: 100 }]),
    TypeError
  );

  for (const durationMs of [0, -1, 3600001]) {
    assert.throws(
      () => createWarmup([{ label: "A", durationMs }]),
      RangeError
    );
  }

  for (const durationMs of [NaN, Infinity, 1.5, true, "100"]) {
    assert.throws(
      () => createWarmup([{ label: "A", durationMs }]),
      TypeError
    );
  }

  assert.throws(
    () => createWarmup(Array(101).fill({ label: "A", durationMs: 1 })),
    RangeError
  );

  assert.throws(
    () => createWarmup(Array(25).fill({
      label: "A",
      durationMs: 3600000
    })),
    RangeError
  );
});

test("clock rejects invalid values and backwards movement", () => {
  const state = advanceWarmup(createWarmup(routine()), "start", 100);

  for (const now of [NaN, Infinity, true, "100", 100.5]) {
    assert.throws(() => advanceWarmup(state, "tick", now), TypeError);
  }

  assert.throws(() => advanceWarmup(state, "tick", -1), RangeError);
  assert.throws(() => advanceWarmup(state, "tick", 99), RangeError);
  assert.throws(() => advanceWarmup(state, "reset", 99), RangeError);
  assert.throws(() => advanceWarmup(state, "skip", 200), TypeError);
});

test("rejects inconsistent caller-supplied timer state", () => {
  const state = createWarmup(routine());

  assert.throws(
    () => advanceWarmup({ ...state, status: "unknown" }, "tick", 0),
    TypeError
  );

  assert.throws(
    () => advanceWarmup({ ...state, elapsedMs: 1 }, "tick", 0),
    RangeError
  );

  assert.throws(
    () => advanceWarmup({ ...state, status: "running" }, "tick", 0),
    RangeError
  );

  assert.throws(
    () => advanceWarmup({ ...state, elapsedMs: 7000 }, "tick", 0),
    RangeError
  );
});

test("timer snapshots are independent of subsequent caller mutations", () => {
  const steps = routine();
  const initial = createWarmup(steps);

  steps[0].label = "Changed";
  steps[0].durationMs = 50000;
  steps.push({ label: "Extra", durationMs: 100 });

  assert.equal(initial.steps[0].label, "Relax shoulders");
  assert.equal(initial.steps[0].durationMs, 1000);
  assert.equal(initial.steps.length, 3);
  assert.equal(initial.totalMs, 6000);

  assert.ok(Object.isFrozen(initial));
  assert.ok(Object.isFrozen(initial.steps));
  assert.ok(Object.isFrozen(initial.steps[0]));
});

test("advancing one snapshot never changes an earlier snapshot", () => {
  const initial = createWarmup(routine());
  const running = advanceWarmup(initial, "start", 0);
  const later = advanceWarmup(running, "tick", 2500);

  assert.equal(initial.status, "ready");
  assert.equal(initial.elapsedMs, 0);
  assert.equal(running.status, "running");
  assert.equal(running.elapsedMs, 0);
  assert.equal(later.elapsedMs, 2500);

  assert.notEqual(initial, running);
  assert.notEqual(running, later);
});

test("all public functions accept frozen caller inputs", () => {
  const before = Object.freeze(opener("Hello.\nBenefit.", 2));
  const after = Object.freeze(opener("Benefit.", 1));

  const input = Object.freeze({
    before,
    after,
    wpm: 120,
    change: "Start with the benefit."
  });

  const steps = Object.freeze(routine().map(step => Object.freeze(step)));

  assert.equal(estimateBenefit(before, 120).estimatedSeconds, 0.5);
  assert.match(coachingCard(input), /0\.5 s earlier/);

  const state = createWarmup(steps);
  const running = advanceWarmup(state, "start", 0);

  assert.equal(state.status, "ready");
  assert.equal(running.status, "running");
});
