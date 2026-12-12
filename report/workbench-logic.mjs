export function normalize(value){return String(value||'').replace(/\r\n?/g,'\n');}
export function lines(value){return normalize(value).split('\n').map(n=>n.trim()).filter(Boolean);}
export function terms(value){return normalize(value).toLocaleLowerCase('en').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[];}
export function difference(before,after){
  const a=lines(before),b=lines(after);
  if(a.length>300||b.length>300)throw Error('Compare up to 300 nonempty lines in each draft.');
  const scores=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)scores[i][j]=a[i]===b[j]?1+scores[i+1][j+1]:Math.max(scores[i+1][j],scores[i][j+1]);
  let i=0,j=0;const result=[];
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j])result.push({kind:'same',text:a[i++],line:++j});
    else if(i<a.length&&(j===b.length||scores[i+1][j]>=scores[i][j+1]))result.push({kind:'removed',text:a[i],line:++i});
    else result.push({kind:'added',text:b[j],line:++j});
  }
  return result;
}
export function searchLines(value,needle){
  const query=normalize(needle).trim().toLowerCase();
  if(!query)return [];
  return normalize(value).split('\n').flatMap((text,i)=>text.toLowerCase().includes(query)?[{line:i+1,text}]:[]);
}
export function repeatedPhrases(value){
  const words=terms(value), counts=new Map();
  for(let i=0;i+2<words.length;i++){
    const text=words.slice(i,i+3).join(' ');
    const prior=counts.get(text)||{count:0,end:-1};
    if(i<=prior.end)continue;
    prior.count++;prior.end=i+2;counts.set(text,prior);
  }
  return [...counts].filter(([,x])=>x.count>1).sort(([a,x],[b,y])=>y.count-x.count||a.localeCompare(b)).slice(0,15).map(([phrase,x])=>({phrase,count:x.count}));
}
export function readPlan(value,fallback=135){
  const chunks=normalize(value).trim().split(/\n\s*\n/u).filter(Boolean);
  const rate=Number(fallback);if(!Number.isFinite(rate)||rate<40||rate>350)throw Error('Use a pace from 40 to 350 words per minute.');
  let position=0;
  return chunks.map((text,i)=>{const words=terms(text).length, begin=position;position+=words*60/rate;return {number:i+1,words,begin,end:position,text};});
}
export function claimCards(value){
  const parts=normalize(value).split(/(?<=[.!?])\s+|\n+/u);
  return parts.map(text=>text.trim()).filter(text=>/\d/.test(text)).slice(0,40);
}
export function redactedCopy(value,choices){
  let source=normalize(value);
  if(choices.email)source=source.replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu,'[email removed]');
  if(choices.link)source=source.replace(/https?:\/\/[^\s<>]+/gu,'[link removed]');
  for(const phrase of lines(choices.words||'')){source=source.replaceAll(phrase,'[text removed]');}
  return source;
}
export function speakerHandoffs(value){
  return normalize(value).split('\n').flatMap((line,i)=>{const m=/^([^:\n]{1,48}):\s+(.+)$/u.exec(line.trim());return m?[{line:i+1,speaker:m[1],cue:m[2]}]:[];});
}
export function hesitationDrill(value,matches){
  const words=terms(value), requested=new Set(terms(matches));
  if(!requested.size)return [];
  return words.flatMap((word,i)=>requested.has(word)?[{word,position:i+1,context:words.slice(Math.max(0,i-3),i+4).join(' ')}]:[]).slice(0,100);
}
export function panelFeedback(value){
  const names=['clear','unclear','question','next'];
  return names.map(k=>({name:k,value:String(value[k]||'').trim()})).filter(x=>x.value).map(x=>`${x.name[0].toUpperCase()+x.name.slice(1)}\n${x.value}`).join('\n\n');
}
