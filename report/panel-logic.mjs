export const criteria=[{id:'problem',name:'Problem',question:'Can you say who has the problem and why it matters?'},{id:'solution',name:'Solution',question:'Can you explain what changed for the user?'},{id:'evidence',name:'Evidence',question:'Do the demo and claims support the pitch?'},{id:'ask',name:'Next step',question:'Do you know what the speaker wants the audience to do?'},{id:'delivery',name:'Delivery',question:'Was the order easy to follow?'}];
export const template=()=>({version:1,reviewer:'',title:'',scores:{},notes:{},takeaway:'',question:''});
const text=(s,n)=>{if(typeof s!=='string'||s.length>n)throw Error('Invalid review text.');return s.trim();};
export function validateReview(r){
  if(!r||r.version!==1||!r.scores||typeof r.scores!=='object'||Array.isArray(r.scores)||!r.notes||typeof r.notes!=='object'||Array.isArray(r.notes))throw Error('Not a Pitch Coach review.');
  const out=template();
  for(const [k,n] of [['reviewer',80],['title',120],['takeaway',1500],['question',1000]])out[k]=text(r[k],n);
  for(const {id} of criteria){
    if(r.scores[id]!==undefined){const v=r.scores[id];if(!Number.isInteger(v)||v<1||v>4)throw Error('Review scores must be 1 to 4.');out.scores[id]=v;}
    if(r.notes[id]!==undefined)out.notes[id]=text(r.notes[id],1000);
  }
  return out;
}
export function reviewText(r){
  const x=validateReview(r);
  const out=[x.title||'Pitch review',`Reviewer: ${x.reviewer||'Anonymous'}`,'Scale: 1 = unclear; 2 = emerging; 3 = clear; 4 = compelling.'];
  for(const {id,name} of criteria)out.push(`${name}: ${x.scores[id]??'not rated'}${x.notes[id]?' | '+x.notes[id]:''}`);
  if(x.takeaway)out.push(`Most useful next change: ${x.takeaway}`);
  if(x.question)out.push(`Unanswered question: ${x.question}`);
  return out.join('\n')+'\n';
}
export function panelResults(reviews){
  if(!Array.isArray(reviews)||reviews.length>20)throw Error('Compare up to 20 reviews.');
  const source=reviews.map(validateReview);
  const rows=criteria.map(({id,name})=>{
    const values=source.flatMap(r=>r.scores[id]===undefined?[]:[r.scores[id]]).sort((a,b)=>a-b);
    const mid=Math.floor(values.length/2);
    return {name,count:values.length,median:values.length?(values[mid]+values[Math.ceil(values.length/2)-1])/2:null,range:values.length?[values[0],values.at(-1)]:null,notes:source.flatMap(r=>r.notes[id]?[{by:r.reviewer||'Anonymous',text:r.notes[id]}]:[])};
  });
  return {rows,questions:source.flatMap(r=>r.question?[{by:r.reviewer||'Anonymous',text:r.question}]:[]),next:source.flatMap(r=>r.takeaway?[{by:r.reviewer||'Anonymous',text:r.takeaway}]:[])};
}
