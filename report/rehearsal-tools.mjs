const MAX_SECONDS = 86400;
const MAX_SECTIONS = 200;
const MAX_WEIGHT = 1000000;
const TREND_WINDOW = 5;

function record(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${path} must be an object`);
  }
  return value;
}

function array(value, path, limit) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${path} must be an array`);
  }
  if (value.length > limit) {
    throw new RangeError(`${path} exceeds ${limit} entries`);
  }
  for (let i = 0; i < value.length; i++) {
    if (!Object.hasOwn(value, i)) {
      throw new TypeError(`${path}[${i}] must be explicit`);
    }
  }
  return value;
}

function number(value, path, max = MAX_SECONDS, integer = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${path} must be a finite number`);
  }
  if (integer && !Number.isSafeInteger(value)) {
    throw new TypeError(`${path} must be a safe integer`);
  }
  if (value < 0 || value > max) {
    throw new RangeError(`${path} must be between 0 and ${max}`);
  }
  return value === 0 ? 0 : value;
}

function text(value, path, limit = 2000) {
  if (typeof value !== "string") {
    throw new TypeError(`${path} must be a string`);
  }
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    throw new TypeError(`${path} must be single-line plain text`);
  }
  const result = value.trim();
  if (!result.length || result.length > limit) {
    throw new RangeError(`${path} must contain 1 to ${limit} characters`);
  }
  return result;
}

function optionalText(value, path) {
  return value == null || value === "" ? null : text(value, path);
}

function exactWeights(weights) {
  const parts = weights.map(value => {
    const [coefficient, exponent = "0"] = String(value).split("e");
    const [whole, fraction = ""] = coefficient.split(".");
    return {
      digits: BigInt(whole + fraction),
      scale: fraction.length - Number(exponent)
    };
  });
  const scale = parts.reduce((max, part) => Math.max(max, part.scale), 0);
  return parts.map(part =>
    part.digits * 10n ** BigInt(scale - part.scale)
  );
}

export function allocateAgenda(total, sections) {
  total = number(total, "total", MAX_SECONDS, true);
  const entries = array(sections, "sections", MAX_SECTIONS).map((item, i) => {
    const path = `sections[${i}]`;
    record(item, path);
    return {
      name: text(item.name, `${path}.name`, 200),
      weight: number(item.weight, `${path}.weight`, MAX_WEIGHT)
    };
  });

  const weights = exactWeights(entries.map(item => item.weight));
  const sum = weights.reduce((a, b) => a + b, 0n);

  if (sum === 0n && total > 0) {
    throw new RangeError("A positive total requires a positive section weight");
  }

  const quotas = weights.map((weight, index) => {
    const numerator = BigInt(total) * weight;
    return {
      index,
      seconds: sum ? Number(numerator / sum) : 0,
      remainder: sum ? numerator % sum : 0n
    };
  });

  const remaining = total - quotas.reduce((s, q) => s + q.seconds, 0);
  const ranked = quotas
    .filter(q => weights[q.index] > 0n)
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder ? -1 : 1
    );

  for (let i = 0; i < remaining; i++) ranked[i].seconds++;

  let cursor = 0;
  return entries.map((entry, i) => {
    const seconds = quotas[i].seconds;
    const start = cursor;
    cursor += seconds;
    return { ...entry, seconds, start, end: cursor };
  });
}

function readMarks(marks, path) {
  let previous = 0;
  return array(marks, path, MAX_SECTIONS).map((mark, i) => {
    if (mark === null) return null;
    const value = number(mark, `${path}[${i}]`);
    if (value < previous) {
      throw new RangeError(`${path}[${i}] precedes an earlier mark`);
    }
    previous = value;
    return value;
  });
}

function duration(marks, i) {
  const end = marks[i] ?? null;
  const start = i === 0 ? 0 : marks[i - 1] ?? null;
  return start === null || end === null ? null : end - start;
}

export function compareSplits(before, after) {
  const first = readMarks(before, "before");
  const second = readMarks(after, "after");
  const length = Math.max(first.length, second.length);

  const parts = Array.from({ length }, (_, i) => {
    const beforeSeconds = duration(first, i);
    const afterSeconds = duration(second, i);
    const comparable = beforeSeconds !== null && afterSeconds !== null;
    return {
      part: i + 1,
      beforeMark: first[i] ?? null,
      afterMark: second[i] ?? null,
      beforeSeconds,
      afterSeconds,
      deltaSeconds: comparable ? afterSeconds - beforeSeconds : null,
      comparable
    };
  });

  return {
    parts,
    comparableParts: parts.filter(p => p.comparable).length,
    missingParts: parts.filter(p => !p.comparable).map(p => p.part),
    sameLength: first.length === second.length,
    assumption: "Marks correspond by outline position, starting at zero.",
    ambiguity: "A missing boundary makes adjacent part durations unknown. Omitted marks without null placeholders cannot be distinguished from a changed outline."
  };
}

function timestamp(seconds) {
  const pad = n => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${hours ? pad(hours) + ":" : ""}${pad(minutes)}:${pad(seconds % 60)}`;
}

export function formatCues(cues) {
  let previous = 0;
  return array(cues, "cues", 1000).map((cue, i) => {
    const path = `cues[${i}]`;
    record(cue, path);
    const at = number(cue.at, `${path}.at`, MAX_SECONDS, true);
    const message = text(cue.text, `${path}.text`);
    if (at < previous) {
      throw new RangeError(`${path}.at precedes the previous cue`);
    }
    previous = at;
    return `[${timestamp(at)}] ${message}`;
  }).join("\n");
}

export function nextPractice(input) {
  record(input, "input");
  const improvement = optionalText(input.improvement, "input.improvement");
  const missedTarget = optionalText(input.missedTarget, "input.missedTarget");
  const outline = input.outline === undefined ? [] : input.outline;

  const entries = array(outline, "input.outline", MAX_SECTIONS).map((item, i) => {
    const path = `input.outline[${i}]`;
    record(item, path);
    const name = text(item.name, `${path}.name`, 200);
    if (typeof item.checked !== "boolean") {
      throw new TypeError(`${path}.checked must be a boolean`);
    }
    return { name, checked: item.checked };
  });

  const incomplete = entries.filter(item => !item.checked);
  const checked = entries.length - incomplete.length;
  const lines = [
    "Next rehearsal",
    "Source: speaker self-report and manual checklist.",
    "No automated assessment.",
    "",
    "Speaker notes",
    `Improvement noted: ${improvement ?? "Not recorded"}`,
    `Missed target: ${missedTarget ?? "Not recorded"}`,
    "",
    "Manual outline",
    `Checked: ${checked}/${entries.length}`
  ];

  if (!entries.length) {
    lines.push("No outline recorded.");
  } else if (!incomplete.length) {
    lines.push("All listed items were manually checked.");
  } else {
    lines.push("Unchecked items:");
    for (const item of incomplete) lines.push(`- ${item.name}`);
  }

  const steps = [];

  if (improvement !== null) {
    steps.push(`Work on your note: ${improvement}`);
  }
  if (missedTarget !== null) {
    steps.push(`Rehearse the target you marked as missed: ${missedTarget}`);
  }
  for (const item of incomplete) {
    steps.push(`Practice and manually check: ${item.name}`);
  }
  if (!steps.length) {
    steps.push("Choose one rehearsal target and record it.");
  }

  steps.push("Time one take and update your own notes and checklist.");
  lines.push("", "Practice steps");
  steps.forEach((step, i) => lines.push(`${i + 1}. ${step}`));
  return lines.join("\n");
}

export function timingTrend(takes) {
  const valid = [];
  const excluded = [];

  array(takes, "takes", 1000).forEach((take, index) => {
    const path = `takes[${index}]`;
    record(take, path);
    const elapsed = take.elapsed === null
      ? null
      : number(take.elapsed, `${path}.elapsed`);
    const target = take.target === null
      ? null
      : number(take.target, `${path}.target`);

    if (elapsed === null || target === null || target === 0) {
      excluded.push({
        index,
        reason: elapsed === null
          ? "missing-elapsed"
          : target === null ? "missing-target" : "zero-target"
      });
      return;
    }

    const ratio = elapsed / target;
    if (!Number.isFinite(ratio)) {
      throw new RangeError(`${path} produces a non-finite timing ratio`);
    }

    valid.push({
      index,
      elapsed,
      target,
      ratio,
      absoluteDeviation: Math.abs(ratio - 1)
    });
  });

  const samples = valid.slice(-TREND_WINDOW);
  const count = samples.length;
  const first = samples[0];
  const last = samples[count - 1];
  const ratioChange = count < 2 ? null : last.ratio - first.ratio;
  const deviationChange = count < 2
    ? null
    : last.absoluteDeviation - first.absoluteDeviation;

  let direction = "insufficient-data";
  let targetDistance = "insufficient-data";

  if (count >= 2) {
    direction = ratioChange > 0
      ? "higher-ratio"
      : ratioChange < 0 ? "lower-ratio" : "unchanged-ratio";

    const tolerance = 8 * Number.EPSILON * Math.max(
      1,
      first.absoluteDeviation,
      last.absoluteDeviation
    );

    targetDistance = Math.abs(deviationChange) <= tolerance
      ? "unchanged-distance"
      : deviationChange < 0 ? "closer-to-target" : "farther-from-target";
  }

  const meanRatio = count === 0
    ? null
    : samples.reduce(
        (mean, sample, i) => mean + (sample.ratio - mean) / (i + 1),
        0
      );

  return {
    windowSize: TREND_WINDOW,
    count,
    samples,
    excluded,
    olderComparableCount: valid.length - count,
    meanRatio,
    ratioChange,
    deviationChange,
    direction,
    targetDistance,
    basis: "Elapsed seconds divided by target seconds, oldest to newest.",
    scope: "Timing only. No assessment of presentation quality."
  };
}
