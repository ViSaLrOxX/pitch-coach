import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
const root = process.argv[2] || process.cwd();
const screenDir = process.env.PITCH_SCREEN_DIR || '/tmp';
const profile = await mkdtemp('/tmp/pitch-chrome-');
const chrome = spawn('google-chrome', ['--headless','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--remote-debugging-port=9231', '--user-data-dir='+profile,'about:blank'], {stdio:['ignore','ignore','pipe']});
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
  const app='http://127.0.0.1:8893/listening.html';
  const set=(id,value)=>evalJS(`(()=>{const n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));return n.value})()`);
  const click=id=>evalJS(`document.getElementById(${JSON.stringify(id)}).click()`);
  const wav=Buffer.alloc(44+16000*2*3);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  for(let i=0;i<48000;i++)wav.writeInt16LE(Math.round(Math.sin(i*2*Math.PI*440/16000)*500),44+2*i);
  const wavPath=profile+'/practice.wav';await writeFile(wavPath,wav);
  const json=profile+'/bookmarks.json';await writeFile(json,JSON.stringify({version:1,duration:3,marks:[{time:2.25,note:'Answer cue'}]}));
  const bad=profile+'/mismatch.json';await writeFile(bad,JSON.stringify({version:1,duration:9,marks:[]}));
  for(const width of [390,1280]){
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open(app);await file('#marks-import',json);await wait(`document.querySelector('#import-state').textContent.includes('audio first')`);
    await file('#track',wavPath);await wait(`document.querySelector('#player').readyState>0`);
    await set('speed','1.5');assert.equal(await evalJS(`document.querySelector('#player').playbackRate`),1.5);
    await set('jump','1');await click('jump-go');await wait(`Math.abs(document.querySelector('#player').currentTime-1)<.06`);
    await set('mark-text','Opening note');await click('add-mark');await wait(`document.querySelector('#marks').textContent.includes('Opening note')`);
    await evalJS(`document.querySelector('#marks button[aria-label]').click()`);await wait(`document.querySelector('#marks-json').disabled`);
    await file('#marks-import',bad);await wait(`document.querySelector('#import-state').textContent.includes('different duration')`);
    await file('#marks-import',json);await wait(`document.querySelector('#marks').textContent.includes('Answer cue')`);
    await set('loop-from','0.5');await set('loop-to','0.6');await click('loop-toggle');await wait(`document.querySelector('#loop-state').textContent.includes('valid range')`);
    await set('loop-to','1.3');await click('loop-toggle');await wait(`document.querySelector('#loop-toggle').getAttribute('aria-pressed')==='true'`);await sleep(550);await click('loop-toggle');await wait(`document.querySelector('#loop-toggle').getAttribute('aria-pressed')==='false'`);
    await click('skip-back');await wait(`document.querySelector('#player').currentTime<1`);
    assert(await evalJS(`document.documentElement.scrollWidth <= innerWidth`));await evalJS(`window.scrollTo(0,0)`);await sleep(70);
    const {data}=await run('Page.captureScreenshot',{format:'png'});await writeFile(`${screenDir}/Pitch Listening ${width===390?'mobile':'desktop'}.png`,Buffer.from(data,'base64'));
    console.log(`Chromium ${width}px: local WAV, playback speed, seek, playable loop, bookmarks and import validation passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
