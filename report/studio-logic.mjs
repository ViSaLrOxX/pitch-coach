export const fields = ['title','audience','hook','problem','solution','evidence','ask','close','draft','improve','feeling','slides-draft'];
export const demoChecks = ['Show who has the problem','Show the app doing one real task','Label any fictional or sample data','Explain one technical decision','Show one known limitation honestly','End with a clear next step'];
export const settings = {rate:[40,350,135],target:[10,3600,180],lead:[0,30,3],warning:[1,300,20],speed:[8,180,35],size:[16,58,24]};
export const labels = {audience:'Audience',hook:'Hook',problem:'Problem',solution:'Solution',evidence:'Evidence',ask:'Ask',close:'Close'};
export const safeId = s => typeof s === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(s);
export function blank(){return {version:1,form:{},settings:{},takes:[],questions:[],checked:[]};}
export function intSetting(key, input){const [lo,hi,base]=settings[key]; const n=Number(input); return input!=='' && Number.isInteger(n) && n>=lo && n<=hi?n:base;}
export function countWords(str){return (str.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[]).length;}
export function budget(str, rate, seconds){const words=countWords(str), estimate=words/rate*60, cap=Math.floor(seconds*rate/60);return {words,estimate,cap,left:cap-words};}
export function clock(seconds){const n=Math.max(0,Math.floor(seconds));return String(Math.floor(n/60))+':'+String(n%60).padStart(2,'0');}
export function cueCards(form){return Object.entries(labels).map(([key,name])=>({name,text:String(form[key]||'').trim()})).filter(x=>x.text);}
export function outline(form){const title=(form.title||'Pitch outline').trim()||'Pitch outline';return title+'\n'+'='.repeat(Math.min(title.length,80))+'\n\n'+cueCards(form).map(c=>c.name+'\n'+c.text).join('\n\n')+'\n';}
const bounded=(x,max)=>typeof x==='string'&&x.length<=max;
const validSeconds=(s,cap)=>Number.isFinite(s)&&s>=0&&s<=cap;
export function decode(input){
  if(!input||input.version!==1||!input.form||Array.isArray(input.form)||typeof input.form!=='object'||!input.settings||Array.isArray(input.settings)||typeof input.settings!=='object'||!Array.isArray(input.takes)||!Array.isArray(input.questions)||input.takes.length>200||input.questions.length>200)throw Error('Not a supported Pitch Coach backup.');
  const output=blank();
  for(const key of fields){const val=input.form[key]; if(val!==undefined){if(!bounded(val,50000))throw Error('Invalid draft field.');output.form[key]=val;}}
  for(const key of Object.keys(settings))if(input.settings[key]!==undefined){const n=input.settings[key]; if(typeof n!=='number'||intSetting(key,n)!==n)throw Error('Invalid rehearsal setting.');output.settings[key]=n;}
  if(input.checked!==undefined){if(!Array.isArray(input.checked)||input.checked.length>demoChecks.length||input.checked.some(x=>!Number.isInteger(x)||x<0||x>=demoChecks.length)||new Set(input.checked).size!==input.checked.length)throw Error('Invalid demo checklist.');output.checked=[...input.checked];}
  const takeIds=new Set();
  for(const t of input.takes){if(!t||!safeId(t.id)||takeIds.has(t.id)||!validSeconds(t.seconds,86400)||!validSeconds(t.target,3600)||t.target<10||!bounded(t.title,100)||!bounded(t.note,2000)||!bounded(t.feeling,40)||!bounded(t.date,30)||!Number.isFinite(Date.parse(t.date))||!Array.isArray(t.laps)||t.laps.length>100||t.laps.some((n,i)=>!validSeconds(n,t.seconds)||(i>0&&n<t.laps[i-1])))throw Error('Invalid saved take.');takeIds.add(t.id);output.takes.push({id:t.id,seconds:t.seconds,target:t.target,title:t.title,note:t.note,feeling:t.feeling,date:t.date,laps:[...t.laps]});}
  const questionIds=new Set();
  for(const q of input.questions){if(!q||!safeId(q.id)||questionIds.has(q.id)||!bounded(q.question,240)||!q.question.trim()||!bounded(q.answer,2000))throw Error('Invalid saved question.');questionIds.add(q.id);output.questions.push({id:q.id,question:q.question,answer:q.answer});}
  return output;
}
export function csvCell(v){let s=String(v??'');if(/^\s*[=+@-]|^[\u0000-\u001f]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function takesCsv(takes){return [['Date','Title','Seconds','Time limit','Self-rating','Next change','Segment marks (seconds)'],...takes.map(t=>[t.date,t.title,t.seconds,t.target,t.feeling,t.note,t.laps.join('; ')])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
export function comparison(first, second){const rounded=n=>Math.sign(n)*Math.round(Math.abs(n));const diff=rounded(second.seconds-first.seconds);const against=t=>{const d=rounded(t.seconds-t.target);return d===0?'on target':Math.abs(d)+' seconds '+(d<0?'under target':'over target');};return `${diff===0?'Same duration':Math.abs(diff)+' seconds '+(diff<0?'shorter':'longer')} on the later take.\nEarlier: ${against(first)}. Later: ${against(second)}.`;}
export function lapTimes(laps){return laps.map((n,i)=>({at:n,length:n-(laps[i-1]||0)}));}

export function checklist(checked){return demoChecks.map((text,index)=>`[${checked.includes(index)?'x':' '}] ${text}`).join('\n')+'\n';}

export function slideList(value){return value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,40).map(x=>x.slice(0,180));}
export function slidesText(slides, marks){return slides.map((name,index)=>`${index+1}. ${name}`).join('\n')+(marks.length?'\n\nHandoffs\n'+marks.map(x=>`${clock(x.at)} · ${x.name}`).join('\n'):'')+'\n';}
