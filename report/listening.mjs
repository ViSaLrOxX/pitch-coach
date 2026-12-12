import {timeText,offset,validLoop,loadBookmarks,marksText} from './listening-logic.mjs';
const $=id=>document.getElementById(id);
const audio=$('player');
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
let url=null,marks=[],loop=null;
const duration=()=>Number.isFinite(audio.duration)?audio.duration:Infinity;
function stopLoop(){loop=null;$('loop-toggle').textContent='Play loop';$('loop-toggle').setAttribute('aria-pressed','false');}
function draw(){for(const id of ['skip-back','skip-forward','jump-go','loop-from-now','loop-to-now','loop-toggle','add-mark'])$(id).disabled=!url||audio.readyState<1;$('marks-save').disabled=$('marks-json').disabled=!marks.length;}
function seek(n){if(url&&offset(n)!==null&&audio.readyState>0)audio.currentTime=Math.min(n,duration());}
function clearMedia(){stopLoop();audio.pause();audio.removeAttribute('src');audio.load();audio.hidden=true;if(url)URL.revokeObjectURL(url);url=null;marks=[];$('loop-from').value=$('loop-to').value=$('jump').value='';$('loop-state').textContent=$('import-state').textContent='';drawMarks();}
function drawMarks(){
  $('marks').replaceChildren(...marks.map((m,i)=>{const row=node('div','');row.className='entry';const stamp=node('button',timeText(m.time));stamp.onclick=()=>seek(m.time);const remove=node('button','Remove');remove.className='secondary';remove.setAttribute('aria-label',`Remove bookmark ${i+1}`);remove.onclick=()=>{marks.splice(i,1);drawMarks();};row.append(stamp,remove,node('p',m.note||'Bookmark'));return row;}));draw();
}
function download(name,text,type='text/plain'){const href=URL.createObjectURL(new Blob([text],{type}));const a=node('a','');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1200);}
$('track').onchange=e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(f.size>250*1024*1024){$('file-state').textContent='Choose a recording smaller than 250 MB.';return;}
  if(marks.length&&!confirm('Changing recordings clears the bookmarks on this page. Continue?'))return;
  clearMedia();url=URL.createObjectURL(f);audio.src=url;audio.hidden=false;audio.playbackRate=Number($('speed').value);$('file-state').textContent=`Opening ${f.name}…`;draw();
};
audio.onloadedmetadata=()=>{$('file-state').textContent=Number.isFinite(audio.duration)?`Length: ${timeText(audio.duration)}.`:'Recording opened. Duration unavailable.';draw();};
audio.onerror=()=>{if(url){clearMedia();$('file-state').textContent='This recording could not be opened by the browser. Try WAV or MP3.';}};
$('speed').onchange=()=>{audio.playbackRate=Number($('speed').value);};
$('skip-back').onclick=()=>seek(Math.max(0,audio.currentTime-5));
$('skip-forward').onclick=()=>seek(audio.currentTime+5);
$('jump-go').onclick=()=>{const n=offset($('jump').value);if(n!==null)seek(n);};
$('loop-from-now').onclick=()=>{$('loop-from').value=audio.currentTime.toFixed(2);stopLoop();};
$('loop-to-now').onclick=()=>{$('loop-to').value=audio.currentTime.toFixed(2);stopLoop();};
for(const id of ['loop-from','loop-to'])$(id).oninput=()=>{stopLoop();$('loop-state').textContent='';};
$('loop-toggle').onclick=async()=>{
  const a=$('loop-from').value,b=$('loop-to').value;
  if(loop){stopLoop();$('loop-state').textContent='Loop off.';return;}
  if(!validLoop(a,b,duration())){$('loop-state').textContent='Set a valid range of at least 0.25 seconds within the recording.';return;}
  const selected={start:Number(a),end:Number(b)};
  loop=selected;seek(selected.start);
  try{await audio.play();if(loop!==selected)return;$('loop-toggle').textContent='Stop loop';$('loop-toggle').setAttribute('aria-pressed','true');$('loop-state').textContent=`Looping ${timeText(loop.start)} to ${timeText(loop.end)}.`;}
  catch{if(loop!==selected)return;stopLoop();$('loop-state').textContent='Playback could not start.';}
};
const wrap=()=>{if(loop&&audio.currentTime>=loop.end)seek(loop.start);};
audio.ontimeupdate=wrap;
audio.onended=()=>{if(loop){seek(loop.start);audio.play().catch(stopLoop);}};
$('add-mark').onclick=()=>{if(!url||audio.readyState<1)return;if(marks.length>=200){$('file-state').textContent='Bookmark list full.';return;}marks.push({time:Math.min(duration(),Number(audio.currentTime.toFixed(2))),note:$('mark-text').value.trim()});marks.sort((a,b)=>a.time-b.time);$('mark-text').value='';drawMarks();};
$('marks-save').onclick=()=>{if(marks.length)download('pitch-listening-notes.txt',marksText(marks));};
$('marks-json').onclick=()=>{if(marks.length)download('pitch-listening-bookmarks.json',JSON.stringify({version:1,duration:Number.isFinite(audio.duration)?audio.duration:null,marks},null,2),'application/json');};
$('marks-import').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(!url||audio.readyState<1){$('import-state').textContent='Open the matching audio first.';return;}
  const current=url;
  try{if(f.size>256000)throw Error('Bookmark file is too large.');const parsed=loadBookmarks(JSON.parse(await f.text()),duration());if(url!==current)return;if(marks.length&&!confirm('Replace these bookmarks with the imported set?'))return;marks=parsed;drawMarks();$('import-state').textContent=`Loaded ${marks.length} bookmarks.`;}
  catch(e){$('import-state').textContent=e.message;}
};
addEventListener('pagehide',clearMedia);drawMarks();
