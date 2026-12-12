import {advanceWarmup,coachingCard,createWarmup} from './delivery-logic.mjs';
import {byId as $,textDownload} from './drill-export.mjs';

let card='', phase=createWarmup([]), ticker=null;
const value=id=>$(id).value;
const opener=end=>({text:value(`opener-${end}`),benefitLine:value(`line-${end}`)===''?null:Number(value(`line-${end}`)),locale:document.documentElement.lang});
for (const id of ['opener-a','opener-b','line-a','line-b','rate','change']) $(id).addEventListener('input',()=>{
  card=''; $('save-card').disabled=true; $('coaching').textContent='';
});
$('compare').onclick=()=>{
  try {
    const wpm=Number(value('rate'));
    if(!Number.isInteger(wpm)||wpm<40||wpm>350)throw new RangeError('Enter a whole speaking pace between 40 and 350.');
    const result=coachingCard({before:opener('a'),after:opener('b'),wpm,change:value('change')});
    card=result;
    $('coaching').textContent=card;
    $('save-card').disabled=false;
  } catch(error) { $('coaching').textContent=error.message; }
};
$('save-card').onclick=()=>textDownload('pitch-coaching-card.txt',card);
const now=()=>Math.floor(performance.now());
const stop=()=>{clearInterval(ticker);ticker=null;};
function render(){
  const busy=phase.status==='running'||phase.status==='paused';
  $('routine').disabled=busy;
  $('warm-start').disabled=busy;
  $('warm-toggle').disabled=!busy;
  $('warm-reset').disabled=phase.status==='ready'||phase.status==='empty';
  $('warm-toggle').textContent=phase.status==='paused'?'Resume':'Pause';
  const label=busy?`${phase.status==='paused'?'Paused: ':''}${phase.currentStep.label} · step ${phase.index+1} of ${phase.steps.length}`:phase.status==='complete'?'Routine finished.':'Ready';
  if($('warm-phase').textContent!==label)$('warm-phase').textContent=label;
  $('warm-clock').textContent=busy?`${Math.ceil(phase.stepRemainingMs/1000)} s`:'';
}
function act(action){
  phase=advanceWarmup(phase,action,now());
  if(phase.status==='running'&&ticker===null)ticker=setInterval(()=>act('tick'),125);
  if(phase.status!=='running')stop();
  render();
}
$('warm-start').onclick=()=>{
  try {
    const steps=value('routine').split(/\r?\n/u).map(x=>x.trim()).filter(Boolean).map((line,i)=>{
      const match=/^([^|]+)\|\s*(\d+)$/u.exec(line);
      if(!match)throw new RangeError(`Line ${i+1}: use a step name, |, and a whole number of seconds.`);
      return {label:match[1].trim(),durationMs:1000*Number(match[2])};
    });
    if(!steps.length)throw new RangeError('Add at least one warm-up step.');
    phase=createWarmup(steps);act('start');
  } catch(error){$('warm-phase').textContent=error.message;}
};
$('warm-toggle').onclick=()=>act(phase.status==='paused'?'resume':'pause');
$('warm-reset').onclick=()=>act('reset');
