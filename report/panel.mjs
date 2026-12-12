import {criteria,template,validateReview,reviewText,panelResults} from './panel-logic.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
let reviews=[], importBusy=false;
for(const c of criteria){
  const field=node('section','');field.className='entry';field.append(node('h3',c.name),node('p',c.question));
  const label=node('label','Rating');const select=node('select','');select.id='score-'+c.id;for(const [i,text] of ['Not rated','1 Unclear','2 Emerging','3 Clear','4 Compelling'].entries()){const option=node('option',text);option.value=i?String(i):'';select.append(option);}label.append(select);
  const notes=node('label','Reviewer note');const textarea=node('textarea','');textarea.id='note-'+c.id;textarea.rows=2;textarea.maxLength=1000;notes.append(textarea);field.append(label,notes);$('criteria').append(field);
}
function capture(){const form=template();for(const key of ['title','reviewer','takeaway','question'])form[key]=$(key).value;for(const c of criteria){const value=$('score-'+c.id).value;if(value)form.scores[c.id]=Number(value);const comment=$('note-'+c.id).value;if(comment.trim())form.notes[c.id]=comment;}return validateReview(form);}
function dl(name,text,type='text/plain'){const href=URL.createObjectURL(new Blob([text],{type}));const a=node('a','');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1500);}
$('export-json').onclick=()=>dl('pitch-reviewer-card.json',JSON.stringify(capture(),null,2),'application/json');
$('export-text').onclick=()=>dl('pitch-review.txt',reviewText(capture()));
async function reviewFile(f){if(f.size>250000)throw Error('File is too large.');return validateReview(JSON.parse(await f.text()));}
$('import').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value='';if(!files.length||importBusy)return;
  const errors=[];let accepted=0;
  if(files.length>20-reviews.length){$('status').textContent='Open only enough cards to make 20 altogether.';return;}
  importBusy=true;
  for(const file of files){try{const review=await reviewFile(file);const title=reviews.find(r=>r.title)?.title;if(title&&review.title&&title.toLowerCase()!==review.title.toLowerCase())throw Error('Pitch title differs from the open group.');if(reviews.some(r=>JSON.stringify(r)===JSON.stringify(review)))throw Error('This reviewer card is already loaded.');reviews.push(review);accepted++;}catch(err){errors.push(`${file.name}: ${err.message}`);}}
  importBusy=false;
  $('status').textContent=`Opened ${accepted} card${accepted===1?'':'s'}. ${errors.join(' ')}`;draw();
};
function draw(){
  $('reviewers').replaceChildren(...reviews.map((r,i)=>{const wrap=node('div','');wrap.className='entry';const remove=node('button','Remove');remove.className='secondary';remove.setAttribute('aria-label',`Remove reviewer card ${i+1}`);remove.onclick=()=>{reviews.splice(i,1);draw();};wrap.append(node('p',r.reviewer||`Anonymous reviewer ${i+1}`),remove);return wrap;}));
  const result=panelResults(reviews);$('results').replaceChildren(...(reviews.length?result.rows:[]).map(r=>{const wrap=node('section','');wrap.className='entry';wrap.append(node('h3',r.name),node('p',r.count?`Median ${r.median} · ${r.count} rated · Range ${r.range.join('–')}`:'Not rated by anyone'));for(const n of r.notes)wrap.append(node('p',`${n.by}: ${n.text}`));return wrap;}));
  for(const name of ['questions','next'])$(name).replaceChildren(...result[name].map(r=>node('li',`${r.by}: ${r.text}`)));
  $('panel-export').disabled=!reviews.length;
}
$('panel-export').onclick=()=>{if(!reviews.length)return;const result=panelResults(reviews);const text=result.rows.map(r=>`${r.name}: ${r.count?`median ${r.median}, range ${r.range.join(' to ')}, ${r.count} rated`:'no ratings'}`).join('\n');dl('pitch-panel-notes.txt',`Panel summary\n${text}\n\n${reviews.map(reviewText).join('\n')}`);};
