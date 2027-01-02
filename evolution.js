'use strict';
// Mirrors gui_evaluation_trace.py. The trace order is the record identity, including repeated architectures.
const evolutionData=(()=>{
  const datasets={'NAS101':'CIFAR-10','NAS201-C10':'CIFAR-10','NAS201-C100':'CIFAR-100','NAS201-IN16':'ImageNet16-120'};
  const opGenes=[1,3,6,10,15], edgeGenes=[2,4,5,7,8,9,11,12,13,14,16,17,18,19,20,22,23,24,25,26,27];
  const isInt=Number.isSafeInteger;
  const fieldNames=['op5_scores','edge21_scores','edge6_scores'];
  function metrics(row){
    const lw=row.lw_layerwise_scores;
    if(!lw||typeof lw!=='object')return [];
    if(fieldNames.some(k=>Array.isArray(lw[k]))){
      const names=Object.keys(row.tfi_raw_scores||{});
      return [[names.length===1?names[0]:'default',lw]];
    }
    return Object.entries(lw).filter(([,d])=>d&&fieldNames.some(k=>Array.isArray(d[k])));
  }
  function layout(ds){
    if(!Object.hasOwn(datasets,ds))throw Error('未知資料集');
    const nas101=ds==='NAS101',nodes=nas101?7:4,pairs=[];
    // Stored LW scores use destination-major order even though NAS101 tables use source-major order.
    for(let dst=1;dst<nodes;dst++)for(let src=0;src<dst;src++)pairs.push({src,dst,i:pairs.length,label:src+' → '+dst});
    const display=nas101?[...pairs].sort((a,b)=>a.src-b.src||a.dst-b.dst):pairs;
    const positions=nas101?['1','2','3','4','5']:pairs.map(p=>p.label);
    const ops=nas101?['1×1','3×3','MP']:['none','skip','1×1 conv','3×3 conv','avg pool'];
    return {nas101,nodes,pairs,display,positions,ops};
  }
  function check(arch,nas101){
    return Array.isArray(arch)&&arch.length===(nas101?28:6)&&arch.every(isInt)&&
      (nas101?arch[0]===1&&arch[21]===5&&opGenes.every(i=>arch[i]>=2&&arch[i]<=4)&&edgeGenes.every(i=>arch[i]===0||arch[i]===1)
             :arch.every(v=>v>=0&&v<=4));
  }
  function build(ds,rows){
    if(!rows.length)throw Error('找不到有效評估紀錄。');
    const schema=layout(ds),{pairs,ops,positions,nas101}=schema;
    const generations=[],stride=pairs.length+positions.length*ops.length;
    const prefix=new Uint32Array((rows.length+1)*stride);
    for(let i=0;i<rows.length;i++){
      const {arch,generation}=rows[i],offset=(i+1)*stride;
      if(!check(arch,nas101))throw Error('架構編碼與資料集不符。');
      if(isInt(generation)&&generation!==rows[i-1]?.generation)generations.push([i+1,generation]);
      prefix.copyWithin(offset,offset-stride,offset);
      for(let j=0;j<pairs.length;j++)
        prefix[offset+j]+=nas101?arch[edgeGenes[j]]:Number(arch[j]!==0);
      for(let j=0;j<positions.length;j++){
        const op=nas101?arch[opGenes[j]]-2:arch[j];
        prefix[offset+pairs.length+op*positions.length+j]++;
      }
    }
    function counts(start,end){
      if(!isInt(start)||!isInt(end)||start<1||end<start||end>rows.length)throw RangeError('範圍超出紀錄。');
      const at=k=>prefix[end*stride+k]-prefix[(start-1)*stride+k];
      return {size:end-start+1,edges:pairs.map(p=>at(p.i)),
        ops:ops.map((_,i)=>positions.map((_,j)=>at(pairs.length+i*positions.length+j)))};
    }
    return {...schema,rows,generations,counts};
  }
  async function local(file,ds,seed){
    const nas101=ds==='NAS101',rows=[];
    let stream=file.stream(),skipped=0,rest='';
    if(file.name.toLowerCase().endsWith('.gz'))stream=stream.pipeThrough(new DecompressionStream('gzip'));
    function line(raw){
      if(!raw.trim())return;
      let r;
      try{r=JSON.parse(raw)}catch{skipped++;return}
      if(!r||typeof r!=='object'){skipped++;return}
      if((r.problem_alias!=null&&r.problem_alias!==ds)||(r.dataset!=null&&r.dataset!==datasets[ds])||
         (r.problem!=null&&![nas101?'nasbench101':'nasbench201',nas101?'nas101':'nas201',ds.toLowerCase()].includes(String(r.problem).toLowerCase())))
        throw Error('檔案資料集與所選實驗不符。');
      if(r.seed!=null&&r.seed!==seed)throw Error('檔案 seed 與所選 run 不符。');
      if(!check(r.arch,nas101)||(!nas101&&((r.arch_hash!=null&&r.arch_hash!==r.arch.join(''))||
        (r.arch_key!=null&&r.arch_key!==r.arch.join(','))))){skipped++;return}
      const {arch,arch_hash,eval_index,generation,objective_values,tfi_raw_scores,lw_layerwise_scores,mss,predictor_protocol}=r;
      rows.push({arch,arch_hash,eval_index,generation,objective_values,tfi_raw_scores,lw_layerwise_scores,mss,predictor_protocol});
    }
    const reader=stream.pipeThrough(new TextDecoderStream()).getReader();
    try{
      while(true){
        const part=await reader.read();
        if(part.done)break;
        const lines=(rest+part.value).split('\n');rest=lines.pop();
        for(const raw of lines)line(raw);
      }
      line(rest);
    }finally{await reader.cancel()}
    return {...build(ds,rows),skipped,local:true};
  }
  function unpack(pack,ds,experiment,position){
    const run=pack.runs?.[position],nas101=ds==='NAS101',width=nas101?4:2;
    const evaluations=experiment.mode==='Baseline'?experiment.evaluations?.[position]:null;
    const byEvaluation=isInt(evaluations)&&evaluations>0;
    if(pack.version!==1||pack.dataset!==ds||pack.id!==experiment.id||
      run?.seed!==experiment.seeds[position]||!Array.isArray(run?.starts)||
      (byEvaluation?run.starts.length!==0:run.starts[0]?.[0]!==1))
      throw Error('演化紀錄與所選實驗不符。');
    const bytes=Uint8Array.from(atob(run.codes),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
    const n=bytes.length/width;
    if(!isInt(n)||(byEvaluation?n!==evaluations:n<experiment.budget||n>=experiment.budget+experiment.pop)||
      run.starts.some(([i,g],k)=>!isInt(i)||!isInt(g)||i>n||
      (k>0&&i<=run.starts[k-1][0])))throw Error('演化紀錄不完整。');
    const rows=[];
    let group=0;
    for(let i=0;i<n;i++){
      let arch;
      if(nas101){
        const value=view.getUint32(i*4,true);
        arch=Array(28).fill(0);arch[0]=1;arch[21]=5;
        for(let j=0;j<21;j++)arch[edgeGenes[j]]=(value>>>j)&1;
        let op=value>>>21;
        for(const pos of opGenes){arch[pos]=2+op%3;op=Math.floor(op/3)}
        if(op)throw Error('無效的 NAS101 編碼。');
      }else{
        let value=view.getUint16(i*2,true);
        arch=[];
        for(let j=0;j<6;j++){arch.push(value%5);value=Math.floor(value/5)}
        if(value)throw Error('無效的 NAS201 編碼。');
      }
      if(run.starts[group+1]?.[0]===i+1)group++;
      rows.push({arch,eval_index:i+1,generation:byEvaluation?undefined:run.starts[group][1]});
    }
    return build(ds,rows);
  }
  function match(data,detail){
    const rows=detail.rows;
    if(detail.skipped||data.rows.length!==rows.length)throw Error('本機紀錄不完整，請選擇相符的 JSONL。');
    for(let i=0;i<rows.length;i++){
      const a=data.rows[i],b=rows[i];
      if(a.eval_index!==b.eval_index||a.generation!==b.generation||a.arch.some((v,k)=>v!==b.arch[k]))
        throw Error('第 '+(i+1)+' 筆的評估位置、世代或架構與所選 run 不符。');
    }
  }
  return {build,metrics,local,opGenes,edgeGenes,unpack,match};
})();
if(typeof module!=='undefined')module.exports=evolutionData;
