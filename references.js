'use strict';
// Reference snapshots are independent of experiment filters, and keep the local viewer's Run # positions.
const referencePicks=new Map();
const referenceSources=['smart_predictor_v2','arch_archive'];
const referenceSource=r=>referenceSources[r.source==='v2'?0:1];
// Preserve previously saved Archive selections and style keys.
const referenceId=r=>(r.source==='v2'?'v2.':'')+String(r.projection??r.metrics.join(','));
let refEntries=[],refRevision=0;
function referenceName(r) {
  if(r.projection!==null)return '驗證理想 · '+valButtons[r.projection].textContent;
  return ['FLOPs',...r.metrics.map(m=>'−'+m)].join(' vs ');
}
function activeReferences() {
  return activePage==='convergence'||$('front').value!=='archive'?[]:refEntries.filter(r=>r.selected);
}
function referenceStyles(){
  const palette=['#522a88','#be492b','#365e62','#956116','#264a94'];
  const result=activeReferences().map((r,i)=>{
    // Use the front definition, not its position in the list or the current seed.
    const key=['ref',prevDataset,r.space,r.batch,referenceId(r)].join('/');
    return {key,name:referenceSource(r)+' · '+referenceName(r)+' · batch '+r.batch,color:colors[key]||palette[i%palette.length],source:r};
  });
  if(activePage==='validation'&&$('ideal').checked&&state.index.ideal[state.dimension]?.length){
    const key='ideal/'+prevDataset+'/'+state.dimension;
    result.push({key,name:prevDataset+' ideal',color:colors[key]||'#233332',ideal:true});
  }
  return result;
}
function refreshReferenceCount() {
  const n=refEntries.filter(r=>r.selected).length;
  $('refCount').textContent=n?'· 已選 '+n:'';
  for(const panel of $('refOptions').querySelectorAll('.ref-source')){
    const count=panel.querySelectorAll('input:checked').length;
    panel.querySelector('.ref-selected').textContent=count?' · 已選 '+count:'';
  }
  $('refNote').textContent=$('front').value==='last_gen'?'參考資料只套用於菁英 archive。':
    runChoices.modes.has($('run').value)?(activePage==='validation'?
      '優先對應實驗選出的 seed。沒有有效實驗分數時，各參考 Front 依 Benchmark 的 Error 與 FLOPs 獨立評選 run。':
      '依各實驗選出的 run 顯示參考點，相同 seed 只畫一次。'):
    '依 Run 位置對應 seed，缺少快取不補算。';
}
function renderReferences(entries) {
  const batch=Number($('refBatch').value),ds=$('dataset').value;
  const scope=[ds,activePage,batch].join('/');
  if(!referencePicks.has(scope)){
    const previous=memory.get('refs/'+scope,[]);
    referencePicks.set(scope,new Set(Array.isArray(previous)?previous:[]));
  }
  const picks=referencePicks.get(scope);
  const available=entries.filter(r=>r.space===activePage&&r.batch===batch);
  refEntries=referenceSources.flatMap(source=>available.filter(r=>referenceSource(r)===source));
  $('refOptions').replaceChildren();
  for(const source of referenceSources){
    const rows=refEntries.filter(r=>referenceSource(r)===source);
    if(!rows.length)continue;
    const panel=el('details'),heading=el('summary',source),count=el('small');
    panel.className='ref-source';panel.dataset.group=source;count.className='ref-selected';
    heading.append(count);panel.append(heading);
    panel.append(el('p',source===referenceSources[0]?
      'Jacov、NASWOT 查表，SynFlow、LogSynFlow 取自 Archive 2。':'各代理指標使用 Archive 原始分數。'));
    $('refOptions').append(panel);
    const groups=new Map();
    for(const r of rows) {
      const group=r.projection!==null?'驗證理想 front → 搜尋':
        'obj'+(r.metrics.length+1)+' · batch '+batch;
      if(!groups.has(group)) {
        const details=el('details');
        details.dataset.group=source+'/'+group;
        if(source==='arch_archive')details.dataset.legacy=r.projection!==null?group:source+' · '+group;
        details.append(el('summary',group));groups.set(group,details);panel.append(details);
      }
      const row=el('label'),box=el('input'),n=r.counts.filter(Boolean).length;
      box.type='checkbox';box.disabled=!n;
      const id=referenceId(r);
      box.checked=r.selected=!!n&&picks.has(id);
      if(r.selected)panel.open=groups.get(group).open=true;
      row.title=n?'可用座標 '+r.axes.join('、'):'此快照未收錄對應資料';
      row.append(box,referenceName(r),el('small',n?n+'/'+r.seeds.length+' seeds':'無快取'));
      box.onchange=()=>{
        r.selected=box.checked;
        if(r.selected){
          picks.add(id);
          $('front').value='archive';
          if(activePage==='search'&&r.metrics.length){
            const axes=['flops',...r.metrics];
            if($('dimension').value==='3'&&axes.length<3)$('dimension').value='2';
            if($('dimension').value!=='parallel')state.refAxes=axes;
          }
        } else picks.delete(id);
        memory.set('refs/'+scope,[...picks]);
        redraw();
      };
      groups.get(group).append(row);
    }
  }
  $('clearRefs').onclick=()=>{
    picks.clear();
    memory.set('refs/'+scope,[]);
    for(const r of refEntries)r.selected=false;
    for(const c of $('refOptions').querySelectorAll('input'))c.checked=false;
    redraw();
  };
  $('refBatch').onchange=()=>{
    memory.set('batch/'+ds+'/'+activePage,$('refBatch').value);
    renderReferences(entries);redraw();
  };
  refreshReferenceCount();
}
async function loadReferences(ds,refresh=false) {
  const revision=++refRevision,page=activePage,path='references/'+ds+'/index.bin';
  refEntries=[];
  $('refBatch').disabled=$('clearRefs').disabled=true;
  $('refBatch').onchange=$('clearRefs').onclick=null;
  $('referencePanel').hidden=page==='convergence'||page==='tests';
  $('refIdeal').hidden=page!=='validation';
  $('refIdealBox').checked=$('ideal').checked;
  $('refOptions').replaceChildren();$('refCount').textContent='';
  if($('referencePanel').hidden)return;
  $('refNote').textContent='正在讀取參考清單…';
  try {
    if(refresh)for(const key of files.keys())if(key.startsWith('references/'+ds+'/'))files.delete(key);
    const entries=await readJSON(path);
    if(revision!==refRevision||ds!==$('dataset').value||page!==activePage)return;
    const batches=sorted(entries.filter(r=>r.space===page).map(r=>String(r.batch)));
    options('refBatch',batches,memory.get('batch/'+ds+'/'+page,$('refBatch').value));
    $('refBatch').disabled=$('clearRefs').disabled=!batches.length;
    renderReferences(entries);
  } catch {
    if(revision===refRevision)$('refNote').textContent='無法讀取參考快照，請更新參考清單。實驗資料仍可使用。';
  }
}
$('refreshRefs').onclick=async()=>{
  const ds=prevDataset,page=activePage;
  await loadReferences(ds,true);
  if(page===activePage&&ds===prevDataset&&ds===$('dataset').value)redraw();
};
$('refIdealBox').onchange=()=>{$('ideal').checked=$('refIdealBox').checked;redraw()};
$('ideal').onchange=()=>{$('refIdealBox').checked=$('ideal').checked};

// Full Benchmark ranges in [FLOPs, error]. NAS101 uses fractions internally,
// NAS201 uses percentages. Never derive the bounds from a selected seed.
const validationBounds={
  NAS101:[37.0985,7335.1875,.0568,.9002],
  'NAS201-C10':[7.78305,220.11969,5.63,90],
  'NAS201-C100':[7.7889,220.12554,26.49,99],
  'NAS201-IN16':[1.9534,55.03756,52.69,99.17]
};
function referenceScores(ds,columns,ideal){
  const points=project({validation:columns},valKeys[0],true,true,false);
  if(!points.length||!validationBounds[ds])return null;
  const [xmin,xmax,ymin,ymax]=validationBounds[ds],legacy=ds==='NAS101';
  // Match NumPy's rounding at the legacy notebook's six-decimal boundaries.
  function round6(v){
    const n=v*1e6,lo=Math.floor(n);
    return (n-lo===.5&&lo%2===0?lo:Math.round(n))/1e6;
  }
  const raw=([x,y])=>[x,legacy?Math.round(y*100)/1e4:y];
  function normalize(point){
    const [x,y]=raw(point);
    const scaled=[(x-xmin)/(xmax-xmin),(y-ymin)/(ymax-ymin)];
    return legacy?scaled.map(round6):scaled;
  }
  const scaled=points.map(normalize);
  // NAS101 uses raw HV divided by the reference box. NAS201 uses scaled HV.
  const [right,top]=legacy?[xmax+1e-4,ymax+1e-4]:[1.05,1.05];
  const edge=legacy?points.map(raw):scaled;
  let hv=0;
  for(const [i,[x,y]] of edge.entries())hv+=((edge[i+1]?.[0]??right)-x)*(top-y);
  if(legacy)hv=round6(hv/(right*top));
  let igd=null;
  if(ideal?.length){
    let total=0;
    for(const point of ideal){
      const [x,y]=normalize(point);
      let best=Infinity;
      for(const [a,b] of scaled)best=Math.min(best,(a-x)**2+(b-y)**2);
      total+=Math.sqrt(best);
    }
    igd=total/ideal.length;
  }
  return {hv,igd};
}
const referenceScoreCache=new WeakMap();
function rankedReferenceSeed(ds,records,seeds,position,ideal){
  // A reference has one final snapshot per seed. Use the experiment picker
  // for the same median, direction and tie rules, preserving the actual row ID.
  const choices=records.map(row=>{
    if(row.seed!==seeds[row.id])return {};
    if(!referenceScoreCache.has(row))referenceScoreCache.set(row,referenceScores(ds,row.columns,ideal));
    const score=referenceScoreCache.get(row);
    return score?{seed:row.seed,curve:[null,[score.hv],[score.igd]]}:{};
  });
  return runChoices.select(choices,new Set(choices.keys()),position)[0]?.seed;
}

async function referenceLines(ds,refs,keys,position,selectedSeeds) {
  const lines=[],warnings=[],legend=[];
  const benchmarkFront=state.index.ideal[0];
  for(const {source:r,ideal,name:label,color,stroke} of refs){
    if(ideal){
      const pts=state.index.ideal[state.dimension].slice().sort((a,b)=>a[0]-b[0]);
      lines.push({name:label,color,stroke,pts,reference:true});
      legend.push({name:label,color,stroke,drawn:1,ideal:true});
      continue;
    }
    const name=referenceSource(r)+' · '+referenceName(r);
    const item={name:label,color,stroke,drawn:0};
    legend.push(item);
    let seeds=selectedSeeds;
    if(seeds?.size===0&&r.space!=='validation'){warnings.push(name+' 需要勾選有最終分數的實驗');continue}
    if(!keys.every(k=>r.axes.includes(k))){warnings.push(name+' 缺少所選座標');continue}
    let records;
    try {records=await readJSON('references/'+ds+'/'+r.file+'.bin')}
    catch {warnings.push(name+' 讀取失敗');continue}
    if(seeds?.size===0){
      const seed=rankedReferenceSeed(ds,records,r.seeds,position,benchmarkFront);
      if(seed==null){warnings.push(name+' 缺少評選所需的驗證座標或理想前緣');continue}
      seeds=new Set([seed]);
    }
    const positions=[];
    for(const row of records){
      const selected=seeds ? seeds.has(row.seed) : position==='all'||row.id===Number(position);
      if(!selected)continue;
      if(row.seed!==r.seeds[row.id]||!keys.every(k=>row.columns[k]))continue;
      // Project the original front, without finding another Pareto set on the requested axes.
      const pts=row.columns[keys[0]].map((_,n)=>keys.map(k=>row.columns[k][n])).filter(p=>p.every(Number.isFinite));
      if(!pts.length)continue;
      const mapped=r.space==='validation'||r.projection!==null||r.metrics.length>1;
      if(!mapped)pts.sort((a,b)=>a[0]-b[0]);
      const lineName=label+' · #'+row.id+' · seed '+row.seed;
      lines.push({name:lineName,color,stroke,pts,seed:row.seed,reference:true,mapped});
      if(position!=='all')item.name=lineName;
      positions.push('#'+row.id);
      item.drawn++;
    }
    if(seeds&&positions.length>1)item.name=label+' · '+positions.join('、');
    const missing=(seeds?.size??(position==='all'?r.seeds.length:1))-item.drawn;
    if(missing)warnings.push(name+' 有 '+missing+' 個 run 缺少參考點');
  }
  return {lines,warnings,legend};
}
