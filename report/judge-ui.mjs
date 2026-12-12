import {judgeModel,judgeSheet} from './judge-adapter.mjs';
import {byId as $,element as el,textDownload} from './drill-export.mjs';

const key='pitch-coach-judge-1';
let claims=[], marked=new Set(), current=null;
const status=text=>{$('claim-status').textContent=text;};
function persist(){
  try {localStorage.setItem(key,JSON.stringify({claims,marked:[...marked]}));return true;}
  catch {status('Browser storage is unavailable. Download the follow-up sheet before closing.');return false;}
}
try {
  const saved=localStorage.getItem(key);
  if(saved){
    if(saved.length>300000)throw new RangeError('Saved drill is too large.');
    const parsed=JSON.parse(saved);
    if(!Array.isArray(parsed.claims)||!Array.isArray(parsed.marked)||parsed.marked.length>100)throw new TypeError('Invalid saved drill.');
    judgeModel(parsed.claims,new Set());
    claims=parsed.claims;marked=new Set(parsed.marked.filter(x=>typeof x==='string'&&x.length<=2500));
  }
} catch {status('Saved judge drill could not be opened.');}
function draw(rebuild=true){
  current=judgeModel(claims,marked);
  if(rebuild){
    $('claim-list').replaceChildren(...claims.map((item,i)=>{
      const row=el('div','');row.className='drill-claim';
      const details=el('p',item.claim);
      const remove=el('button','Remove');remove.className='secondary';remove.setAttribute('aria-label',`Remove claim ${i+1}`);
      remove.onclick=()=>{claims=claims.filter((_,j)=>i!==j);marked.clear();draw();if(persist())status('Claim removed. Rehearsal marks reset because the source list changed.');};
      row.append(details,remove);return row;
    }));
    $('judge-questions').replaceChildren(...current.map(question=>{
      const row=el('div','');row.className='drill-question';
      const title=el('p',question.text), source=el('p',`From claim ${question.source}: ${question.claim}`);
      const label=el('label','');const check=document.createElement('input');check.type='checkbox';check.checked=question.rehearsed;
      check.onchange=()=>{check.checked?marked.add(question.id):marked.delete(question.id);draw(false);persist();};
      label.append(check,document.createTextNode(' Answer rehearsed'));label.setAttribute('aria-label',`Answer rehearsed: ${question.text}`);
      row.append(title,source,el('p',question.practice),label);return row;
    }));
  }
  $('judge-summary').textContent=current.length?judgeSheet(claims,marked):'No claims added yet.';
  $('export-judge').disabled=!current.length;
}
$('add-claim').onclick=()=>{
  try {
    const item=Object.fromEntries(['claim','evidence','limitation'].map(id=>[id,$(id).value.trim()]));
    if(!/[^\s\p{Default_Ignorable_Code_Point}]/u.test(item.claim))throw new RangeError('Enter a claim before adding it.');
    const next=[...claims,item];
    if(next.length>12)throw new RangeError('The drill holds up to 12 claims.');
    judgeModel(next,marked);claims=next;
    for(const id of ['claim','evidence','limitation'])$(id).value='';
    draw();if(persist())status('Claim added.');
  } catch(error){status(error.message);}
};
$('export-judge').onclick=()=>textDownload('pitch-judge-follow-up.txt',judgeSheet(claims,marked));
draw();
