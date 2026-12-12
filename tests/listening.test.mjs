import test from 'node:test';
import assert from 'node:assert/strict';
import {timeText,offset,validLoop,loadBookmarks,marksText} from '../report/listening-logic.mjs';
test('timestamp carries tenths across minute',()=>{assert.equal(timeText(59.98),'1:00.0');assert.equal(timeText(65.32),'1:05.3');});
test('blank and boolean offsets are invalid; zero is valid',()=>{assert.equal(offset(''),null);assert.equal(offset(true),null);assert.equal(offset('0'),0);});
test('loop bounds prevent tiny intervals, reversed times and overrun',()=>{assert.equal(validLoop(1,1.2,4),false);assert.equal(validLoop(2,1,4),false);assert.equal(validLoop(1,5,4),false);assert.equal(validLoop('0',3,4),true);});
test('bookmarks sort chronologically and reject mismatched duration',()=>{const data={version:1,duration:3,marks:[{time:2,note:'Ask'},{time:0,note:''}]};assert.deepEqual(loadBookmarks(data,3).map(m=>m.time),[0,2]);assert.throws(()=>loadBookmarks(data,3.5));});
test('bookmarks reject unsupported values and produce plaintext',()=>{assert.throws(()=>loadBookmarks({version:1,duration:2,marks:[{time:3,note:'Wrong'}]},2));assert.equal(marksText([{time:5,note:''},{time:6,note:'Breathe'}]),'0:05.0 Bookmark\n0:06.0 Breathe\n');});
