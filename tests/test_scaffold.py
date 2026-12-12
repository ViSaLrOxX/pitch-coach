import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

from analyze import ROOT, read_json, validate_feedback, validate_transcript, write_json
from transcribe import convert_result


class Scaffold(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.tmp = Path(temp.name)
        self.out = self.tmp / 'result.json'

    def run_cli(self, script, *args, env=None):
        return subprocess.run([sys.executable, ROOT / script, *args], cwd=self.tmp, capture_output=True, text=True, env=env)

    def test_sample_outside_project(self):
        result = self.run_cli('analyze.py', '--sample', '-o', self.out)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(read_json(self.out)['sample'])

    def test_invalid_input_before_core(self):
        for raw in ('[]', '{', '{"duration_seconds":NaN,"segments":[]}', '{"duration_seconds":true,"segments":[]}', '{"duration_seconds":1e400,"segments":[]}', '{"duration_seconds":2,"segments":[null]}'):
            with self.subTest(raw=raw):
                path = self.tmp / 'input.json'
                path.write_text(raw)
                result = self.run_cli('analyze.py', path, '-o', self.out)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('Could not write feedback', result.stderr)
                self.assertNotIn('Traceback', result.stderr)
                self.assertFalse(self.out.exists())

    def test_sample_and_transcript_exclusive(self):
        self.assertEqual(self.run_cli('analyze.py', '--sample', 'input.json').returncode, 2)

    def test_input_cannot_be_output(self):
        path = ROOT / 'fixtures' / 'sample_transcript.json'
        before = path.read_bytes()
        self.assertEqual(self.run_cli('analyze.py', path, '-o', path).returncode, 2)
        self.assertEqual(before, path.read_bytes())

    def test_feedback_shape(self):
        sample = read_json(ROOT / 'fixtures' / 'sample_feedback.json')
        for key, wrong in [('pace_wpm', True), ('duration_seconds', float('inf')), ('fillers', None), ('sections', {}), ('notes', [9])]:
            with self.subTest(key=key):
                data = copy.deepcopy(sample)
                data[key] = wrong
                with self.assertRaises(ValueError):
                    validate_feedback(data)
        with self.assertRaises(ValueError):
            validate_feedback(sample, 5)

    def test_transcript_segment_bounds(self):
        with self.assertRaises(ValueError):
            validate_transcript({'duration_seconds': 2, 'segments': [{'start':0, 'end':3, 'text':'Hello'}]})

    def test_atomic_write_preserves_previous(self):
        self.out.write_text('existing file')
        with self.assertRaises(ValueError):
            write_json(self.out, {'invalid': float('nan')})
        self.assertEqual(self.out.read_text(), 'existing file')

    def wav(self, channels):
        path = self.tmp / 'audio.wav'
        with wave.open(str(path), 'wb') as af:
            af.setparams((channels, 2, 16000, 0, 'NONE', 'not compressed'))
            af.writeframes(b'\x00' * (32000 * channels))
        return path

    def fake_whisper(self, body):
        folder = self.tmp / 'whisper'
        model = folder / 'models' / 'ggml-base.en.bin'
        model.parent.mkdir(parents=True, exist_ok=True)
        model.touch()
        binary = folder / 'main'
        binary.write_text(f'#!{sys.executable}\n' + body)
        binary.chmod(0o700)
        return dict(os.environ, WHISPER_CPP=str(folder))

    def test_invalid_audio_first(self):
        result = self.run_cli('transcribe.py', self.wav(2), env=dict(os.environ, WHISPER_CPP=str(self.tmp / 'absent')))
        self.assertIn('mono 16 kHz', result.stderr)
        self.assertNotIn('Traceback', result.stderr)
        self.assertNotEqual(result.returncode, 0)

    def test_fake_adapter_success(self):
        payload = json.dumps({'transcription':[{'offsets':{'from':125,'to':1015},'text':' Hello '}]})
        env = self.fake_whisper(f'import pathlib,sys\npathlib.Path(sys.argv[-1]+".json").write_text({payload!r})\n')
        result = self.run_cli('transcribe.py', self.wav(1), '-o', self.out, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(read_json(self.out)['segments'], [{'start':.125,'end':1.,'text':'Hello'}])

    def test_fake_adapter_failure_preserves_previous(self):
        self.out.write_text('existing transcript')
        result = self.run_cli('transcribe.py', self.wav(1), '-o', self.out, env=self.fake_whisper('raise SystemExit(7)\n'))
        self.assertIn('exit status 7', result.stderr)
        self.assertEqual(self.out.read_text(), 'existing transcript')
        self.assertNotIn('Traceback', result.stderr)

    def test_invalid_whisper_output(self):
        for data in ([], {'transcription': [False]}, {'transcription':[{'offsets':{'from':2,'to':1},'text':'Hi'}]}):
            with self.subTest(data=data), self.assertRaises(ValueError):
                convert_result(data, 1)
