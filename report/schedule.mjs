import {categories,cleanSession,order,total,overlaps,ics,readSchedule} from './schedule-logic.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
let data={version:1,sessions:[]},editing=null;
const key='pitch-coach-schedule-1';
for(const name of categories){const option=el('option',name);option.value=name;$('kind').append(option);}
try{const raw=localStorage.getItem(key);if(raw)data=readSchedule(JSON.parse(raw));}catch{$('save-state').textContent='Could not open the saved schedule. Restore from a backup if available.';}
function save(){try{localStorage.setItem(key,JSON.stringify(data));$('save-state').textContent='Schedule saved in this browser.';}catch{$('save-state').textContent='Local saving failed. Download a backup.';}}
function uid(){return crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;}
function edit(s){editing=s.id;for(const id of ['kind','date','time','minutes','goal'])$(id).value=s[id];$('add').textContent='Save rehearsal';$('cancel').hidden=false;$('goal').focus();}
function reset(){editing=null;$('goal').value='';$('add').textContent='Add rehearsal';$('cancel').hidden=true;}
$('cancel').onclick=reset;
$('add').onclick=()=>{try{const previous=data.sessions.find(s=>s.id===editing);const item=cleanSession({id:editing||uid(),kind:$('kind').value,date:$('date').value,time:$('time').value,minutes:Number($('minutes').value),goal:$('goal').value,status:previous?.status||'planned'});const sessions=previous?data.sessions.map(s=>s.id===editing?item:s):[...data.sessions,item];data=readSchedule({version:1,sessions});save();reset();draw();$('result').textContent='Rehearsal saved.';}catch(e){$('result').textContent=e.message;}};
function draw(){
  const totals=total(data.sessions), clash=overlaps(data.sessions), filter=$('filter').value;
  $('totals').textContent=Object.entries(totals).map(([status,x])=>`${status[0].toUpperCase()+status.slice(1)}: ${x.count} (${x.minutes} min)`).join(' · ');
  const show=order(data.sessions).filter(s=>!filter||s.status===filter);
  $('sessions').replaceChildren(...show.map(s=>{
    const row=el('div','');row.className='entry';row.append(el('p',`${s.date} at ${s.time} · ${s.kind} · ${s.minutes} min`));if(s.goal)row.append(el('p',s.goal));if(clash.has(s.id))row.append(el('p','Overlaps another planned slot.'));
    const state=el('label','Status'), select=el('select','');for(const status of ['planned','done','skipped']){const option=el('option',status);option.value=status;select.append(option);}select.value=s.status;select.onchange=()=>{s.status=select.value;save();draw();};state.append(select);row.append(state);
    const editButton=el('button','Edit');editButton.onclick=()=>edit(s);const remove=el('button','Remove');remove.className='secondary';remove.onclick=()=>{if(!confirm('Remove this practice slot?'))return;data.sessions=data.sessions.filter(x=>x.id!==s.id);if(editing===s.id)reset();save();draw();};row.append(editButton,remove);return row;
  }));
  $('calendar-export').disabled=!totals.planned.count;
}
$('filter').onchange=draw;
function download(name,text,type){const href=URL.createObjectURL(new Blob([text],{type}));const a=el('a','');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);}
$('calendar-export').onclick=()=>download('pitch-rehearsals.ics',ics(data.sessions),'text/calendar');
$('backup').onclick=()=>download('pitch-rehearsal-planner.json',JSON.stringify(data,null,2),'application/json');
$('import').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>128000)throw Error('Schedule backup is too large.');const candidate=readSchedule(JSON.parse(await f.text()));if(!confirm('Replace the local schedule with this backup?'))return;data=candidate;save();reset();draw();$('import-status').textContent='Schedule restored.';}catch(err){$('import-status').textContent=err.message;}};
draw();
