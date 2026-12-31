'use strict';
const paperComparison=(()=>{
  const ids={ims:'e66f711e1a08',tree:'68dfd0c992cd',evo:'1ed975552f91'};
  const datasets={
    NAS101:'NAS-Bench-101 · CIFAR-10',
    'NAS201-C10':'NAS-Bench-201 · CIFAR-10',
    'NAS201-C100':'NAS-Bench-201 · CIFAR-100',
    'NAS201-IN16':'NAS-Bench-201 · ImageNet16-120'
  };
  const units={h:3600,min:60,s:1};
  const options=['control','PS_BP','PS_EP','PS_FBN','PS_NP','PS_KP','PS_SP','PS_Breakthrough',
    'ES_NSGA3','ES_PCD','ES_SPEA2_T','ES_SDE','ES_IBEA_EPS','ES_AD'];
  const rankings={best:'PS、ES 各自最佳',overall:'只看整體最低 Error',bestPS:'PS 最佳',bestES:'ES 最佳'};
  const choice=k=>rankings[k]??(k==='control'?'PS、ES 關閉（0 → 0）':k.replace('_',' · ')+'（0 → 1）');
  const defaults={benchmark:'all',variant:'best',unit:'h'};
  function valid(v){
    return (v.benchmark===undefined||v.benchmark==='all'||typeof v.benchmark==='string'&&Object.hasOwn(datasets,v.benchmark))&&
      (v.variant===undefined||options.includes(v.variant)||typeof v.variant==='string'&&Object.hasOwn(rankings,v.variant))&&
      (v.unit===undefined||typeof v.unit==='string'&&Object.hasOwn(units,v.unit));
  }

  // Store published accuracies and their spreads verbatim. Times in IMS are seconds,
  // TF-MOTNAS reports hours. Transfers reuse the CIFAR-10 search, never a new search.
  const ims=[
    {name:'IMS-LOMONAS',search:[299032,195191],data:[[93.46,.20,13406],[94,.21,12116],[71.67,.86,24233],[45.04,.80,73524]]},
    {name:'TF-IMS-LOMONAS',search:[10141,3732],data:[[93.74,.23,54656],[94.34,.03,39850],[73.39,.17,79700],[46.49,.02,241811]]}
  ];
  const tree=[
    {name:'TF-MOTNAS-A',direct:[[94.37,.01,2.8,80.2],[73.47,.12,2.9,78.6],[46.86,.36,2.9,217.9]],
      transfer:[[73.50,.06],[46.98,.29]]},
    {name:'TF-MOTNAS-B',direct:[[93.82,.37,.8,69.2],[71.46,1.49,.8,68.6],[45.04,1.31,.7,196.3]],
      transfer:[[71.36,1.34],[45.44,1.43]]}
  ];
  const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
  function summarize(entry){
    const errors=entry.runs.map(r=>r[0]),error=mean(errors);
    return {error,sd:Math.sqrt(mean(errors.map(v=>(v-error)**2))),n:errors.length,
      search:mean(entry.runs.map(r=>r[1])),proxy:entry.runs.every(r=>Number.isFinite(r[2]))?mean(entry.runs.map(r=>r[2])):null};
  }
  function ownRows(ds,variant,own){
    if(!own)return [];
    if(!Object.hasOwn(rankings,variant)){
      const entry=own.datasets[ds]?.[variant];
      return entry?[{name:'JohnnyENAS',source:'own',variant,...entry,...summarize(entry)}]:[];
    }
    const winners=own.best[ds].map(entry=>({
      ...entry,...summarize(entry),source:'own',family:entry.variant.slice(0,2),
      sum:entry.runs.reduce((s,r)=>s+Math.round(r[0]*1e10),0)
    }));
    const low=Math.min(...winners.map(r=>r.sum));
    return winners.filter(r=>variant==='best'||variant==='best'+r.family||variant==='overall'&&r.sum===low)
      .map(r=>({...r,name:'JohnnyENAS · '+r.family,
        label:winners.filter(x=>x.family===r.family).length>1?'並列最佳':'最佳'}));
  }
  function rows(ds,variant,own){
    const i=Object.keys(datasets).indexOf(ds);
    const result=ims.map(({name,data,search})=>{
      const [acc,sd,evaluation]=data[i];
      return {name,source:'ims',table:['9','10','10、11','10、11'][i],n:31,
        error:+(100-acc).toFixed(2),sd,search:search[Math.min(i,1)],evaluation,transfer:i>1};
    });
    if(i===0)result.push({name:'TF-MOTNAS',source:'tree',table:'1',missing:'未報告 NAS101'});
    else for(const {name,direct,transfer} of tree){
      const [acc,sd,cost,test]=direct[i-1];
      result.push({name,source:'tree',table:'1',n:30,error:+(100-acc).toFixed(2),sd,search:cost*3600,evaluation:test*3600});
      if(i>1){
        const [acc,sd]=transfer[i-2];
        result.push({name,source:'tree',table:'3',n:30,error:+(100-acc).toFixed(2),sd,search:direct[0][2]*3600,transfer:true});
      }
    }
    // Correlation results must never enter an error or time column.
    result.push({name:'EvoREP',source:'evo',table:i?'II':'IV',missing:'僅報 τ = '+[.615,.789,.778,.746][i].toFixed(3)});
    result.push(...ownRows(ds,variant,own));
    return result.sort((a,b)=>Number(!!a.transfer)-Number(!!b.transfer));
  }
  const shown=v=>v.benchmark==='all'?Object.keys(datasets):[v.benchmark];
  const fmt=(s,u)=>s==null?'—':(s/units[u]).toLocaleString('en-US',{maximumFractionDigits:u==='h'?4:2});
  const errorText=r=>r.error==null?'—':r.error.toFixed(r.source==='own'?3:2)+' ± '+r.sd.toFixed(r.source==='own'?3:2);
  const setup=r=>r.window?r.variant.slice(3)+'（'+r.window.join(' → ')+'）':
    r.missing||(r.source==='own'?choice(r.variant):r.transfer?'C10 遷移':'直接搜尋');
  const sourceText=r=>r.source==='own'?'本機實測':'表 '+r.table;

  function csv(view,own,index){
    const {unit}=view;
    const lines=[['資料集','方法','設定','Error (%)','SD (百分點)','搜尋時間 ('+unit+')','評估時間 ('+unit+')',
      '還原指標耗時估計 ('+unit+')','runs','計時依據','來源','DOI','公開實驗 ID']];
    const time=s=>s==null?'':Number((s/units[unit]).toFixed(8));
    for(const ds of shown(view))for(const r of rows(ds,view.variant,own)){
      const paper=index.get(ids[r.source]);
      lines.push([ds,r.name+(r.label?' '+r.label:''),setup(r),r.error?.toFixed(6),r.sd?.toFixed(6),time(r.search),time(r.evaluation),
        time(r.proxy),r.n,r.missing?'':r.source==='own'?'Experiment Wall Time':
          (r.source==='ims'?'論文 GPU 秒':'論文 GPU 小時')+(r.transfer?' · 沿用 CIFAR-10 搜尋時間':''),
        paper?paper.name+' '+sourceText(r):'LW_JohnnyENAS_B',paper?.url,r.id]);
    }
    return '\ufeff'+lines.map(line=>line.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  }
  const timeCell=(s,u)=>s==null?'—':fmt(s,u);
  function table(ds,view,own){
    const {variant,unit}=view,allRows=rows(ds,variant,own);
    const body=allRows.map(r=>{
      const local=r.source==='own';
      const ref=local?'<button type="button" data-run-id="'+r.id+'" aria-controls="pc-'+r.id+'">本機實測 ↓</button>':
        '<button data-act="locate" data-id="'+ids[r.source]+'" title="在論文庫開啟 '+r.name+'">'+sourceText(r)+' ↗</button>';
      return '<tr class="'+(local?'pc-own':r.missing?'pc-missing':r.transfer?'pc-transfer':'')+'">'+
        '<th scope="row">'+r.name+(r.label?' <small>'+r.label+'</small>':'')+'</th><td>'+setup(r)+'</td><td>'+errorText(r)+'</td>'+
        '<td>'+timeCell(r.search,unit)+'</td><td>'+timeCell(r.evaluation,unit)+'</td><td>'+(r.n??'—')+'</td><td>'+ref+'</td></tr>';
    }).join('');
    const heads=['方法','搜尋設定','Error (%) ↓','搜尋時間 ('+unit+')','評估時間 ('+unit+')','Runs','資料來源'];
    const name=datasets[ds];
    const detail=allRows.filter(r=>r.source==='own').map(entry=>{
      const title=entry.name+' · '+setup(entry);
      return '<details class="pc-runs" id="pc-'+entry.id+'"><summary>'+title+' · '+entry.runs.length+' runs'+
        '<span>還原指標計算成本估計　'+(entry.proxy==null?'缺少完整計時':fmt(entry.proxy,unit)+' '+unit+' / run')+'</span></summary>'+
        '<p>LW_JohnnyENAS_B · '+title+' · '+entry.id+' · 每次搜尋 5,000 次評估</p>'+
        '<div class="pc-scroll"><table aria-label="'+ds+' 逐次結果"><thead><tr><th>Seed</th><th>最低 Test Error (%)</th><th>實測時間 ('+unit+')</th><th>還原指標成本 ('+unit+')</th></tr></thead><tbody>'+
        entry.runs.map(([error,wall,proxy],i)=>'<tr><th scope="row">'+own.seeds[i]+'</th><td>'+error.toFixed(3)+'</td><td>'+fmt(wall,unit)+'</td><td>'+fmt(proxy,unit)+'</td></tr>').join('')+
        '</tbody></table></div></details>';
    }).join('');
    return '<section class="pc-block"><h2>'+name+'</h2><div class="pc-scroll" tabindex="0" role="region" aria-label="'+name+' 比較表">'+
      '<table class="pc-table" aria-label="'+name+'"><thead><tr>'+heads.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'+detail+'</section>';
  }
  function mount(target,view,index,remember){
    const option=(key,label)=>'<option value="'+key+'">'+label+'</option>';
    target.innerHTML='<section class="pc-tools"><div class="section-head"><h2>測試錯誤率與搜尋時間</h2>'+
      '<button type="button" id="pcCsv" disabled>匯出 CSV</button></div>'+
      '<div class="row pc-select"><div class="row" role="group" aria-label="比較資料集">'+
      ['all',...Object.keys(datasets)].map(ds=>'<button type="button" data-bench="'+ds+'">'+(ds==='all'?'全部':ds)+'</button>').join('')+'</div>'+
      '<label class="inline">LW_JohnnyENAS_B<select id="pcVariant"><optgroup label="依平均 Error 選取">'+
      Object.keys(rankings).map(k=>option(k,choice(k))).join('')+'</optgroup><optgroup label="固定區間">'+
      options.map(k=>option(k,choice(k))).join('')+'</optgroup></select></label>'+
      '<label class="inline">時間單位<select id="pcUnit">'+option('h','小時')+option('min','分鐘')+option('s','秒')+'</select></label></div>'+
      '<p>Error 為測試錯誤率（平均值 ± 標準差），越低越好。論文列出 GPU 時間成本，JohnnyENAS 列出每個 run 的平均實際耗時。硬體、搜尋預算與快取不同，時間僅供參考。</p>'+
      '<p class="pc-selection">每個資料集各比較 133 組 PS 和 114 組 ES，依 6 個共同 seed 的平均 Error 選出最佳設定，保留所有並列結果。依測試結果事後篩選，僅供探索。</p>'+
      '<details class="pc-notes"><summary>計算方式與來源</summary>'+
      '<p>論文的 Error (%) 以 100 減去測試準確率，標準差不變。搜尋與評估分列，破折號代表沒有對應數值。C10 遷移列沿用 CIFAR-10 的搜尋時間。</p>'+
      '<p>IMS-LOMONAS 與 TF-IMS-LOMONAS 使用 b = 8，每個 run 有 3,000 次評估，最多選 20 個代表架構測試。表 9–11 以 GPU 秒記錄成本，架構訓練時間來自基準資料庫。</p>'+
      '<p>TF-MOTNAS 表 1、3 以 GPU 小時列出搜尋成本，直接搜尋取最終前緣中測試準確率最高的架構。表 3 未列遷移後的評估時間。</p>'+
      '<p>LW_JohnnyENAS_B 使用 6 個共同 seed（0、100、200、300、400、500），族群大小 50。每個 run 評估 5,000 次，從最終菁英 Archive 取最低測試錯誤率，再計算六次的平均和母體標準差。</p>'+
      '<p>7 種 PS 和 6 種 ES 各測試 19 個啟用區間，每次只啟用其中一種方法。每組的六次搜尋都使用同一方法和區間。0 → 0 僅供對照。先完成搜尋，再依測試結果挑選設定，可能高估對新資料的表現。</p>'+
      '<p>實測時間取自 Experiment Wall Time，含快取與等待時間。展開逐次結果可查還原的指標耗時，包含原始計算時間估計，與實測時間分開計算。</p></details>'+
      '<div class="pc-status" role="status"></div></section><div class="pc-tables"></div>'+
      '<section class="pc-notes"><h2>EvoREP 的搜尋空間</h2><p>表 IV 的 NAS-Bench-101 與表 II 的 NATS-Bench-TSS（NAS-Bench-201 拓撲空間）報告 Kendall τ。表 VI 的 <b>2.52 ± 0.03% · 0.06 GPU-days</b> 來自 DARTS 在 CIFAR-10 的 3 次實驗，單獨列在這裡。</p>'+
      '<div class="row">'+Object.values(ids).map(id=>'<button data-act="locate" data-id="'+id+'">'+index.get(id)?.name+' · 查看文獻 ↗</button>').join('')+'</div></section>';
    const one=q=>target.querySelector(q),variant=one('#pcVariant'),unit=one('#pcUnit'),exporter=one('#pcCsv'),panel=one('.pc-tables'),status=one('.pc-status');
    let own=null;
    function update(){
      for(const b of target.querySelectorAll('[data-bench]'))b.setAttribute('aria-pressed',b.dataset.bench===view.benchmark);
      variant.value=view.variant;unit.value=view.unit;
      one('.pc-selection').hidden=!Object.hasOwn(rankings,view.variant);
      const expanded=new Set([...panel.querySelectorAll('details[open]')].map(d=>d.id));
      panel.innerHTML=shown(view).map(ds=>table(ds,view,own)).join('');
      for(const d of panel.querySelectorAll('details'))if(expanded.has(d.id))d.open=true;
    }
    panel.onclick=event=>{
      const b=event.target.closest('[data-run-id]');
      if(!b)return;
      const details=document.getElementById(b.getAttribute('aria-controls'));
      details.open=true;details.querySelector('summary').focus({preventScroll:true});
      details.scrollIntoView({block:'center'});
    };
    for(const b of target.querySelectorAll('[data-bench]'))b.onclick=()=>{view.benchmark=b.dataset.bench;update();remember()};
    variant.onchange=()=>{view.variant=variant.value;update();remember()};
    unit.onchange=()=>{view.unit=unit.value;update();remember()};
    exporter.onclick=()=>paperIO.download('JohnnyENAS_'+view.benchmark+'_'+view.variant+'_'+view.unit+'.csv',csv(view,own,index),'text/csv;charset=utf-8');
    async function load(){
      status.textContent='正在載入 JohnnyENAS 實測結果…';
      try{
        const data=await readJSON('papers/comparison.bin');
        if(!status.isConnected)return;
        if(!Object.keys(datasets).every(ds=>data.best?.[ds]?.length))throw Error('Missing comparison results');
        own=data;
        update();status.textContent='';exporter.disabled=false;
      }catch{
        own=null;
        status.innerHTML='無法讀取實測結果，目前只顯示論文數據。 <button>重新載入</button>';
        status.querySelector('button').onclick=load;
      }
    }
    update();load();
  }
  return {defaults,valid,rows,summarize,mount,csv,options,datasets,includes:id=>Object.values(ids).includes(id)};
})();
