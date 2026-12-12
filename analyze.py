from __future__ import annotations

import argparse
import json
import math
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATUSES = {'ok', 'too_short', 'too_long', 'missing'}


def number(value):
    return type(value) is int and 0 <= value <= 9_007_199_254_740_991 or type(value) is float and math.isfinite(value) and 0 <= value <= 9_007_199_254_740_991


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def duration(data, kind):
    require(isinstance(data, dict), f'{kind} must be a JSON object')
    seconds = data.get('duration_seconds')
    require(number(seconds), f'{kind} duration_seconds must be finite and nonnegative')
    return seconds


def validate_transcript(data):
    seconds = duration(data, 'transcript')
    segments = data.get('segments')
    require(isinstance(segments, list), 'transcript segments must be an array')
    for i, segment in enumerate(segments):
        require(isinstance(segment, dict), f'segment {i + 1} must be an object')
        start, end = segment.get('start'), segment.get('end')
        require(number(start) and number(end) and start <= end <= seconds, f'segment {i + 1} has invalid times for this recording')
        require(isinstance(segment.get('text'), str), f'segment {i + 1} text must be a string')
    return data


def validate_feedback(data, expected_duration=None):
    seconds = duration(data, 'feedback')
    if expected_duration is not None:
        require(abs(seconds - expected_duration) <= 0.01, 'feedback duration does not match transcript')
    count = data.get('word_count')
    require(type(count) is int and number(count), 'feedback word_count must be a nonnegative integer')
    require(number(data.get('pace_wpm')), 'feedback pace_wpm must be finite and nonnegative')
    require(isinstance(data.get('notes'), list) and all(isinstance(n, str) for n in data['notes']), 'feedback notes must be an array of strings')
    require(isinstance(data.get('fillers'), list), 'feedback fillers must be an array')
    for i, filler in enumerate(data['fillers']):
        require(isinstance(filler, dict) and isinstance(filler.get('word'), str), f'filler {i + 1} needs a word')
        times = filler.get('timestamps')
        count = filler.get('count')
        require(type(count) is int and isinstance(times, list) and count == len(times), f'filler {i + 1} count must match its timestamps')
        require(all(number(t) and t <= seconds for t in times), f'filler {i + 1} has an invalid timestamp')
    require(isinstance(data.get('sections'), list), 'feedback sections must be an array')
    for i, section in enumerate(data['sections']):
        require(isinstance(section, dict) and isinstance(section.get('name'), str), f'section {i + 1} needs a name')
        status = section.get('status')
        require(isinstance(status, str) and status in STATUSES, f'section {i + 1} has an invalid status')
        start, end = section.get('start'), section.get('end')
        require(number(start) and number(end) and start <= end <= seconds, f'section {i + 1} has invalid times')
    return data


def write_json(path, data):
    target = Path(path)
    payload = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + '\n'
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=target.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(payload)
        os.replace(temporary, target)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description='Create a Pitch Coach feedback report from a timed transcript.')
    parser.add_argument('transcript', nargs='?')
    parser.add_argument('-o', '--out', default='feedback.json')
    parser.add_argument('--sample', action='store_true', help='use the clearly labeled fictional preview')
    args = parser.parse_args()
    if args.sample == bool(args.transcript):
        parser.error('choose one: a transcript.json file or --sample')
    if args.transcript and Path(args.transcript).resolve() == Path(args.out).resolve():
        parser.error('choose an output file different from your transcript')
    try:
        if args.sample:
            feedback = validate_feedback(read_json(ROOT / 'fixtures' / 'sample_feedback.json'))
        else:
            transcript = validate_transcript(read_json(args.transcript))
            from vishal_core import analyze_transcript
            feedback = dict(validate_feedback(analyze_transcript(transcript), transcript['duration_seconds']))
            feedback['sample'] = False
            if transcript.get('sample') is True:
                # Real calculation on fictional input: label it so the report
                # page can never pass it off as a real speaker's session.
                feedback['sample_input'] = True
        write_json(args.out, feedback)
    except NotImplementedError:
        sys.exit('Analysis is not implemented yet. Add analyze_transcript() in vishal_core.py, or use --sample to preview.')
    except (OSError, ValueError, RecursionError) as exc:
        sys.exit(f'Could not write feedback: {exc}')
    print(f'Wrote {args.out}' + (' (fictional sample)' if args.sample else ''))


if __name__ == '__main__':
    main()
