import test from 'node:test';
import assert from 'node:assert/strict';
import {template,validateReview,reviewText,panelResults} from '../report/panel-logic.mjs';
test('review validation drops unknown fields and rejects invalid ratings',()=>{assert.deepEqual(validateReview({...template(),scores:{problem:2,unknown:999}}).scores,{problem:2});assert.throws(()=>validateReview({...template(),scores:{problem:'2'}}));});
test('median and range ignore unrated cards; notes retain the author label',()=>{const a={...template(),reviewer:'A',scores:{problem:2},notes:{problem:'Which teams?'}},b={...template(),scores:{problem:3}};const row=panelResults([a,b,template()]).rows[0];assert.deepEqual(row,{name:'Problem',count:2,median:2.5,range:[2,3],notes:[{by:'A',text:'Which teams?'}]});});
test('panel returns only submitted questions and next steps',()=>{const out=panelResults([{...template(),question:'Why now?',takeaway:'One example'}]);assert.deepEqual(out.questions,[{by:'Anonymous',text:'Why now?'}]);assert.deepEqual(out.next,[{by:'Anonymous',text:'One example'}]);assert.throws(()=>panelResults(Array(21).fill(template())));});
test('human-readable output leaves missing scores as not rated',()=>assert.match(reviewText({...template(),title:'Pilot',scores:{problem:2}}),/^Pilot\nReviewer: Anonymous[\s\S]*Problem: 2\nSolution: not rated/));
