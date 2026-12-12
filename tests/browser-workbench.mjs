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
  const app='http://127.0.0.1:8893/workbench.html';
  const set=(id,value)=>evalJS(`(()=>{const n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('input',{bubbles:true}));return n.value})()`);
  const click=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).click()`);
  const text=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).textContent`);
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open(app);
    const sample='Mira: We work together. We work together.\n\nWe tested 12 cases. Ask jo@example.org or go to https://example.org.\nSecret note';
    await set('before','Mira: Hello.');await set('after',sample);await click('compare-drafts');assert.match(await text('diff-summary'),/3 added, 1 removed/);
    await set('query','12 CASES');await click('find');assert.match(await text('search-results'),/Line 3/);
    await click('repeat');assert.match(await text('search-results'),/2× we work together/);
    await set('word-list','we');await click('drill');assert.match(await text('search-results'),/Word 2/);
    await click('read-plan');assert.match(await text('run-list'),/Paragraph 2/);
    await click('claims');assert.match(await text('run-list'),/12 cases/);
    await click('handoffs');assert.match(await text('run-list'),/Mira/);
    await click('emails');await click('urls');await set('mask','Secret note');await click('preview');const redacted=await text('preview-output');assert.match(redacted,/\[email removed\]/);assert.match(redacted,/\[link removed\]/);assert.match(redacted,/\[text removed\]/);assert.doesNotMatch(redacted,/jo@|https:|Secret note/);
    await set('question-note','Who needs the tool?');await click('review-save');assert.match(await text('review-status'),/downloaded/);
    await set('after','A new draft');assert(await evalJS(`document.querySelector('#export').disabled && document.querySelector('#draft-diff-save').disabled`));
    assert(await evalJS(`document.documentElement.scrollWidth <= innerWidth`));await evalJS(`window.scrollTo(0,0)`);await sleep(70);
    const {data}=await run('Page.captureScreenshot',{format:'png'});await writeFile(`${screenDir}/Pitch Workbench ${width===390?'mobile':'desktop'}.png`,Buffer.from(data,'base64'));
    console.log(`Chromium ${width}px: draft comparison, search, repeated phrases, word drill, timing, claims, handoffs, redaction, feedback notes and invalidation passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
