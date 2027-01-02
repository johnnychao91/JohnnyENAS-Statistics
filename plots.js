'use strict';
const palette=['#1077b4','#e06b28','#118964','#8b5bb5','#c34362','#928022','#297f95','#ba658b','#4657a2','#66842c'];
const curvePalette=['#7161b9','#808000','#c04e37','#188edf','#705440','#a05587','#16795e','#347a9f','#73448a','#4f6332'];
const colors=memory.get('colors',{}), names=memory.get('names',{});
const state={datasets:{},runs:{},dimension:0,revision:0,visible:[],filter:false};
let plotReady,prevDataset;
const valKeys=[['flops','test_error'],['n_params','test_error'],['n_params','flops'],['flops','n_params','test_error']];
const labels={flops:'FLOPs',n_params:'Params (M)',test_error:'Test error (%)',val_error_12:'Val error @12 (%)'};
const valButtons=Array.from($('valAxes').children);
function loadLibrary() {
  if(!plotReady)plotReady=new Promise((ok,fail)=>{
    const tag=el('script');tag.src='./plotly.min.js';tag.onload=ok;
    tag.onerror=()=>{plotReady=null;fail(Error('圖表載入失敗，請重新繪製。'))};
    document.head.append(tag);
  });
  return plotReady;
}
function options(id,vals,preferred,placeholder){
  const s=$(id);
  s.replaceChildren(...vals.map(x=>new Option(x||placeholder,x)));
  if(vals.includes(preferred))s.value=preferred;
}
function sorted(a){return Array.from(new Set(a)).sort((x,y)=>x.localeCompare(y,undefined,{numeric:true}))}
// In cross-group mode, browsing changes the list, never the selected data.
// An empty origin means the experiment was picked from 所有實驗.
function selectionGroup(e){
  return state.origins?.get(e.id)??$('group').value;
}
function titleOf(e){
  const m=e.mss.some(Boolean), ps=e.ps ?? e.bp ?? [0,0], g=selectionGroup(e);
  const es=e.es??[0,0];
  const nickname=e.groupLabels?.[g];
  if(e.mode==='Baseline')return nickname||e.groupLabels?.Baseline||e.algorithm;
  if(state.origins&&/_LW_(PS|ES)(_|$)/.test(g)){
    if(!ps.some(Boolean)&&!es.some(Boolean))return '對照（0 → 0）';
    if(!nickname&&ps.some(Boolean))return (e.ps_mode||'BP')+'（'+ps.join(' → ')+'）';
  }
  if(nickname)return nickname+(g.endsWith('_MSS')&&!e.limit?' · 無限制':'');
  if(g.includes('_LW_ES_')||g.endsWith('_LW_ES'))return (es.some(Boolean)?'ES（'+e.es_mode+'）':'ES 關閉')+' '+es.join(' → ');
  if(g.includes('_LW_PS_') || g.endsWith('_BP') || g.endsWith('_PS'))return 'PS區間 '+ps.join(' → ');
  if(g.endsWith('_MSS'))return 'MSS區間 '+e.mss.join(' → ')+(e.limit?'':' · 無限制');
  return e.algorithm+(ps.some(Boolean)?' · PS（'+(e.ps_mode ?? 'BP')+'） '+ps.join(' → '):m?' · MSS '+e.mss.join(' → '):'')+
    (es.some(Boolean)?' · ES（'+e.es_mode+'） '+es.join(' → '):'');
}
function details(e){
  if(e.mode==='Baseline'){
    const counts=groupPositions(e).map(i=>e.evaluations[i]);
    const lo=Math.min(...counts),hi=Math.max(...counts);
    const metric=e.algorithm==='ZeroCost_EvoREP'?'F[0] 為輸出端入選門檻的負值':
      e.objectiveMode==='single'?'F[0] 為各階段最小化分數':'';
    return ['Baseline',e.objectiveMode==='single'?'單目標':'多目標',metric,
      counts.length+' runs · 每個 run 評估 '+lo+(lo===hi?'':'–'+hi)+' 次'].filter(Boolean).join(' · ');
  }
  return [e.algorithm,e.mode,'pop '+e.pop,e.metrics.join(' / '),e.lw.length?'LW '+e.lw.join(' / '):'',e.lw.length?'elite '+e.elite+' · '+e.strategy:'',groupPositions(e).length+' runs × '+e.budget].filter(Boolean).join(' · ');
}
function selected(){return [...state.picks].map(k=>state.index.experiments.find(e=>e.id===k)).filter(Boolean)}
// Restrict by seed but keep original positions for the run dropdown and data files.
function groupPositions(e){
  const seeds=e.groupSeeds?.[selectionGroup(e)];
  return e.seeds.flatMap((seed,i)=>!seeds||seeds.includes(seed)?[i]:[]);
}
// A 31-run control can contribute six original and six supplemental runs.
// Keep stored positions stable, but align the visible list with the other methods.
function listedPosition(e,i){
  return e.extensions?.length&&e.groupSeeds?.[selectionGroup(e)]?groupPositions(e).indexOf(i):i;
}
function runSet(e){return state.runs[e.id]??=new Set(groupPositions(e))}
function pick(e,on){
  if(on){
    if(state.origins&&!state.picks.has(e.id))state.origins.set(e.id,$('group').value);
    state.picks.add(e.id);
    if(!runSet(e).size)delete state.runs[e.id];
  }else{
    state.picks.delete(e.id);
    if(state.origins){
      state.origins.delete(e.id);
      delete state.runs[e.id];
    }
  }
}
function crossSummary(){
  $('crossHint').hidden=$('crossCount').hidden=!state.origins;
  if(!state.origins)return;
  const count=selected().filter(e=>!state.group||e.groups.includes(state.group)).length;
  $('crossCount').textContent=(state.group?'本組 '+count+' · ':'')+'共選 '+state.picks.size+' 個';
  $('crossHint').textContent=state.filter?'顯示所有群組的已選實驗。再按「只看已選」回到原清單。':
    '切換群組保留勾選。共用實驗只計一次，按「只看已選」查看全部。';
}
function toggleCrossGroup(){
  if($('crossGroup').checked){
    state.origins=new Map([...state.picks].map(id=>[id,state.group]));
    list();redraw();
  }else{
    for(const e of selected())if(e.groupSeeds?.[selectionGroup(e)])delete state.runs[e.id];
    state.origins=null;
    groupChanged();
  }
}
function groupChanged(){
  state.filter=false;
  $('algorithm').value=$('mode').value=$('keyword').value='';
  const g=$('group').value;
  for(const e of state.index.experiments){
    if(state.origins&&state.picks.has(e.id))continue;
    if(e.groupSeeds?.[g]||e.groupSeeds?.[state.group])delete state.runs[e.id];
  }
  state.group=g;
  if(g&&!state.origins){
    state.picks.clear();
    const group=state.index.experiments.filter(e=>e.groups.includes(g)).sort((a,b)=>titleOf(a).localeCompare(titleOf(b)));
    for(const e of group)pick(e,true);
  }
  list(); redraw();
}
function list(){
  const q=$('keyword').value.trim().toLowerCase();
  crossSummary();
  const allSelected=state.origins&&state.filter;
  for(const id of ['algorithm','mode','keyword'])$(id).disabled=!!allSelected;
  state.visible=allSelected?selected():state.index.experiments.filter(e=>
    (!state.filter||state.picks.has(e.id)) &&
    (!$('group').value||e.groups.includes($('group').value))&&
    (!$('algorithm').value||e.algorithm===$('algorithm').value)&&
    (!$('mode').value||e.mode===$('mode').value)&&
    (titleOf(e)+' '+details(e)+' '+e.id).toLowerCase().includes(q));
  if(!allSelected)state.visible.sort((a,b)=>titleOf(a).localeCompare(titleOf(b),undefined,{numeric:true}));
  $('selectedOnly').setAttribute('aria-pressed',String(state.filter));
  const rows=state.visible.map(e=>{
    const row=el('div'),lbl=el('label'),box=el('input'),info=el('details'),desc=el('summary'),wrap=el('div');
    row.className='variant';box.type='checkbox';box.className='pick';box.checked=state.picks.has(e.id);
    const positions=groupPositions(e),shared=state.origins&&e.groups.length>1?el('span'):null;
    const count=()=>{
      box.indeterminate=box.checked && runSet(e).size<positions.length;
      if(shared)shared.textContent=box.checked?'使用中':'未使用';
      desc.textContent=(box.checked?runSet(e).size:0)+' / '+positions.length+' runs · 選擇 seed';
    };
    count();wrap.className='seeds';
    function seeds(){
      wrap.replaceChildren(...positions.map(i=>{
        const seed=e.seeds[i];
        const item=el('label'),c=el('input');c.type='checkbox';c.checked=box.checked&&runSet(e).has(i);
        c.onchange=()=>{
          if(!box.checked)runSet(e).clear();
          // Hiding the last checked run must not change a hidden test sample.
          const hide=activePage==='tests'&&!c.checked&&runSet(e).size===1;
          if(c.checked)runSet(e).add(i);else if(!hide)runSet(e).delete(i);
          box.checked=!hide&&runSet(e).size>0;pick(e,box.checked);count();
          if(state.origins){
            if(!box.checked)list();else crossSummary();
          }
          if(!runChoices.modes.has($('run').value))$('run').value='all';
          redraw();
        };
        item.append(c,'#'+listedPosition(e,i)+' · '+seed);return item;
      }));
    }
    info.ontoggle=()=>{if(info.open)seeds()};
    box.onchange=()=>{
      if(activePage!=='tests')delete state.runs[e.id];
      pick(e,box.checked);count();
      if(state.filter||state.origins&&!box.checked)list();
      else {crossSummary();if(info.open)seeds()}
      redraw();
    };
    lbl.append(box,names[e.id]||titleOf(e));info.append(desc,wrap);
    row.append(lbl);
    if(state.origins){
      const tags=[];
      if(allSelected||box.checked&&selectionGroup(e)!==state.group)tags.push('來自 '+(selectionGroup(e)||'所有實驗'));
      if(shared)tags.push(e.groups.length+' 個群組共用');
      if(tags.length){
        const note=el('small',tags.join(' · '));
        if(shared){shared.className='sharedState';note.prepend(shared,' · ')}
        note.title=e.groups.join('、');row.append(note);
      }
    }
    row.append(el('small',details(e)+' · '+e.id.slice(0,5)),info);
    if((activePage==='convergence'||activePage==='tests')&&!e.curve)
      row.append(el('small',e.objectiveMode==='single'?'單目標不納入 HV／IGD':'無可核對的 HV／IGD 歷程'));
    return row;
  });
  $('variants').replaceChildren(...(rows.length?rows:[el('p','找不到符合條件的實驗。')]));
}
const lineSettings=memory.get('lineSettings',{});
const lineTypes={solid:'實線',dashed:'虛線',dotted:'點線',dashdot:'點劃線',none:'只顯示點'};
function lineMode(){
  if(activePage==='convergence')return 'curve';
  if(activePage==='search'&&$('dimension').value==='parallel')return 'parallel';
  return activePage==='validation'?String(valKeys[state.dimension].length):$('dimension').value;
}
function seriesStroke(item,mode,key){
  const ref=!item.e;
  if(mode==='3')return;
  if(mode==='2'){
    const r=item.source;
    if(r&&(r.space==='validation'||r.projection!==null||r.metrics.length>1))return;
    if(!ref&&!$('pareto').checked&&$('front').value==='archive')return;
  }
  const saved=lineSettings[key];
  const defaults={type:ref?'dashed':'solid',width:ref||mode==='curve'?1.6:.85,
    alpha:mode==='parallel' ? .35 : mode==='curve' ? 1 : .85};
  return {...defaults,...saved,custom:!!saved};
}
function lineControls(row,item,key){
  const style=item.stroke;
  const type=el('select'),width=el('input'),alpha=el('input'),preview=el('canvas'),reset=el('button','重設線條');
  const controls=el('div');controls.className='lineControls';
  function field(title,control){
    const label=el('label',title);
    control.setAttribute('aria-label',item.name+' '+title);
    label.append(control);controls.append(label);
  }
  for(const [value,label] of Object.entries(lineTypes))type.add(new Option(label,value));
  type.value=style.type;
  Object.assign(width,{type:'number',min:0.1,max:20,step:'any',required:true,value:style.width});
  Object.assign(alpha,{type:'number',min:1,max:100,step:1,required:true,value:Math.round(style.alpha*100)});
  field('線型',type);field('線寬 (pt)',width);field('不透明度 (%)',alpha);
  preview.width=160;preview.height=52;preview.setAttribute('aria-hidden','true');
  reset.disabled=!style.custom;reset.setAttribute('aria-label',item.name+' 重設線條');
  reset.onclick=()=>{delete lineSettings[key];memory.set('lineSettings',lineSettings);redraw()};
  controls.append(preview,reset);row.append(controls);
  function sample(){
    const ctx=preview.getContext('2d');
    ctx.clearRect(0,0,160,52);
    ctx.strokeStyle=ctx.fillStyle=item.color;
    ctx.globalAlpha=alpha.valueAsNumber/100;
    ctx.lineWidth=width.valueAsNumber*2*96/72;
    ctx.setLineDash({dashed:[18,9],dotted:[4,7],dashdot:[18,7,4,7]}[type.value]||[]);
    width.disabled=type.value==='none';
    if(width.disabled){
      for(const x of [10,45,80,115,150]){ctx.beginPath();ctx.arc(x,26,5,0,2*Math.PI);ctx.fill()}
    }else{ctx.beginPath();ctx.moveTo(4,26);ctx.lineTo(156,26);ctx.stroke()}
  }
  sample();
  controls.oninput=sample;
  controls.onchange=()=>{
    sample();
    if(!width.reportValidity()||!alpha.reportValidity())return;
    const points=width.disabled?(lineSettings[key]?.width??style.width):width.valueAsNumber;
    lineSettings[key]={type:type.value,width:points,alpha:alpha.valueAsNumber/100};
    reset.disabled=false;
    memory.set('lineSettings',lineSettings);redraw({keepEditor:true});
  };
}
function styleRows(items,refs,keepEditor){
  const counts=new Map();
  for(const e of items)counts.set(titleOf(e),(counts.get(titleOf(e))||0)+1);
  const result=items.map((e,i)=>{
    const name=titleOf(e)+(counts.get(titleOf(e))>1?' · '+e.mode+' '+e.id.slice(0,5):'');
    const scheme=activePage==='convergence'?curvePalette:palette;
    const color=colors[e.id]||scheme[i%scheme.length];
    return {e,name:names[e.id]||name,color};
  });
  const entries=[...refs,...result],mode=lineMode();
  for(const item of entries)item.stroke=seriesStroke(item,mode,mode+'/'+(item.key??item.e.id));
  // Preserve focus when the user tabs between width and opacity.
  if(keepEditor)return result;
  const panel=$('styleRows'),scroll=panel.scrollTop;
  panel.replaceChildren(...entries.map(item=>{
    const {e,key,name,color}=item;
    const row=el('div'),identity=el('label'),c=el('input'),id=key??e.id;
    row.className='seriesStyle';identity.className='seriesName';
    c.type='color';c.value=color;c.setAttribute('aria-label',name+' 顏色');
    c.onchange=()=>{colors[id]=c.value;memory.set('colors',colors);redraw()};
    identity.append(c);
    if(e){
      const n=el('input');
      n.value=name;n.maxLength=90;n.setAttribute('aria-label','圖例名稱');
      n.onchange=()=>{names[e.id]=n.value.trim().replace(/[<>]/g,'');memory.set('names',names);list();redraw()};
      identity.append(n);
    }else{
      identity.append(el('span',name));
    }
    row.append(identity);
    if(item.stroke)lineControls(row,item,mode+'/'+id);
    return row;
  }));
  panel.scrollTop=scroll;
  return result;
}
function currentPlot(){
  const saved={...state.datasets[prevDataset]};
  saved.group=$('group').value;
  saved.algorithm=$('algorithm').value;
  saved.mode=$('mode').value;
  saved.keyword=$('keyword').value;
  saved.filter=state.filter;
  saved.picks=[...state.picks];
  if(state.origins)saved.crossGroups=Object.fromEntries(state.origins);
  else delete saved.crossGroups;
  saved.seeds={};
  // Keep only partial selections. A full selection includes new runs after a data refresh.
  for(const e of state.index.experiments){
    const runs=state.runs[e.id];
    if(runs?.size&&runs.size<groupPositions(e).length)saved.seeds[e.id]=[...runs].map(i=>e.seeds[i]);
  }
  if(activePage==='evolution')saved.evolution=evolutionView.snapshot();
  else if(activePage!=='tests')saved[activePage]=$('run').value;
  if(activePage==='search'){
    saved.axes=['x','y','z'].map(id=>$(id).value);
    saved.extra=[...optionalAxes];
    saved.modes=Object.fromEntries(axisModes);
  }
  return saved;
}
function savePlot(){
  saveView();
  const ds=prevDataset;
  if(!ds||ds!==$('dataset').value||$('workspace').inert||$('charts').hidden)return;
  state.datasets[ds]=currentPlot();
  memory.set('plot/'+ds,state.datasets[ds]);
}
// A winning interval may change while its method and group stay the same.
// Reconcile every saved group on load, including ones opened later in the picker.
function reconcileResultGroups(items,saved){
  const updated=new Set(),byId=new Map(items.map(e=>[e.id,e]));
  const scopes=new Map((saved.testPlan?.scopes??[]).map(s=>[s.group,s]));
  for(const group of new Set([...scopes.keys(),saved.group])){
    const match=/^(?:101|201-(?:C10|C100|IN16))_LW_(PS|ES)_(?:全開|(?:最佳|中位|最差)(?:HV|IGD))$/.exec(group);
    if(!match)continue;
    const current=items.filter(e=>e.groups.includes(group));
    if(!current.length)continue;
    const ids=new Set(current.map(e=>e.id)),scope=scopes.get(group);
    const method=e=>{
      if(!e)return;
      const ps=match[1]==='PS',range=ps?(e.ps??e.bp):e.es;
      if(!range?.some(Boolean))return 'control';
      return ps?(e.ps_mode??'BP'):e.es_mode;
    };
    const replacements=new Map(current.map(e=>[method(e),e.id]));
    const resolve=id=>ids.has(id)?id:replacements.get(method(byId.get(id)));
    const stale=list=>list?.some(id=>!ids.has(id));
    const migrate=list=>list.length===ids.size?[...ids]:[...new Set(list.map(resolve).filter(Boolean))];
    const changed=stale(scope?.ids);
    if(changed){
      scope.ids=migrate(scope.ids);
      const base=resolve(scope.baseline);
      scope.baseline=scope.ids.includes(base)?base:'';
      updated.add(group);
    }
    if(saved.crossGroups||group!==saved.group||!Array.isArray(saved.picks))continue;
    if(stale(saved.picks)){
      saved.picks=migrate(saved.picks);
      updated.add(group);
    }
    // An older page may already have dropped all but the baseline on save.
    if(changed&&saved.picks.length<2&&scope.ids.length>=2)saved.picks=scope.ids.slice();
  }
  return updated;
}
function restorePlot(items,saved){
  const groups=sorted(items.flatMap(e=>e.groups));
  // Retain selections from the original BP group after its rename in the console.
  const group=saved.group==='101_LW_BP'&&!groups.includes(saved.group)&&groups.includes('V1_101_LW_BP')
    ?'V1_101_LW_BP':saved.group;
  const picker=$('group');
  picker.replaceChildren(new Option('所有實驗',''));
  const sections=new Map(['最佳結果','中位結果','最差結果','全開群組','PS','ES','MSS','LW','obj','JohnnyENAS_C（NSGA-III）','其他'].map(name=>[name,el('optgroup')]));
  const fullGroup=/_LW_(?:PS|ES)_全開$/;
  for(const name of groups){
    const result=name.match(/_(最佳|中位|最差)(?:HV|IGD)$/)?.[1];
    const section=fullGroup.test(name)?'全開群組':result?result+'結果':
      name.includes('_obj_')?'obj':
      name.includes('_JohnnyENAS_C_')?'JohnnyENAS_C（NSGA-III）':
      name.match(/_LW_(PS|ES|MSS)(?:_|$)/)?.[1]||(name.includes('_LW_')&&!name.endsWith('_BP')?'LW':'其他');
    const n=items.filter(e=>e.groups.includes(name)).length;
    (name==='Baseline'?picker:sections.get(section)).append(new Option(name+'（'+n+' 個實驗）',name));
  }
  for(const [label,section] of sections)if(section.children.length){
    section.label=label.endsWith('結果')||label==='全開群組'?label+' · 自動更新':label;
    picker.append(section);
  }
  const preferred=group??groups.find(name=>name.endsWith('_LW_MSS'))??groups[0];
  picker.value=groups.includes(preferred)?preferred:'';
  state.group=picker.value;
  options('mode',['',...sorted(items.map(e=>e.mode))],saved.mode,'所有版本');
  options('algorithm',['',...sorted(items.map(e=>e.algorithm))],saved.algorithm,'所有演算法');
  $('keyword').value=typeof saved.keyword==='string'?saved.keyword:'';
  state.filter=saved.filter===true;
  const initial=items.filter(e=>e.groups.includes($('group').value));
  const defaults=initial.length?initial:items.slice(0,4);
  state.origins=saved.crossGroups?new Map():null;
  $('crossGroup').checked=!!state.origins;
  const ids=new Set((state.group&&!state.origins?initial:items).map(e=>e.id));
  state.updatedGroups=reconcileResultGroups(items,saved);
  state.picks=new Set(Array.isArray(saved.picks)?saved.picks.filter(id=>ids.has(id)):
    defaults.sort((a,b)=>titleOf(a).localeCompare(titleOf(b))).map(e=>e.id));
  state.runs={};
  for(const e of items){
    if(state.origins&&state.picks.has(e.id)){
      const origin=saved.crossGroups[e.id];
      state.origins.set(e.id,e.groups.includes(origin)?origin:'');
    }
    const seeds=saved.seeds?.[e.id];
    if(!Array.isArray(seeds))continue;
    const runs=new Set(groupPositions(e).filter(i=>seeds.includes(e.seeds[i])));
    if(runs.size)state.runs[e.id]=runs;
    else pick(e,false);
  }
  optionalAxes.clear();axisModes.clear();
  if(!fixedAxes&&Array.isArray(saved.extra))for(const key of saved.extra)optionalAxes.add(key);
  for(const [key,mode] of Object.entries(saved.modes||{}))
    if(['linear','rank','log'].includes(mode))axisModes.set(key,mode);
  $('moreAxes').open=false;
  state.refAxes=Array.isArray(saved.axes)?saved.axes:undefined;
}
async function startPlot(prev){
  const ds=$('dataset').value,request=++state.revision;
  const testing=activePage==='tests', tracing=activePage==='evolution';
  $('view').hidden=testing||tracing;$('tests').hidden=!testing;$('evolution').hidden=!tracing;
  $('redraw').textContent=testing?'重新計算':tracing?'重新載入':'重新繪製';
  if(tracing)evolutionView.clear('載入 '+ds+' 實驗清單…');
  if(testing)experimentTests.clear('載入 '+ds+' 實驗清單…');
  const cv=activePage==='convergence',val=activePage==='validation';
  $('spaceControl').hidden=!cv;
  $('curveSpace').disabled=true;
  $('title').textContent=val?'驗證 Front':cv?'HV／IGD 收斂曲線':'搜尋 Front';
  $('frontControls').hidden=$('only').hidden=cv;$('valAxes').hidden=$('ref').hidden=!val;
  $('historyControl').hidden=!(val||activePage==='search');
  $('searchAxes').hidden=val||cv;$('mssControl').hidden=$('sigma').hidden=$('order').hidden=!cv;
  $('download').disabled=true;$('caption').textContent='';
  $('workspace').inert=true;$('redraw').disabled=true;
  $('feedback').textContent='載入 '+ds+' 實驗清單…';
  let index;
  try {
    index=await readJSON('plots/'+ds+'/index.bin');
    if(request!==state.revision||activePage==='correlation')return;
    await loadReferences(ds);
  }
  catch(e){
    if(request!==state.revision)return;
    $('feedback').textContent='讀取失敗，請重新載入。';
    if(testing)experimentTests.clear($('feedback').textContent);
    if(tracing)evolutionView.clear($('feedback').textContent);
    throw e;
  }
  finally{if(request===state.revision){$('workspace').inert=false;$('redraw').disabled=false;$('curveSpace').disabled=false}}
  if(request!==state.revision||activePage==='correlation')return;
  state.index=index;
  const changed=prevDataset!==ds;prevDataset=ds;
  const saved=state.datasets[ds]??=memory.get('plot/'+ds,{});
  if(changed){
    restorePlot(index.experiments,saved);
    if(state.updatedGroups.size)memory.set('plot/'+ds,saved);
  }
  if(tracing)evolutionView.restore(saved.evolution);
  if(!testing&&!tracing&&(changed||prev!==activePage)){
    const run=saved[activePage];
    $('run').dataset.preferred=runChoices.valid(run)?run:cv?'all':'0';
  }
  list();redraw();
}
// A reference can supply many more columns than an experiment. Only these are on by default.
const parallelOrder=['flops','synflow','logsynflow','jacov','naswot'];
const optionalAxes=new Set();
const axisModes=new Map();
let fixedAxes=memory.get('fixedAxes',null);
if(!Array.isArray(fixedAxes)||fixedAxes.length<2||new Set(fixedAxes).size!==fixedAxes.length||
   !fixedAxes.every(k=>typeof k==='string'&&/^[\w.\[\]-]{1,110}$/.test(k)))fixedAxes=null;
if(fixedAxes)$('dimension').value='parallel';
function rememberAxes(keys){
  fixedAxes=keys;
  memory.set('fixedAxes',keys);
}
function axisOrder(){
  return Array.from($('axisScales').children,item=>item.dataset.key);
}
$('pinAxes').onchange=()=>{
  const shown=axisOrder();
  optionalAxes.clear();
  rememberAxes($('pinAxes').checked?(shown.length>=2?shown:state.firstAxes):null);
};
$('resetAxes').onclick=()=>{
  optionalAxes.clear();
  rememberAxes(null);
  $('moreAxes').open=false;
  redraw();
};
function axisTitle(key,i,n){
  const name=pretty(key),title=el('div'),label=el('label');
  title.className='axisTitle';
  if(fixedAxes){
    const box=el('input');
    box.type='checkbox';box.checked=true;
    box.onchange=()=>{
      if(fixedAxes.length===2){
        box.checked=true;
        message('至少保留兩個指標，請先加入其他指標。');
      }else rememberAxes(fixedAxes.filter(k=>k!==key));
    };
    label.append(box);
  }
  label.append(name);title.append(label);
  if(fixedAxes)for(const delta of [-1,1]){
    const button=el('button',delta<0?'←':'→');
    button.title=(delta<0?'左移 ':'右移 ')+name;
    button.setAttribute('aria-label',button.title);
    button.disabled=i+delta<0||i+delta>=n;
    button.onclick=()=>{
      const next=fixedAxes.slice();
      next.splice(i,1);next.splice(i+delta,0,key);
      rememberAxes(next);redraw();
    };
    title.append(button);
  }
  return title;
}
function parallelKeys(series,availableKeys){
  const keys=parallelOrder.filter(k=>availableKeys.includes(k))
    .concat(availableKeys.filter(k=>!parallelOrder.includes(k)));
  const common=keys.filter(k=>series.every(e=>e.axes.includes(k)));
  const defaults=series.length&&series.every(e=>e.mode==='Baseline')?
    ['flops','synflow','jacov','val_error_12','F[0]','n_params']:parallelOrder;
  const axes=fixedAxes||common.filter(k=>defaults.includes(k)||optionalAxes.has(k));
  state.firstAxes=defaults.filter(k=>series[0]?.axes.includes(k));
  $('pinAxes').checked=!!fixedAxes;
  $('pinAxes').disabled=!fixedAxes&&axes.length<2&&state.firstAxes.length<2;
  $('resetAxes').hidden=!fixedAxes&&!optionalAxes.size;
  $('axisHint').hidden=!fixedAxes;
  // Automatic mode keeps all selected series drawable. Pinned axes can use any available column.
  const available=fixedAxes?keys.filter(k=>!axes.includes(k)):common.filter(k=>!defaults.includes(k));
  $('moreAxes').hidden=!available.length;
  $('extraCount').textContent=fixedAxes?'· 可加入 '+available.length+' 項':
    axes.length<2?'· 繪圖至少需要兩個指標':'· 已選 '+available.filter(k=>optionalAxes.has(k)).length+' / '+available.length;
  $('extraAxes').replaceChildren(...available.map(key=>{
    const label=el('label'),box=el('input');
    label.className='inline';box.type='checkbox';box.value=key;
    box.checked=optionalAxes.has(key);
    box.onchange=()=>{
      if(fixedAxes)rememberAxes([...fixedAxes,key]);
      else if(box.checked)optionalAxes.add(key);
      else optionalAxes.delete(key);
    };
    label.append(box,pretty(key));
    return label;
  }));
  showAxisScales(axes);
  return axes;
}
function trackAxisOrder(chart,keys){
  const lookup=new Map(keys.map(k=>[pretty(k),k]));
  chart.on('plotly_restyle',([change])=>{
    // Plotly also emits restyle for brush filters. Only a label drag changes dimensions.
    if(!change.dimensions)return;
    const order=chart.data[0].dimensions.map(d=>lookup.get(d.label));
    if(order.some(k=>!k)||new Set(order).size!==keys.length)return;
    if(fixedAxes)rememberAxes(order);
    showAxisScales(order);
  });
}
function showAxisScales(keys){
  const box=$('axisScales'),base=$('scale');
  if(box.dataset.fixed!==String(!!fixedAxes)||keys.length!==box.children.length||
     keys.some((key,i)=>box.children[i].dataset.key!==key)){
    box.dataset.fixed=String(!!fixedAxes);
    box.replaceChildren(...keys.map((key,i)=>{
      const item=el('div'),select=el('select');
      item.dataset.key=key;
      select.setAttribute('aria-label',pretty(key)+' 正規化');
      select.append(new Option('',''),...Array.from(base.options,o=>new Option(o.text,o.value)));
      select.onchange=()=>{
        if(select.value)axisModes.set(key,select.value);
        else axisModes.delete(key);
      };
      item.append(axisTitle(key,i,keys.length),select);
      return item;
    }));
  }
  for(const label of box.children){
    const select=label.lastElementChild;
    select.options[0].text='沿用 · '+base.selectedOptions[0].text;
    select.value=axisModes.get(label.dataset.key)||'';
    label.classList.toggle('custom',!!select.value);
  }
  $('resetScales').disabled=!keys.some(k=>axisModes.has(k));
}
$('resetScales').onclick=()=>{
  for(const label of $('axisScales').children)axisModes.delete(label.dataset.key);
  redraw();
};
function showEvaluations(){
  return (activePage==='validation'||activePage==='search')&&!$('allArchitectures').disabled&&$('allArchitectures').checked;
}
function setup(items){
  $('allArchitectures').disabled=!items.length;
  $('front').options[1].disabled=!items.some(e=>e.last);
  if($('front').options[1].disabled)$('front').value='archive';
  const refs=activeReferences();
  const positions=new Set(items.concat(refs).flatMap(e=>groupPositions(e).map(i=>listedPosition(e,i)))),run=$('run');
  if(!positions.size)positions.add(0);
  const pref=run.dataset.preferred||run.value;delete run.dataset.preferred;
  run.replaceChildren(new Option('全部 runs','all'),
    ...Array.from(runChoices.modes,([key,mode])=>new Option(mode.label,key)),
    ...[...positions].sort((a,b)=>a-b).map(i=>new Option('Run #'+i,i)));
  run.value=pref==='all'||runChoices.modes.has(pref)||positions.has(Number(pref))?pref:String(Math.min(...positions));
  if(refEntries.length)refreshReferenceCount();
  $('counter').textContent='已選 '+items.length+' / '+state.index.experiments.length+' 個變體';
  valButtons.forEach((b,i)=>b.classList.toggle('active',state.dimension===i));
  if(activePage!=='search')return;
  const series=refs.concat(items);
  const keys=Array.from(new Set(series.flatMap(e=>['flops',...e.metrics,...e.axes].filter(k=>e.axes.includes(k)))));
  const dim=$('dimension').value;
  $('norm').hidden=$('axisScales').hidden=dim!=='parallel';
  $('axisHint').hidden=$('moreAxes').hidden=true;
  for(const [i,id] of ['x','y','z'].entries()){
    const s=$(id);s.parentElement.hidden=dim==='parallel'||i>=Number(dim);
    const prev=state.refAxes?.[i]??s.value;options(id,keys,keys.includes(prev)?prev:keys[i]);
  }
  delete state.refAxes;
  if($('x').value===$('y').value&&keys.length>1)$('y').value=keys.find(k=>k!==$('x').value);
  if(dim==='parallel')return parallelKeys(series,keys);
  return ['x','y','z'].slice(0,Number(dim)).map(id=>$(id).value);
}
function resize(){
  if(window.Plotly&&$('chart').data&&!$('charts').hidden&&!$('view').hidden)Plotly.Plots.resize($('chart'));
}
$('dataset').onchange=()=>startPlot(activePage).catch(e=>message(e.message));
$('group').onchange=groupChanged;
$('crossGroup').onchange=toggleCrossGroup;
$('keyword').oninput=$('algorithm').onchange=$('mode').onchange=list;
$('clear').onclick=()=>{
  if(state.origins)for(const e of selected())pick(e,false);
  else state.picks.clear();
  state.filter=false;list();redraw();
};
$('selectedOnly').onclick=()=>{state.filter=!state.filter;list()};
$('selectAll').onclick=()=>{for(const e of state.visible)pick(e,true);list();redraw()};
function drawer(closed){
  $('workspace').classList.toggle('closed',closed);
  $('toggle').setAttribute('aria-expanded',String(!closed));resize();
}
$('toggle').onclick=()=>drawer(!$('workspace').classList.contains('closed'));
$('collapse').onclick=()=>drawer(true);
if(innerWidth<961)drawer(true);
// Save after the control's own handler updates picks, run options and axes.
$('charts').addEventListener('change',savePlot);
$('charts').addEventListener('click',event=>{
  if(event.target.closest('button'))savePlot();
});
$('keyword').addEventListener('input',savePlot);
$('styles').addEventListener('toggle',()=>{if(secret)saveView()});
$('reset').onclick=()=>{
  const prefix=lineMode()+'/';
  for(const {key} of referenceStyles()){delete colors[key];delete lineSettings[prefix+key]}
  for(const e of selected()){delete colors[e.id];delete names[e.id];delete lineSettings[prefix+e.id]}
  memory.set('lineSettings',lineSettings);
  memory.set('colors',colors);memory.set('names',names);list();redraw();
};
$('engine').onchange=$('controls').onchange=$('frontControls').onchange=()=>redraw();
$('curveSpace').onchange=()=>{saveView();redraw()};
$('redraw').onclick=()=>{
  if(prevDataset!==$('dataset').value)return startPlot(activePage).catch(e=>message(e.message));
  redraw();
};
valButtons.forEach((b,i)=>b.onclick=()=>{state.dimension=i;redraw()});
document.addEventListener('fullscreenchange',resize);
new ResizeObserver(()=>{
  if(document.fullscreenElement===$('view')&&!$('chart').hidden)resize();
}).observe($('chart'));
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('view').requestFullscreen();
$('download').onclick=async()=>{
  const space=activePage==='convergence'&&$('curveSpace').value==='search'?'search':'';
  const file=[state.origins?'跨群組比較':$('group').value||'JohnnyENAS',prevDataset,activePage,space,activePage==='validation'?state.dimension:'', 'run'+$('run').value].filter(x=>x!=='').join('_');
  const format=$('format').value.toLowerCase();
  try {
    if(!$('mplPane').hidden)await figures.download(file,format);
    else await Plotly.downloadImage($('chart'),{filename:file,format:format==='jpg'?'jpeg':format,scale:2});
  }
  catch{message('圖片匯出失敗，請重新繪製後再試。')}
};
