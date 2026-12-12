# Pitch Coach

A private, local rehearsal toolkit for pitching, plus a transcript-to-feedback analyzer. Python 3.10+ and a browser are enough. No audio, packages or models are bundled, and nothing leaves your machine. The bundled report is real analyzer output computed from the bundled fictional example transcript: the BinDay pitch is invented, the numbers are computed, and the page carries a "fictional sample transcript, real analysis" badge so a real calculation on invented speech can never pass as a real speaker's session.

## See the bundled report

Unzip the folder and open a terminal inside `pitch-coach`. Run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory report
```

Open http://localhost:8000 to see the bundled report: real analyzer output on a labeled fictional transcript. Stop the server with Ctrl+C.

## Feedback analyzer: transcript to feedback

`vishal_core.py` implements `analyze_transcript()`: it computes duration, word count and pace, counts filler words (um, uh, like, you know, basically, actually, so) with estimated timestamps, and estimates pitch structure (hook, problem, solution, evidence, ask, close) with keyword matching. Treat the structure as an estimate, not a fact; filler counts for common words like "like" and "so" include ordinary uses, so treat them as an upper bound.

```sh
python3 tests/test_feedback_contract.py
python3 analyze.py fixtures/sample_transcript.json -o report/feedback.json
```

The bundled `report/feedback.json` is real output from this analyzer, computed from the bundled fictional transcript; the fictional input is labeled on the page and the bundled timeline pairs with it automatically. A report you generate from your own real recording carries no fictional-input label, and the server will not auto-pair it with the bundled sample: choose your own matching transcript in the "Open report files" panel. To restore this demo after trying a different transcript, run `python3 analyze.py fixtures/sample_transcript.json -o report/feedback.json` and copy `fixtures/sample_transcript.json` back to `report/transcript.json`. The `--sample` option instead loads the separately hand-labeled example feedback, without running the analyzer.

## Optional: use a recording

`transcribe.py` is an optional adapter for local whisper.cpp. Build whisper.cpp locally and download its `ggml-base.en.bin` model. Put the checkout next to `transcribe.py` or set `WHISPER_CPP` to its path. The adapter is tested with a stand-in executable, but real model inference has not been tested. Speech recognition may omit fillers, so compare with the recording before promising accurate counts. The fixture demo works without a model or network.

## Authorship and AI disclosure

Be accurate about who did what. Vishal Sharma chose the idea, set the scope and reviewed the results. The code in this archive, including the feedback analyzer in `vishal_core.py`, was written with AI assistance during the SourceHacks build window on 11-12 December 2026; it is not his unaided work, and any submission should say so. The example speech and the illustrative sample feedback fixture are fictional. The optional whisper.cpp adapter is tested with a stand-in executable only; real model inference and microphone capture have not been tested.

## Open report files directly

If you open `report/index.html` without the local server, use the file pickers for `report/feedback.json` and, optionally, `report/transcript.json`. Either order works. If a JSON file fails to open, correct it and select it again. With the local server, the bundled demo loads its matching fictional transcript automatically. For a new report, select the matching transcript in the file panel to add the timeline.

To prepare a recording for the optional adapter, run `ffmpeg -i recording.m4a -ar 16000 -ac 1 -c:a pcm_s16le recording.wav`. Then run `python3 transcribe.py recording.wav -o transcript.json`. The adapter's WAV validation and response conversion can be tested without a model; these checks do not establish real transcription accuracy.

To run the checks, use `python3 -m unittest discover -s tests`. The suite includes five feedback analyzer contract checks.

## Practice studio

Run the local server from the project folder and open `http://localhost:8000/studio.html`. No accounts, API keys, model downloads or external libraries are needed for the studio. The older feedback report is still available at `http://localhost:8000/`.

1. Enter your outline and compile cue cards, or paste a script to estimate whether it fits your time and read it in the adjustable teleprompter.
2. Start a timer, mark transitions, and save a take with one thing to change. Record audio separately if you want to listen back. The browser only starts the microphone when you choose to record; the recording is kept in memory until you download or discard it.
3. Save a second take, select both, and compare time against target. Add audience questions to rehearse the handoff to Q&A, and use the slide titles and manual demo checklist to rehearse transitions. Download CSV or back up the studio's JSON from the local data panel. The backup does not include audio.

Studio's readings come from the timer and your own notes. They do not analyze speech or assess the quality of your pitch. Clear only after downloading a backup if you need the data again. Use `node --test tests/studio.test.mjs` for the studio's logic checks.

### Two-minute demo order

Show the same fictional or clearly labelled example twice. First show the time budget and take notes. Change one thing in the script, such as cutting a long setup so the ask is easier to reach. Repeat the pitch. Compare elapsed time and the speaker's own notes side by side; do not say a shorter pitch is always better. Finish with one audience question and the cue you used to answer it.

To allocate time per outline section, use **Budget the agenda**. Set relative weights and download a timed cue sheet. **Plan the next take** turns your notes, demo checks and most recent timing into a practice plan. The timing trend compares time used against the target; it cannot tell you whether a pitch improved. Segment comparisons assume you marked the same parts in the same order.

Run all JavaScript logic checks with `node --test tests/*.test.mjs` (Node 22 recommended). The browser regressions are optional and use Node 22, Google Chrome, and the local report server on port 8893. Run each separately: `node tests/browser-report.mjs` and `node tests/browser-studio.mjs`.

### Other rehearsal tools

- **Script workbench:** compare two drafts, flag repetitions or numeric passages for your own review, estimate paragraph timings, and preview a copy to share. The masking tool does not prove a copy is free of personal information.
- **Listening desk:** open an audio file locally, loop or bookmark a passage, then export readable notes or JSON bookmarks. Compatible formats depend on the browser. Check that an imported bookmark file belongs to the selected recording; duration matching is only a sanity check.
- **Reviewer cards:** collect scores and comments from real people, import cards for the same pitch, compare rating ranges and save one debrief. Unrated fields stay unrated. No ratings are generated automatically.

Optional additional browser checks use the same local server and Chrome setup: `node tests/browser-workbench.mjs`, `node tests/browser-listening.mjs`, and `node tests/browser-panel.mjs`.

### Organize the rest of the rehearsal

- **Q&A Lab:** make a question deck, vary the difficulty, and time your answers. Keep a JSON backup if you want to move your deck; download the separate session log if you need the results later.
- **Run of show:** assign each step and cue to a speaker, set a buffer, and keep a list of evidence and fallback plans. The check status is manual.
- **Practice planner:** schedule your next run locally, track completed rehearsals and export future plans as a calendar file. This is not a live calendar or reminders. Review local times before importing across timezones.

For the newest browser regressions, run `node tests/browser-qa.mjs`, `node tests/browser-show.mjs` and `node tests/browser-schedule.mjs` against the same server on port 8893.

### Two more rehearsal drills

- **Delivery drills:** paste two openings and mark their audience-benefit lines. Enter one change to practice, compare when the benefit would arrive at the chosen pace, and download the coaching card if you want to keep it. The estimate is based on the written openings and cannot account for pauses or actual delivery. Use the separate warm-up timer for a short routine before the next take. The two drafts and the routine are not saved on reload.
- **Judge drill:** add what you're claiming, what you can show, and a limitation. Rehearse the suggested questions and mark answers yourself. The follow-up sheet keeps claims without supporting notes explicitly unverified. The drill is saved in this browser, independently of the studio backup. Download the sheet if you want to keep it elsewhere.

`node tests/browser-stress.mjs` exercises large backups and a simulated one-hour rehearsal. `node tests/browser-drills.mjs` exercises both drills at desktop and mobile widths. Both use the same local server on port 8893 as the existing browser checks. Neither uses real speech recordings or calls a network service.
