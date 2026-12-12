export const tags=['Problem','Solution','Evidence','Feasibility','Demo','Next step','Other'];
export const deck=()=>({version:1,cards:[]});
const line=(s,max)=>typeof s==='string'&&s.length<=max;
export function validateDeck(data){
  if(!data||data.version!==1||!Array.isArray(data.cards)||data.cards.length>200)throw Error('Not a supported question deck.');
  const seen=new Set();
  return {version:1,cards:data.cards.map((item,i)=>{
    if(!item||!line(item.question,240)||!item.question.trim()||!line(item.cue,1500)||!tags.includes(item.topic)||!Number.isInteger(item.difficulty)||item.difficulty<1||item.difficulty>3||!Number.isInteger(item.seconds)||item.seconds<10||item.seconds>300)throw Error(`Question ${i+1} has invalid settings.`);
    const question=item.question.trim(),key=question.toLowerCase();
    if(seen.has(key))throw Error(`Duplicate question at entry ${i+1}.`);seen.add(key);
    return {question,cue:item.cue.trim(),topic:item.topic,difficulty:item.difficulty,seconds:item.seconds};
  })};
}
export function eligible(cards,topic,difficulty){return cards.flatMap((c,i)=>(!topic||c.topic===topic)&&(!difficulty||c.difficulty===difficulty)?[i]:[]);}
export function choose(indices,used,previous,random=Math.random){
  const available=indices.filter(i=>!used.includes(i));
  const pool=available.length?available:indices.filter(i=>indices.length===1||i!==previous);
  const index=pool[Math.min(pool.length-1,Math.max(0,Math.floor(random()*pool.length)))];
  return {index:index??null,used:available.length?[...used,index]:(index===undefined?[]:[index])};
}
export function summary(events){
  const records=events.filter(x=>Number.isFinite(x.used)&&x.used>=0&&Number.isFinite(x.target)&&x.target>0);
  const topics=Object.create(null);
  for(const r of records){if(!tags.includes(r.topic))continue;const bucket=topics[r.topic]??={count:0,over:0,rated:0,needsWork:0};bucket.count++;if(r.used>r.target)bucket.over++;if(r.selfRating){bucket.rated++;if(r.selfRating==='revisit')bucket.needsWork++;}}
  return {performed:records.length,onTime:records.filter(r=>r.used<=r.target).length,topics};
}
export function sheet(cards,answers=false){return cards.map((c,i)=>`${i+1}. ${c.question} [${c.topic}; ${c.seconds}s]${answers&&c.cue?'\n   Cue: '+c.cue:''}`).join('\n\n')+'\n';}
