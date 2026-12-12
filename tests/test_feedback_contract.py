#!/usr/bin/env python3
"""Contract tests for Vishal's analyze_transcript(). Stdlib only.

Run from the pitch-coach folder:  python tests/test_feedback_contract.py
Tests skip cleanly until the function is implemented.
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import vishal_core

HERE = os.path.dirname(__file__)


def load_fixture(name):
    with open(os.path.join(HERE, "..", "fixtures", name), encoding="utf-8") as fh:
        return json.load(fh)


class Contract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        transcript = load_fixture("sample_transcript.json")
        try:
            cls.feedback = vishal_core.analyze_transcript(transcript)
        except NotImplementedError:
            raise unittest.SkipTest("analyze_transcript not implemented yet")
        cls.duration = transcript["duration_seconds"]

    def test_top_level_keys(self):
        for key in ("duration_seconds", "word_count", "pace_wpm",
                    "fillers", "sections", "notes"):
            self.assertIn(key, self.feedback)

    def test_pace_is_plausible(self):
        expected = self.feedback["word_count"] / (self.duration / 60.0)
        self.assertAlmostEqual(self.feedback["pace_wpm"], expected, delta=expected * 0.25)

    def test_fillers_shape(self):
        for f in self.feedback["fillers"]:
            self.assertIsInstance(f["word"], str)
            self.assertEqual(f["count"], len(f["timestamps"]))
            for t in f["timestamps"]:
                self.assertGreaterEqual(t, 0)
                self.assertLessEqual(t, self.duration)

    def test_sections_shape(self):
        for s in self.feedback["sections"]:
            self.assertIn(s["status"], ("ok", "too_short", "too_long", "missing"))
            if s["status"] != "missing":
                self.assertGreaterEqual(s["start"], 0)
                self.assertLessEqual(s["end"], self.duration)

    def test_notes_are_strings(self):
        self.assertTrue(self.feedback["notes"])
        for n in self.feedback["notes"]:
            self.assertIsInstance(n, str)


if __name__ == "__main__":
    unittest.main(verbosity=2)
