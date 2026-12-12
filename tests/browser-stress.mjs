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
  const read=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).textContent`);
  const key='pitch-coach-studio-1';
  const sample = `${profile}/backup.json`;
  const oversized = `${profile}/oversized.json`;
  await writeFile(oversized,' '.repeat(17*1024*1024));
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open(app);
    await evalJS('localStorage.clear()');
    await run('Page.reload');await wait(`document.querySelector('#budget').textContent.includes('words')`);
    const draft=('Café naïve pitch 東京, العربية é.\n'.repeat(1800)).slice(0,50000);
    await set('draft',draft); await set('title','Long rehearsal');await set('lead',0);await set('target',3600);
    await evalJS('window.simulatedTime=1000; Object.defineProperty(performance,"now",{value:()=>window.simulatedTime})');
    await click('start');
    for(let i=1;i<=100;i++){await evalJS(`window.simulatedTime=${1000+i*35000}`);await click('lap');}
    assert.equal(await evalJS(`document.querySelectorAll('#laps li').length`),100);
    await click('pause'); await evalJS('window.simulatedTime+=120000'); await click('pause'); await evalJS('window.simulatedTime+=125000');await click('finish');
    const saved=await evalJS(`JSON.parse(localStorage.getItem('${key}'))`);
    assert.equal(saved.takes[0].seconds,3625);assert.equal(saved.takes[0].laps.length,100);assert.equal(saved.form.draft,draft);
    const large={...saved,takes:Array.from({length:200},(_,i)=>({...saved.takes[0],id:`take-${i}`,note:'Café 東京. '.repeat(100)})),questions:Array.from({length:200},(_,i)=>({id:`q-${i}`,question:`Question ${i}`,answer:'Manual evidence only.'}))};
    const cases=[['{invalid','Could not restore'],[JSON.stringify({...large,takes:[...large.takes,large.takes[0]]}),'Not a supported'],[JSON.stringify({...saved,takes:[{...saved.takes[0],laps:[2,1]}]}),'Invalid saved take'],[JSON.stringify({...saved,questions:[{id:'q',question:42,answer:''}]}),'Invalid saved question']];
    for(const [body,error] of cases){await writeFile(sample,body);await file('#backup-import',sample);await wait(`document.querySelector('#backup-state').textContent.includes(${JSON.stringify(error)})`);assert.equal(await evalJS(`document.querySelector('#confirm').open`),false);}
    await file('#backup-import',oversized);await wait(`document.querySelector('#backup-state').textContent.includes('exceeds 16 MB')`);
    assert.equal(await evalJS(`JSON.parse(localStorage.getItem('${key}')).takes.length`),1);
    await writeFile(sample,JSON.stringify(large));await file('#backup-import',sample);await wait(`document.querySelector('#confirm').open`);await evalJS(`document.querySelector('#confirm button[value="confirm"]').click()`);
    await wait(`document.querySelectorAll('#take-list .entry').length===200`);assert.match(await read('backup-state'),/Backup restored/);
    await run('Page.reload');await wait(`document.querySelectorAll('#take-list .entry').length===200`);
    assert.equal(await evalJS(`JSON.parse(localStorage.getItem('${key}')).questions.length`),200);
    assert(await evalJS('document.documentElement.scrollWidth <= innerWidth'));
    console.log(`${width}px: simulated 60m25s active + 2m pause, 100 marks, 50k-character script, five rejected backup inputs, 200 takes + 200 questions persisted after reload`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
