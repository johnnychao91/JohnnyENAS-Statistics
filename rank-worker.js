'use strict';
// 0 marks a missing observation. All other codes preserve relative order and ties.
importScripts('./vault.js');
async function chunk(dataset,start,key) {
  const response = await decompress('ranks/'+dataset+'/'+start+'.bin',key);
  return new Uint16Array(await response.arrayBuffer());
}
function prepare(values) {
  const n = values.length, order = Array.from({length:n},(_,i)=>i);
  order.sort((a,b)=>values[a]-values[b]);
  const rank = new Float64Array(n), ends=[];
  let ties=0, squares=0;
  for (let i=0,j; i<n; i=j) {
    j=i+1;
    while(j<n && values[order[j]]===values[order[i]]) j++;
    const len=j-i, centered=(i+j-n)/2;
    for(let k=i;k<j;k++) rank[order[k]]=centered;
    ties+=len*(len-1)/2;
    squares+=len*centered*centered;
    ends.push(j);
  }
  return {values,order,rank,ends,squares,den:n*(n-1)/2-ties};
}
function pair(a,b,tree) {
  const n=a.rank.length;
  if(n<3 || !a.den || !b.den) return null;
  // Accumulate concordant minus discordant pairs. Delay insertion of each x tie block.
  tree.fill(0);
  let numerator=0, covariance=0, start=0;
  for (const end of a.ends) {
    for(let i=start;i<end;i++) {
      const idx=a.order[i], v=b.values[idx];
      let less=0, le=0;
      for(let t=v-1;t;t-=t&-t) less+=tree[t];
      for(let t=v;t;t-=t&-t) le+=tree[t];
      numerator+=less+le-start;
      covariance+=a.rank[idx]*b.rank[idx];
    }
    for(let i=start;i<end;i++) {
      for(let t=b.values[a.order[i]];t<tree.length;t+=t&-t) tree[t]++;
    }
    start=end;
  }
  return [numerator/Math.sqrt(a.den*b.den),covariance/Math.sqrt(a.squares*b.squares),n];
}
async function calculate(q) {
  const {dataset, samples, runs, meta}=q;
  if(runs>meta.available) throw new Error(dataset+' 最多可選 '+meta.available+' 個 run。');
  const sources={}, keys=[], metrics=[], missing={}, details=[];
  for(const name of Object.keys(meta.options)) {
    const choice=q.metric_sources[name] || [];
    for(const src of meta.options[name].choices.filter(c=>choice.includes(c))) {
      const id=choice.length>1 ? name+'/'+src : name;
      keys.push(name+'/'+src);
      metrics.push(id);
      sources[id]={...meta.sources[src][name],metric:name};
    }
  }
  const size=keys.length, matrix=()=>Array.from({length:size},()=>Array(size).fill(null));
  const kendall=matrix(),spearman=matrix(),counts=matrix(),tree=new Int32Array(5001);
  let data;
  for(let r=0;r<runs;r++){
    if(r%4===0) data=await chunk(dataset,r,q.key);
    function col(name) {
      const j=meta.columns.indexOf(name);
      if(j<0) return null;
      const off=((r%4)*meta.columns.length+j)*5000;
      if(off+samples>data.length) throw new Error('排序資料不完整。');
      return data.subarray(off,off+samples);
    }
    details.push({...meta.runs[r],unique:new Set(col('distinct')).size,file:'排序資料'});
    const columns=keys.map((key,i)=>{
      if(key.endsWith('/file')){
        const mask=col(key.split('/')[0]+'/missing');
        const k=mask?.reduce((a,b)=>a+b,0);
        if(k) missing[metrics[i]]=(missing[metrics[i]]||0)+k;
      }
      const values=col(key);
      if(!values) throw new Error('找不到 '+key);
      return {values,ready:values.includes(0)?null:prepare(values)};
    });
    for(let i=0;i<size;i++)for(let j=i+1;j<size;j++){
      let x=columns[i].ready,y=columns[j].ready;
      if(!x||!y){
        const a=[],b=[];
        for(let k=0;k<samples;k++){
          const u=columns[i].values[k],v=columns[j].values[k];
          if(u&&v){a.push(u);b.push(v)}
        }
        x=prepare(a);y=prepare(b);
      }
      const z=pair(x,y,tree);
      if(!z)continue;
      (counts[i][j]??=[]).push(z[2]);
      kendall[i][j]+=z[0];spearman[i][j]+=z[1];
    }
    self.postMessage({progress:r+1,total:runs});
  }
  for(let i=0;i<size;i++)for(let j=i+1;j<size;j++){
    if(!counts[i][j]) continue;
    counts[j][i]=counts[i][j];
    for(const t of [kendall,spearman]) t[j][i]=t[i][j]=t[i][j]/counts[i][j].length;
  }
  return {dataset,samples,metrics,sources,source:q.source,available:meta.available,runs:details,
          batch:dataset+' · Archive 2 隨機搜尋',known_missing:missing,counts,kendall,spearman};
}
self.onmessage=async({data})=>{
  try {self.postMessage({result:await calculate(data)})}
  catch(error){self.postMessage({error:error.message})}
};
