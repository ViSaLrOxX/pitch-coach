import {tags,deck,validateDeck,eligible,choose,summary,sheet} from './deck-logic.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const savedKey='pitch-coach-qa-deck-1';
let store=deck(),used=[],picked=null,editing=null,answerStart=null,events=[],activeReview=null;
for(const name of tags)for(const id of ['topic','filter-topic']){const option=el('option',name);option.value=name;$(id).append(option);}
function download(name,text,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=el('a','');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function resetEdit(){editing=null;for(const id of ['question','cue'])$(id).value='';$('save').textContent='Add question';$('cancel-edit').hidden=true;}
function resetPick(){picked=null;used=[];answerStart=null;activeReview=null;$('picked').textContent='No question yet';$('picked-cue').textContent='';$('picked-cue').hidden=true;$('show-cue').textContent='Show cue';$('remaining').textContent='';$('practice-status').textContent='';$('self-rate').value='';drawState();}
function drawState(){const running=answerStart!==null;$('draw').disabled=running;$('start-answer').disabled=!picked||running||activeReview!==null;$('finish-answer').disabled=!running;$('show-cue').disabled=!picked||running;$('self-rate').disabled=activeReview===null;}
function edit(i){const card=store.cards[i];editing=i;for(const id of ['question','cue','topic','difficulty','seconds'])$(id).value=card[id];$('save').textContent='Save changes';$('cancel-edit').hidden=false;$('question').focus();}
function saveDeck(){try{localStorage.setItem(savedKey,JSON.stringify(store));}catch{}}
function drawDeck(){
  $('deck').replaceChildren(...store.cards.map((c,i)=>{const row=el('div','');row.className='entry';const editButton=el('button','Edit');editButton.onclick=()=>edit(i);const remove=el('button','Remove');remove.className='secondary';remove.onclick=()=>{if(!confirm('Remove this question from the deck?'))return;store.cards.splice(i,1);saveDeck();resetEdit();drawDeck();used=[];};row.append(el('p',`${c.question} · ${c.topic} · ${c.seconds}s`),editButton,remove);return row;}));
}
$('save').onclick=()=>{
  const candidate={question:$('question').value,cue:$('cue').value,topic:$('topic').value,difficulty:Number($('difficulty').value),seconds:Number($('seconds').value)};
  const cards=[...store.cards]; if(editing===null)cards.push(candidate);else cards[editing]=candidate;
  try{store=validateDeck({version:1,cards});saveDeck();$('deck-status').textContent=editing===null?'Question added.':'Question updated.';used=[];resetEdit();drawDeck();}catch(e){$('deck-status').textContent=e.message;}
};
$('cancel-edit').onclick=resetEdit;
$('draw').onclick=()=>{
  const options=eligible(store.cards,$('filter-topic').value,Number($('filter-difficulty').value));
  const result=choose(options,used,picked?store.cards.indexOf(picked):null);
  if(result.index===null){resetPick();$('practice-status').textContent='No questions match this filter.';return;}
  picked=store.cards[result.index];used=result.used;activeReview=null;$('self-rate').value='';$('picked').textContent=picked.question;$('picked').focus();$('picked-cue').textContent=picked.cue||'No cue written.';$('picked-cue').hidden=true;$('show-cue').textContent='Show cue';$('remaining').textContent='';$('practice-status').textContent=`${picked.topic} · ${picked.seconds}s answer limit.`;drawState();
};
for(const id of ['filter-topic','filter-difficulty'])$(id).onchange=()=>{used=[];};
$('show-cue').onclick=()=>{$('picked-cue').hidden=!$('picked-cue').hidden;$('show-cue').textContent=$('picked-cue').hidden?'Show cue':'Hide cue';};
$('start-answer').onclick=()=>{if(!picked||answerStart!==null)return;answerStart=performance.now();$('picked-cue').hidden=true;$('show-cue').textContent='Show cue';drawState();tick();};
function tick(){if(answerStart===null)return;const left=picked.seconds-(performance.now()-answerStart)/1000;$('remaining').textContent=left>=0?`${Math.ceil(left)}s left`:`${Math.ceil(-left)}s over`;}
setInterval(tick,150);
$('finish-answer').onclick=()=>{
  if(answerStart===null)return;
  const used=(performance.now()-answerStart)/1000;answerStart=null;
  events.push({question:picked.question,topic:picked.topic,used,target:picked.seconds,selfRating:''});activeReview=events.length-1;$('practice-status').textContent=`Answered in ${used.toFixed(1)}s (target ${picked.seconds}s).`;$('remaining').textContent='';drawState();drawStats();
};
$('self-rate').onchange=()=>{if(activeReview!==null){events[activeReview].selfRating=$('self-rate').value;drawStats();}};
function drawStats(){
  const data=summary(events);$('result-summary').textContent=data.performed?`${data.performed} timed answers, ${data.onTime} within the chosen limit.`:'No timed answers yet.';
  $('topic-results').replaceChildren(...Object.entries(data.topics).map(([name,r])=>el('p',`${name}: ${r.count} answered, ${r.over} over time, ${r.needsWork} marked revisit (${r.rated} self-rated).`)));
  $('log-save').disabled=!events.length;
}
$('log-save').onclick=()=>{if(events.length)download('pitch-qa-practice.json',JSON.stringify(events,null,2),'application/json');};
$('deck-save').onclick=()=>download('pitch-question-deck.json',JSON.stringify(store,null,2),'application/json');
$('question-sheet').onclick=()=>{if(store.cards.length)download('pitch-questions.txt',sheet(store.cards));};
$('answer-sheet').onclick=()=>{if(store.cards.length)download('pitch-questions-with-cues.txt',sheet(store.cards,true));};
$('deck-import').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>512000)throw Error('Deck file is too large.');const parsed=validateDeck(JSON.parse(await file.text()));if((store.cards.length||answerStart!==null)&&!confirm('Replace the current deck and end any active answer?'))return;store=parsed;saveDeck();resetEdit();resetPick();drawDeck();$('import-status').textContent=`Opened ${store.cards.length} questions.`;}catch(err){$('import-status').textContent=err.message;}
};
try{const stored=localStorage.getItem(savedKey);if(stored)store=validateDeck(JSON.parse(stored));}catch{$('deck-status').textContent='Could not read the saved deck. You can import a backup instead.';}
resetPick();drawDeck();drawStats();
