export const LIMITS = Object.freeze({
  rows: 12, claim: 160, evidence: 320, limitation: 160
});

function field(row, key) {
  const raw = Object.hasOwn(row, key) ? row[key] : undefined;
  if (raw === undefined && key !== "claim") return "";
  if (typeof raw !== "string") throw new TypeError(key + " must be a string");
  const check = s => {
    if (s.length > LIMITS[key]) throw new RangeError(key + " is too long");
    return s;
  };

  const text = check(raw).normalize("NFC")
    .replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, " ").trim();

  return /[^\s\p{Default_Ignorable_Code_Point}]/u.test(text)
    ? check(text)
    : "";
}

function questionsFor({ id, claim, evidence, limitation }) {
  function ask(kind, text, practice) {
    return Object.freeze({
      id: id + "." + kind,
      claimId: id,
      kind,
      text,
      practice,
      status: "open"
    });
  }

  return [
    evidence
      ? ask(
          "support",
          `Which part of “${evidence}” supports this claim?`,
          "Name one observation and explain the inference you drew from it."
        )
      : ask(
          "gap",
          `What would you need to observe before asserting “${claim}”?`,
          "Phrase the claim as a hypothesis and name a test that could disprove it."
        ),

    limitation
      ? ask(
          "scope",
          `Given “${limitation}”, how would you narrow this claim?`,
          "Give one example inside that boundary and one outside it."
        )
      : ask(
          "exception",
          `When might “${claim}” fail?`,
          "Name a plausible exception and restate the claim to exclude it."
        )
  ];
}

class Drill {
  constructor(claims, questions) {
    this.claims = Object.freeze(claims);
    this.questions = Object.freeze(questions);
    Object.freeze(this);
  }
}

function checkDrill(drill) {
  if (!(drill instanceof Drill)) {
    throw new TypeError("Expected a drill from createDrill");
  }
}

export function createDrill(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError("Expected an array of rows");
  }

  const count = rows.length;
  if (count > LIMITS.rows) throw new RangeError("Too many rows");

  const unique = new Map();

  for (let i = 0; i < count; i++) {
    const row = rows[i];

    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new TypeError(`Invalid row ${i + 1}`);
    }

    const claim = field(row, "claim");
    const evidence = field(row, "evidence");
    const limitation = field(row, "limitation");

    if (!claim) {
      if (evidence || limitation) {
        throw new RangeError(`Missing claim in row ${i + 1}`);
      }
      continue;
    }
    const key = JSON.stringify([claim, evidence, limitation]);

    if (!unique.has(key)) {
      unique.set(key, {
        id: `C${i + 1}`,
        sourceRows: [],
        claim,
        evidence,
        limitation,
        evidenceState: evidence ? "speaker-supplied" : "unverified"
      });
    }

    unique.get(key).sourceRows.push(i + 1);
  }

  const claims = [...unique.values()];

  for (const c of claims) {
    Object.freeze(c.sourceRows);
    Object.freeze(c);
  }

  return new Drill(claims, claims.flatMap(questionsFor));
}

export function markAnswer(drill, id, status) {
  checkDrill(drill);

  if (typeof id !== "string" || typeof status !== "string") {
    throw new TypeError("Expected a question ID and status as strings");
  }

  if (status !== "open" && status !== "rehearsed") {
    throw new RangeError("Invalid status");
  }

  const index = drill.questions.findIndex(q => q.id === id);

  if (index < 0) throw new RangeError("Unknown question ID");
  if (drill.questions[index].status === status) return drill;

  const questions = drill.questions.slice();
  questions[index] = Object.freeze({ ...questions[index], status });

  return new Drill(drill.claims, questions);
}

export function prepareFollowUp(drill) {
  checkDrill(drill);

  const lines = ["Pitch Coach follow-up"];

  if (!drill.claims.length) {
    return lines[0] + "\nAdd a claim to begin.";
  }

  const open = drill.questions.filter(q => q.status === "open");
  const next = open.find(q => q.kind === "gap") ?? open[0];

  lines.push(
    next
      ? `Practice next: ${next.id}`
      : "All answers marked rehearsed."
  );

  for (const c of drill.claims) {
    lines.push(
      "",
      `${c.id} (input #${c.sourceRows.join(", #")}): ${c.claim}`,
      c.evidence
        ? `Evidence (speaker-supplied, unchecked): ${c.evidence}`
        : "Evidence: unverified (none supplied)",
      `Limitation: ${c.limitation || "none supplied"}`
    );

    for (const q of drill.questions) {
      if (q.claimId !== c.id) continue;

      lines.push(`[${q.status}] ${q.id}  ${q.text}`);

      if (q.status === "open") {
        lines.push(`  Practice: ${q.practice}`);
      }
    }
  }

  return lines.join("\n");
}
