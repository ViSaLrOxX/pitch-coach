import {createDrill,markAnswer,prepareFollowUp} from './judge-logic.mjs';

export function judgeModel(rows,marked){
  const drill=createDrill(rows);
  const claims=new Map(drill.claims.map(item=>[item.id,item]));
  return drill.questions.map(question=>{
    const from=claims.get(question.claimId);
    return {...question,claim:from.claim,source:from.sourceRows.join(', '),rehearsed:marked.has(question.id)};
  });
}
export function judgeSheet(rows,marked){
  let drill=createDrill(rows);
  for(const question of drill.questions) if(marked.has(question.id))drill=markAnswer(drill,question.id,'rehearsed');
  return prepareFollowUp(drill);
}
