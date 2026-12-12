export const categories=['Read-through','Timed pitch','Technical demo','Audience Q&A','Peer review','Dress rehearsal'];
const day=/^\d{4}-\d{2}-\d{2}$/;
const portable=s=>/^[a-z0-9-]{1,70}$/i.test(s);
function validDay(s){if(typeof s!=='string'||!day.test(s))return false;const at=Date.parse(s+'T00:00:00Z');return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===s;}
export function cleanSession(t){
  if(!t||typeof t.id!=='string'||!portable(t.id)||!categories.includes(t.kind)||!validDay(t.date)||typeof t.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)||!Number.isInteger(t.minutes)||t.minutes<5||t.minutes>180||typeof t.goal!=='string'||t.goal.length>500||!['planned','done','skipped'].includes(t.status))throw Error('Invalid practice session.');
  const [h,m]=t.time.split(':').map(Number);if(h*60+m+t.minutes>=1440)throw Error('Choose a session that ends on the same day.');
  return {id:t.id,kind:t.kind,date:t.date,time:t.time,minutes:t.minutes,goal:t.goal.trim(),status:t.status};
}
export function order(sessions){return [...sessions].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time));}
export function total(sessions){return sessions.reduce((acc,s)=>{acc[s.status].count++;acc[s.status].minutes+=s.minutes;return acc;},{planned:{count:0,minutes:0},done:{count:0,minutes:0},skipped:{count:0,minutes:0}});}
export function overlaps(sessions){
  const timers=s=>{const [h,m]=s.time.split(':').map(Number);return h*60+m;};
  const rows=order(sessions.filter(s=>s.status==='planned'));
  const result=new Set();
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i],b=rows[j];if(a.date!==b.date||timers(a)+a.minutes<=timers(b))break;result.add(a.id);result.add(b.id);
  }
  return result;
}
const timeStamp=(d,t)=>d.replaceAll('-','')+'T'+t.replace(':','')+'00';
const escaped=s=>String(s).replaceAll('\\','\\\\').replace(/[\r\n]+/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
function fold(s){const encoder=new TextEncoder(),parts=[];let line='',bytes=0;for(const ch of s){const n=encoder.encode(ch).length;if(bytes+n>75){parts.push(line);line=' ';bytes=1;}line+=ch;bytes+=n;}parts.push(line);return parts.join('\r\n');}
export function ics(sessions,now=new Date()){
  const stamp=now.toISOString().split('.')[0].replace(/[:-]/g,'')+'Z';
  const entries=order(sessions).filter(s=>s.status==='planned').map(cleanSession);
  const out=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Pitch Coach//Rehearsal Planner//EN','CALSCALE:GREGORIAN'];
  for(const s of entries){out.push('BEGIN:VEVENT',`UID:${s.id}@pitch-coach.local`,`DTSTAMP:${stamp}`,`DTSTART:${timeStamp(s.date,s.time)}`,`DURATION:PT${s.minutes}M`,`SUMMARY:${escaped(s.kind)}`,`DESCRIPTION:${escaped(s.goal)}`,'END:VEVENT');}
  out.push('END:VCALENDAR');return out.map(fold).join('\r\n')+'\r\n';
}
export function readSchedule(data){if(!data||data.version!==1||!Array.isArray(data.sessions)||data.sessions.length>100)throw Error('Not a rehearsal schedule backup.');const rows=data.sessions.map(cleanSession);if(new Set(rows.map(s=>s.id)).size!==rows.length)throw Error('Duplicate rehearsal entries.');return {version:1,sessions:order(rows)};}
