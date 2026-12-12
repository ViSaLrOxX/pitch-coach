import {connectAgenda} from "./agenda-ui.mjs";
import {connectRecording} from "./recording.js";
import {fields,settings,blank,intSetting,budget,clock,cueCards,outline,decode,takesCsv,comparison,lapTimes,demoChecks,checklist,slideList,slidesText} from './studio-logic.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
const key='pitch-coach-studio-1';
let state=blank(), cards=[], cardIndex=0, chosenQuestion=null, questionRound=[], selected=new Set(), dialogAction=null;
let timer={phase:'ready',from:0,offset:0,countdown:0,target:180,laps:[]};
let agendaUi=null;
let slides=[], slideCursor=0, slideMarks=[];
let scrolling=false, priorFrame=0, scrollAt=0;
const clockStarted=p=>p==='running'||p==='paused';
const elapsed=()=>timer.offset+(timer.phase==='running'?(performance.now()-timer.from)/1000:0);
const activeLimit=()=>clockStarted(timer.phase)||timer.phase==='countdown'?timer.target:setting('target');
function setting(name){return intSetting(name,$(name).value);}
function uid(){return crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;}
function save(){try{localStorage.setItem(key,JSON.stringify(state));$('storage').textContent='Local autosave is on.';return true;}catch{$('storage').textContent='Local autosave unavailable. Download a backup before closing.';return false;}}
function inputs(){for(const id of fields)state.form[id]=$(id).value;for(const id of Object.keys(settings))state.settings[id]=setting(id);}
function restore(){for(const id of fields)$(id).value=state.form[id]||'';for(const id of Object.keys(settings))$(id).value=state.settings[id]??settings[id][2];$('prompter-text').style.fontSize=setting('size')+'px';drawBudget();drawTakes();drawQuestions();drawChecks();agendaUi?.refresh();agendaUi?.showTrend();}
function download(filename,text,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=node('a','');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);}
function drawBudget(){const b=budget($('draft').value,setting('rate'),setting('target'));$('budget').textContent=`${b.words} words · estimated ${clock(Math.ceil(b.estimate))} · budget ${b.cap} words\n${b.left>=0?b.left+' words left at this pace':Math.abs(b.left)+' words over budget at this pace'}`;}
try{const raw=localStorage.getItem(key);if(raw)state=decode(JSON.parse(raw));$('storage').textContent='Drafts and takes stay in this browser.';}catch{$('storage').textContent='Saved data could not be opened. Your new work can be downloaded as a backup.';}
for(const id of [...fields,...Object.keys(settings)])$(id).addEventListener('input',()=>{inputs();drawBudget();agendaUi?.refresh();$('prompter-text').style.fontSize=setting('size')+'px';save();});
$('outline').onclick=()=>{inputs();cards=cueCards(state.form);cardIndex=0;drawCard();};
function drawCard(){const c=cards[cardIndex];$('cards').hidden=false;$('card-heading').textContent=c?`${cardIndex+1} of ${cards.length}: ${c.name}`:'Add a section to create a cue card';$('card-text').textContent=c?.text||'';$('prev').disabled=cardIndex===0;$('next').disabled=cardIndex+1>=cards.length;$('card-heading').focus();}
$('prev').onclick=()=>{cardIndex--;drawCard();};
$('next').onclick=()=>{cardIndex++;drawCard();};
$('outline-save').onclick=()=>{inputs();download('pitch-outline.txt',outline(state.form));};
$('draft-save').onclick=()=>download('practice-script.txt',$('draft').value);
function start(){if(timer.phase!=='ready')return;const lead=setting('lead');timer.target=setting('target');timer.countdown=performance.now()+lead*1000;timer.phase=lead?'countdown':'running';timer.from=performance.now();drawTimer();}
function resetTimer(){timer={phase:'ready',from:0,offset:0,countdown:0,target:setting('target'),laps:[]};drawLaps();drawTimer();}
function drawTimer(){const now=performance.now();if(timer.phase==='countdown'&&now>=timer.countdown){timer.from=timer.countdown;timer.phase='running';}
  const seconds=elapsed(), remaining=activeLimit()-seconds, countdown=timer.phase==='countdown';
  $('elapsed').textContent=countdown?String(Math.ceil((timer.countdown-now)/1000)):clock(seconds);
  $('progress').max=activeLimit();$('progress').value=Math.min(seconds,activeLimit());
  const text=timer.phase==='ready'?'Ready':countdown?'Get ready':timer.phase==='paused'?'Paused':remaining<0?'Time limit passed':remaining<=setting('warning')?'Approaching the time limit':'Rehearsal running';
  if($('timer-message').textContent!==text)$('timer-message').textContent=text;
  $('start').disabled=timer.phase!=='ready';$('pause').disabled=!clockStarted(timer.phase);$('pause').textContent=timer.phase==='paused'?'Resume':'Pause';$('lap').disabled=timer.phase!=='running'||timer.laps.length>=100;$('finish').disabled=!clockStarted(timer.phase);$('slide-mark').disabled=timer.phase!=='running'||slideMarks.length>=100;
}
function drawLaps(){ $('laps').replaceChildren(...lapTimes(timer.laps).map((lap,i)=>node('li',`Part ${i+1}: ${clock(lap.at)} elapsed · ${clock(lap.length)} since last mark`))); }
$('start').onclick=start;
$('pause').onclick=()=>{if(timer.phase==='running'){timer.offset=elapsed();timer.phase='paused';}else if(timer.phase==='paused'){timer.from=performance.now();timer.phase='running';}drawTimer();};
$('reset').onclick=()=>{if(timer.phase==='ready')return;ask('Discard this unsaved rehearsal?',resetTimer);};
$('lap').onclick=()=>{if(timer.phase!=='running'||timer.laps.length>=100)return;timer.laps.push(Math.round(elapsed()*10)/10);drawLaps();};
$('finish').onclick=()=>{if(!clockStarted(timer.phase))return;if(state.takes.length>=200){$('take-status').textContent='Take list full. Download a backup or remove a take first.';return;}const seconds=Math.min(86400,Math.round(elapsed()*10)/10);state.takes.unshift({id:uid(), seconds,target:timer.target,title:$('title').value.trim().slice(0,100),note:$('improve').value.trim().slice(0,2000),feeling:$('feeling').value,date:new Date().toISOString(),laps:timer.laps.filter(x=>x<=seconds)});save();$('take-status').textContent='Take added. Select two takes to compare.';resetTimer();drawTakes();};
setInterval(drawTimer,100);
function stopScroll(){scrolling=false;$('roll').textContent='Play scroll';}
function frame(now){if(!scrolling)return;const box=$('prompter-text');scrollAt+=Math.min(80,now-priorFrame)*setting('speed')/1000;box.scrollTop=scrollAt;priorFrame=now;if(Math.ceil(box.scrollTop+box.clientHeight)>=box.scrollHeight)stopScroll();else requestAnimationFrame(frame);}
$('prompter-load').onclick=()=>{stopScroll();const text=$('draft').value.trim();$('prompter-text').textContent=text||'Add a script before opening the prompter.';$('prompter-text').scrollTop=0;$('roll').disabled=!text;$('roll-home').disabled=!text;$('prompter-text').focus();};
$('roll').onclick=()=>{const box=$('prompter-text');if(scrolling){stopScroll();return;}if(Math.ceil(box.scrollTop+box.clientHeight)>=box.scrollHeight)box.scrollTop=0;scrolling=true;priorFrame=performance.now();scrollAt=box.scrollTop;$('roll').textContent='Pause scroll';requestAnimationFrame(frame);};
$('roll-home').onclick=()=>{stopScroll();$('prompter-text').scrollTop=0;};
function focusMode(on){document.body.classList.toggle('focus',on);$('focus').setAttribute('aria-pressed',String(on));$('focus').textContent=on?'Exit focus mode':'Focus mode';if(on)$('prompter-text').focus();else $('focus').focus();}
$('focus').onclick=()=>focusMode(!document.body.classList.contains('focus'));
addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('focus'))focusMode(false);});
function ask(question, callback){const dlg=$('confirm');if(dlg.open)return;dialogAction=callback;$('prompt').textContent=question;dlg.returnValue='';dlg.showModal();}
$('confirm').addEventListener('cancel',()=>{dialogAction=null;});
$('confirm').querySelector('form').addEventListener('submit',e=>{e.preventDefault();const action=dialogAction;dialogAction=null;$('confirm').close();if(e.submitter?.value==='confirm')action?.();});
function drawTakes(){if(!state.takes.length)$('take-list').replaceChildren(node('p','No takes yet. Run the timer and finish a take.'));else $('take-list').replaceChildren(...state.takes.map(t=>{const row=node('div','');row.className='entry';const label=node('label','');const check=document.createElement('input');check.type='checkbox';check.checked=selected.has(t.id);check.setAttribute('aria-label',`Compare ${t.title||'untitled take'} ${t.date}`);check.onchange=()=>{if(check.checked&&selected.size>=2){check.checked=false;$('take-status').textContent='Clear one selection before adding another.';return;}check.checked?selected.add(t.id):selected.delete(t.id);$('take-status').textContent='';drawComparison();};const desc=node('span',`${t.title||'Untitled take'} · ${clock(t.seconds)} · ${new Date(t.date).toLocaleString()}`);label.append(check,desc);row.append(label);if(t.feeling)row.append(node('p',t.feeling));if(t.note)row.append(node('p','Next time: '+t.note));if(t.laps.length)row.append(node('p','Segment marks: '+t.laps.map(clock).join(', ')));const remove=node('button','Delete take');remove.className='secondary';remove.onclick=()=>ask('Delete this saved take?',()=>{state.takes=state.takes.filter(x=>x.id!==t.id);selected.delete(t.id);save();drawTakes();});row.append(remove);return row;}));drawComparison();agendaUi?.showTrend();}
function drawComparison(){const entries=state.takes.filter(t=>selected.has(t.id)).sort((a,b)=>new Date(a.date)-new Date(b.date));$('comparison').textContent=entries.length===2?comparison(...entries):'';agendaUi?.showSplits(entries);}
$('take-csv').onclick=()=>{if(state.takes.length)download('pitch-takes.csv',takesCsv(state.takes),'text/csv');else $('take-status').textContent='There are no takes to export.';};
function drawQuestions(){const q=state.questions.find(q=>q.id===chosenQuestion);$('current-question').textContent=q?.question||'';$('current-answer').textContent=q?.answer||'No cue recorded.';$('current-answer').hidden=true;$('reveal').disabled=!q;$('reveal').textContent='Show answer cue';$('question-list').replaceChildren(...state.questions.map(q=>{const row=node('div','');row.className='entry';row.append(node('p',q.question));const btn=node('button','Remove question');btn.className='secondary';btn.onclick=()=>ask('Remove this question and its cue?',()=>{state.questions=state.questions.filter(item=>item.id!==q.id);if(chosenQuestion===q.id)chosenQuestion=null;save();drawQuestions();});row.append(btn);return row;}));}
$('add-question').onclick=()=>{const question=$('question').value.trim(),answer=$('answer').value.trim();if(!question){$('question-status').textContent='Enter a question first.';return;}if(state.questions.length>=200){$('question-status').textContent='Question list full.';return;}if(state.questions.some(q=>q.question.toLowerCase()===question.toLowerCase())){$('question-status').textContent='That question is already saved.';return;}state.questions.push({id:uid(),question,answer});$('question').value='';$('answer').value='';$('question-status').textContent='Question added.';questionRound=[];save();drawQuestions();};
$('draw-question').onclick=()=>{if(!state.questions.length){$('question-status').textContent='Add at least one question first.';return;}let available=state.questions.filter(q=>!questionRound.includes(q.id));if(!available.length){questionRound=[];available=state.questions.filter(q=>state.questions.length===1||q.id!==chosenQuestion);}chosenQuestion=available[Math.floor(Math.random()*available.length)].id;questionRound.push(chosenQuestion);$('question-status').textContent='Answer aloud, then reveal the cue.';drawQuestions();};
$('reveal').onclick=()=>{$('current-answer').hidden=!$('current-answer').hidden;$('reveal').textContent=$('current-answer').hidden?'Show answer cue':'Hide answer cue';};
$('backup-save').onclick=()=>{inputs();download('pitch-coach-backup.json',JSON.stringify(state,null,2),'application/json');};
function resetView(){agendaUi?.reset();selected.clear();chosenQuestion=null;questionRound=[];cards=[];cardIndex=0;$('cards').hidden=true;slides=[];slideCursor=0;slideMarks=[];$('slides-result').hidden=true;resetTimer();stopScroll();$('prompter-text').textContent='Load your practice script to start.';$('roll').disabled=true;$('roll-home').disabled=true;for(const id of ['question','answer','question-status','take-status']){if('value' in $(id))$(id).value='';else $(id).textContent='';}restore();}
$('backup-import').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>16*1024*1024)throw Error('Backup file exceeds 16 MB.');const imported=decode(JSON.parse(await f.text()));ask('Replace the saved drafts, questions and takes with this backup?',()=>{state=imported;resetView();$('backup-state').textContent=save()?'Backup restored.':'Backup opened for this session only.';});}catch(err){$('backup-state').textContent='Could not restore: '+err.message;}};
$('clear').onclick=()=>ask('Clear this browser’s drafts, takes and questions? Export a backup first if you want to keep them.',()=>{try{localStorage.removeItem(key);}catch{$('backup-state').textContent='Browser storage could not be cleared.';return;}state=blank();resetView();$('backup-state').textContent='Saved studio data cleared.';});
function drawSlides(){
  $('slides-result').hidden=!slides.length;
  if(!slides.length)return;
  $('slides-status').textContent=`${slideCursor+1} of ${slides.length}: ${slides[slideCursor]}`;
  $('slide-prev').disabled=slideCursor===0;
  $('slide-next').disabled=slideCursor===slides.length-1;
  $('slide-marks').replaceChildren(...slideMarks.map(x=>node('li',`${clock(x.at)} · ${x.name}`)));
}
$('slides-build').onclick=()=>{slides=slideList($('slides-draft').value);slideCursor=0;slideMarks=[];drawSlides();};
$('slide-prev').onclick=()=>{if(slideCursor>0)slideCursor--;drawSlides();};
$('slide-next').onclick=()=>{if(slideCursor+1<slides.length)slideCursor++;drawSlides();};
$('slide-mark').onclick=()=>{if(!slides.length||timer.phase!=='running'||slideMarks.length>=100)return;slideMarks.push({name:slides[slideCursor],at:elapsed()});drawSlides();};
$('slides-export').onclick=()=>{const ordered=slides.length?slides:slideList($('slides-draft').value);if(ordered.length)download('pitch-slide-run.txt',slidesText(ordered,slideMarks));};
function drawChecks(){
  $('check-list').replaceChildren(...demoChecks.map((n,i)=>{const label=node('label','');const input=document.createElement('input');input.type='checkbox';input.checked=state.checked.includes(i);input.onchange=()=>{state.checked=input.checked?[...state.checked,i]:state.checked.filter(x=>x!==i);$('check-count').textContent=`${state.checked.length} of ${demoChecks.length} checked`;save();};label.append(input,node('span',n));return label;}));
  $('check-count').textContent=`${state.checked.length} of ${demoChecks.length} checked`;
}
$('checks-export').onclick=()=>download('pitch-demo-checklist.txt',checklist(state.checked));
restore();drawTimer();

connectRecording(ask);

agendaUi=connectAgenda({readState:()=>state,setting,download});
