import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,validateRun,timetable,readiness,rundownText,ownerBrief} from '../report/show-logic.mjs';
const show={...fresh(),title:'Library pilot',minutes:2,buffer:10,steps:[{title:'Problem',owner:'Rae',cue:'Show the queue',seconds:30},{title:'Demo',owner:'Al',cue:'',seconds:85}],evidence:[{claim:'Tested with 3 students',source:'Feedback file',status:'unverified'}],risks:[{risk:'Wi-Fi fails',fallback:'Use recording',owner:'rae',status:'pending'}]};
test('time budget accounts for both planned steps and buffer',()=>{const t=timetable(show);assert.equal(t.net,-5);assert.deepEqual(t.rows.map(({start,end})=>[start,end]),[[0,30],[30,115]]);});
test('validation rejects malformed plans and durations',()=>{assert.throws(()=>validateRun({...show,buffer:-1}));assert.throws(()=>validateRun({...show,steps:[{...show.steps[0],seconds:0}]}));});
test('readiness distinguishes unchecked evidence and unpracticed fallbacks',()=>assert.deepEqual(readiness(show),{unverified:1,uncheckedFallbacks:1,removed:0}));
test('show sheet includes the handoff, claim source and selected fallback',()=>{const out=rundownText(show);assert.match(out,/0:30 to 1:55: Demo \| Al/);assert.match(out,/unverified: Tested with 3 students \| Feedback file/);assert.match(out,/Wi-Fi fails: Use recording/);});
test('speaker briefing includes that speaker’s assigned segments and fallback only',()=>{const out=ownerBrief(show,' RAE ');assert.match(out,/Problem/);assert.match(out,/Use recording/);assert.doesNotMatch(out,/0:30–1:55 Demo/);assert.equal(ownerBrief(show,'Mira'),'');});
