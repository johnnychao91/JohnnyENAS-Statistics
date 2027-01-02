'use strict';
// The transfer format is independent of storage prefixes and never includes login material.
const settingsTransfer=(()=>{
  const app='JohnnyENAS-Statistics', version=1, limit=2*1024*1024;
  const dialog=$('settingsDialog'), editor=$('settingsText'), status=$('settingsStatus');
  const oneTime=prefix+'importLayout';
  const dataset='NAS(?:101|201-(?:C10|C100|IN16))';
  const plotKey=new RegExp('^plot/'+dataset+'$');
  const batchKey=new RegExp('^batch/'+dataset+'/(search|validation)$');
  const refsKey=new RegExp('^refs/'+dataset+'/(search|validation)/[0-9]+$');
  const allowed=k=>['colors','names','fixedAxes','lineSettings','correlation','simulation','papers'].includes(k)||
    plotKey.test(k)||batchKey.test(k)||refsKey.test(k);
  function storedKeys(){
    return Object.keys(localStorage).filter(k=>k.startsWith(prefix)&&allowed(k.slice(prefix.length)));
  }
  function snapshot(){
    const preferences=Object.fromEntries(storedKeys().map(k=>[k.slice(prefix.length),JSON.parse(localStorage.getItem(k))]));
    const panels={};
    if($('corrForm').snapshot){
      if(!$('corrForm').checkValidity())throw Error('請先檢查相關係數頁面的取樣筆數與 Run 數。');
      preferences.correlation=$('corrForm').snapshot();
    }
    panels.correlation=$('corrPicker').open;
    panels.sources=$('corrMeta').querySelector('details').open;
    let chart=null;
    if(activePage==='simulation')preferences.simulation=simulationView.snapshot();
    if(activePage==='papers')preferences.papers=paperLibrary.snapshot();
    if(!$('charts').hidden){
      if($('workspace').inert||prevDataset!==$('dataset').value)throw Error('實驗清單尚未載入，請稍後重試。');
      preferences['plot/'+prevDataset]=currentPlot();
      panels.seeds=Array.from($('variants').querySelectorAll('details')).flatMap((d,i)=>d.open?[state.visible[i].id]:[]);
      panels.references=$('referencePanel').querySelector('details').open;
      panels.groups=Array.from($('refOptions').querySelectorAll('details[open]'),d=>d.dataset.group);
      panels.more=$('moreAxes').open;
      if(!$('download').disabled)chart=$('mplPane').hidden?plotlyView():figures.snapshot();
    }
    return {app,version,view:currentView(),preferences,panels,chart};
  }

  // Validate the entire document before touching the destination's settings.
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const list=(v,test)=>Array.isArray(v)&&v.every(test);
  const text=v=>typeof v==='string';
  const bool=v=>typeof v==='boolean';
  const id=v=>text(v)&&/^[a-f0-9]{10}$/.test(v);
  const axis=v=>text(v)&&/^[\w.\[\]-]{1,110}$/.test(v);
  const record=(obj,key,value)=>object(obj)&&Object.entries(obj).every(([k,v])=>key(k)&&value(v));
  const validOption=(field,val)=>Array.from($(field).options).some(o=>o.value===val);
  const series=k=>id(k)||/^(ref|ideal)\/[\w.,\[\]\/-]+$/.test(k);
  function plot(p){
    return object(p)&&list(p.picks,id)&&record(p.seeds,id,v=>list(v,Number.isSafeInteger))&&
      (!('crossGroups' in p)||record(p.crossGroups,id,text))&&
      (!('testPlan' in p)||(object(p.testPlan)&&validOption('testMode',p.testPlan.mode)&&
        list(p.testPlan.scopes,s=>object(s)&&text(s.group)&&list(s.ids,id)&&
          new Set(s.ids).size===s.ids.length&&(s.baseline===''||s.ids.includes(s.baseline)))))&&
      ['algorithm','mode','group','keyword'].every(k=>text(p[k]))&&bool(p.filter)&&
      (!('evolution' in p)||evolutionView.valid(p.evolution))&&
      ['search','validation','convergence'].every(k=>!(k in p)||runChoices.valid(p[k]))&&
      (!('axes' in p)||list(p.axes,k=>k===''||axis(k)))&&(!('extra' in p)||list(p.extra,axis))&&
      (!('modes' in p)||record(p.modes,axis,v=>validOption('scale',v)));
  }
  function correlation(c){
    const sources=o=>record(o,k=>Object.hasOwn(info.correlation,k),v=>list(v,s=>s==='archive'||s==='file'));
    return object(c)&&validOption('corrDataset',c.dataset)&&validOption('corrSource',c.source)&&
      Number.isInteger(c.samples)&&c.samples>=3&&c.samples<=5000&&Number.isInteger(c.runs)&&c.runs>=1&&
      c.runs<=(c.dataset==='NAS101'?6:31)&&sources(c.choices)&&sources(c.metric_sources);
  }
  function preference(k,v){
    if(plotKey.test(k))return plot(v);
    if(batchKey.test(k))return text(v)&&/^\d+$/.test(v);
    if(refsKey.test(k))return list(v,x=>text(x)&&/^[\w.,\[\]-]+$/.test(x));
    if(k==='fixedAxes')return v===null||list(v,axis)&&v.length>=2&&new Set(v).size===v.length;
    if(k==='names')return record(v,id,n=>text(n)&&n.length<=90&&!/[<>]/.test(n));
    if(k==='colors')return record(v,series,c=>text(c)&&/^#[0-9a-f]{6}$/i.test(c));
    if(k==='lineSettings')return record(v,key=>/^(curve|2|parallel)\//.test(key)&&series(key.slice(key.indexOf('/')+1)),
      l=>object(l)&&text(l.type)&&Object.hasOwn(lineTypes,l.type)&&Number.isFinite(l.width)&&l.width>=.1&&l.width<=20&&
        Number.isFinite(l.alpha)&&l.alpha>=.01&&l.alpha<=1);
    if(k==='simulation')return simulationView.valid(v);
    if(k==='papers')return paperLibrary.valid(v);
    return k==='correlation'&&correlation(v);
  }
  function parse(raw){
    if(!raw.trim())throw Error('請貼上設定或匯入 JSON 檔案。');
    if(new Blob([raw]).size>limit)throw Error('設定檔不可超過 2 MB。');
    let doc;
    try{
      doc=JSON.parse(raw.trim(),(k,v)=>{
        if(['__proto__','prototype','constructor'].includes(k))throw Error();
        return v;
      });
    }catch{throw Error('JSON 格式錯誤，請確認已複製完整設定。')}
    if(doc?.app!==app||doc.version!==version)throw Error('請使用 JohnnyENAS 實驗統計匯出的設定。');
    const {view,preferences,panels,chart}=doc;
    // Older exports only contained archive curves. Preserve their original view.
    if(object(view)&&!Object.hasOwn(view,'mssMode'))view.mssMode='archive';
    if(object(view)&&!Object.hasOwn(view,'curveSpace'))view.curveSpace='validation';
    if(object(view)&&!Object.hasOwn(view,'testValue'))view.testValue='adjusted';
    if(object(view)&&!Object.hasOwn(view,'allArchitectures'))view.allArchitectures=false;
    if(!object(view)||!['#validation','#search','#convergence','#tests','#evolution','#correlation','#simulation','#papers'].includes(view.page)||
       !Number.isInteger(view.val)||!valKeys[view.val]||!bool(view.closed)||!bool(view.styles)||
       Object.keys(view).some(k=>!['page','val','closed','styles',...viewFields].includes(k))||
       !viewFields.every(k=>$(k).type==='checkbox'?bool(view[k]):validOption(k,view[k])))
      throw Error('頁面或圖表選項有誤。');
    if(!object(preferences)||!Object.entries(preferences).every(([k,v])=>allowed(k)&&preference(k,v))||!Object.hasOwn(preferences,
       view.page==='#papers'?'papers':view.page==='#simulation'?'simulation':view.page==='#correlation'?'correlation':'plot/'+view.dataset))
      throw Error('實驗、圖例或指標設定不完整，請重新複製。');
    if(!object(panels)||!bool(panels.correlation)||!bool(panels.sources)||
       (!['#correlation','#simulation','#papers'].includes(view.page)&&(!list(panels.seeds,id)||!list(panels.groups,text)||!bool(panels.references)||!bool(panels.more)))||
       (chart!==null&&!validChart(chart)))throw Error('圖表視野或展開狀態有誤。');
    return doc;
  }

  const axes=['xaxis','yaxis','xaxis2','yaxis2'];
  const range=v=>list(v,Number.isFinite)&&v.length===2&&v[0]!==v[1];
  const brush=v=>v==null||range(v)||list(v,range);
  function plotlyView(){
    const {data,layout}=$('chart');
    const ranges={};
    for(const a of axes)if(layout[a]?.autorange===false&&range(layout[a].range))ranges[a]=layout[a].range;
    const camera=layout.scene?.camera;
    const dimensions=data[0].dimensions?.map(d=>({label:d.label,brush:d.constraintrange}));
    const hidden=data.flatMap((t,i)=>t.visible==='legendonly'?[i]:[]);
    return {engine:'plotly',ranges,camera,hidden,dimensions};
  }
  function validChart(c){
    if(!object(c))return false;
    if(c.engine==='mpl')return ['2d','3d','convergence','parallel'].includes(c.kind)&&bool(c.zoom)&&
      list(c.panels,p=>object(p)&&range(p.x)&&range(p.y)&&(c.kind!=='3d'||
        range(p.z)&&Number.isFinite(p.elev)&&Number.isFinite(p.azim)))&&c.panels.length<=2;
    return c.engine==='plotly'&&record(c.ranges,k=>axes.includes(k),range)&&
      (!c.camera||record(c.camera,k=>['up','center','eye','projection'].includes(k),
        p=>object(p)&&(['x','y','z'].every(k=>Number.isFinite(p[k]))||['perspective','orthographic'].includes(p.type))))&&
      list(c.hidden,n=>Number.isInteger(n)&&n>=0)&&(!c.dimensions||list(c.dimensions,d=>object(d)&&text(d.label)&&brush(d.brush)));
  }
  async function applyPlotly(c){
    const graph=$('chart'),changes={};
    for(const [a,r] of Object.entries(c.ranges))if(graph.layout[a])changes[a+'.range']=r;
    if(c.camera&&graph.layout.scene)changes['scene.camera']=c.camera;
    if(Object.keys(changes).length)await Plotly.relayout(graph,changes);
    const hidden=c.hidden.filter(i=>i<graph.data.length);
    if(hidden.length)await Plotly.restyle(graph,{visible:'legendonly'},hidden);
    const dims=graph.data[0].dimensions;
    if(dims&&c.dimensions?.length===dims.length){
      const ordered=c.dimensions.map(d=>dims.find(x=>x.label===d.label));
      if(ordered.every(Boolean)&&new Set(ordered).size===dims.length){
        const next=ordered.map((d,i)=>({...d,constraintrange:c.dimensions[i].brush}));
        await Plotly.restyle(graph,{dimensions:[next]},[0]);
      }
    }
  }
  // A reload recreates the pages from their normal preference loaders.
  // Only the active layout and camera need a one-time handoff.
  let resume;
  try{
    resume=JSON.parse(sessionStorage.getItem(oneTime));
    sessionStorage.removeItem(oneTime);
  }catch{}
  function restorePanels(){
    if(!resume)return;
    const {panels,chart}=resume;
    resume=null;
    $('corrPicker').open=panels.correlation;
    $('corrMeta').querySelector('details').open=panels.sources;
    if(!$('charts').hidden){
      $('moreAxes').open=panels.more;
      $('referencePanel').querySelector('details').open=panels.references;
      $('variants').querySelectorAll('details').forEach((d,i)=>d.open=panels.seeds.includes(state.visible[i].id));
      $('refOptions').querySelectorAll('details').forEach(d=>{
        d.open=panels.groups.includes(d.dataset.group);
        if(d.dataset.legacy&&panels.groups.includes(d.dataset.legacy))d.parentElement.open=d.open=true;
      });
      if(chart)pending={chart,revision:state.revision};
    }
    message('已套用設定。');
  }
  let pending;
  async function restoreChart(){
    if(!pending)return;
    const {chart,revision}=pending;
    pending=null;
    if(revision!==state.revision||chart.engine!==$('engine').value)return;
    try{
      if(chart.engine==='mpl')await figures.restore(chart);
      else await applyPlotly(chart);
    }catch{message('已套用設定，圖表視野無法還原，請重新繪製。')}
  }
  function apply({view,preferences,panels,chart}){
    const before=storedKeys().map(k=>[k,localStorage.getItem(k)]);
    const oldView=readView();
    function clear(){
      for(const key of storedKeys())localStorage.removeItem(key);
      localStorage.removeItem(prefix+'viewFallback');
    }
    try{
      sessionStorage.setItem(oneTime,JSON.stringify({panels,chart}));
      clear();
      for(const [key,v] of Object.entries(preferences))localStorage.setItem(prefix+key,JSON.stringify(v));
      writeView(view);
      history.replaceState(null,'',view.page);
    }catch{
      sessionStorage.removeItem(oneTime);
      clear();
      for(const [key,value] of before)localStorage.setItem(key,value);
      writeView(oldView);
      throw Error('無法套用，請檢查瀏覽器的網站儲存權限及空間。');
    }
    location.reload();
  }
  function notice(msg,error=false){
    status.textContent=msg;status.classList.toggle('error',error);
  }
  function selectText(){
    editor.focus();editor.select();editor.scrollTop=0;
  }
  function fill(raw){
    const doc=parse(raw);
    editor.value=JSON.stringify(doc,null,2);
    notice('已載入 '+doc.view.page.slice(1)+' 設定，按「套用設定」後生效。');
    selectText();
  }
  $('copySettings').onclick=()=>{
    if(activePage==='simulation')simulationView.pause();
    if(activePage==='evolution')evolutionView.pause();
    dialog.showModal();
    try{
      fill(JSON.stringify(snapshot()));
      notice('已選取目前設定，可直接複製或貼上。');
    }catch(e){editor.value='';notice(e.message,true)}
  };
  $('closeSettings').onclick=()=>dialog.close();
  dialog.onclose=()=>{editor.value='';status.textContent=''};
  editor.oninput=()=>notice('按「套用設定」後生效。關閉視窗可取消。');
  $('selectText').onclick=selectText;
  $('copyText').onclick=async()=>{
    selectText();
    try{
      parse(editor.value);
    }catch(e){notice(e.message,true);return}
    try{
      await navigator.clipboard.writeText(editor.value);
      notice('設定已複製，可在另一個瀏覽器貼上。');
    }catch{notice('已選取設定，請按 Ctrl+C 手動複製。')}
  };
  $('exportSettings').onclick=()=>{
    try{
      const doc=parse(editor.value);
      const ds=doc.view.page==='#correlation'?doc.preferences.correlation.dataset:doc.view.dataset;
      const name=doc.view.page==='#papers'?'papers':doc.view.page==='#simulation'?doc.preferences.simulation.method:
        doc.view.page==='#correlation'?ds:doc.preferences['plot/'+ds]?.group||ds;
      const filename=name.replace(/[^\p{L}\p{N}_.-]+/gu,'_').slice(0,70);
      const blob=new Blob([JSON.stringify(doc,null,2)],{type:'application/json'});
      const a=el('a');
      a.href=URL.createObjectURL(blob);
      a.download=app+'_'+filename+'_'+doc.view.page.slice(1)+'.json';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
      notice('已匯出設定檔。');
    }catch(e){notice(e.message,true)}
  };
  const file=$('settingsFile');
  $('importSettings').onclick=()=>file.click();
  file.onchange=async()=>{
    const selected=file.files[0];
    if(!selected)return;
    file.value='';
    try{
      if(selected.size>limit)throw Error('設定檔不可超過 2 MB。');
      fill(await selected.text());
    }catch(e){notice(e.message,true)}
  };
  $('applySettings').onclick=()=>{
    try{
      const doc=parse(editor.value);
      if(confirm('確定套用並取代本瀏覽器的本站設定？登入狀態會保留。'))apply(doc);
    }catch(e){notice(e.message,true)}
  };
  return {restorePanels,restoreChart};
})();
