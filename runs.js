'use strict';
// Positions always refer to the full run list, even when only some seeds are checked.
const runChoices=(()=>{
  const modes=new Map([
    ['best_hv',{label:'best HV run',column:1,direction:1}],
    ['best_igd',{label:'best IGD run',column:2,direction:-1}],
    ['worst_hv',{label:'worst HV run',column:1,direction:-1}],
    ['worst_igd',{label:'worst IGD run',column:2,direction:1}]
  ]);
  const valid=value=>typeof value==='string'&&(value==='all'||modes.has(value)||/^\d+$/.test(value));
  function select(records,checked,choice){
    const mode=modes.get(choice),runs=[];
    let best=-Infinity;
    for(const [position,r] of records.entries()){
      if(!checked.has(position))continue;
      if(mode){
        const score=r.curve?.[mode.column]?.at(-1);
        if(!Number.isFinite(score)||mode.direction*score<=best)continue;
        best=mode.direction*score;
        runs.length=0;
      }else if(choice!=='all'&&position!==Number(choice))continue;
      runs.push({...r,position});
    }
    return runs;
  }
  return {modes,valid,select};
})();
