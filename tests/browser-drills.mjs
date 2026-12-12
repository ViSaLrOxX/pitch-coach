import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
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
  const base='http://127.0.0.1:8893/';
  await run('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
  const download=async (filename,id)=>{
    const path=`${profile}/${filename}`;await rm(path,{force:true});await click(id);
    for(let i=0;i<35;i++){try{return await readFile(path,'utf8');}catch{await sleep(100);}}
    throw new Error(`missing download: ${filename}`);
  }; 
  const set=(id,value)=>evalJS(`(()=>{const n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const click=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).click()`);
  const read=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).textContent`);
  const screen=async (name,width)=>{const {data}=await run('Page.captureScreenshot',{format:'png'});await writeFile(`${screenDir}/${name} ${width===390?'mobile':'desktop'}.png`,Buffer.from(data,'base64'));};
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open(base+'delivery.html');
    await set('opener-a','A new desk booking system.\nFind a free desk faster.');
    await set('opener-b','Find a free desk faster.\nA new desk booking system.');
    await set('line-a','2');await set('line-b','1');await set('change','Lead with finding a desk faster.');
    await click('compare');await wait(`document.querySelector('#coaching').textContent.includes('2.2 s earlier')`);
    assert.equal(await evalJS(`document.querySelector('#save-card').disabled`),false);
    assert.match(await download('pitch-coaching-card.txt','save-card'),/Lead with finding a desk faster/);
    await set('line-a','9');await click('compare');assert.match(await read('coaching'),/between/);
    await set('line-a','');await click('compare');assert.match(await read('coaching'),/comparison unavailable/);
    await set('line-a','2');await click('compare');
    await evalJS('window.simulatedTime=1000; Object.defineProperty(performance,"now",{value:()=>window.simulatedTime})');
    await set('routine','bad row');await click('warm-start');assert.match(await read('warm-phase'),/Line 1/);
    await set('routine','Posture | 2\nFirst pause | 3');await click('warm-start');assert.match(await read('warm-phase'),/Posture/);
    await evalJS('window.simulatedTime+=2500');await wait(`document.querySelector('#warm-phase').textContent.includes('First pause')`);
    await click('warm-toggle');await evalJS('window.simulatedTime+=90000');await click('warm-toggle');assert.match(await read('warm-phase'),/First pause/);
    await evalJS('window.simulatedTime+=2500');await wait(`document.querySelector('#warm-phase').textContent.includes('Routine finished')`);
    assert(await evalJS('document.documentElement.scrollWidth<=innerWidth'));
    await evalJS(`document.querySelector('#coaching').scrollIntoView({block:'center'})`);
    await screen('Delivery drills',width); 
    await open(base+'judge.html');
    await evalJS(`localStorage.removeItem('pitch-coach-judge-1')`);
    await run('Page.reload');await wait(`document.querySelector('#judge-summary').textContent.includes('No claims')`);
    await set('claim','The prototype saves a minute in a timed example.');
    await set('evidence','One synthetic example, manually timed.');
    await set('limitation','No participants or live results.');await click('add-claim');
    await set('claim','The new layout is clearer.');await click('add-claim');
    await wait(`document.querySelectorAll('#judge-questions input').length===4`);
    assert.match(await read('judge-summary'),/unverified|missing evidence/i);
    await evalJS(`document.querySelector('#judge-questions input').click()`);
    await run('Page.reload');await wait(`document.querySelectorAll('#judge-questions input:checked').length===1`);
    assert.equal(await evalJS(`document.querySelector('#export-judge').disabled`),false);
    assert.match(await download('pitch-judge-follow-up.txt','export-judge'),/unverified|missing evidence/i);
    assert(await evalJS('document.documentElement.scrollWidth<=innerWidth'));
    await evalJS(`document.querySelector('#judge-questions').scrollIntoView({block:'start'})`);
    await screen('Judge drill',width);
    await evalJS(`document.querySelector('button[aria-label="Remove claim 1"]').click()`);
    await wait(`document.querySelectorAll('#judge-questions input').length===2`);
    assert.equal(await evalJS(`document.querySelectorAll('#judge-questions input:checked').length`),0);
    console.log(`Chromium ${width}px: source-linked questions, mixed evidence, rehearsal marks, reload and removal passed`);
    console.log(`Chromium ${width}px: audience-benefit estimates, missing or bad lines, coaching card, timer validation, simulated delayed tick and pause/resume passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
