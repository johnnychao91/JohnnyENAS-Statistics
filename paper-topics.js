'use strict';
const paperTopics=(()=>{
  const notes='網路搜尋研究筆記',baseline='多指標基準方法',guide='Baseline 搬移與回傳';
  const collections=[notes,baseline,guide];
  const subjects=['驗證前緣','名額與淘汰','重測與融合','成本與硬體','結構與候選'];
  const dimensions={source:'',subject:'',use:'',group:''};
  const orders=[['desc','年份由新到舊'],['asc','年份由舊到新'],['priorityDesc','研究優先度 · 高到低'],['priorityAsc','研究優先度 · 低到高'],['fitDesc','基準適合度 · 高到低'],['fitAsc','基準適合度 · 低到高']];
  const priorityNames=['切題','基準','易驗證','增量','證據'],fitNames=['融合可比性','真值隔離','前緣可比性','空間重疊','重現便利'];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const scoreType=order=>order.startsWith('priority')?'研究優先度':order.startsWith('fit')?'基準適合度':'';
  const defaultOrder=t=>t===notes||subjects.includes(t)?'priorityDesc':t===baseline?'fitDesc':'desc';
  const fmt=(r,names)=>names.map((name,i)=>name+' '+r.sub[i]).join(' · ');
  const matches=(p,v)=>{
    const r=p.research;
    return (!v.source||r?.note?.source===v.source)&&(!v.subject||r?.note?.topic===v.subject)&&
      (!v.use||r?.note?.use===v.use)&&(!v.group||r?.methods?.some(m=>m.group===v.group));
  };
  function enrich(p){
    const r=p.research;
    if(!r)return p;
    const tags=[...p.tags],fields={...p.fields};
    if(r.note){
      const n=r.note;
      tags.push(notes,n.topic);
      fields['研究優先度']=n.score+' 分 · 第 '+n.rank+' 名 · '+n.use;
      fields['研究筆記']=(n.point===p.summary?'':n.point+' ')+n.test+' '+n.risk;
    }
    if(r.methods){
      tags.push(baseline);
      fields['基準適合度']=r.methods.map(m=>m.title+' '+m.score+' 分').join('、');
      fields['基準配對實驗']=r.methods.map(m=>m.title+'　'+m.test+' '+m.risk).join('\n');
    }
    if(r.cases){
      tags.push(guide);
      fields['搬移實驗規劃']=r.cases.map(c=>c.code+' · '+c.dataset+' · '+c.method+' · 第 '+c.batches.join('、')+' 批各 '+c.runs+' runs').join('\n');
    }
    return {...p,fields,tags:[...new Set(tags)]};
  }
  const methodRows=(p,v)=>(p.research?.methods||[]).filter(m=>!v.group||m.group===v.group);
  function rating(p,v){
    if(v.order.startsWith('priority'))return p.research?.note;
    if(v.order.startsWith('fit'))return methodRows(p,v)[0];
  }
  function compare(a,b,v){
    const x=rating(a,v),y=rating(b,v);
    if(x&&y)return (v.order.endsWith('Asc')?1:-1)*(x.score-y.score)||x.rank-y.rank;
    if(x||y)return x?-1:1;
    return (v.order==='asc'?1:-1)*(a.year-b.year)||a.name.localeCompare(b.name,'en',{sensitivity:'base'});
  }
  function badge(p,v){
    const r=rating(p,v),d=p.research;
    if(r)return '<span class="pb-score" data-score="'+r.score+'" data-rank="'+r.rank+'">'+r.score+' 分<small>第 '+r.rank+' 名</small></span>';
    if(scoreType(v.order))return '';
    return (d?.note?'<span class="pb-score">優先度 '+d.note.score+'</span>':'')+
      (d?.methods?'<span class="pb-score">適合度 '+methodRows(p,v)[0].score+'</span>':'');
  }
  const table=(head,rows)=>'<div class="pb-scroll"><table><thead><tr>'+head.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const jump=(p,name,rank)=>'<button data-act="jump" data-id="'+p.id+'"'+(rank?' data-rank="'+rank+'"':'')+'>'+esc(name)+'</button>';
  const options=(title,items)=>[['',title],...items.map(x=>[x,x])];
  function noteGuide(select){
    return '<div class="row pb-facets">'+select('source','收錄來源',options('全部來源',['網路搜尋','既有館藏']))+
      select('subject','研究方向',options('全部方向',subjects))+select('use','研究用途',options('全部用途',['免訓練可試','離線評估','需訓練或標籤','待核實']))+'</div>'+
      '<details><summary>不用訓練，怎麼讓搜尋結果更貼近驗證前緣？</summary>'+
      '<p>先分清楚好架構在哪一步消失。固定候選池，分別記錄曾經看過、淘汰後保留、最後交付的架構。鎖定名單後才查驗證結果。</p>'+
      '<ol><li>候選不足時，在相同成本帶比較單邊突變、同成本互換與隨機抽樣。NAS201 的 CIFAR-10 案例中，221133 與 221433 的 FLOPs、參數量相同，驗證準確率卻相差 1.94 個百分點。</li>'+
      '<li>比較保留策略時，將 5,000 個候選按 FLOPs 分六帶，每帶保留兩席。先保留代理首選，再檢查結構備選能否降低交付損失。分開評估 12 席名單與每個成本上限的單一解。</li>'+
      '<li>比較重測與融合時，固定 5,000 次查詢。單代理可評估 5,000 個候選，雙代理可評估 2,500 個，另記實際時間。</li></ol>'+
      '<p>原筆記的回放共有 21,120 次上限選擇，11,680 次改善、756 次退步、8,684 次持平。候選、種子與任務有重疊，這些次數不能當成獨立樣本或跨任務保證。</p></details>';
  }
  function comparison(rows,v,select){
    const methods=rows.flatMap(p=>methodRows(p,v).map(m=>({p,m})));
    methods.sort((a,b)=>(v.order==='fitAsc'?1:-1)*(a.m.score-b.m.score)||a.m.rank-b.m.rank);
    return '<div class="row pb-facets">'+select('group','比較定位',options('全部定位',['主比較','融合規則','局部與結構','需校準或標註']))+
      '<span>同篇有多個方法時，論文以篩選範圍內最高分排列。</span></div>'+
      '<details><summary>查看 '+methods.length+' 個方法與變體的個別排名</summary>'+
      table(['原排名','適合度','方法與變體','定位','對照空間','訊號','成本'],methods.map(({p,m})=>[m.rank,m.score,jump(p,m.title,m.rank),...[m.group,m.bench,m.metrics,m.cost].map(esc)]))+'</details>'+
      '<details><summary>NAS201 配對實驗設計</summary><p>固定 CIFAR-10 的初始候選與種子。先重播同一批架構，逐一檢查融合、存活及搜尋方式，再放開候選生成。</p><ol>'+
      '<li>固定 SynFlow、Jacov 與 FLOPs，關閉 LW 和 MSS，對照直接加總、加權和、分立目標。若選出的架構完全相同，合併報告。</li>'+
      '<li>加入 SNIP，固定父子代聯集和名額，再比較擁擠距離、參考方向與新穎度。</li>'+
      '<li>依 FLOPs 對照 TF-MOTNAS-A，依 Params 對照 TF-IMS-LOMONAS 與 TF-LOMONAS 的 PID 7。分別記錄完整架構、樹節點及實際花費。</li></ol></details>';
  }
  function transfer(rows){
    const configs=rows.flatMap(p=>p.research.cases.map(c=>({p,c})));
    const count=batch=>{
      const entries=configs.filter(x=>x.c.batches.includes(batch));
      return entries.length+' 組 · '+entries.reduce((sum,x)=>sum+x.c.runs,0)+' runs';
    };
    return '<p>目前篩選的實驗規劃　<b>01 原始預算</b> '+count('01')+'　｜　<b>02 以 5,000 FFE 為目標</b> '+count('02')+'</p>'+
      '<details open><summary>兩批實驗設定與計數方式</summary><p>NAS101 採 seed 1–6，NAS201 採 0–3,000，每次增加 100。相同設定沿用相同種子。以下為預定組數，完成進度請查實驗控制台。</p>'+
      table(['設定代號','方法','資料集','每批 runs','適用批次'],configs.map(({p,c})=>[esc(c.code),jump(p,c.method),esc(c.dataset),c.runs,esc(c.batches.join('、'))]))+
      '<p>ZeroCost_EvoREP 原始預算為 10 個候選。MF-NAS 與 R-MF-NAS 的 2,000 或 5,000 次僅計第一階段，後續逐次減半另計。IMS-LOMONAS 和 LOMONAS 由 3,000 次改為 5,000 次，最後一批可能超額。TF-MOTNAS 只跑一輪完整樹，分開統計節點、葉節點與去重架構。</p></details>'+
      '<details><summary>實驗搬移、續跑與回傳指南</summary><ol>'+
      '<li>原主機保留原始專案。將完整搬移副本複製到實驗主機的新目錄，核對查表資料、影像與粒子。兩台主機分開排程，避免重跑相同設定。</li>'+
      '<li>確認 Conda 與 NVIDIA 驅動後執行 <code>00_Setup_Baselines.cmd</code>。已有環境會跳過，檢查預檢結果與套件是否齊全。</li>'+
      '<li>先預覽兩批清單，再執行 <code>01_Original.cmd</code>，完成後另啟 <code>02_5000FFE.cmd</code>。中斷後保留目錄和紀錄，修正再用相同設定續跑。</li>'+
      '<li>用 <code>03_Send_Results.cmd</code> 匯出已完成結果。核對校驗訊息後，在原主機接收並建立索引。遇到同 ID 不同內容時保留雙方原檔，另用空目錄核對。</li>'+
      '<li>在「全域搜尋 → Baseline」核對批次、seed、指標來源與實際評估次數。核對驗證與搜尋 Front，多目標方法再檢查 HV／IGD。驗收後才整理副本。</li></ol></details>';
  }
  function panel(rows,v,select){
    const type=scoreType(v.order),t=v.tags;
    let html='';
    if(t===notes)html=noteGuide(select);
    if(t===baseline)html=comparison(rows,v,select);
    if(t===guide)html=transfer(rows);
    if(type||t===notes||t===baseline){
      const which=type|| (t===notes?'研究優先度':'基準適合度');
      const scale=which==='研究優先度'?'切題 30、基準 20、易驗證 20、增量 15、證據 15':'融合可比性 30、真值隔離 25、前緣可比性 20、空間重疊 15、重現便利 10';
      html+='<p>'+which+'滿分 100 分，依'+scale+' 計算。'+(type?'同分依原排名，未評分列在最後。':'')+'</p>';
    }
    return html?'<section class="pb-research">'+html+'</section>':'';
  }
  function pdfLinks(p){
    const link=(url,title)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+title+' ↗</a>';
    return (p.notePdf&&location.protocol==='file:'?link(p.notePdf,'本機 PDF'):'')+
      (p.research?.note?.pdf?link(p.research.note.pdf,'公開全文'):'');
  }
  function detail(p,v){
    const r=p.research;
    if(!r)return '';
    const dl=rows=>'<dl>'+rows.map(([label,s])=>'<dt>'+label+'</dt><dd>'+esc(s)+'</dd>').join('')+'</dl>';
    const link=(url,name)=>'<a href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+name+' ↗</a>';
    const n=r.note;
    const note=n?'<div class="pb-note"><b>研究優先度 '+n.score+' 分 · 第 '+n.rank+' 名</b>　'+esc([n.source,n.topic,n.use].join(' · '))+
      '<p>'+esc(fmt(n,priorityNames))+'</p>'+dl([['閱讀題名',n.name],...(n.point===p.summary?[]:[['研究重點',n.point]]),['如何驗證',n.test],['限制',n.risk],['先讀',n.where]])+
      '<div class="row">'+(n.url!==p.url?link(n.url,'筆記原文來源'):'')+(n.pdf&&n.pdf!==n.url?link(n.pdf,'公開全文'):'')+'</div></div>':'';
    const fit=(r.methods||[]).map(m=>'<details class="pb-method" data-method="'+m.rank+'" '+(v.tags===baseline&&(!v.group||m.group===v.group)?'open':'')+'><summary>適合度 '+m.score+' 分 · 第 '+m.rank+' 名　'+esc(m.title)+'</summary>'+
      '<p>'+esc(fmt(m,fitNames))+'</p>'+dl([['定位',m.group+' · '+m.kind+' · '+m.bench],['指標與成本',m.metrics+' · '+m.cost],['比較問題',m.point],['原文方法',m.how],['配對實驗',m.test],['限制',m.risk],['原文依據',m.where+' · PDF 第 '+m.pages.join('、')+' 頁']])+'</details>').join('');
    return (v.tags===baseline||v.order.startsWith('fit')?fit+note:note+fit)+(r.cases?'<p><b>搬移實驗規劃</b>　'+esc(p.fields['搬移實驗規劃']).replaceAll('\n','<br>')+'</p>':'');
  }
  return {notes,baseline,guide,collections,dimensions,orders,scoreType,defaultOrder,matches,enrich,compare,rating,badge,panel,detail,pdfLinks};
})();
