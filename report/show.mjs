import {fresh,validateRun,timetable,readiness,rundownText,ownerBrief} from './show-logic.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const key='pitch-coach-show-1';
let current=fresh(),editing=null;
try{const s=localStorage.getItem(key);if(s)current=validateRun(JSON.parse(s));}catch{$('saved').textContent='Could not open your saved run. You can restore a backup.';}
function save(){try{localStorage.setItem(key,JSON.stringify(current));$('saved').textContent='Saved in this browser.';}catch{$('saved').textContent='Local storage unavailable. Download a backup before closing.';}}
function update(next){current=validateRun(next);save();draw();}
function date(n){return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;}
function button(text,handler,secondary=false){const b=node('button',text);b.onclick=handler;if(secondary)b.className='secondary';return b;}
function row(parts){const div=node('div','');div.className='entry';div.append(...parts);return div;}
function clearEdit(){editing=null;for(const id of ['step','owner','cue'])$(id).value='';$('seconds').value=30;$('add-step').textContent='Add step';$('cancel-step').hidden=true;}
function draw(){
  const timing=timetable(current);$('budget').textContent=`${date(timing.seconds)} scheduled + ${date(timing.buffer)} buffer / ${date(timing.total)} total.\n${Math.abs(timing.net)} seconds ${timing.net<0?'over budget':'available'}.`;
  $('steps').replaceChildren(...timing.rows.map((r,i)=>row([node('p',`${date(r.start)} to ${date(r.end)} · ${r.title} · ${r.owner||'Unassigned'}`),...(r.cue?[node('p',r.cue)]:[]),button('Edit',()=>{editing=i;$('step').value=r.title;$('owner').value=r.owner;$('seconds').value=r.seconds;$('cue').value=r.cue;$('add-step').textContent='Save step';$('cancel-step').hidden=false;$('step').focus();}),button('Move up',()=>move(i,-1),true),button('Move down',()=>move(i,1),true),button('Remove',()=>remove('steps',i),true)])));
  $('evidence').replaceChildren(...current.evidence.map((r,i)=>row([node('p',r.claim),...(r.source?[node('p',r.source)]:[]),statusControl('evidence',i,r.status,{unverified:'Unverified',checked:'Checked by me',remove:'Remove from pitch'}),button('Remove card',()=>remove('evidence',i),true)])));
  $('risks').replaceChildren(...current.risks.map((r,i)=>row([node('p',`${r.risk} → ${r.fallback}`),node('p',r.owner||'Unassigned'),statusControl('risks',i,r.status,{pending:'Not tested',tried:'Practiced by me'}),button('Remove fallback',()=>remove('risks',i),true)])));
  const {unverified,uncheckedFallbacks,removed}=readiness(current);$('readiness').textContent=`${unverified} unchecked claims · ${uncheckedFallbacks} unpracticed fallbacks · ${removed} claims marked for removal.`;
}
function move(i,by){const steps=[...current.steps],dest=i+by;if(dest<0||dest>=steps.length)return;[steps[i],steps[dest]]=[steps[dest],steps[i]];clearEdit();update({...current,steps});}
function remove(group,i){if(!confirm('Remove this item from the run plan?'))return;if(group==='steps')clearEdit();update({...current,[group]:current[group].filter((_,index)=>index!==i)});}
function statusControl(group,index,value,options){const label=node('label','Status');const s=node('select','');for(const [k,n] of Object.entries(options)){const o=node('option',n);o.value=k;s.append(o);}s.value=value;s.onchange=()=>update({...current,[group]:current[group].map((r,i)=>i===index?{...r,status:s.value}:r)});label.append(s);return label;}
function setHeader(){$('run-title').value=current.title;$('minutes').value=current.minutes;$('buffer').value=current.buffer;}
for(const id of ['run-title','minutes','buffer'])$(id).onchange=()=>{
  if(!$('minutes').validity.valid||!$('buffer').validity.valid||!$('minutes').value||$('buffer').value===''){$('step-status').textContent='Enter minutes from 1 to 90 and a buffer from 0 to 3600 seconds.';setHeader();return;}
  try{update({...current,title:$('run-title').value,minutes:Number($('minutes').value),buffer:Number($('buffer').value)});$('step-status').textContent='';}catch(e){$('step-status').textContent=e.message;}
};
$('add-step').onclick=()=>{const steps=[...current.steps];const item={title:$('step').value,owner:$('owner').value,seconds:Number($('seconds').value),cue:$('cue').value};if(editing===null)steps.push(item);else steps[editing]=item;try{update({...current,steps});clearEdit();$('step-status').textContent='Step saved.';}catch(e){$('step-status').textContent=e.message;}};
$('cancel-step').onclick=clearEdit;
$('add-claim').onclick=()=>{try{update({...current,evidence:[...current.evidence,{claim:$('claim').value,source:$('source').value,status:'unverified'}]});$('claim').value=$('source').value='';$('evidence-status').textContent='Evidence card added.';}catch(e){$('evidence-status').textContent=e.message;}};
$('add-risk').onclick=()=>{try{update({...current,risks:[...current.risks,{risk:$('risk').value,fallback:$('fallback').value,owner:$('fallback-owner').value,status:'pending'}]});$('risk').value=$('fallback').value=$('fallback-owner').value='';$('risk-status').textContent='Fallback added.';}catch(e){$('risk-status').textContent=e.message;}};
function download(name,text,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=node('a','');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('export').onclick=()=>download('pitch-run-of-show.txt',rundownText(current));
$('brief').onclick=()=>{const text=ownerBrief(current,$('brief-owner').value);$('brief-status').textContent=text?'Speaker briefing downloaded.':'No steps or fallbacks assigned to that speaker.';if(text)download('pitch-speaker-brief.txt',text);};
$('save-json').onclick=()=>download('pitch-run-backup.json',JSON.stringify(current,null,2),'application/json');
$('import').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>512000)throw Error('Run plan file is too large.');const data=validateRun(JSON.parse(await file.text()));if(!confirm('Replace the current run plan with this backup?'))return;update(data);setHeader();clearEdit();$('import-status').textContent='Run plan restored.';}catch(err){$('import-status').textContent=err.message;}};
setHeader();draw();
