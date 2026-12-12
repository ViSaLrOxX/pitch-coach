import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
const root = process.argv[2] || process.cwd();
const screenDir = process.env.PITCH_SCREEN_DIR || '/tmp';
const profile = await mkdtemp('/tmp/pitch-chrome-');
const chrome = spawn('google-chrome', ['--headless','--no-sandbox','--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--remote-debugging-port=9231', '--user-data-dir='+profile,'about:blank'], {stdio:['ignore','ignore','pipe']});
let ws;
try {
  let target;
  for(let t=0;t<60 && !target;t++) {
    try { target=(await (await fetch('http://127.0.0.1:9231/json/list')).json()).find(x=>x.type==='page'); } catch {};
    if (!target) await sleep(100);
  }
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.addEventListener('open',r);ws.addEventListener('error',j);});
  let id=0;
  const pending=new Map(); const errors=[];
  ws.onmessage=ev=>{const msg=JSON.parse(ev.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params);if(pending.has(msg.id)){ const {r,j}=pending.get(msg.id); pending.delete(msg.id);msg.error?j(new Error(msg.error.message)):r(msg.result);}};
  const run=(method,params={})=>new Promise((r,j)=>{const i=++id;pending.set(i,{r,j});ws.send(JSON.stringify({method,params,id:i}));});
  const evalJS=async expression=>{const res=await run('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);return res.result.value;};
  const wait=async expr=>{ for(let t=0;t<40;t++){try {if(await evalJS(expr))return;} catch{}; await sleep(100);}throw Error('not ready: '+expr); };
  const open=async url=>{await run('Page.navigate',{url});await wait(`location.href===${JSON.stringify(url)} && document.readyState === 'complete'`);};
  const file=async (selector,path)=>{const {root:doc}=await run('DOM.getDocument');const {nodeId}=await run('DOM.querySelector',{nodeId:doc.nodeId,selector});await run('DOM.setFileInputFiles',{nodeId,files:[path]});};
  await run('Runtime.enable');
  const app='http://127.0.0.1:8893/studio.html';
  const set=(id,value)=>evalJS(`(()=>{const n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('input',{bubbles:true}));return n.value})()`);
  const click=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).click()`);
  const text=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).textContent`);
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open(app); await wait(`document.querySelector('#budget').textContent.includes('words')`);
    await evalJS(`localStorage.clear()`); await run('Page.reload');await wait(`document.querySelector('#budget').textContent.includes('words')`);
    await set('title','Library App');await set('hook','How long does it take to find an available study desk?');await set('ask','Pilot with one study floor');await click('outline');
    await wait(`document.querySelector('#card-heading').textContent.includes('Hook')`);await click('next');assert.match(await text('card-heading'),/Ask/);await click('prev');assert.match(await text('card-heading'),/Hook/);
    await set('draft',('A better way to find a seat.\n').repeat(45));await set('target',10);assert.match(await text('budget'),/over budget/);
    await click('prompter-load');await click('roll');await sleep(500);assert(await evalJS(`document.querySelector('#prompter-text').scrollTop > 0`));await click('roll');await click('roll-home');assert.equal(await evalJS(`document.querySelector('#prompter-text').scrollTop`),0);
    await click('focus');assert(await evalJS(`document.body.classList.contains('focus')`));await evalJS(`dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);assert(!(await evalJS(`document.body.classList.contains('focus')`)));
    await set('slides-draft','Problem\n\nLive demo');await click('slides-build');await click('slide-next');assert.match(await text('slides-status'),/Live demo/);await evalJS(`document.querySelector('#check-list input').click()`);assert.match(await text('check-count'),/1 of 6/);
    await click('agenda-calc');assert.match(await text('agenda-result'),/Hook: 0:00 to 0:05/);assert.match(await text('agenda-result'),/Ask: 0:05 to 0:10/);
    await set('lead',0);await click('start');await sleep(250);await click('slide-mark');assert.match(await text('slide-marks'),/Live demo/);await click('lap');await click('pause');assert.equal(await text('timer-message'),'Paused');await click('pause');await set('improve','Use one number rather than three');await click('finish');
    await click('start');await sleep(350);await click('finish');assert.equal(await evalJS(`document.querySelectorAll('#take-list .entry').length`),2);
    await evalJS(`document.querySelectorAll('#take-list input').forEach(n=>n.click())`);assert.match(await text('comparison'),/Earlier:/);assert.match(await text('split-review'),/not comparable/);assert.match(await text('trend-result'),/2 recent takes/);await click('plan-next');assert.match(await text('next-result'),/Use one number rather than three/);
    await set('question','Why this audience?');await set('answer','Students need seats.');await click('add-question');await click('draw-question');assert.equal(await text('current-question'),'Why this audience?');await click('reveal');assert.equal(await text('current-answer'),'Students need seats.');
    await run('Page.reload');await wait(`document.querySelectorAll('#take-list .entry').length===2 && document.querySelector('#question-list').textContent.includes('Why this audience?')`);
    assert.equal(await evalJS(`document.querySelector('#title').value`),'Library App');assert.match(await text('check-count'),/1 of 6/);assert(await evalJS(`document.documentElement.scrollWidth <= innerWidth`));
    await click('mic-start');await wait(`!document.querySelector('#mic-stop').disabled`);await sleep(600);await click('mic-stop');await wait(`!document.querySelector('#mic-play').hidden && document.querySelector('#mic-play').readyState>0`);assert(await evalJS(`document.querySelector('#mic-play').getAttribute('src').startsWith('blob:')`));await click('mic-discard');await wait(`document.querySelector('#confirm').open`);await evalJS(`document.querySelector('#confirm button[value="confirm"]').click()`);await wait(`document.querySelector('#mic-play').hidden`);
    await evalJS(`window.scrollTo(0,0)`);await sleep(100);
    const {data}=await run('Page.captureScreenshot',{format:'png'});await writeFile(`${screenDir}/Pitch Studio ${width===390?'mobile':'desktop'}.png`,Buffer.from(data,'base64'));
    const sample='/tmp/pitch-studio-backup.json';await writeFile(sample,JSON.stringify({version:1,form:{title:'Restored club pitch'},settings:{target:120},takes:[],questions:[]}));
    await file('#backup-import',sample);await wait(`document.querySelector('#confirm').open`);await evalJS(`document.querySelector('#confirm button[value="cancel"]').click()`);assert.equal(await evalJS(`document.querySelector('#title').value`),'Library App');
    await file('#backup-import',sample);await wait(`document.querySelector('#confirm').open`);await evalJS(`document.querySelector('#confirm button[value="confirm"]').click()`);await wait(`document.querySelector('#title').value==='Restored club pitch'`);
    await click('clear');await wait(`document.querySelector('#confirm').open`);await evalJS(`document.querySelector('#confirm button[value="confirm"]').click()`);await wait(`document.querySelector('#title').value==='' && localStorage.getItem('pitch-coach-studio-1')===null`);
    console.log(`Chromium ${width}px: cue sequence, budget, prompter, timer, comparison, Q&A, slide marks, checklist, persistence, backup cancel/restore, clear and mock-device recording passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
