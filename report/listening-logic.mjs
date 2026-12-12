export function timeText(seconds){const n=Math.round(seconds*10);return `${Math.floor(n/600)}:${String(Math.floor(n/10)%60).padStart(2,'0')}.${n%10}`;}
export function offset(input){if(input===null||input===''||typeof input==='boolean')return null;const n=Number(input);return Number.isFinite(n)&&n>=0&&n<=86400?n:null;}
export function validLoop(start,end,duration){return offset(start)!==null&&offset(end)!==null&&Number(end)-Number(start)>=.25&&(!Number.isFinite(duration)||Number(end)<=duration);}
export function loadBookmarks(payload,duration){
  if(!payload||payload.version!==1||!Array.isArray(payload.marks)||payload.marks.length>200)throw Error('Not a supported Pitch Coach bookmark file.');
  if(payload.duration!==null&&(typeof payload.duration!=='number'||offset(payload.duration)===null))throw Error('Invalid recording duration.');
  if(Number.isFinite(duration)&&payload.duration!==null&&Math.abs(payload.duration-duration)>.25)throw Error('These bookmarks are for a recording of a different duration.');
  const limit=Number.isFinite(duration)?duration:payload.duration;
  return payload.marks.map((m,i)=>{if(!m||typeof m.time!=='number'||offset(m.time)===null||(limit!==null&&m.time>limit+.05)||typeof m.note!=='string'||m.note.length>250)throw Error(`Invalid bookmark ${i+1}.`);return {time:limit!==null?Math.min(m.time,limit):m.time,note:m.note};}).sort((a,b)=>a.time-b.time);
}
export function marksText(marks){return marks.map(({time,note})=>`${timeText(time)} ${note||'Bookmark'}`).join('\n')+'\n';}
