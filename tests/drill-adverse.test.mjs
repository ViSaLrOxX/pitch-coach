import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceWarmup,coachingCard,createWarmup,estimateBenefit} from '../report/delivery-logic.mjs';

test('benefit estimates distinguish unmarked from immediate; handles bounded multilingual inputs',()=>{
  const a=estimateBenefit(Object.freeze({text:'東京へ行く。\n時間を節約します。',benefitLine:2,locale:'ja'}),120);
  assert(a.estimatedSeconds>0);
  assert.equal(estimateBenefit({text:'وقت أقل',benefitLine:1,locale:'ar'},120).estimatedSeconds,0);
  assert.equal(estimateBenefit({text:'وقت أقل',benefitLine:null,locale:'ar'},120).estimatedSeconds,null);
  assert.throws(()=>estimateBenefit({text:'a'.repeat(12001),benefitLine:1},120),RangeError);
  assert.throws(()=>estimateBenefit({text:'a\n \nb',benefitLine:2},120),RangeError);
});
test('large valid clock jumps cannot inflate warm-up time; input stays untouched',()=>{
  const steps=Object.freeze(Array.from({length:100},(_,i)=>Object.freeze({label:`Step ${i}`,durationMs:30000})));
  const ready=createWarmup(steps);
  const running=advanceWarmup(ready,'start',200);
  const paused=advanceWarmup(running,'pause',60200);
  const resumed=advanceWarmup(paused,'resume',1000000000);
  assert.equal(resumed.elapsedMs,60000);
  assert.equal(resumed.index,2);
  const complete=advanceWarmup(resumed,'tick',Number.MAX_SAFE_INTEGER);
  assert.equal(complete.status,'complete'); assert.equal(complete.elapsedMs,3000000);
  assert.equal(ready.elapsedMs,0);assert.equal(steps.length,100);
  assert.throws(()=>advanceWarmup(resumed,'tick',10),RangeError);
  assert.throws(()=>createWarmup(Array(101).fill(steps[0])),RangeError);
});
test('coaching card identifies human-set goal and does not imply speech analysis',()=>{
  const card=coachingCard({before:{text:'First\nBenefit',benefitLine:2},after:{text:'Benefit',benefitLine:1},wpm:60,change:'Put benefit first.'});
  assert.match(card,/estimated 1\.0 s earlier/);assert.match(card,/Put benefit first/);assert.match(card,/actual delivery are unmeasured/i);
});

import {createDrill,markAnswer,prepareFollowUp} from '../report/judge-logic.mjs';
import {judgeModel,judgeSheet} from '../report/judge-adapter.mjs';

test('mixed evidence retains its provenance after rehearsal and deduplication',()=>{
  const missing=Object.freeze({claim:'Cafe\u0301 東京'});
  const rows=Object.freeze([missing,Object.freeze({claim:'Café 東京'}),Object.freeze({claim:'Café 東京',evidence:'Manual timed example'})]);
  const draft=createDrill(rows);
  assert.equal(draft.claims.length,2);assert.deepEqual(draft.claims[0].sourceRows,[1,2]);
  assert.equal(draft.questions.length,4);
  const chosen=draft.questions.find(q=>q.kind==='gap');
  const revised=markAnswer(draft,chosen.id,'rehearsed');
  assert.equal(draft.questions.find(q=>q.id===chosen.id).status,'open');
  assert.equal(revised.claims[0].evidenceState,'unverified');
  assert.match(prepareFollowUp(revised),/unverified/i);
  assert.match(judgeSheet(rows,new Set([chosen.id])),/rehearsed/i);
  assert.equal(judgeModel(rows,new Set([chosen.id])).find(x=>x.id===chosen.id).source,'1, 2');
});
test('claim boundaries and wrong types fail closed',()=>{
  assert.equal(createDrill([]).questions.length,0);
  assert.throws(()=>createDrill(Array(13).fill({claim:'A'})),RangeError);
  assert.throws(()=>createDrill([{claim:'A'.repeat(161)}]),RangeError);
  assert.throws(()=>createDrill([{claim:4}]),TypeError);
  assert.throws(()=>markAnswer(createDrill([{claim:'A'}]),'missing','rehearsed'),RangeError);
});
