'use strict';
// Encrypted columnar sidecars. Only the requested coordinates become point arrays.
// The shared table holds display coordinates plus common, exact search scores.
// Every evaluation keeps its own row. Repeated table indices are intentional.
const evaluationHistory=(()=>{
  const validation=['test_error','flops','n_params'];
  const cache=new Map();
  let bytes=0;
  function binary(path){
    const hit=cache.get(path);
    if(hit){cache.delete(path);cache.set(path,hit);return hit.promise}
    const item={size:0};
    item.promise=decompress(path,secret).then(r=>r.arrayBuffer()).then(buffer=>{
      item.size=buffer.byteLength;bytes+=item.size;
      for(const [name,entry] of cache){
        if(bytes<=48*1024*1024)break;
        if(entry.size){bytes-=entry.size;cache.delete(name)}
      }
      return buffer;
    }).catch(error=>{cache.delete(path);throw error});
    cache.set(path,item);
    return item.promise;
  }
  function project(table,buffer,ds,axes,run,keys,val){
    const [version,id,seed,n]=new Uint32Array(buffer,0,4);
    const base=16+4*(n+n%2);
    const common=ds==='NAS101'?['flops']:['flops','synflow','logsynflow','jacov','naswot'];
    const m=table.byteLength/8/(3+common.length);
    if(version!==1||id!==run.id||seed!==run.seed||!n||!Number.isInteger(m)||!m||
       buffer.byteLength!==base+8*n*axes.length)throw Error('評估歷程與所選 run 不符。');
    const indices=new Uint32Array(buffer,16,n),shared=new Float64Array(table);
    const columns=keys.map(key=>{
      const column=val?validation.indexOf(key):axes.indexOf(key);
      if(column<0)return null;
      const fallback=common.indexOf(key);
      const offset=val?column*m:fallback<0?-1:(3+fallback)*m;
      const local=val?null:new Float64Array(buffer,base+column*n*8,n);
      return i=>local&&Number.isFinite(local[i])?local[i]:offset<0?NaN:shared[offset+indices[i]];
    });
    if(columns.includes(null))return {pts:[],count:0};
    const pts=Array.from(indices,(row,i)=>{
      const point=columns.map(read=>read(i));
      if(row>=m||!point.every(Number.isFinite))throw Error('評估歷程的座標不完整。');
      return point;
    });
    return {pts,count:n};
  }
  async function load(data,ds,keys,val,rev,progress){
    const jobs=data.flatMap(({e,runs})=>runs.map(run=>({e,run})));
    progress.max+=jobs.length;
    let failed=0;
    for(let i=0;i<jobs.length;i+=6){
      if(rev!==state.revision)return;
      await Promise.all(jobs.slice(i,i+6).map(async({e,run})=>{
        const {block}=seedBlocks.locate(e,run.physicalPosition??run.position);
        const prefix=experimentFile(block,'evaluations/'+ds+'/');
        const table=prefix+'table-'+(ds==='NAS101'?0:run.seed)+'.bin';
        try{
          const [shared,values]=await Promise.all([binary(table),binary(prefix+block.id+'-'+run.id+'.bin')]);
          if(rev===state.revision)run.history=project(shared,values,ds,e.axes,run,keys,val);
        }catch(error){failed++;console.warn('評估歷程讀取失敗',e.id,run.position,error)}
        if(rev===state.revision)progress.value++;
      }));
    }
    return failed;
  }
  return {load,project};
})();
