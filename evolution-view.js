'use strict';
const evolutionView=(()=>{
  const defaults={id:'',seed:null,number:1,start:1,end:0,range:false,metric:''};
  let prefs={...defaults}, data, base, timer, frame, loaded, request=0;
  const records=()=>data.rows.length;
  const format=n=>n.toLocaleString('en-US');
  const num=v=>Number.isFinite(v)?(v===0?'0':Math.abs(v)>=1e4||Math.abs(v)<.01?v.toExponential(2):v.toFixed(4)):'—';
  const pct=v=>Number.isFinite(v)?v.toFixed(1)+'%':'—';
  const valid=v=>v&&typeof v==='object'&&Object.keys(v).every(k=>Object.hasOwn(defaults,k))&&
    typeof v.id==='string'&&(!v.id||/^[a-f0-9]{10}$/.test(v.id))&&
    (v.seed===null||Number.isSafeInteger(v.seed))&&typeof v.range==='boolean'&&
    ['number','start','end'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=(k==='end'?0:1))&&
    typeof v.metric==='string'&&v.metric.length<=110;
  function restore(v){prefs={...(valid(v)?v:defaults)}}
  function pause(){
    clearInterval(timer);timer=null;
    $('evPlay').textContent='播放';
  }
  function clear(text){
    ++request;
    pause();cancelAnimationFrame(frame);
    base=data=null;
    $('evContent').hidden=$('evMetricBox').hidden=$('evDetach').hidden=true;
    $('evImport').disabled=true;
    $('evStatus').textContent=text;
    for(const id of ['evInfo','evGraph','evOps','evEdges','evMetric','evGeneration'])$(id).replaceChildren();
  }
  function selection(items){
    const e=items.find(x=>x.id===prefs.id)||items[0];
    const titles=items.map(x=>names[x.id]||titleOf(x));
    $('evExperiment').replaceChildren(...items.map((x,i)=>new Option(titles[i]+
      (titles.indexOf(titles[i])===titles.lastIndexOf(titles[i])?'':' · '+x.mode+' · '+x.id.slice(0,5)),x.id)));
    $('evRun').replaceChildren();
    $('evExperiment').disabled=$('evRun').disabled=!e;
    if(!e)return;
    $('evExperiment').value=prefs.id=e.id;
    const runs=e.seeds.flatMap((seed,i)=>runSet(e).has(i)?[i]:[]);
    for(const i of runs)$('evRun').add(new Option('Run #'+listedPosition(e,i)+' · seed '+e.seeds[i],i));
    const pos=runs.find(i=>e.seeds[i]===prefs.seed)??runs[0];
    if(pos==null)return;
    $('evRun').value=String(pos);prefs.seed=e.seeds[pos];
    return {e,pos};
  }
  async function render(items,rev){
    const choice=selection(items), ds=prevDataset;
    if(!choice){clear('從左側實驗清單勾選實驗與 seed。');return}
    const {e,pos}=choice,{block,local}=seedBlocks.locate(e,pos);
    const path=experimentFile(block,'evolution/'+ds+'/'+block.id+'.bin');
    if(data&&loaded?.path===path&&data.seed===prefs.seed){draw();return}
    clear('載入 '+ds+' · '+e.algorithm+' · Run #'+listedPosition(e,pos)+'…');
    const current=request;
    try{
      const pack=loaded?.path===path?loaded.pack:await (await decompress(path,secret)).json();
      if(current!==request||rev!==state.revision||activePage!=='evolution')return;
      loaded={path,pack};
      base={...evolutionData.unpack(pack,ds,block,local),seed:prefs.seed};
      display(base);
    }catch(err){
      if(current===request&&rev===state.revision){
        clear('無法讀取該 run 的演化紀錄。請按「重新載入」重試。');
        console.warn('Evolution',err.message);
      }
    }
  }
  function display(source){
    data=source;
    const n=records();
    prefs.number=Math.min(prefs.number,n);prefs.start=Math.min(prefs.start,n);
    prefs.end=Math.max(prefs.start,Math.min(prefs.end||n,n));
    for(const id of ['evNumber','evStart','evEnd','evCursor','evLeft','evRight'])$(id).max=String(n);
    $('evDetach').hidden=!data.local;
    $('evImport').disabled=$('evContent').hidden=false;
    const hasGenerations=data.generations.length>0;
    $('evStatus').textContent=prevDataset+' · '+format(n)+' 筆評估 · '+
      (hasGenerations?format(data.generations.length)+' 個世代':'依評估順序顯示，未記錄世代')+' · '+
      (data.local?'已核對本機 JSONL，詳細分數只在此分頁使用。':'展示架構與世代。載入此 run 的本機 JSONL 可查看分數和排名，檔案不會上傳。');
    const track=$('evTicks'),select=$('evGeneration');
    select.parentElement.hidden=track.hidden=!hasGenerations;
    select.replaceChildren(new Option('選擇世代',''));
    select.onchange=()=>{if(select.value)jump(Number(select.value))};
    track.replaceChildren();
    const every=Math.max(1,Math.ceil(data.generations.length/7));
    data.generations.forEach(([i,g],k)=>{
      select.add(new Option('G'+g+' · 第 '+format(i)+' 筆',String(i)));
      if(k%every||i>n*.94&&k)return;
      const b=el('button','G'+g);
      b.title='移至第 '+format(i)+' 筆';
      b.style.left=(100*(i-1)/Math.max(1,n-1))+'%';
      b.onclick=()=>{jump(i);savePlot()};
      track.append(b);
    });
    draw();
  }
  function jump(i){
    pause();
    if(prefs.range){
      prefs.start=i;prefs.end=(data.generations.find(([start])=>start>i)?.[0]??records()+1)-1;
    }else prefs.number=i;
    draw();
  }
  function table(head,body){
    const t=el('table'),h=t.createTHead().insertRow(),b=t.createTBody();
    for(const label of head){const th=el('th',label);th.scope='col';h.append(th)}
    for(const cells of body){
      const row=b.insertRow();
      cells.forEach((v,i)=>{
        const c=el(i?'td':'th');
        if(!i)c.scope='row';
        if(v instanceof Node)c.append(v);else c.textContent=v;
        row.append(c);
      });
    }
    return t;
  }
  // Switch text at the contrast crossover for each scale on a white background.
  const edgeScale={rgb:'var(--ev-blue)',whiteAt:.81},opScale={rgb:'172,72,13',whiteAt:.875};
  function heat(cell,fraction,scale){
    cell.style.backgroundColor='rgba('+scale.rgb+','+(.035+.965*fraction)+')';
    cell.style.color=fraction>=scale.whiteAt?'white':'black';
  }
  function matrix(head,labels,rows,max,scale){
    const t=table(['',...head],rows.map((r,i)=>[labels[i],...r]));
    t.className='ev-matrix';
    rows.forEach((r,i)=>r.forEach((value,j)=>{
      const fraction=value/max,cell=t.rows[i+1].cells[j+1];
      heat(cell,fraction,scale);
      cell.title=labels[i]+' → '+head[j]+' · '+pct(fraction*100);
    }));
    return t;
  }
  function adjacency(edges,max){
    const nodes=Array.from({length:data.nodes},(_,i)=>i),m=nodes.map(()=>nodes.map(()=>0));
    for(const {i,src,dst} of data.pairs)m[src][dst]=edges[i];
    const t=matrix(nodes,nodes,m,max,edgeScale);
    t.rows[0].cells[0].textContent='↘';t.setAttribute('aria-label','列為來源節點，欄為目的節點');
    return t;
  }
  function nas201(arch){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 360 194');svg.setAttribute('role','img');
    svg.setAttribute('aria-label','NAS201 架構，虛線為 none');
    const add=(type,attrs,parent=svg)=>{
      const node=document.createElementNS(svg.namespaceURI,type);
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
      parent.append(node);return node;
    };
    const marker=add('marker',{id:'evArrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:5,markerHeight:5,orient:'auto'});
    add('path',{d:'M0 0 L10 5 L0 10 Z',fill:'#196e75'},marker);
    const xy=[[29,117],[124,35],[236,35],[331,117]];
    const curves=['M44 104 L108 49','M48 120 Q185 137 227 54','M144 35 L215 35',
      'M46 128 Q180 230 314 128','M133 54 Q175 137 311 120','M251 48 L315 103'];
    for(const {src,dst,i} of data.pairs){
      const path=add('path',{d:curves[i],stroke:'#196e75','stroke-width':2.5,fill:'none',
        'stroke-dasharray':arch[i]?'none':'5 5',opacity:arch[i]?1:.28,'marker-end':'url(#evArrow)'});
      add('title',{},path).textContent=src+' → '+dst+' · '+data.ops[arch[i]];
    }
    xy.forEach(([x,y],i)=>{
      add('circle',{cx:x,cy:y,r:17,fill:'#146c70'});
      add('text',{x,y:y+5,fill:'white','text-anchor':'middle'}).textContent=i;
    });
    return svg;
  }
  function showInfo(r){
    const info=$('evInfo');
    info.replaceChildren();
    function pair(k,value){
      if(value==null)return;
      const line=el('div');line.append(el('strong',k),el('span',value));info.append(line);
    }
    if(data.local){
      pair('架構 ID',r.arch_hash);
      if(Array.isArray(r.objective_values))pair('目標 F',r.objective_values.join(' · '));
      if(r.tfi_raw_scores)pair('原始分數',Object.entries(r.tfi_raw_scores).map(([k,v])=>k+' '+(v??'—')).join(' · '));
      if(r.mss)pair('MSS',Object.entries(r.mss).filter(([,v])=>v!=null).map(([k,v])=>k+' '+v).join(' · '));
      pair('協定',r.predictor_protocol);
    }
    pair('架構編碼',r.arch.join(' '));
  }
  function single(r){
    const choices=evolutionData.metrics(r),{arch}=r;
    $('evMetricBox').hidden=!choices.length;
    if(choices.length){
      const keys=choices.map(([key])=>key);
      if(!keys.includes(prefs.metric))prefs.metric=keys[0];
      if(keys.length!==$('evMetric').length||keys.some((k,i)=>$('evMetric').options[i].value!==k))
        options('evMetric',keys,prefs.metric);
      $('evMetric').value=prefs.metric;
    }
    const d=choices.find(([k])=>k===prefs.metric)?.[1]||{};
    showInfo(r);
    const edges=data.pairs.map(p=>data.nas101?arch[evolutionData.edgeGenes[p.i]]:Number(arch[p.i]!==0));
    $('evGraphTitle').textContent=data.nas101?'鄰接矩陣 · 7 × 7':'架構圖 · 虛線代表 none';
    $('evGraph').replaceChildren(data.nas101?adjacency(edges,1):nas201(arch));
    $('evOpTitle').textContent=data.nas101?'節點操作 · OP 1–5':'邊操作 · 6 個位置';
    const codes=data.nas101?evolutionData.opGenes.map(i=>arch[i]):arch;
    const ops=codes.map(k=>data.ops[k-(data.nas101?2:0)]);
    const opRows=[['操作',...ops],['編碼',...codes]];
    if(data.nas101&&d.op5_scores){
      opRows.push(['分數',...codes.map((_,i)=>num(d.op5_scores[i]))],
        ['當下排名',...codes.map((_,i)=>pct(d.op5_current_rank_pct?.[i]))],
        ['最終排名',...codes.map((_,i)=>pct(d.op5_final_rank_pct?.[i]))]);
    }
    const opTable=table([data.nas101?'節點':'位置',...data.positions],opRows);
    codes.forEach((k,i)=>opTable.rows[1].cells[i+1].style.backgroundColor=
      (data.nas101?['#fff4dc','#ffd4a0','#f5a765']:['#eef2f2','#e1f5ff','#bfe5ff','#8cc6ed','#72b3cd'])[k-(data.nas101?2:0)]);
    $('evOps').replaceChildren(opTable);
    const field=data.nas101?'edge21':'edge6',scores=d[field+'_scores'];
    const head=['邊',data.nas101?'是否連接':'操作'];
    if(scores)head.push('分數 · '+prefs.metric,'當下排名','最終池排名');
    $('evEdgeTitle').textContent=scores?'邊分數與百分位排名':'各邊狀態';
    $('evEdges').replaceChildren(table(head,data.display.map(({label,i})=>{
      const row=[label,data.nas101?(edges[i]?'連接':'—'):ops[i]];
      if(scores)row.push(num(scores[i]),pct(d[field+'_current_rank_pct']?.[i]),pct(d[field+'_final_rank_pct']?.[i]));
      return row;
    })));
  }
  function range(){
    const {size,edges,ops}=data.counts(prefs.start,prefs.end);
    $('evMetricBox').hidden=true;
    $('evInfo').textContent='起點與終點都計入。藍色越深、橫條越長，代表該邊的選取率越高。橘色越深，代表該操作越常出現。'+(data.nas101?'':'NAS201 只將非 none 的操作計入連線。');
    $('evGraphTitle').textContent='各邊選取次數';
    $('evGraph').replaceChildren(adjacency(edges,size));
    $('evOpTitle').textContent='各位置操作次數';
    $('evOps').replaceChildren(matrix(data.positions,data.ops,ops,size,opScale));
    $('evEdgeTitle').textContent='邊選取統計';
    const t=table(['邊','選取次數','選取率','區間筆數'],
      data.display.map(({label,i})=>[label,format(edges[i]),pct(edges[i]/size*100),format(size)]));
    t.className='ev-rates';
    data.display.forEach(({i},row)=>{
      const fraction=edges[i]/size,cells=t.tBodies[0].rows[row].cells;
      cells[1].style.setProperty('--share',fraction*100+'%');
      heat(cells[2],fraction,edgeScale);
    });
    $('evEdges').replaceChildren(t);
  }
  function draw(){
    if(!data)return;
    const {number,start,end,range:multi}=prefs,n=records(),r=data.rows[number-1];
    $('evRange').setAttribute('aria-pressed',multi);$('evSingle').setAttribute('aria-pressed',!multi);
    $('evRateLegend').hidden=!multi;
    $('evOneTools').hidden=$('evCursor').hidden=multi;
    $('evRangeTools').hidden=$('evLeft').hidden=$('evRight').hidden=!multi;
    $('evNumber').value=$('evCursor').value=number;
    $('evStart').value=$('evLeft').value=start;
    $('evEnd').value=$('evRight').value=end;
    $('evGeneration').value=String(multi?start:number);
    if($('evGeneration').selectedIndex<0)$('evGeneration').value='';
    $('evPrev').disabled=number===1;$('evNext').disabled=number===n;
    const span=$('evSpan'),width=100/Math.max(1,n-1);
    span.style.left=multi?(start-1)*width+'%':'0%';
    span.style.right=(n-(multi?end:number))*width+'%';
    $('evProgress').textContent=multi?'第 '+format(start)+'–'+format(end)+' 筆 · 共 '+format(end-start+1)+' 筆'+
      (data.generations.length?' · G'+data.rows[start-1].generation+'–G'+data.rows[end-1].generation:''):
      '第 '+format(number)+' / '+format(n)+' 筆 · 評估 #'+r.eval_index+(data.generations.length?' · 世代 '+r.generation:'');
    if(multi)range();else single(r);
  }
  function move(field,value,immediate=false){
    if(!data)return;
    const v=Math.max(1,Math.min(records(),Math.round(value)||prefs[field]));
    prefs[field]=field==='start'?Math.min(v,prefs.end):field==='end'?Math.max(v,prefs.start):v;
    cancelAnimationFrame(frame);
    if(immediate)draw();else frame=requestAnimationFrame(draw);
  }
  for(const [field,slider,input] of [['number','evCursor','evNumber'],['start','evLeft','evStart'],['end','evRight','evEnd']]){
    $(slider).oninput=()=>{pause();move(field,$(slider).valueAsNumber)};
    $(input).onfocus=pause;
    $(input).onchange=()=>{pause();move(field,$(input).valueAsNumber,true)};
    $(input).onkeydown=e=>{if(e.key==='Enter')$(input).blur()};
  }
  $('evTrack').onpointerdown=event=>{
    if(!data||!prefs.range||event.target.matches('input'))return;
    event.preventDefault();const box=$('evTrack').getBoundingClientRect();
    const value=1+(event.clientX-box.left)/box.width*(records()-1);
    move(value<=(prefs.start+prefs.end)/2?'start':'end',value);savePlot();
  };
  $('evPrev').onclick=()=>{pause();move('number',prefs.number-1,true)};
  $('evNext').onclick=()=>{pause();move('number',prefs.number+1,true)};
  $('evPlay').onclick=()=>{
    if(timer){pause();return}
    if(prefs.number===records())move('number',1);
    $('evPlay').textContent='暫停';
    timer=setInterval(()=>{
      move('number',prefs.number+1);
      if(prefs.number===records()){pause();savePlot()}
    },160);
  };
  $('evRange').onclick=()=>{pause();prefs.range=true;draw()};
  $('evSingle').onclick=()=>{prefs.range=false;draw()};
  $('evEntire').onclick=()=>{prefs.start=1;prefs.end=records();draw()};
  $('evExperiment').onchange=()=>{prefs.id=$('evExperiment').value;redraw()};
  $('evRun').onchange=()=>{prefs.seed=selected().find(e=>e.id===prefs.id).seeds[Number($('evRun').value)];redraw()};
  $('evMetric').onchange=()=>{prefs.metric=$('evMetric').value;draw()};
  $('evImport').onclick=()=>{pause();$('evFile').click()};
  $('evFile').onchange=async()=>{
    const file=$('evFile').files[0],original=base,rev=request;
    if(!file||!base)return;
    $('evFile').value='';$('evImport').disabled=true;
    $('evStatus').textContent='正在瀏覽器核對本機紀錄…';
    try{
      const local=await evolutionData.local(file,prevDataset,prefs.seed);
      if(rev!==request||activePage!=='evolution')return;
      evolutionData.match(original,local);
      display({...local,seed:original.seed});savePlot();
    }catch(e){
      if(rev===request&&activePage==='evolution'){display(data);message('未載入檔案。'+e.message)}
    }
  };
  $('evDetach').onclick=()=>{pause();display(base)};
  $('redraw').addEventListener('click',()=>{
    if(activePage==='evolution'){loaded=null;clear('重新載入…')}
  },{capture:true});
  return {render,clear,pause,restore,valid,snapshot:()=>({...prefs})};
})();
