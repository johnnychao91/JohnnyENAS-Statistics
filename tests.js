'use strict';
const experimentTests=(()=>{
  let report;
  const levels={trivial:'極小',small:'小',medium:'中',large:'大'};
  const heading=metric=>metric+(metric==='HV'?'（越大越好）':'（越小越好）');
  const relation=d=>d>0?'較佳':d<0?'較差':'相近';
  const field=()=>$('testValue').value;
  const label=()=>field()==='p'?'p 值':'Cohen’s d';
  const formatP=p=>String(Number(p.toPrecision(4)));
  const summary=s=>s.n?s.mean.toFixed(6)+' ± '+s.std.toFixed(6):'無有效分數';
  const value=c=>!c?'N/A':(field()==='p'?formatP(c.p):c.d.toFixed(3))+(c.degenerate?' †':'');
  const decision=c=>c.reject?'達顯著，拒絕 H₀':'未達顯著，未拒絕 H₀';
  function color(c){
    if(!c)return '#f4f6f5';
    const end=c.direction<0?[248,104,107]:[99,190,123];
    const intensity=c.direction?Math.min(c.d,1):0;
    return 'rgb('+[255,236,142].map((v,i)=>Math.round(v+(end[i]-v)*intensity)).join(',')+')';
  }
  function describe(m,i,j){
    const row=report.items[i],col=report.items[j],c=m.rows[i][j];
    const prefix=row.name+' 相較於 '+col.name;
    if(!c)return prefix+' · 缺少有效分數';
    return prefix+' · '+m.metric+' 平均表現'+relation(c.direction)+' · p = '+formatP(c.p)+
      ' · d = '+c.d.toFixed(3)+'（'+levels[c.effect]+'） · '+decision(c);
  }
  function matrix(m){
    const block=el('section'),head=el('div'),key=el('div'),scroll=el('div'),table=el('table');
    const info=el('div'),items=report.items,header=table.createTHead().insertRow();
    head.className='section-head';key.className='corr-legend';
    const headingText=heading(m.metric)+' · '+label();
    head.append(el('h2',headingText));
    const stats=el('span',m.alpha===null?'可比較的實驗不足':
      'α = '+String(Number(m.alpha.toPrecision(6)))+' · '+m.significant+' / '+m.compared+' 組達顯著');
    const png=el('button','下載 PNG');
    png.onclick=()=>saveMatrix(m);
    key.append(stats,png);head.append(key);
    scroll.className='corr-scroll';scroll.tabIndex=0;
    table.setAttribute('aria-label',report.dataset+' '+headingText);
    header.append(el('th','實驗'));
    const body=table.createTBody();
    for(const [i,item] of items.entries()){
      const s=m.samples[i],col=el('th',item.name),title=el('th',item.name);
      col.append(el('small',summary(s)));col.scope='col';title.scope='row';
      title.append(el('small',s.n+' / '+item.runs.length+' runs'));
      title.title=col.title=item.name+' · '+details(item.e)+' · '+item.e.id;
      header.append(col);
      const tr=body.insertRow();tr.append(title);
      for(const [j,c] of m.rows[i].entries()){
        const td=tr.insertCell();
        if(i===j){td.textContent='—';continue}
        td.style.backgroundColor=color(c);
        td.textContent=value(c);
        if(!c)continue;
        if(c.reject)td.className='paired';
        td.tabIndex=0;
        td.title=describe(m,i,j);
        td.setAttribute('aria-label',td.title);
      }
    }
    info.className='testDetail';info.hidden=true;info.setAttribute('role','status');
    function inspect(cell){
      if(!cell||cell.tabIndex!==0)return;
      const i=cell.parentNode.sectionRowIndex,j=cell.cellIndex-1;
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
    legend.append('左側實驗相較上方實驗',el('span','較差'),el('i'),'相近',el('i'),'較佳',outline,'達顯著');
    panel.replaceChildren(legend,...report.metrics.map(matrix));
  }
  function clear(note){
    report=null;
    $('testCsv').disabled=$('testTxt').disabled=true;
    $('testSummary').textContent=note;
    $('testMatrices').replaceChildren();
    $('testProgress').hidden=true;
  }
  async function render(selected,revision){
    clear('請從左側選擇至少兩個實驗。');
    if(selected.length<2)return;
    const dataset=prevDataset,items=[],p=$('testProgress');
    const current=()=>state.revision===revision&&activePage==='tests';
    const titles=selected.map(e=>names[e.id]||titleOf(e));
    p.max=selected.length;p.value=0;p.hidden=false;
    $('testSummary').textContent='正在讀取各實驗的最終 HV 和 IGD…';
    try{
      for(let i=0;i<selected.length;i+=6){
        await Promise.all(selected.slice(i,i+6).map(async(e,k)=>{
          const records=await readJSON('plots/'+dataset+'/'+e.id+'.bin');
          if(!current())return;
          const title=titles[i+k],duplicate=titles.indexOf(title)!==titles.lastIndexOf(title);
          const name=duplicate?title+' · '+e.mode+' '+e.id.slice(0,5):title;
          const seeds=new Set([...runSet(e)].map(n=>e.seeds[n]));
          const runs=records.filter(r=>seeds.has(r.seed)).map(r=>({
            seed:r.seed,HV:r.curve?.[1].at(-1),IGD:r.curve?.[2].at(-1)
          }));
          items[i+k]={name,e,runs};
          p.value++;
        }));
        if(!current())return;
      }
      const metrics=['HV','IGD'].map(metric=>studentTest.matrix(items,metric));
      const n=items.reduce((sum,e)=>sum+e.runs.length,0);
      const missing=metrics.filter(m=>m.samples.some((s,i)=>s.n!==items[i].runs.length));
      const notice=missing.length?' · '+missing.map(m=>m.metric).join('、')+' 缺少部分最終分數，請核對有效 run 數。':'';
      $('testSummary').textContent=dataset+' · '+items.length+' 個實驗 · '+n+' runs · 雙尾 Student t 檢定（獨立樣本、等變異） · α = 0.05 ÷ 實驗數'+notice;
      report={items,metrics,dataset,group:$('group').value};
      paint();
      $('testCsv').disabled=$('testTxt').disabled=false;
    }catch(error){
      if(current())clear('無法完成檢定，請按「重新計算」重試。'+error.message);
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
    const rows=[['dataset','group','metric','row','column','row_id','column_id','row_n','column_n',
      'row_seeds','column_seeds','row_mean','column_mean','row_std','column_std','df','p','alpha',
      'reject_H0','cohen_d','effect','row_performance','degenerate']];
    for(const m of report.metrics)for(const [i,a] of report.items.entries())for(let j=0;j<i;j++){
      const b=report.items[j],x=m.samples[i],y=m.samples[j],c=m.rows[i][j];
      rows.push([report.dataset,report.group,m.metric,a.name,b.name,a.e.id,b.e.id,x.n,y.n,
        x.seeds.join(' '),y.seeds.join(' '),x.mean,y.mean,x.std,y.std,c?.df,c?.p,m.alpha,
        c?.reject,c?.d,c?.effect,c?relation(c.direction):'N/A',c?.degenerate]);
    }
    const csv=rows.map(row=>row.map(csvField).join(',')).join('\r\n');
    download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'results.csv');
  };
  $('testTxt').onclick=()=>{
    const {items,dataset,metrics}=report;
    const lines=['Dataset: '+dataset,'Student t-test | two-sided | independent samples | equal variance'];
    items.forEach(({name},i)=>{
      lines.push(name);
      for(const m of metrics){
        const s=m.samples[i];
        lines.push(m.metric+': '+(s.n?s.mean.toFixed(4)+' ('+s.std.toFixed(4)+') | n='+s.n+' | seeds='+s.seeds.join(','):'N/A'));
      }
      lines.push('-'.repeat(80));
    });
    for(const m of metrics){
      lines.push('','Alpha: '+(m.alpha??'N/A'),'Metric: '+m.metric);
      for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
        const c=m.rows[j][i],prefix='['+m.metric+'] '+items[j].name;
        if(!c){lines.push(prefix+' vs '+items[i].name+' | N/A');continue}
        const rel=['worse than','similar to','better than'][c.direction+1];
        lines.push(prefix+' '+rel+' '+items[i].name+' | p='+formatP(c.p)+' | effect='+c.effect+
          ' (d='+c.d.toFixed(3)+') | '+(c.reject?'Reject H0':'Fail to reject H0')+(c.degenerate?' | degenerate':''));
      }
    }
    download(new Blob([lines.join('\n')+'\n'],{type:'text/plain;charset=utf-8'}),'report.txt');
  };
  function saveMatrix(m){
    const source=report,{items,dataset,group}=source;
    const canvas=el('canvas'),ctx=canvas.getContext('2d');
    ctx.font='14px sans-serif';
    const first=Math.ceil(Math.max(160,...items.map(i=>ctx.measureText(i.name).width+24)));
    const w=Math.max(184,first),h=32,top=112,width=first+w*items.length+32,height=top+h*items.length+20;
    const scale=Math.min(2,16384/width,16384/height,Math.sqrt(25000000/(width*height)));
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    ctx.scale(scale,scale);ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#17342f';ctx.textBaseline='middle';ctx.font='bold 18px sans-serif';
    ctx.fillText([dataset,group,heading(m.metric),label()].filter(Boolean).join(' · '),16,20,width-32);
    ctx.font='13px sans-serif';
    ctx.fillText('雙尾 Student t 檢定 · α = '+(m.alpha===null?'N/A':Number(m.alpha.toPrecision(6)))+
      ' · 左側相較上方　綠色較佳、紅色較差、粗框達顯著',16,45,width-32);
    const x=i=>16+first+i*w;
    ctx.fillStyle='#f4f9f7';ctx.fillRect(16,60,width-32,top-60);ctx.fillRect(16,top,first,h*items.length);
    for(const [i,item] of items.entries()){
      const y=top+i*h,s=m.samples[i];
      ctx.fillStyle='#17342f';ctx.textAlign='left';ctx.fillText(item.name,23,y+h/2,first-14);
      ctx.textAlign='center';ctx.fillText(item.name,x(i)+w/2,74,w-10);
      ctx.fillText(summary(s)+' · n='+s.n,x(i)+w/2,94,w-10);
      for(const [j,c] of m.rows[i].entries()){
        ctx.fillStyle=i===j?'#fff':color(c);ctx.fillRect(x(j),y,w,h);
        if(c?.reject){ctx.lineWidth=2;ctx.strokeStyle='#16453d';ctx.strokeRect(x(j)+1,y+1,w-2,h-2)}
        ctx.fillStyle='#142a27';ctx.fillText(i===j?'—':value(c),x(j)+w/2,y+h/2,w-8);
      }
    }
    const suffix=m.metric+'_'+field()+'.png';
    canvas.toBlob(blob=>download(blob,suffix,source));
  }
  return {clear,render};
})();
