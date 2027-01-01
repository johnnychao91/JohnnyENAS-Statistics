'use strict';
// Physical files retain local run IDs. The picker uses positions across all blocks.
const seedBlocks=(()=>{
  function split(e){
    const extra=e.extensions??[];
    let offset=e.seeds.length-extra.reduce((n,b)=>n+b.archSeeds.length,0);
    if(offset<=0)throw Error('缺少原實驗的 run。');
    const blocks=[{...e,seeds:e.seeds.slice(0,offset),start:0}];
    for(const b of extra){
      blocks.push({...e,...b,start:offset,seeds:e.seeds.slice(offset,offset+b.archSeeds.length)});
      offset+=b.archSeeds.length;
    }
    return blocks;
  }
  function locate(e,pos){
    const block=split(e).find(b=>pos>=b.start&&pos<b.start+b.seeds.length);
    if(!block)throw Error('找不到對應的 run。');
    const local=pos-block.start;
    return {block,local,archSeed:block.archSeeds?.[local]??e.seeds[pos]};
  }
  async function records(ds,e){
    const parts=await Promise.all(split(e).map(async b=>{
      const rows=await readJSON(experimentFile(b,'plots/'+ds+'/'+b.id+'.bin'));
      if(rows.length!==b.seeds.length||rows.some((r,i)=>r.seed!==b.seeds[i]))
        throw Error('實驗清單與繪圖資料的 seed 不一致，請重新整理。');
      return rows;
    }));
    return parts.flat();
  }
  return {split,locate,records};
})();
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
