'use strict';
// The published archive vectors never leave the private builder. Match the
// indicator series to the current index before handing it to the plotter.
const searchCurves=(()=>{
  const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  function decode(e,entry,refs){
    const missing={records:[],reason:'沒有相符的搜尋曲線或 batch 2 參考 Front，請確認目標組合與分數尺度。'};
    if(!entry||entry.v2!==(e.mode==='新版')||!equal(entry.axes,e.axes)||entry.limit!==1.05)return missing;
    const r=refs.find(r=>r.space==='search'&&r.projection===null&&r.batch===2&&
      r.file===entry.file&&(r.source==='v2')===entry.v2&&equal(['flops',...r.metrics].sort(),entry.axes));
    if(!r||entry.runs.length!==e.seeds.length)return missing;
    const records=[];
    for(const [id,seed,x,mx,hv,igd] of entry.runs){
      const archSeed=e.extensions?.length?seedBlocks.locate(e,records.length).archSeed:seed;
      if(id!==records.length||e.seeds[id]!==seed||!(r.counts[r.seeds.indexOf(archSeed)]>0))
        return {records:[],reason:'實驗與參考 Front 的 seed 無法配對，請更新搜尋曲線。'};
      const n=x.length;
      if(!n||![hv,igd].every(a=>a.length===n+mx.length&&a.every(Number.isFinite)))return missing;
      const record={id,seed,curve:[x,hv.slice(0,n),igd.slice(0,n)]};
      if(mx.length)record.mss_curve=[mx,hv.slice(n),igd.slice(n)];
      records.push(record);
    }
    return {records,entry,ref:r};
  }
  async function load(ds,e,refs){
    const chunk=await readJSON('search-curves/'+ds+'/'+e.id[0]+'.bin');
    const entry=chunk[e.id];
    if(!entry||!e.extensions?.length)return decode(e,entry,refs);
    const [base,...extra]=seedBlocks.split(e);
    const runs=entry.runs.slice();
    if(runs.length!==base.seeds.length)throw Error('搜尋曲線與原實驗的 run 數不符。');
    for(const b of extra){
      const part=await readJSON(experimentFile(b,'plots/'+ds+'/'+b.id+'-search.bin'));
      if(part.file!==entry.file||!equal(part.low,entry.low)||!equal(part.high,entry.high)||
         !equal(part.axes,entry.axes)||!equal(part.archSeeds,b.archSeeds)||part.runs.length!==b.seeds.length)
        throw Error('補跑的搜尋曲線與原實驗尺度或參考 Front 不符。');
      for(const [i,[local,...values]] of part.runs.entries()){
        if(local!==i)throw Error('補跑的搜尋曲線順序不符。');
        runs.push([b.start+i,...values]);
      }
    }
    return decode(e,{...entry,runs},refs);
  }
  function describe(shown){
    let legacy=0;
    const spaces=new Map();
    for(const {info,runs} of shown){
      spaces.set(info.ref.file,info);
      legacy+=runs.filter(r=>info.entry.different.includes(r.id)).length;
    }
    const labels=[],bounds=[];
    for(const {ref:r,entry:c} of spaces.values()){
      const label='obj'+c.axes.length+' · batch 2 · '+referenceName(r)+' · '+
        r.counts.filter(n=>n>0).length+'/'+r.seeds.length+' seeds · '+(c.v2?'新版':'Archive 2');
      labels.push(label);
      bounds.push(label+' ｜ '+['flops',...r.metrics].map(k=>{
        const i=c.axes.indexOf(k);
        return (k==='flops'?'FLOPs':'−'+k)+' ['+c.low[i]+', '+c.high[i]+']';
      }).join(' · '));
    }
    const mixed=spaces.size>1;
    $('searchReference').textContent='IGD 參考 Front　'+(mixed?
      spaces.size+' 組，目標或來源不同，請分組比較。各組範圍見下方說明。':labels[0]);
    const box=$('searchBounds');
    box.replaceChildren();
    for(const range of bounds){
      const p=document.createElement('p');p.textContent=range;box.append(p);
    }
    if(legacy)$('searchReference').textContent+='　'+legacy+' 個舊版 run 與舊圖分數範圍不同，採當代菁英分數。';
    return mixed;
  }
  return {load,decode,describe};
})();
