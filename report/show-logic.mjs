export const fresh=()=>({version:1,title:'',minutes:3,buffer:15,steps:[],evidence:[],risks:[]});
const value=(s,n)=>typeof s==='string'&&s.length<=n;
const minmax=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const required=(s,n)=>value(s,n)&&s.trim().length>0;
export function validateRun(data){
  if(!data||data.version!==1||!value(data.title,120)||!minmax(data.minutes,1,90)||!minmax(data.buffer,0,3600)||!Array.isArray(data.steps)||!Array.isArray(data.evidence)||!Array.isArray(data.risks)||[data.steps,data.evidence,data.risks].some(x=>x.length>50))throw Error('Invalid run plan.');
  const result={...fresh(),title:data.title.trim(),minutes:data.minutes,buffer:data.buffer};
  result.steps=data.steps.map((r,i)=>{if(!r||!required(r.title,120)||!value(r.owner,80)||!value(r.cue,500)||!minmax(r.seconds,1,5400))throw Error(`Invalid run step ${i+1}.`);return {title:r.title.trim(),owner:r.owner.trim(),cue:r.cue.trim(),seconds:r.seconds};});
  result.evidence=data.evidence.map((r,i)=>{if(!r||!required(r.claim,300)||!value(r.source,500)||!['unverified','checked','remove'].includes(r.status))throw Error(`Invalid evidence card ${i+1}.`);return {claim:r.claim.trim(),source:r.source.trim(),status:r.status};});
  result.risks=data.risks.map((r,i)=>{if(!r||!required(r.risk,120)||!required(r.fallback,500)||!value(r.owner,80)||!['pending','tried'].includes(r.status))throw Error(`Invalid fallback ${i+1}.`);return {risk:r.risk.trim(),fallback:r.fallback.trim(),owner:r.owner.trim(),status:r.status};});
  return result;
}
export function timetable(x){const run=validateRun(x);let position=0;const rows=run.steps.map(step=>{const start=position;position+=step.seconds;return {...step,start,end:position};});const total=run.minutes*60;return {total,seconds:position,buffer:run.buffer,net:total-position-run.buffer,rows};}
export function readiness(run){return {unverified:run.evidence.filter(x=>x.status==='unverified').length,uncheckedFallbacks:run.risks.filter(x=>x.status==='pending').length,removed:run.evidence.filter(x=>x.status==='remove').length};}
const stamp=n=>`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;
export function rundownText(run){
  const x=validateRun(run),time=timetable(x);
  return [x.title||'Demo run',`Time limit ${stamp(time.total)} · buffer ${stamp(time.buffer)} · ${Math.abs(time.net)}s ${time.net<0?'over':'available'}`,'','Run of show',...time.rows.map((r,i)=>`${i+1}. ${stamp(r.start)} to ${stamp(r.end)}: ${r.title} | ${r.owner||'Unassigned'}${r.cue?' | '+r.cue:''}`),'','Fallbacks',...x.risks.map(r=>`${r.risk}: ${r.fallback} (${r.owner||'Unassigned'}; ${r.status})`),'','Evidence to verify',...x.evidence.map(e=>`${e.status}: ${e.claim}${e.source?' | '+e.source:''}`)].join('\n')+'\n';
}
export function ownerBrief(run,owner){
  const key=owner.trim().toLowerCase();if(!key)return '';
  const time=timetable(run),name=(r)=>r.owner.toLowerCase()===key;
  const segments=time.rows.filter(name),fallbacks=validateRun(run).risks.filter(name);
  if(!segments.length&&!fallbacks.length)return '';
  return [`Run briefing for ${owner.trim()}`,run.title||'Untitled demo','',...segments.map(r=>`${stamp(r.start)}–${stamp(r.end)} ${r.title}${r.cue?': '+r.cue:''}`),...fallbacks.map(r=>`Fallback if ${r.risk}: ${r.fallback}`)].join('\n')+'\n';
}
