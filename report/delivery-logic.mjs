const MAX_OPENER_LENGTH = 12000;
const MAX_LINES = 200;
const MAX_CHANGE_LENGTH = 500;
const MAX_STEPS = 100;
const MAX_STEP_MS = 3600000;
const MAX_ROUTINE_MS = 86400000;

const ACTIONS = new Set(["start", "pause", "resume", "reset", "tick"]);
const STATUSES = new Set(["empty", "ready", "running", "paused", "complete"]);

function record(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${path} must be an object`);
  }
  return value;
}

function integer(value, path, min, max) {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${path} must be a safe integer`);
  }

  if (value < min || value > max) {
    throw new RangeError(`${path} must be between ${min} and ${max}`);
  }

  return value === 0 ? 0 : value;
}

function singleLine(value, path, limit) {
  if (typeof value !== "string") {
    throw new TypeError(`${path} must be a string`);
  }

  if (value.length > limit || !value.trim()) {
    throw new RangeError(`${path} must contain 1 to ${limit} characters`);
  }

  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    throw new TypeError(`${path} must be single-line plain text`);
  }

  return value.trim();
}

function readOpener(opener) {
  record(opener, "opener");

  const { text, benefitLine, locale = "en" } = opener;

  if (typeof text !== "string") {
    throw new TypeError("opener.text must be a string");
  }

  if (!text.trim() || text.length > MAX_OPENER_LENGTH) {
    throw new RangeError(
      `opener.text must contain 1 to ${MAX_OPENER_LENGTH} characters`
    );
  }

  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) {
    throw new TypeError("opener.text contains unsupported control characters");
  }

  const lines = text.split(/\r\n|[\r\n\u2028\u2029]/u);

  if (lines.length > MAX_LINES) {
    throw new RangeError(`opener.text exceeds ${MAX_LINES} lines`);
  }

  const language = singleLine(locale, "opener.locale", 64);
  const [canonicalLocale] = Intl.getCanonicalLocales(language);

  if (benefitLine === undefined || benefitLine === null) {
    return {
      lines,
      benefitLine: null,
      locale: canonicalLocale
    };
  }

  const line = integer(
    benefitLine,
    "opener.benefitLine",
    1,
    lines.length
  );

  if (!lines[line - 1].trim()) {
    throw new RangeError("The marked benefit line must contain text");
  }

  return {
    lines,
    benefitLine: line,
    locale: canonicalLocale
  };
}

function countSpokenUnits(text, locale) {
  const segmenter = new Intl.Segmenter(locale, {
    granularity: "word"
  });

  let count = 0;

  for (const segment of segmenter.segment(text)) {
    if (segment.isWordLike) count++;
  }

  return count;
}

export function estimateBenefit(opener, wpm) {
  const pace = integer(wpm, "wpm", 30, 600);
  const { lines, benefitLine, locale } = readOpener(opener);

  if (benefitLine === null) {
    return {
      marked: false,
      benefitLine: null,
      benefitText: null,
      wordsBefore: null,
      estimatedSeconds: null,
      wpm: pace,
      locale
    };
  }

  const precedingText = lines.slice(0, benefitLine - 1).join("\n");
  const wordsBefore = countSpokenUnits(precedingText, locale);

  return {
    marked: true,
    benefitLine,
    benefitText: lines[benefitLine - 1].trim(),
    wordsBefore,
    estimatedSeconds: wordsBefore * 60 / pace,
    wpm: pace,
    locale
  };
}

function describeEstimate(label, estimate) {
  if (!estimate.marked) {
    return [
      label,
      "Audience benefit: no line marked",
      "Estimated arrival: unavailable"
    ];
  }

  return [
    label,
    `Marked benefit (line ${estimate.benefitLine}): ${estimate.benefitText}`,
    `Estimated arrival: ${estimate.estimatedSeconds.toFixed(1)} s`,
    `Word-like units before benefit: ${estimate.wordsBefore}`
  ];
}

export function coachingCard(input) {
  record(input, "input");

  const change = singleLine(
    input.change,
    "input.change",
    MAX_CHANGE_LENGTH
  );

  const before = estimateBenefit(input.before, input.wpm);
  const after = estimateBenefit(input.after, input.wpm);

  const lines = [
    "AUDIENCE BENEFIT DRILL",
    `Chosen pace: ${before.wpm} words per minute`,
    "Estimates refer to the start of the speaker-marked line.",
    "",
    ...describeEstimate("BEFORE", before),
    "",
    ...describeEstimate("AFTER", after),
    "",
    "OBSERVATION"
  ];

  if (!before.marked || !after.marked) {
    lines.push(
      "Timing comparison unavailable because a benefit line is unmarked."
    );
  } else {
    const difference = after.estimatedSeconds - before.estimatedSeconds;
    const magnitude = Math.abs(difference).toFixed(1);

    if (difference === 0) {
      lines.push("Both marked lines have the same estimated arrival time.");
    } else if (magnitude === "0.0") {
      lines.push("The estimated arrival times differ by less than 0.1 s.");
    } else {
      const direction = difference < 0 ? "earlier" : "later";
      lines.push(
        `The after version reaches its marked line an estimated ${magnitude} s ${direction}.`
      );
    }
  }

  lines.push(
    "",
    "ONE PRACTICE TASK",
    "Read the after opener aloud once, applying your chosen change:",
    change,
    "",
    "Source: speaker-marked lines and a speaker-written change.",
    "Timing is estimated from text. Pauses and actual delivery are unmeasured."
  );

  return lines.join("\n");
}

function readSteps(steps) {
  if (!Array.isArray(steps)) {
    throw new TypeError("steps must be an array");
  }

  if (steps.length > MAX_STEPS) {
    throw new RangeError(`A routine may contain at most ${MAX_STEPS} steps`);
  }

  const result = [];
  let total = 0;

  for (let i = 0; i < steps.length; i++) {
    const path = `steps[${i}]`;

    if (!Object.hasOwn(steps, i)) {
      throw new TypeError(`${path} must be explicit`);
    }

    const step = record(steps[i], path);
    const label = singleLine(step.label, `${path}.label`, 120);

    const durationMs = integer(
      step.durationMs,
      `${path}.durationMs`,
      1,
      MAX_STEP_MS
    );

    total += durationMs;

    if (total > MAX_ROUTINE_MS) {
      throw new RangeError("Routine exceeds 24 hours");
    }

    result.push(Object.freeze({ label, durationMs }));
  }

  return Object.freeze(result);
}

function totalDuration(steps) {
  return steps.reduce((sum, step) => sum + step.durationMs, 0);
}

function snapshot(steps, status, elapsedMs, lastMs) {
  const totalMs = totalDuration(steps);
  let index = null;
  let stepElapsedMs = 0;
  let stepRemainingMs = 0;
  let offset = elapsedMs;

  for (let i = 0; i < steps.length; i++) {
    const duration = steps[i].durationMs;

    if (offset < duration) {
      index = i;
      stepElapsedMs = offset;
      stepRemainingMs = duration - offset;
      break;
    }

    offset -= duration;
  }

  return Object.freeze({
    steps,
    status,
    index,
    currentStep: index === null ? null : steps[index],
    elapsedMs,
    remainingMs: totalMs - elapsedMs,
    totalMs,
    stepElapsedMs,
    stepRemainingMs,
    lastMs
  });
}

function readState(state) {
  record(state, "state");

  if (!STATUSES.has(state.status)) {
    throw new TypeError("Invalid warm-up status");
  }

  const steps = readSteps(state.steps);
  const totalMs = totalDuration(steps);
  const elapsedMs = integer(state.elapsedMs, "state.elapsedMs", 0, totalMs);

  const lastMs = state.lastMs === null
    ? null
    : integer(state.lastMs, "state.lastMs", 0, Number.MAX_SAFE_INTEGER);

  if ((steps.length === 0) !== (state.status === "empty")) {
    throw new RangeError("Routine and status are inconsistent");
  }

  if (state.status === "ready" && elapsedMs !== 0) {
    throw new RangeError("A ready routine must have zero elapsed time");
  }

  if (state.status === "complete" && elapsedMs !== totalMs) {
    throw new RangeError("A completed routine must reach its total duration");
  }

  if (
    (state.status === "running" || state.status === "paused") &&
    elapsedMs >= totalMs
  ) {
    throw new RangeError("An active routine must have remaining time");
  }

  if (
    lastMs === null &&
    state.status !== "ready" &&
    state.status !== "empty"
  ) {
    throw new RangeError("An active or completed routine requires a clock value");
  }

  return {
    steps,
    status: state.status,
    elapsedMs,
    lastMs,
    totalMs
  };
}

export function createWarmup(steps) {
  const routine = readSteps(steps);

  return snapshot(
    routine,
    routine.length ? "ready" : "empty",
    0,
    null
  );
}

export function advanceWarmup(state, action, nowMs) {
  if (!ACTIONS.has(action)) {
    throw new TypeError("Unknown warm-up action");
  }

  const now = integer(nowMs, "nowMs", 0, Number.MAX_SAFE_INTEGER);
  const current = readState(state);
  const { steps, lastMs, totalMs } = current;

  if (lastMs !== null && now < lastMs) {
    throw new RangeError("The monotonic clock cannot move backwards");
  }

  if (!steps.length) {
    return snapshot(steps, "empty", 0, now);
  }

  if (action === "reset") {
    return snapshot(steps, "ready", 0, now);
  }

  let { status, elapsedMs } = current;

  if (status === "running") {
    const delta = now - lastMs;
    elapsedMs += Math.min(delta, totalMs - elapsedMs);

    if (elapsedMs === totalMs) {
      status = "complete";
    }
  }

  switch (action) {
    case "start":
      if (status === "ready") status = "running";
      break;

    case "pause":
      if (status === "running") status = "paused";
      break;

    case "resume":
      if (status === "paused") status = "running";
      break;

    case "tick":
      break;
  }

  return snapshot(steps, status, elapsedMs, now);
}
