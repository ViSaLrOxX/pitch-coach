import {allocateAgenda,compareSplits,formatCues,nextPractice,timingTrend} from './rehearsal-tools.mjs';
import {cueCards,clock,demoChecks} from './studio-logic.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const oneLine=s=>String(s||'').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ').trim().slice(0,1900);
export function connectAgenda({readState,setting,download}){
  let entries=[], agenda=[], practice='';
  $('agenda').hidden=false;$('next-plan').hidden=false;
  function refresh(){
    const originalWeights=new Map(entries.map(({item,weight})=>[item.name,weight.value]));
    const cards=cueCards(readState().form).filter(x=>x.name!=='Audience');
    if(entries.length===cards.length&&entries.every((e,i)=>e.item.name===cards[i].name&&e.item.text===cards[i].text))return;
    entries=cards.map(item=>{
      const label=node('label',item.name+' weight');
      const weight=document.createElement('input');weight.type='number';weight.min='0';weight.max='100';weight.step='1';weight.value=originalWeights.get(item.name)||'1';weight.oninput=clear;
      label.append(weight);
      return {label,weight,item};
    });
    $('agenda-inputs').replaceChildren(...entries.map(x=>x.label));clear();
  }
  function clear(){agenda=[];$('agenda-save').disabled=true;$('agenda-result').textContent=entries.length?'':'Complete one outline section to budget its time.';}
  $('agenda-calc').onclick=()=>{
    refresh();
    if(!entries.length)return;
    try{
      const sections=entries.map(({item,weight})=>{if(weight.value===''||!weight.validity.valid)throw Error('Use weights from 0 to 100.');return {name:item.name,weight:Number(weight.value)};});
      agenda=allocateAgenda(setting('target'),sections);
      $('agenda-result').textContent=agenda.map(x=>`${x.name}: ${clock(x.start)} to ${clock(x.end)} (${x.seconds}s)`).join('\n');
      $('agenda-save').disabled=!agenda.some(x=>x.seconds>0);
    }catch(e){clear();$('agenda-result').textContent=e.message;}
  };
  $('agenda-save').onclick=()=>{
    const cues=agenda.flatMap((x,i)=>{const value=oneLine(entries[i].item.text);return x.seconds>0&&value?[{at:x.start,text:`${x.name}: ${value}`}]:[];});
    if(cues.length)download('pitch-timed-cues.txt',formatCues(cues)+'\n');
  };
  $('plan-next').onclick=()=>{
    const state=readState(); const latest=state.takes[0];
    const missed=latest&&latest.seconds>latest.target?`Latest rehearsal ran ${Math.round((latest.seconds-latest.target)*10)/10} seconds over target.`:'';
    practice=nextPractice({improvement:oneLine(state.form.improve||latest?.note),missedTarget:missed,outline:demoChecks.map((name,i)=>({name,checked:state.checked.includes(i)}))});
    $('next-result').textContent=practice;$('plan-save').disabled=!practice;
  };
  $('plan-save').onclick=()=>{if(practice)download('next-pitch-rehearsal.txt',practice+'\n');};
  function showTrend(){
    const takes=readState().takes.slice().reverse().map(t=>({elapsed:t.seconds,target:t.target}));
    const result=timingTrend(takes);
    $('trend-result').textContent=result.count<2?'Save at least two timed takes to see a trend.':`${result.count} recent takes · average ${Math.round(result.meanRatio*100)}% of target time.\n${String(result.targetDistance).replaceAll('-',' ')}. Timing does not assess quality.`;
  }
  function showSplits(takes){
    $('split-review').textContent='';
    if(takes.length!==2||!takes.some(t=>t.laps.length))return;
    const result=compareSplits(...takes.map(t=>t.laps));
    $('split-review').textContent=result.parts.map(p=>{
      const i=p.part;const delta=p.deltaSeconds;
      return delta===null?`Mark ${i}: not comparable`:`Mark ${i}: ${delta===0?'no time change':Math.round(Math.abs(delta)*10)/10+'s '+(delta>0?'longer':'shorter')}`;
    }).join('\n')+'\nCompare only if you used the same marks in the same order.';
  }
  $('target').addEventListener('input',clear);
  refresh();showTrend();
  return {refresh,showTrend,showSplits,reset:()=>{practice='';$('next-result').textContent='';$('plan-save').disabled=true;clear();}};
}
