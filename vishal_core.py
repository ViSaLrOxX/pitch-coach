"""Feedback analyzer for Pitch Coach: transcript -> feedback.

Implemented on 12 December 2026 with AI assistance (Instinct) at Vishal
Sharma's direction, during the SourceHacks build window. Vishal set the
scope of this project and reserved this function for himself; he then asked
for it to be implemented on his behalf. It is not his own unaided work, and
the submission materials say so.

The analyzer is deliberately simple and honest: it counts words and filler
usage and estimates pitch structure with keyword matching. Section
boundaries are estimates, not facts, and the feedback notes say so.

Run:
    python tests/test_feedback_contract.py
    python analyze.py fixtures/sample_transcript.json -o report/feedback.json
"""
from __future__ import annotations

import re

WORD_RE = re.compile(r"[A-Za-z0-9']+")

# Filler patterns. Multi-word fillers come first so they are reported as
# phrases. Common words ("like", "so", "actually") have ordinary uses too;
# the notes treat their counts as an upper bound.
FILLER_PATTERNS = [
    ("you know", re.compile(r"\byou\s+know\b", re.IGNORECASE)),
    ("um", re.compile(r"\bum\b", re.IGNORECASE)),
    ("uh", re.compile(r"\buh\b", re.IGNORECASE)),
    ("like", re.compile(r"\blike\b", re.IGNORECASE)),
    ("basically", re.compile(r"\bbasically\b", re.IGNORECASE)),
    ("actually", re.compile(r"\bactually\b", re.IGNORECASE)),
    ("so", re.compile(r"\bso\b", re.IGNORECASE)),
]

# Keyword cues per section, in priority order: a segment matching several
# sections is assigned to the earliest one listed here.
SECTION_CUES = [
    ("close", ("wrap up", "in summary", "to sum up", "summing up",
               "thank you", "thanks again", "thanks for", "take questions",
               "any questions")),
    ("ask", ("what do we need", "what we need", "we need",
             "we are looking for", "we're looking for", "looking for",
             "join us", "talk to us", "help us", "pilot with", "our ask",
             "support us", "feedback from", "get in touch")),
    ("evidence", ("we tested", "we ran", "our test", "test results",
                  "survey", "users said", "percent", "%", "we measured",
                  "we interviewed", "interviews with", "data shows",
                  "our results", "in our pilot", "we piloted")),
    ("solution", ("how does it work", "how it works", "we built",
                  "we build", "our app", "the app is", "our product",
                  "our solution", "we scrape", "the tech", "we made",
                  "our prototype", "it works by", "our tool", "the tool")),
    ("problem", ("the problem", "problem is", "struggle", "pain point",
                 "painful", "miss a", "missed", "forget", "nobody",
                 "complaint", "frustrat", "hard to", "difficult to",
                 "every week", "annoying")),
]

# Comfortable length range (seconds) per section for a ~3 minute pitch.
# Ranges scale with the recording's duration.
EXPECTED_SECONDS = {
    "hook": (5.0, 25.0),
    "problem": (10.0, 45.0),
    "solution": (15.0, 40.0),
    "evidence": (15.0, 45.0),
    "ask": (5.0, 30.0),
    "close": (5.0, 30.0),
}
SECTION_ORDER = ["hook", "problem", "solution", "evidence", "ask", "close"]

COMFORT_PACE = (120.0, 160.0)  # words per minute


def _words(text):
    return WORD_RE.findall(text)


def _clamp_time(value, duration):
    return min(max(round(value, 1), 0.0), duration)


def _find_fillers(segments, duration):
    """Count filler uses, estimating each timestamp within its segment."""
    found = []
    for label, pattern in FILLER_PATTERNS:
        stamps = []
        for segment in segments:
            text = segment.get("text") or ""
            if not text:
                continue
            span = max(segment["end"] - segment["start"], 0.0)
            for match in pattern.finditer(text):
                fraction = match.start() / len(text)
                stamps.append(_clamp_time(segment["start"] + fraction * span, duration))
        if stamps:
            found.append({"word": label, "count": len(stamps), "timestamps": stamps})
    return found


def _classify(text):
    """Best-guess section for one segment, by keyword cue hits."""
    low = text.lower()
    best, best_hits = None, 0
    for name, cues in SECTION_CUES:
        hits = sum(1 for cue in cues if cue in low)
        if hits > best_hits:
            best, best_hits = name, hits
    return best


def _status(name, start, end, scale):
    lo, hi = EXPECTED_SECONDS[name]
    length = end - start
    if length < lo * scale:
        return "too_short"
    if length > hi * scale:
        return "too_long"
    return "ok"


def _find_sections(segments, duration):
    missing = [{"name": name, "start": 0.0, "end": 0.0, "status": "missing"}
               for name in SECTION_ORDER]
    if duration <= 0 or not segments:
        return missing
    ranges = {}
    word_count = 0
    for segment in segments:
        text = segment.get("text") or ""
        word_count += len(_words(text))
        name = _classify(text)
        if name is None:
            continue
        if name in ranges:
            ranges[name][1] = max(ranges[name][1], segment["end"])
        else:
            ranges[name] = [segment["start"], segment["end"]]
    if word_count == 0:
        return missing
    # The hook is whatever comes before the first recognizable section.
    later_starts = [r[0] for r in ranges.values()]
    hook_end = min(later_starts) if later_starts else min(20.0, duration)
    scale = min(max(duration / 180.0, 0.5), 3.0)
    sections = []
    for name in SECTION_ORDER:
        if name == "hook":
            start, end = 0.0, hook_end
        elif name in ranges:
            start, end = ranges[name]
        else:
            sections.append({"name": name, "start": 0.0, "end": 0.0,
                             "status": "missing"})
            continue
        start = _clamp_time(start, duration)
        end = _clamp_time(end, duration)
        sections.append({"name": name, "start": start, "end": end,
                         "status": _status(name, start, end, scale)})
    return sections


def _notes(duration, word_count, pace, fillers, sections):
    notes = []
    if duration <= 0:
        return ["The recording has no duration, so pace and structure could "
                "not be estimated."]
    if word_count == 0:
        notes.append("No words were detected in the transcript.")
    else:
        notes.append(f"Overall pace is about {pace:.0f} words per minute.")
        if pace < COMFORT_PACE[0]:
            notes.append("Pace is below the usual 120-160 words per minute "
                         "comfort range; consider tightening the script.")
        elif pace > COMFORT_PACE[1]:
            notes.append("Pace is above the usual 120-160 words per minute "
                         "comfort range; plan deliberate pauses.")
    total_fillers = sum(f["count"] for f in fillers)
    if total_fillers:
        top = max(fillers, key=lambda f: f["count"])
        notes.append(
            f"Counted {total_fillers} filler-word uses, most often "
            f"\"{top['word']}\" ({top['count']}). Counts for common words "
            "like \"like\" and \"so\" include ordinary uses, so treat them "
            "as an upper bound.")
        if total_fillers >= 5:
            notes.append("Try replacing an extra filler word with a short "
                         "pause.")
    for section in sections:
        length = section["end"] - section["start"]
        if section["status"] == "too_long":
            notes.append(f"The {section['name']} section runs about "
                         f"{length:.0f} seconds; consider trimming it.")
        elif section["status"] == "too_short":
            notes.append(f"The {section['name']} section runs about "
                         f"{length:.0f} seconds; it may deserve more time.")
        elif section["status"] == "missing":
            notes.append(f"No clear {section['name']} section was detected; "
                         "check the structure manually.")
    notes.append("Section boundaries come from keyword matching and are "
                 "estimates, not facts.")
    return notes


def analyze_transcript(transcript: dict) -> dict:
    """Turn a whisper-style transcript into pitch feedback.

    Input `transcript`:
        {
          "duration_seconds": float,
          "segments": [{"start": float, "end": float, "text": str}, ...]
        }
    Times are seconds from the start of the recording.

    Returns the feedback dict described in README and checked by
    tests/test_feedback_contract.py. Everything is computed from the input;
    structure detection is a heuristic and its output is an estimate.
    """
    duration = float(transcript.get("duration_seconds") or 0.0)
    segments = transcript.get("segments") or []

    word_count = sum(len(_words(seg.get("text") or "")) for seg in segments)
    pace = round(word_count / (duration / 60.0), 1) if duration > 0 else 0.0

    fillers = _find_fillers(segments, duration)
    sections = _find_sections(segments, duration)
    notes = _notes(duration, word_count, pace, fillers, sections)

    return {
        "duration_seconds": duration,
        "word_count": word_count,
        "pace_wpm": pace,
        "fillers": fillers,
        "sections": sections,
        "notes": notes,
    }
