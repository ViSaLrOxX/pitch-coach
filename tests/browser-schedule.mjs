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
  const app='http://127.0.0.1:8893/schedule.html';
  const set=(id,value)=>evalJS(`(()=>{let n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('change',{bubbles:true}));return n.value})()`);
  const click=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).click()`);
  const text=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).textContent`);
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});await open(app);await evalJS(`localStorage.removeItem('pitch-coach-schedule-1')`);await run('Page.reload');await wait(`document.querySelectorAll('#kind option').length===6`);
    await set('date','2026-12-12');await set('time','10:05');await set('goal','Time the opening');await click('add');assert.match(await text('totals'),/Planned: 1/);
    await set('time','10:15');await set('goal','Fewer slides');await click('add');assert.match(await text('sessions'),/Overlaps/);
    await evalJS(`(()=>{let n=document.querySelector('#sessions select');n.value='done';n.dispatchEvent(new Event('change'));})()`);assert.match(await text('totals'),/Done: 1/);assert.doesNotMatch(await text('sessions'),/Overlaps/);
    await set('filter','done');assert.match(await text('sessions'),/Time the opening/);assert.doesNotMatch(await text('sessions'),/Fewer slides/);
    await run('Page.reload');await wait(`document.querySelector('#totals').textContent.includes('Done: 1')`);assert(await evalJS(`!document.querySelector('#calendar-export').disabled`));
    assert(await evalJS(`document.documentElement.scrollWidth <= innerWidth`));await evalJS(`window.scrollTo(0,0)`);await sleep(70);
    const {data}=await run('Page.captureScreenshot',{format:'png'});await writeFile(`${screenDir}/Pitch Schedule ${width===390?'mobile':'desktop'}.png`,Buffer.from(data,'base64'));
    console.log(`Chromium ${width}px: planner slots, local overlaps, completion, filter and persistence passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
