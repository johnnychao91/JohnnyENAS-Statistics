'use strict';
// Positions always refer to the full run list, even when only some seeds are checked.
const runChoices=(()=>{
  const modes=new Map([
    ['best_hv',{label:'best HV run',column:1,direction:1}],
    ['best_igd',{label:'best IGD run',column:2,direction:-1}],
    ['worst_hv',{label:'worst HV run',column:1,direction:-1}],
    ['worst_igd',{label:'worst IGD run',column:2,direction:1}],
    ['median_hv',{label:'median HV run',column:1,median:true}],
    ['median_igd',{label:'median IGD run',column:2,median:true}]
  ]);
  const valid=value=>typeof value==='string'&&(value==='all'||modes.has(value)||/^\d+$/.test(value));
  function nearestMedian(records,checked,column){
    const scores=records.map((r,i)=>checked.has(i)?r.curve?.[column]?.at(-1):null);
    const sorted=scores.filter(Number.isFinite).sort((a,b)=>a-b);
    if(!sorted.length)return [];
    // For even counts the central scores are equidistant. Compare them directly
    // so rounding the midpoint cannot change which original position wins.
    const lower=sorted[Math.floor((sorted.length-1)/2)],upper=sorted[Math.floor(sorted.length/2)];
    const position=scores.findIndex(score=>score===lower||score===upper);
    return [{...records[position],position}];
  }
  function select(records,checked,choice){
    const mode=modes.get(choice),runs=[];
    if(mode?.median)return nearestMedian(records,checked,mode.column);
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
