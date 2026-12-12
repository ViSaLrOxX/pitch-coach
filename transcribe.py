from __future__ import annotations

import argparse
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from analyze import ROOT, read_json, require, validate_transcript, write_json


def find_whisper(root):
    base = Path(root).expanduser().resolve()
    model = base / 'models' / 'ggml-base.en.bin'
    for name in ('build/bin/whisper-cli', 'build/bin/main', 'main'):
        binary = base / name
        if binary.is_file() and os.access(binary, os.X_OK) and model.is_file():
            return binary, model
    raise ValueError(f'No executable whisper.cpp and ggml-base.en.bin pair under {base}. See README or set WHISPER_CPP.')


def audio_duration(path):
    with wave.open(str(path), 'rb') as audio:
        require((audio.getnchannels(), audio.getframerate(), audio.getsampwidth(), audio.getcomptype()) == (1, 16000, 2, 'NONE'), 'Use a mono 16 kHz signed 16-bit PCM WAV. See README for the conversion command.')
        require(audio.getnframes() > 0, 'The WAV contains no audio frames.')
        return audio.getnframes() / audio.getframerate()


def convert_result(raw, seconds):
    require(isinstance(raw, dict) and isinstance(raw.get('transcription'), list), 'Whisper output is missing the transcription array.')
    segments = []
    for item in raw['transcription']:
        require(isinstance(item, dict) and isinstance(item.get('offsets'), dict) and isinstance(item.get('text'), str), 'Whisper returned a malformed segment.')
        start, end = (item['offsets'].get(name) for name in ('from', 'to'))
        require(type(start) is int and type(end) is int and 0 <= start <= end <= (seconds + 0.2) * 1000, 'Whisper returned invalid millisecond offsets.')
        segments.append({'start': min(start / 1000, seconds), 'end': min(end / 1000, seconds), 'text': item['text'].strip()})
    return validate_transcript({'duration_seconds': seconds, 'segments': segments})


def main():
    parser = argparse.ArgumentParser(description='Transcribe a 16 kHz mono PCM WAV with local whisper.cpp.')
    parser.add_argument('audio')
    parser.add_argument('-o', '--out', default='transcript.json')
    args = parser.parse_args()
    audio = Path(args.audio).resolve()
    if audio == Path(args.out).resolve():
        parser.error('choose an output file different from your recording')
    try:
        seconds = audio_duration(audio)
        binary, model = find_whisper(os.environ.get('WHISPER_CPP', ROOT / 'whisper.cpp'))
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory) / 'out'
            subprocess.run([binary, '-m', model, '-f', audio, '-oj', '-of', base], check=True)
            result = convert_result(read_json(base.with_suffix('.json')), seconds)
        write_json(args.out, result)
    except (OSError, ValueError, RecursionError, subprocess.CalledProcessError, wave.Error, EOFError) as exc:
        sys.exit(f'Could not transcribe: {exc}')
    print(f'Wrote {args.out}: {len(result["segments"])} segments, {seconds:.1f}s')


if __name__ == '__main__':
    main()
