import {difference,searchLines,repeatedPhrases,readPlan,claimCards,redactedCopy,speakerHandoffs,hesitationDrill,panelFeedback} from './workbench-logic.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const target=()=>$('after').value;
let delta='', preview='';
function download(filename,text){const url=URL.createObjectURL(new Blob([text],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function show(prefix,note,items){$(prefix+'-note').textContent=note;$(prefix==='search'?'search-results':'run-list').replaceChildren(...items.map(n=>node('li',n)));}
function clearDiff(){$('diff-list').replaceChildren();$('diff-summary').textContent='';delta='';$('draft-diff-save').disabled=true;}
function clearPreview(){$('preview-output').textContent='';preview='';$('export').disabled=true;}
$('before').addEventListener('input',clearDiff);
$('after').addEventListener('input',()=>{clearDiff();clearPreview();show('search','',[]);show('run','',[]);});
for(const id of ['mask','emails','urls'])$(id).addEventListener('input',clearPreview);
$('compare-drafts').onclick=()=>{
  clearDiff();
  try{
    const result=difference($('before').value,target());const changes=result.filter(x=>x.kind!=='same');
    const format=x=>`${x.kind==='added'?'Added':'Removed'} ${x.line}: ${x.text}`;
    $('diff-summary').textContent=changes.length?`${changes.filter(x=>x.kind==='added').length} added, ${changes.filter(x=>x.kind==='removed').length} removed (line by line).`:'No changes to nonempty lines.';
    $('diff-list').replaceChildren(...changes.map(x=>{const li=node('li',format(x));li.className=x.kind;return li;}));
    delta=changes.map(format).join('\n');$('draft-diff-save').disabled=!changes.length;
  }catch(e){$('diff-summary').textContent=e.message;}
};
$('draft-diff-save').onclick=()=>{if(delta)download('pitch-draft-changes.txt',delta+'\n');};
$('find').onclick=()=>{const hits=searchLines(target(),$('query').value);show('search',`${hits.length} matching lines.`,hits.slice(0,100).map(x=>`Line ${x.line}: ${x.text}`));};
$('repeat').onclick=()=>{const hits=repeatedPhrases(target());show('search',hits.length?'Repeated three-word phrases. Repetition may be intentional.':'No repeated three-word phrases found.',hits.map(x=>`${x.count}× ${x.phrase}`));};
$('drill').onclick=()=>{const hits=hesitationDrill(target(),$('word-list').value);show('search',hits.length?'Matches are written words, not measured hesitation.':'No matches for your custom word list.',hits.map(x=>`Word ${x.position} (${x.word}): ${x.context}`));};
$('read-plan').onclick=()=>{try{const plan=readPlan(target(),$('pace').value);show('run',plan.length?'Estimates assume a constant reading pace and no pauses.':'Add a draft first.',plan.slice(0,100).map(p=>`Paragraph ${p.number}: ${p.begin.toFixed(1)}–${p.end.toFixed(1)} seconds, ${p.words} words.`));}catch(e){show('run',e.message,[]);}};
$('claims').onclick=()=>{const claims=claimCards(target());show('run',claims.length?'Check these passages against your sources. Numbers are detected, not fact-checked.':'No numeric passages found.',claims);};
$('handoffs').onclick=()=>{const turns=speakerHandoffs(target());show('run',turns.length?'Speaker labels must start a line and end with a colon and a space.':'No speaker labels found. Start a line with a name, colon, space and cue.',turns.slice(0,100).map(x=>`${x.speaker} (line ${x.line}): ${x.cue}`));};
$('preview').onclick=()=>{preview=redactedCopy(target(),{email:$('emails').checked,link:$('urls').checked,words:$('mask').value});$('preview-output').textContent=preview||'Your draft is empty.';$('export').disabled=!preview;};
$('export').onclick=()=>{if(preview)download('pitch-script-review-copy.txt',preview+'\n');};
$('review-save').onclick=()=>{const values=Object.fromEntries(['clear','unclear','question','next'].map(key=>[key,$(key+'-note').value]));const text=panelFeedback(values);$('review-status').textContent=text?'Notes downloaded.':'Add at least one audience note.';if(text)download('pitch-audience-notes.txt',text+'\n');};
