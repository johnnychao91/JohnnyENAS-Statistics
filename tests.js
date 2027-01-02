'use strict';
const experimentTests=(()=>{
  let report;
  const levels={trivial:'極小',small:'小',medium:'中',large:'大'};
  const heading=metric=>metric+(metric==='HV'?'（越大越好）':'（越小越好）');
  const relation=d=>d>0?'較佳':d<0?'較差':'相近';
  const field=()=>$('testValue').value;
  const label=()=>field()==='d'?'Cohen’s d':field()==='p'||studentTest.unadjusted(report.mode)||report.mode==='legacy'?'原始 p 值':'校正後 p 值';
  const formatP=p=>String(Number(p.toPrecision(4)));
  const summary=s=>s.n?s.mean.toFixed(6)+' ± '+s.std.toFixed(6):'無有效分數';
  const value=c=>!c?'N/A':field()==='adjusted'&&c.reject===null?'—':
    (field()==='d'?c.d.toFixed(3):formatP(field()==='p'?c.p:(c.adjusted??c.p)))+(c.degenerate?' †':'');
  const decision=c=>c.reject===null?'未納入檢定':c.reject?'達顯著，拒絕 H₀':'未達顯著，未拒絕 H₀';
  const familyText=m=>m.compared?'α = '+Number(m.alpha.toPrecision(6))+
    (report.mode==='legacy'?'（0.05 ÷ '+m.count+'）':'')+
    ' · 檢定範圍內 '+m.significant+' / '+m.compared+' 組達顯著':'範圍內無有效比較';
  function color(c){
    if(!c||c.reject===null)return '#f4f6f5';
    const end=c.direction<0?[248,104,107]:[99,190,123];
    const intensity=c.direction?Math.min(c.d,1):0;
    return 'rgb('+[255,236,142].map((v,i)=>Math.round(v+(end[i]-v)*intensity)).join(',')+')';
  }
  function describe(m,i,j){
    const row=report.items[i],col=report.items[j],c=m.rows[i][j];
    const prefix=row.name+' 相較於 '+col.name;
    if(!c)return prefix+' · 缺少有效分數';
    return prefix+' · '+m.metric+' 平均表現'+relation(c.direction)+' · 原始 p = '+formatP(c.p)+
      (c.adjusted!==null&&!studentTest.unadjusted(report.mode)?' · 校正後 p = '+formatP(c.adjusted):'')+
      ' · d = '+c.d.toFixed(3)+'（'+levels[c.effect]+'） · '+decision(c);
  }
  function matrix(m){
    const block=el('section'),head=el('div'),key=el('div'),scroll=el('div'),table=el('table');
    const info=el('div'),items=report.items,header=table.createTHead().insertRow();
    head.className='section-head';key.className='corr-legend';
    const headingText=heading(m.metric)+' · '+label();
    head.append(el('h2',headingText));
    const stats=el('span',familyText(m));
    const png=el('button','下載 PNG');
    png.onclick=()=>saveMatrix(m);
    key.append(stats,png);head.append(key);
    scroll.className='corr-scroll';scroll.tabIndex=0;
    table.setAttribute('aria-label',report.dataset+' '+headingText);
    header.append(el('th','實驗'));
    const body=table.createTBody();
    for(const i of report.visible){
      const item=items[i];
      const s=m.samples[i],col=el('th',item.name),title=el('th',item.name);
      if(i===report.baseline){
        col.className=title.className='control';
        col.append(el('small','Baseline'));title.append(el('small','Baseline'));
      }else if(!item.included){
        col.append(el('small','範圍外'));title.append(el('small','範圍外'));
      }
      col.append(el('small',summary(s)));col.scope='col';title.scope='row';
      title.append(el('small',s.n+' / '+item.runs.length+' runs'));
      title.title=col.title=item.name+' · '+details(item.e)+' · '+item.e.id;
      header.append(col);
      const tr=body.insertRow();tr.append(title);
      for(const j of report.visible){
        const c=m.rows[i][j];
        const td=tr.insertCell();
        if(i===j){td.textContent='—';continue}
        td.style.backgroundColor=color(c);
        td.textContent=value(c);
        if(!c)continue;
        if(c.reject)td.className='paired';
        if(c.reject===null)td.className='excluded';
        td.tabIndex=0;
        td.title=describe(m,i,j);
        td.setAttribute('aria-label',td.title);
      }
    }
    info.className='testDetail';info.hidden=true;info.setAttribute('role','status');
    function inspect(cell){
      if(!cell||cell.tabIndex!==0)return;
      const i=report.visible[cell.parentNode.sectionRowIndex],j=report.visible[cell.cellIndex-1];
      const was=body.querySelector('.inspected');
      was?.classList.remove('inspected');
      info.hidden=was===cell;
      if(info.hidden)return;
      cell.classList.add('inspected');
      info.replaceChildren(el('strong',describe(m,i,j)));
      for(const k of [i,j]){
        const s=m.samples[k];
        info.append(el('div',items[k].name+' · '+summary(s)+' · n = '+s.n+' · seed '+s.seeds.join('、')));
      }
    }
    body.onclick=event=>inspect(event.target.closest('td'));
    body.onkeydown=event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();inspect(event.target)}
    };
    scroll.append(table);
    block.append(head,scroll,info);
    if(m.degenerate)block.append(el('small','† 沿用報告的特殊處理。兩邊都只有 1 筆或相同常數時 p 記為 1，兩組皆為不同常數時 p 為 0。兩組變異數皆為 0 時 d 記為 0。'));
    return block;
  }
  function paint(){
    if(!report)return;
    const panel=$('testMatrices'),legend=el('div'),outline=el('b');
    legend.className='corr-legend testLegend';
    legend.append('左側實驗相較上方實驗',el('span','較差'),el('i'),'相近',el('i'),'較佳',outline,'達顯著 · 灰格不判定');
    panel.replaceChildren(legend,...report.metrics.map(matrix));
  }
  function clear(note){
    report=null;
    $('testControls').hidden=true;
    $('testCsv').disabled=$('testTxt').disabled=true;
    $('testSummary').textContent=note;
    $('testMatrices').replaceChildren();
    $('testProgress').hidden=true;
  }
  // Keep the saved scope and sidebar order intact, even when the control is hidden.
  function baselineFirst(list,base){
    return list.indexOf(base)>0?[base,...list.filter(item=>item!==base)]:list;
  }
  function configure(shown){
    const cross=!!state.origins,group=cross?'跨群組比較':$('group').value,saved=state.datasets[prevDataset];
    const plan=saved.testPlan??={mode:'baseline',scopes:[]};
    const candidates=cross?shown:state.index.experiments.filter(e=>e.objectiveMode!=='single'&&(!group||e.groups.includes(group)))
      .sort((a,b)=>titleOf(a).localeCompare(titleOf(b),undefined,{numeric:true}));
    const byId=new Map(candidates.map(e=>[e.id,e]));
    const title=e=>names[e.id]||titleOf(e);
    const option=e=>title(e)+' · '+e.mode+' · '+e.id.slice(0,5);
    let scope=plan.scopes.find(s=>s.group===group);
    const initial=!scope;
    if(initial){
      scope={group,ids:(group?candidates:shown).map(e=>e.id),baseline:''};
      plan.scopes.push(scope);
    }
    // Browsing a group never adds its unselected members to a cross-group test.
    $('testScope').hidden=cross;
    if(cross){
      scope.ids=shown.map(e=>e.id);
      if(!byId.has(scope.baseline))scope.baseline='';
    }
    const family=scope.ids.map(id=>byId.get(id)).filter(Boolean);
    const included=new Set(family.map(e=>e.id));
    const missing=scope.ids.length-family.length;
    const isControl=e=>{
      if(cross)return e.mode!=='Baseline'&&!(e.ps??e.bp)?.some(Boolean)&&!e.es?.some(Boolean)&&!e.mss.some(Boolean);
      const label=e.groupLabels?.[group];
      if(group.endsWith('_obj_revJacov'))return label==='FLOPs + SynFlow + Jacov';
      if(group.includes('_obj_'))return e.metrics.length===4;
      if(group.endsWith('_LW_代理對照'))return e.algorithm==='synflow';
      if(group.endsWith('_LW_五目標對照')||/_JohnnyENAS_C_pop\d+$/.test(group)){
        return e.algorithm===(family.some(item=>item.algorithm==='JohnnyENAS_B')?'JohnnyENAS_B':'LW_JohnnyENAS_B');
      }
      if(/_LW_(菁英比例|交配策略|突變策略|決策來源|最差位置突變倍率|[AB]_指標正規化)$/.test(group)){
        return ['菁英比例 0','交配 best_to_samebit','突變 mix','決策 dual','突變倍率 3×','正規化 none'].includes(label);
      }
      const interval=group.endsWith('_MSS')?e.mss:group.includes('_LW_ES')?(e.es??[0,0]):e.ps??e.bp;
      return interval?.length===2&&interval.every(n=>n===0);
    };
    if(!scope.baseline&&!missing)scope.baseline=(family.find(isControl)??family[0])?.id||'';
    const useBase=studentTest.usesBaseline(plan.mode);
    const base=useBase?byId.get(scope.baseline):null;
    const ordered=baselineFirst(family,base);
    const control=$('testBaseline'),mode=$('testMode');
    mode.value=plan.mode;
    mode.onchange=()=>{plan.mode=mode.value;redraw()};
    $('testBaseLabel').hidden=!useBase;
    control.replaceChildren(...ordered.map(e=>new Option(option(e),e.id)));
    control.value=scope.baseline;
    control.disabled=!family.length;
    control.onchange=()=>{scope.baseline=control.value;redraw()};
    $('showTestBase').hidden=!useBase||!base||state.picks.has(base.id);
    $('showTestBase').onclick=()=>{pick(base,true);list();redraw()};
    $('testScopeCount').textContent=family.length+' 個實驗 · 矩陣顯示 '+shown.length+' 個';
    $('testUseGroup').disabled=!group;
    function replace(ids){
      state.updatedGroups?.delete(group);
      scope.ids=ids;
      if(!ids.includes(scope.baseline))scope.baseline='';
      redraw();
    }
    $('testUseGroup').onclick=()=>{
      if(shown.length<2){
        for(const e of candidates)pick(e,true);
        list();
      }
      replace(candidates.map(e=>e.id));
    };
    $('testUseShown').onclick=()=>replace(shown.map(e=>e.id));
    const choices=$('testScopeList'),focused=document.activeElement;
    const restore=choices.contains(focused)?focused.value:null;
    choices.replaceChildren(...candidates.map(e=>{
      const row=el('label'),box=el('input');
      row.className='inline';row.title=details(e);
      box.type='checkbox';box.value=e.id;box.checked=included.has(e.id);
      box.onchange=()=>replace(box.checked?[...scope.ids,e.id]:scope.ids.filter(id=>id!==e.id));
      row.append(box,option(e));return row;
    }));
    if(restore)Array.from(choices.querySelectorAll('input')).find(b=>b.value===restore)?.focus({preventScroll:true});
    $('testHint').textContent=(state.updatedGroups?.has(group)?'已依最新群組更新檢定範圍。':'')+
      (cross?'跨群組檢定只納入已勾選的多目標實驗，共用實驗只計一次。':'左側只切換矩陣顯示。')+
      (useBase?'僅判定與 Baseline 的比較。':'判定範圍內的所有配對。')+
      (studentTest.unadjusted(plan.mode)?'以原始 p ≤ 0.05 判定，未做多重比較校正。':
        plan.mode==='legacy'?'舊版以原始 p 值判定，HV、IGD 各自按有效實驗數設定門檻。':'HV、IGD 各自校正。')+
      (!$('showTestBase').hidden?'目前已隱藏 Baseline。':'');
    $('testControls').hidden=false;
    if(initial)savePlot();
    return {group,mode:plan.mode,method:mode.selectedOptions[0].textContent,missing,included,
      baseline:ordered.indexOf(base),experiments:[...ordered,...shown.filter(e=>!included.has(e.id))]};
  }
  async function render(selected,revision){
    selected=selected.filter(e=>e.objectiveMode!=='single');
    clear('請從左側選擇至少兩個實驗。');
    const {group,mode,method,missing:unavailable,included,baseline,experiments}=configure(selected);
    if(unavailable){
      $('testSummary').textContent='原檢定範圍有 '+unavailable+' 個實驗已不在清單，請重新套用整組或左側勾選。';
      return;
    }
    if(included.size<2){
      $('testSummary').textContent=state.origins?'請從左側跨群組勾選至少兩個多目標實驗。':
        '請展開「統計檢定範圍」納入至少兩個實驗，或按「改用左側勾選」。';
      return;
    }
    if(selected.length<2)return;
    const dataset=prevDataset,items=[],p=$('testProgress');
    const current=()=>state.revision===revision&&activePage==='tests';
    const titles=experiments.map(e=>names[e.id]||titleOf(e));
    p.max=experiments.length;p.value=0;p.hidden=false;
    $('testSummary').textContent='正在讀取各實驗的最終 HV 和 IGD…';
    try{
      for(let i=0;i<experiments.length;i+=6){
        await Promise.all(experiments.slice(i,i+6).map(async(e,k)=>{
          const records=await seedBlocks.records(dataset,e);
          if(!current())return;
          const title=titles[i+k],duplicate=titles.indexOf(title)!==titles.lastIndexOf(title);
          const name=duplicate?title+' · '+e.mode+' '+e.id.slice(0,5):title;
          const seeds=new Set([...runSet(e)].map(n=>e.seeds[n]));
          const runs=records.filter(r=>seeds.has(r.seed)).map(r=>({
            seed:r.seed,HV:r.curve?.[1].at(-1),IGD:r.curve?.[2].at(-1)
          }));
          items[i+k]={name,e,runs,included:included.has(e.id)};
          p.value++;
        }));
        if(!current())return;
      }
      const visible=baselineFirst(selected.map(e=>experiments.indexOf(e)),baseline);
      const metrics=['HV','IGD'].map(metric=>studentTest.matrix(items,metric,{mode,baseline}));
      const n=items.reduce((sum,e)=>sum+(e.included?e.runs.length:0),0);
      const missing=metrics.filter(m=>m.samples.some((s,i)=>s.n!==items[i].runs.length));
      const notice=missing.length?' · '+missing.map(m=>m.metric).join('、')+' 缺少部分最終分數，請核對有效 run 數。':'';
      $('testSummary').textContent=dataset+' · 顯示 '+visible.length+' 個實驗 · 檢定範圍 '+included.size+' 個實驗、'+n+' runs · '+method+' · 雙尾 Student t 檢定（獨立樣本、等變異）'+notice;
      report={items,visible,metrics,dataset,group,mode,method,baseline};
      paint();
      $('testCsv').disabled=$('testTxt').disabled=false;
    }catch(error){
      if(current())$('testSummary').textContent='無法完成檢定，請按「重新計算」重試。'+error.message;
    }finally{if(current())p.hidden=true}
  }
  $('testValue').onchange=paint;

  function download(blob,suffix,source=report){
    if(!blob){message('匯出失敗，請減少實驗數後重試。');return}
    const a=el('a');
    a.href=URL.createObjectURL(blob);
    a.download=(source.group||source.dataset)+'_t_test_'+suffix;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function csvField(v){
    if(typeof v==='number')return String(v);
    const text=String(v??'');
    return '"'+(/^\s*[=+\-@]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
  }
  $('testCsv').onclick=()=>{
    const {mode,items,baseline,visible}=report,shown=new Set(visible);
    const rows=[['dataset','group','metric','row','column','row_id','column_id','row_n','column_n',
      'row_seeds','column_seeds','row_mean','column_mean','row_std','column_std','df','p','alpha',
      'reject_H0','cohen_d','effect','row_performance','degenerate','mode','baseline_id','family_size',
      'row_in_scope','column_in_scope','row_shown','column_shown','tested','adjusted_p','valid_experiments']];
    for(const m of report.metrics)for(const [i,a] of report.items.entries())for(let j=0;j<i;j++){
      const b=report.items[j],x=m.samples[i],y=m.samples[j],c=m.rows[i][j];
      rows.push([report.dataset,report.group,m.metric,a.name,b.name,a.e.id,b.e.id,x.n,y.n,
        x.seeds.join(' '),y.seeds.join(' '),x.mean,y.mean,x.std,y.std,c?.df,c?.p,m.alpha,
        c?.reject,c?.d,c?.effect,c?relation(c.direction):'N/A',c?.degenerate,mode,items[baseline]?.e.id,
        m.compared,a.included,b.included,shown.has(i),shown.has(j),c?.reject!=null,c?.adjusted,m.count]);
    }
    const csv=rows.map(row=>row.map(csvField).join(',')).join('\r\n');
    download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'results.csv');
  };
  $('testTxt').onclick=()=>{
    const {items,dataset,metrics,mode,baseline,visible}=report;
    const lines=['Dataset: '+dataset,'Student t-test | two-sided | independent samples | equal variance',
      'Mode: '+mode,'Baseline: '+(items[baseline]?.e.id??'N/A')];
    items.forEach(({name,included,e},i)=>{
      lines.push(name+' ['+e.id+'] | '+(included?'in scope':'out of scope')+' | '+(visible.includes(i)?'shown':'hidden'));
      for(const m of metrics){
        const s=m.samples[i];
        lines.push(m.metric+': '+(s.n?s.mean.toFixed(4)+' ('+s.std.toFixed(4)+') | n='+s.n+' | seeds='+s.seeds.join(','):'N/A'));
      }
      lines.push('-'.repeat(80));
    });
    for(const m of metrics){
      lines.push('','Alpha: '+(m.alpha??'N/A')+(mode==='legacy'?' | raw p, 0.05 / valid experiments (n='+m.count+')':''),
        'Metric: '+m.metric+' | significant: '+m.significant+'/'+m.compared);
      for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
        const c=m.rows[j][i],prefix='['+m.metric+'] '+items[j].name;
        if(!c){lines.push(prefix+' vs '+items[i].name+' | N/A');continue}
        const rel=['worse than','similar to','better than'][c.direction+1];
        lines.push(prefix+' '+rel+' '+items[i].name+' | p='+c.p+' | adjusted_p='+(c.adjusted??'N/A')+' | effect='+c.effect+
          ' (d='+c.d.toFixed(3)+') | '+(c.reject===null?'Not tested':c.reject?'Reject H0':'Fail to reject H0')+(c.degenerate?' | degenerate':''));
      }
    }
    download(new Blob([lines.join('\n')+'\n'],{type:'text/plain;charset=utf-8'}),'report.txt');
  };
  function saveMatrix(m){
    const source=report,{items,dataset,group,visible,method,baseline}=source;
    const canvas=el('canvas'),ctx=canvas.getContext('2d');
    ctx.font='14px sans-serif';
    const first=Math.ceil(Math.max(160,...visible.map(i=>ctx.measureText(items[i].name).width+24)));
    const w=Math.max(184,first),h=32,top=136,width=first+w*visible.length+32,height=top+h*visible.length+20;
    const scale=Math.min(2,16384/width,16384/height,Math.sqrt(25000000/(width*height)));
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    ctx.scale(scale,scale);ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#17342f';ctx.textBaseline='middle';ctx.font='bold 18px sans-serif';
    ctx.fillText([dataset,group,heading(m.metric),label()].filter(Boolean).join(' · '),16,20,width-32);
    ctx.font='13px sans-serif';
    ctx.fillText(method+(baseline>=0?'（'+items[baseline].name+'）':'')+' · '+familyText(m),16,44,width-32);
    ctx.fillText('雙尾 Student t 檢定 · 左側相較上方　綠色較佳、紅色較差、粗框達顯著、灰格不判定',16,65,width-32);
    const x=i=>16+first+i*w;
    ctx.fillStyle='#f4f9f7';ctx.fillRect(16,84,width-32,top-84);ctx.fillRect(16,top,first,h*visible.length);
    for(const [row,i] of visible.entries()){
      const y=top+row*h,s=m.samples[i],item=items[i];
      ctx.fillStyle='#17342f';ctx.textAlign='left';ctx.fillText(item.name,23,y+h/2,first-14);
      ctx.textAlign='center';ctx.fillText(item.name,x(row)+w/2,98,w-10);
      ctx.fillText(summary(s)+' · n='+s.n,x(row)+w/2,118,w-10);
      for(const [col,j] of visible.entries()){
        const c=m.rows[i][j];
        ctx.fillStyle=i===j?'#fff':color(c);ctx.fillRect(x(col),y,w,h);
        if(c?.reject){ctx.lineWidth=2;ctx.strokeStyle='#16453d';ctx.strokeRect(x(col)+1,y+1,w-2,h-2)}
        ctx.fillStyle='#142a27';ctx.fillText(i===j?'—':value(c),x(col)+w/2,y+h/2,w-8);
      }
    }
    const suffix=m.metric+'_'+(source.mode==='legacy'?'legacy_'+(field()==='d'?'d':'p'):field())+'.png';
    canvas.toBlob(blob=>download(blob,suffix,source));
  }
  return {clear,render};
})();
