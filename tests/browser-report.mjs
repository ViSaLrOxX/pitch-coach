import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
const root = process.argv[2] || process.cwd();
const screenDir = process.env.PITCH_SCREEN_DIR || '/tmp';
const profile = await mkdtemp('/tmp/pitch-chrome-');
const chrome = spawn('google-chrome', ['--headless','--no-sandbox','--disable-gpu','--remote-debugging-port=9231', '--user-data-dir='+profile,'about:blank'], {stdio:['ignore','ignore','pipe']});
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
  const local='file://'+root+'/report/index.html';
  const fb=root+'/report/feedback.json', tr=root+'/report/transcript.json';
  const bad='/tmp/pitch-invalid.json'; await writeFile(bad,'{');
  const wrong='/tmp/pitch-wrong-transcript.json'; await writeFile(wrong,'{"duration_seconds":1,"segments":[]}');
  for(const width of [390, 1280]) {
    await run('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:940,deviceScaleFactor:1,mobile:false});
    await open('http://127.0.0.1:8893/');
    await wait(`!document.querySelector('#trWrap').hidden`);
    console.log(await evalJS(`[innerWidth,document.documentElement.scrollWidth,document.querySelectorAll(".seg").length,document.querySelector("#sampleBadge").hidden,document.querySelector("#inputBadge").hidden]`));
    assert(await evalJS(`document.querySelector('#sampleBadge').hidden && !document.querySelector('#inputBadge').hidden && document.documentElement.scrollWidth <= innerWidth && document.querySelectorAll('.seg').length===22`));
    assert(await evalJS(`Math.abs(parseFloat(document.querySelectorAll('.track span')[1].style.left) - 5/178*100)<.01`));
    const {data}=await run('Page.captureScreenshot',{format:'png'});
    await writeFile(`${screenDir}/Pitch Coach ${width===390?'mobile':'desktop'} preview.png`,Buffer.from(data,'base64'));
    await open(local);
    await file('#fbFile',bad); await wait(`!document.querySelector('#feedbackError').hidden`);
    await file('#fbFile',fb); await wait(`!document.querySelector('#report').hidden && document.querySelector('#feedbackError').hidden`);
    await file('#trFile',wrong); await wait(`!document.querySelector('#transcriptError').hidden`);
    assert(await evalJS(`document.querySelector('#trWrap').hidden`));
    await file('#trFile',tr); await wait(`!document.querySelector('#trWrap').hidden && document.querySelector('#transcriptError').hidden`);
    await open(local+'#reverse');
    await run('Page.reload'); await sleep(200);
    await file('#trFile',tr); await file('#fbFile',fb); await wait(`!document.querySelector('#trWrap').hidden`);
    console.log(`Chromium ${width}px: bundled real report on labeled fictional input, auto-paired transcript, absolute timeline, no overflow, invalid-file recovery, mismatch, both picker orders passed`);
  }
  assert.deepEqual(errors,[]);
} finally { ws?.close(); chrome.kill(); await sleep(150); await rm(profile,{recursive:true,force:true}); }
