'use strict';
const finite=Number.isFinite;
function mean(xs) {return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null}
// Keep the decrypted archive immutable across mode switches. An explicit null
// stops step carry-forward at a recorded MSS evaluation, even on ragged grids.
function curveFor(run,mode){
  if(mode==='archive'||!run.mss_curve)return run.curve;
  const [x,hv,igd]=run.curve,[mx,mh,md]=run.mss_curve;
  const rows=new Map(x.map((n,i)=>[n,[hv[i],igd[i]]]));
  mx.forEach((n,i)=>{
    if(!rows.has(n))rows.set(n,mode==='gap'?[null,null]:[mh[i],md[i]]);
  });
  const grid=[...rows.keys()].sort((a,b)=>a-b);
  return [grid,grid.map(n=>rows.get(n)[0]),grid.map(n=>rows.get(n)[1])];
}
function statistics(curves,j){
  const grid=[...new Set(curves.flatMap(c=>c[0]))].sort((a,b)=>a-b);
  const pos=curves.map(()=>0),avg=[],upper=[],lower=[];
  for(const x of grid){
    const values=[];
    curves.forEach((c,i)=>{
      const xs=c[0];if(x<xs[0]||x>xs.at(-1))return;
      while(xs[pos[i]+1]<=x)pos[i]++;
      if(finite(c[j][pos[i]]))values.push(c[j][pos[i]]);
    });
    const m=mean(values),std=Math.sqrt(mean(values.map(v=>(v-m)**2)));
    avg.push(m);upper.push(m==null?null:m+std);lower.push(m==null?null:m-std);
  }
  const isolated=avg.flatMap((v,i)=>finite(v)&&!finite(avg[i-1])&&!finite(avg[i+1])?[i]:[]);
  return {grid,avg,upper,lower,isolated,score:mean(curves.map(c=>c[j].filter(finite).at(-1)).filter(finite))};
}
function curveSeries(data,i,mixed=false){
  const series=data.map(({e,name,color,stroke,runs})=>({id:e.id,name,color,stroke,...statistics(runs.map(r=>r.curve),i+1)}));
  const byName=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true});
  if(!mixed&&$('sort').value==='rank')series.sort((a,b)=>(i?a.score-b.score:b.score-a.score)||byName(a,b));
  if($('sort').value==='name')series.sort(byName);
  if(!$('band').checked)for(const s of series){delete s.lower;delete s.upper}
  return series;
}
function plotlyStroke(s,fallbackWidth){
  const stroke=s.stroke;
  const dash={solid:'solid',dotted:'dot',dashed:'dash',dashdot:'dashdot',none:'solid'};
  return {color:s.color,width:stroke?.custom?stroke.width*96/72:fallbackWidth,
    dash:dash[stroke?.type]||'solid'};
}
function convergence(data,traces,layout,model,mixed=false){
  const mode=$('mssMode').value;
  let extra=0,missing=0;
  data=data.map(item=>({...item,runs:item.runs.map(run=>{
    const curve=curveFor(run,mode);
    extra+=curve[0].length-run.curve[0].length;
    if(item.e.mss[1]>item.e.mss[0]&&!run.mss_curve)missing++;
    return {...run,curve};
  })}));
  const panels=[curveSeries(data,0,mixed),curveSeries(data,1,mixed)];
  const caption=data.reduce((a,s)=>a+s.runs.length,0)+' runs · '+(runChoices.modes.get($('run').value)?.label||($('band').checked?'平均值 ± 1 個標準差':'平均值'))+
    (extra?' · MSS '+(mode==='gap'?'留白':'補回')+' '+extra.toLocaleString()+' 筆':'')+
    (missing&&mode!=='archive'?' · '+missing+' 個 run 沒有可補的 MSS 紀錄，沿用 Archive':'')+
    (data.some(s=>s.runs.some(r=>r.curve[1].filter(finite).length===1))?' · 僅有一次有效評估的結果以單點顯示':'');
  if(model){
    Object.assign(model,{kind:'convergence',panels,ranked:!mixed&&$('sort').value==='rank'});
    return caption;
  }
  const mobile=$('chart').clientWidth<760;
  const domains=mobile?[[0,1],[0,1]]:[[0,.44],[.56,1]];
  const ydomains=mobile?[[.59,1],[0,.41]]:[[0,1],[0,1]];
  if(mobile)layout.height=830;
  layout.showlegend=false;
  layout.annotations=[];
  for(const [i,metric] of ['HV','IGD'].entries()){
    const suffix=i?'2':'',xaxis='x'+suffix,yaxis='y'+suffix;
    layout['xaxis'+suffix]={...axis('#Evals'),domain:domains[i],anchor:yaxis};
    layout['yaxis'+suffix]={...axis(metric),domain:ydomains[i],anchor:xaxis,tickformat:'.5~f'};
    const series=panels[i];
    const legend='legend'+suffix;
    layout[legend]={x:domains[i][1],y:i?ydomains[i][1]:ydomains[i][0],xanchor:'right',yanchor:i?'top':'bottom',maxheight:.42,font:{size:11},bgcolor:'rgba(255,255,255,.76)'};
    layout.showlegend=$('legend').checked;
    for(const s of series){
      const common={xaxis,yaxis,x:s.grid,legendgroup:metric+s.id,legend,name:s.name,type:'scatter',connectgaps:false};
      if(s.upper&&s.grid.length>1){
        // Plotly fills across nulls with tonexty, so split the band into real segments.
        for(let start=0,end;start<s.avg.length;start=end+1){
          end=start;
          while(finite(s.avg[end]))end++;
          if(end-start<2)continue;
          const shade={...common,x:s.grid.slice(start,end),hoverinfo:'skip',mode:'lines',line:{width:0},showlegend:false};
          traces.push({...shade,y:s.upper.slice(start,end)},{...shade,y:s.lower.slice(start,end),fill:'tonexty',fillcolor:'rgba('+s.color.slice(1).match(/../g).map(x=>parseInt(x,16)).join(',')+',0.12)'});
        }
      }
      const dots=s.stroke.type==='none'||s.avg.filter(finite).length===1;
      const size=!dots&&s.isolated.length?s.grid.map((_,j)=>s.isolated.includes(j)?8:0):8;
      traces.push({...common,y:s.avg,mode:dots?'markers':s.isolated.length?'lines+markers':'lines',
        line:plotlyStroke(s,2),opacity:s.stroke.alpha,marker:{size,color:s.color},
        hovertemplate:'#Evals %{x}<br>'+metric+' %{y:.6f}<extra>'+s.name+'</extra>'});
    }
  }
  return caption;
}
function axis(text){return {title:{text},automargin:true,gridcolor:'#e5ecea',zeroline:false,ticks:'outside',tickcolor:'#9cb4ab'}}
function project(s,keys,val,filter,last){
  const table=val?s.validation:s.search;
  if(keys.some(k=>!table[k]))return {pts:[],count:0};
  const rows=table[keys[0]].map((_,i)=>last&&s.ranks&&s.ranks[i]!==0?null:keys.map(k=>table[k][i]))
    .filter(p=>p&&p.every(finite));
  const compare=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0};
  rows.sort(compare);
  const out=[];
  let count=0;
  for(let i=0;i<rows.length;){
    // Multiple architectures may share one projected point. Keep its
    // multiplicity only if the point survives the current front filter.
    const start=i,p=rows[i++];
    while(i<rows.length&&!compare(p,rows[i]))i++;
    if(filter||last){
      if(keys.length===2){if(out.length&&p[1]>=out.at(-1)[1])continue}
      else if(out.some(a=>p.every((v,j)=>v>=a[j])))continue;
    }
    out.push(p);
    count+=i-start;
  }
  return {pts:out,count};
}
function searchLegendName(name,count,drawn=1){
  if(!count)return name;
  return name+' · '+(drawn>1?'累計 ':'')+count.toLocaleString('en-US')+' 個架構';
}
function normalized(a,mode,sampleSize=a.length){
  if(mode==='rank'){
    // The foreground repeats evaluations. It must not change their percentile ranks.
    const b=a.slice(0,sampleSize),map=new Map();
    if(sampleSize<a.length){
      const seen=new Set(b);
      for(let i=sampleSize;i<a.length;i++)if(!seen.has(a[i])){seen.add(a[i]);b.push(a[i])}
    }
    b.sort((u,v)=>u-v);
    for(let i=0,j;i<b.length;i=j){j=i+1;while(j<b.length&&b[j]===b[i])j++;map.set(b[i],(i+j-1)/2/Math.max(1,b.length-1))}
    return a.map(x=>map.get(x));
  }
  const vs=mode==='log'?a.map(x=>Math.sign(x)*Math.log1p(Math.abs(x))):a;
  let low=Infinity,high=-Infinity;
  for(const v of vs){low=Math.min(low,v);high=Math.max(high,v)}
  return vs.map(v=>high===low?.5:(v-low)/(high-low));
}
function parallel(lines,keys,traces,layout,sampleSize) {
  const all=lines.flatMap(l=>l.pts);
  const dimensions=keys.map((k,i)=>({
    label:pretty(k),values:normalized(all.map(p=>p[i]),axisModes.get(k)||$('scale').value,sampleSize),range:[0,1]
  }));
  layout.title=undefined;layout.margin={l:56,r:56,t:62,b:40};
  // Native parcoords has one fixed stroke. Keep its brushing and axis dragging
  // unless a series needs custom lines, then trace each normalized path separately.
  if(lines.some(l=>l.stroke.custom)){
    layout.meta={styledParallel:true};
    layout.showlegend=false;
    layout.xaxis={range:[-.04,keys.length-.96],tickvals:keys.map((_,i)=>i),ticktext:keys.map(pretty),
      side:'top',zeroline:false,showgrid:true,gridcolor:'#a7bab4'};
    layout.yaxis={range:[-.02,1.02],zeroline:false};
    let offset=0;
    for(const l of lines){
      const x=[],y=[];
      for(let i=0;i<l.pts.length;i++,offset++){
        dimensions.forEach((d,j)=>{x.push(j);y.push(d.values[offset])});
        x.push(null);y.push(null);
      }
      traces.push({type:all.length>1500?'scattergl':'scatter',mode:l.stroke.type==='none'?'markers':'lines',
        x,y,name:l.name,line:plotlyStroke(l,l.stroke.width*96/72),marker:{color:l.color,size:5},
        opacity:l.stroke.alpha,hoverinfo:'skip',connectgaps:false});
    }
    return;
  }
  const colorscale=lines.flatMap((l,i)=>[[i/lines.length,l.color],[(i+1)/lines.length,l.color]]);
  traces.push({type:'parcoords',dimensions,line:{color:lines.flatMap((l,i)=>l.pts.map(()=>i+.5)),cmin:0,cmax:lines.length,colorscale,showscale:false}});
}
// Place labels in the bottom margin in pixels. Paper-relative negative y values
// can push rows off tall charts. Plotly annotations also travel with image exports.
function parallelLegend(chart,entries){
  const canvas=document.createElement('canvas').getContext('2d');
  const family='"Segoe UI", "Microsoft JhengHei", sans-serif';
  canvas.font='12px '+family;
  const all=$('run').value==='all';
  const labels=entries.map(({name,color,drawn,stroke})=>{
    const suffix=!drawn?' · 無資料':all?' · '+drawn+' runs':'';
    const symbol=stroke?.custom?{solid:'━━',dashed:'╍╍',dotted:'···',dashdot:'━·━',none:'●'}[stroke.type]:'●';
    return {text:(drawn?symbol:'○')+' '+name+suffix,color:drawn?color:'#627971'};
  });
  const measure=text=>canvas.measureText(text).width;
  function arrange(){
    const width=Math.max(90,chart.clientWidth-32);
    const annotations=[];
    let x=0,y=36,rowHeight=0;
    for(const {text,color} of labels){
      const parts=[];
      let part='';
      for(const ch of text){
        if(part&&measure(part+ch)>width-14){parts.push(part);part=''}
        part+=ch;
      }
      parts.push(part);
      const size=Math.ceil(Math.max(...parts.map(measure)))+14;
      if(x&&x+size>width){y+=rowHeight;x=0;rowHeight=0}
      annotations.push({xref:'paper',yref:'paper',x:0,y:0,xshift:x-40,yshift:-y,
        xanchor:'left',yanchor:'top',align:'left',showarrow:false,
        text:parts.join('<br>'),font:{family,size:12,color}});
      x+=size+12;
      rowHeight=Math.max(rowHeight,parts.length*17+8);
    }
    const bottom=y+rowHeight+8;
    chart.style.minHeight=(bottom+280)+'px';
    return {annotations,bottom};
  }
  let width=chart.clientWidth;
  const observer=new ResizeObserver(()=>{
    if(!chart.clientWidth||chart.clientWidth===width||!chart.data)return;
    width=chart.clientWidth;
    const {annotations,bottom}=arrange();
    Plotly.relayout(chart,{annotations,'margin.b':bottom,autosize:true});
  });
  observer.observe(chart);
  return {observer,...arrange()};
}
let legendObserver;
function pretty(k){return labels[k]|| (k.startsWith('F[')||k==='rev-jacov'?k:'−'+k)}
function fronts(data,keys,traces,layout,references,model,history=false){
  const val=activePage==='validation',last=$('front').value==='last_gen',only=$('pareto').checked;
  const par=!val&&$('dimension').value==='parallel',space=keys.length===3&&!par;
  const backgrounds=[],lines=references.slice(),overlays=[];
  let skipped=0,total=0,evaluations=0;
  for(const d of data){
    let architectures=0;
    for(const r of d.runs){
      const snapshot=r[$('front').value];
      const projection=snapshot&&project(snapshot,keys,val,only,last);
      const all=history&&r.history?.count?r.history:null;
      if(!projection?.count&&!all){skipped++;continue}
      const count=all?.count||projection.count;
      d.drawn++;
      architectures+=count;
      const label=d.name+($('run').value==='all'?' · #'+r.position:'');
      const series={name:val?label:searchLegendName(label,count),color:d.color,stroke:d.stroke,seed:r.seed,position:r.position};
      if(all){
        series.legendgroup=d.e.id+'-'+r.position;
        evaluations+=all.count;
        // A lighter shade keeps dense, coincident points behind the saved Front.
        const color=d.color.replace(/[a-f0-9]{2}/gi,c=>Math.round(153+.4*parseInt(c,16)).toString(16));
        const stroke={type:'solid',width:.55,alpha:par ? .15 : .45,custom:false};
        backgrounds.push({...series,color,stroke,pts:all.pts,history:true,hideLegend:!!projection?.count});
      }
      if(projection?.count){
        total+=projection.pts.length;
        (all?overlays:lines).push({...series,pts:projection.pts});
      }
    }
    // Matplotlib and parallel coordinates group all drawn runs by experiment.
    if(!val)d.name=searchLegendName(d.name,architectures,d.drawn);
  }
  lines.unshift(...backgrounds);
  const sampleSize=lines.reduce((n,l)=>n+l.pts.length,0);
  lines.push(...overlays);
  if(!lines.length)throw Error(par&&fixedAxes?'目前的資料無法同時提供所有固定指標。請調整勾選的指標或取消固定。':'沒有符合所選座標的實驗或參考資料。');
  if(model){
    const source=val?(last?'Last population':'Elite archive'):
      (last?'Last search population':'Search elite archive');
    const title=source+(evaluations?' + all evaluations':'')+'\n'+(val?valButtons[state.dimension].textContent:
      par?'Parallel objectives (minimize)':keys.map(pretty).reverse().join(' vs '));
    const labels=keys.map(pretty);
    if(par){
      const points=lines.flatMap(l=>l.pts);
      model.ranges=keys.map((key,i)=>{
        const values=points.map(row=>row[i]),mode=axisModes.get(key)||$('scale').value;
        let lo=Infinity,hi=-Infinity;
        for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v)}
        const scaled=normalized(values,mode,sampleSize);
        points.forEach((row,j)=>row[i]=scaled[j]);
        return [mode,lo,hi];
      });
    }
    for(const l of lines)l.connect=!!(!l.history&&!l.mapped&&(l.reference||only||last));
    Object.assign(model,{kind:par?'parallel':space?'3d':'2d',validation:val,keys,title,labels,lines});
  }else if(par)parallel(lines,keys,traces,layout,sampleSize);
  else{
    const [xaxis,yaxis,zaxis]=keys.map(k=>axis(pretty(k)));
    if(space)layout.scene={xaxis,yaxis,zaxis};
    else Object.assign(layout,{xaxis,yaxis});
    for(const l of lines){
      const three=space?{z:l.pts.map(p=>p[2])}:{};
      const connect=!space&&!l.history&&!l.mapped&&l.stroke?.type!=='none'&&(l.reference||only||last);
      traces.push({type:space?'scatter3d':evaluations?'scattergl':'scatter',x:l.pts.map(p=>p[0]),y:l.pts.map(p=>p[1]),...three,
        legendgroup:l.legendgroup,showlegend:!l.hideLegend,
        mode:connect?'lines+markers':'markers',name:l.name,opacity:l.stroke?.custom?l.stroke.alpha:1,
        marker:{size:l.history?3:space?4:7,color:l.color,symbol:l.reference?'diamond':'circle',opacity:l.stroke?.custom?1:l.history?.55:.88},
        line:plotlyStroke(l,l.reference?2:1.4),
        hovertemplate:keys.map((k,i)=>pretty(k)+' %{'+['x','y','z'][i]+':.6g}').join('<br>')+(l.reference?'':'<br>seed '+l.seed)+'<extra>'+l.name+'</extra>'});
    }
  }
  const nRef=lines.filter(l=>l.reference).reduce((n,l)=>n+l.pts.length,0);
  const summary=evaluations?evaluations.toLocaleString()+' 筆評估（含重複架構） · '+total.toLocaleString()+' 個 Front 點':total.toLocaleString()+' 個實驗點';
  return summary+' · '+nRef.toLocaleString()+' 個參考點 · 各座標皆取最小值'+(par?' · 平行座標已正規化':'')+(skipped?' · '+skipped+' 個 run 未繪製':'');
}
// Plotly covers the SVG with a document-wide drag layer while panning. Handle
// mouse pans on the plot area so wheel and movement share the same live ranges.
function enablePanZoom(chart) {
  let drag=null, frame=0;
  function axes(event) {
    const layout=chart._fullLayout;
    if(layout?.dragmode!=='pan'||!event.target.matches('.nsewdrag'))return;
    const panel=event.target.parentElement.getAttribute('class')?.match(/^x(\d*)y(\d*)$/);
    if(panel)return ['xaxis'+panel[1],'yaxis'+panel[2]];
  }
  function render(now){
    frame=0;
    if(!drag||!chart.data)return;
    if(now!==undefined){
      if(now<drag.next){schedule();return}
      drag.next=frontFrameDeadline(drag.next,now);
    }
    const [x,y]=drag.axes;
    Plotly.relayout(chart,{[x+'.range']:drag.x.slice(),[y+'.range']:drag.y.slice()});
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(render);
  }
  function finish(){
    if(!drag)return;
    if(frame){cancelAnimationFrame(frame);render()}
    drag.events.abort();
    drag=null;
  }
  function move(event){
    if(!(event.buttons&1)){finish();return}
    const d=drag,dx=event.clientX-d.left,dy=event.clientY-d.top;
    if(!dx&&!dy)return;
    d.x=d.x.map(v=>v-dx*(d.x[1]-d.x[0])/d.rect.width);
    d.y=d.y.map(v=>v+dy*(d.y[1]-d.y[0])/d.rect.height);
    d.left=event.clientX;d.top=event.clientY;
    schedule();
  }
  function wheel(event){
    if(!event.deltaY||event.ctrlKey||event.metaKey)return;
    event.preventDefault();event.stopPropagation();
    const d=drag,r=d.rect;
    const steps=event.deltaMode?Math.sign(event.deltaY):Math.max(-1,Math.min(1,event.deltaY/100));
    const factor=1.2**steps;
    function zoom(range,fraction){
      const center=range[0]+(range[1]-range[0])*Math.min(1,Math.max(0,fraction));
      const next=range.map(v=>center+(v-center)*factor);
      return next.every(Number.isFinite)&&next[0]!==next[1]?next:range;
    }
    d.x=zoom(d.x,(event.clientX-r.left)/r.width);
    d.y=zoom(d.y,(r.bottom-event.clientY)/r.height);
    schedule();
  }
  chart.addEventListener('mousedown',event=>{
    if(event.button!==0||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
    const ids=axes(event);
    if(!ids)return;
    event.preventDefault();event.stopPropagation();
    finish();
    const [x,y]=ids.map(id=>chart._fullLayout[id].range.slice());
    drag={axes:ids,x,y,rect:event.target.getBoundingClientRect(),left:event.clientX,top:event.clientY,events:new AbortController(),next:0};
    const opts={signal:drag.events.signal,capture:true};
    window.addEventListener('mousemove',move,opts);
    window.addEventListener('wheel',wheel,{...opts,passive:false});
    for(const type of ['mouseup','blur','pointercancel','hashchange','resize'])
      window.addEventListener(type,finish,opts);
  },true);
  chart.addEventListener('dblclick',event=>{
    const ids=axes(event);
    if(ids)Plotly.relayout(chart,{[ids[0]+'.autorange']:true,[ids[1]+'.autorange']:true});
  });
  return finish;
}
let finishPan;
async function redraw({keepEditor=false}={}){
  finishPan??=enablePanZoom($('chart'));
  finishPan();
  const rev=++state.revision, cv=activePage==='convergence',items=selected();
  if(activePage==='tests'||activePage==='evolution'){
    legendObserver?.disconnect();
    figures.reset();
    if(window.Plotly&&$('chart').data)Plotly.purge($('chart'));
    settingsTransfer.restorePanels();
    $('counter').textContent='已選 '+items.length+' / '+state.index.experiments.length+' 個實驗';
    return activePage==='evolution'?evolutionView.render(items,rev):experimentTests.render(items,rev);
  }
  const search=setup(items),refs=referenceStyles(),styles=styleRows(items,refs,keepEditor);
  const searchSpace=cv&&$('curveSpace').value==='search';
  $('searchProtocol').hidden=!searchSpace;
  $('searchReference').textContent='';
  $('searchBounds').replaceChildren();
  $('run').title=$('run').title.replace(/最終(搜尋|驗證)分數/,searchSpace?'最終搜尋分數':'最終驗證分數');
  settingsTransfer.restorePanels();
  const keys=activePage==='validation'?valKeys[state.dimension]:search;
  const progress=$('progress'),feedback=$('feedback'),chart=$('chart');
  $('download').disabled=true;progress.hidden=true;$('caption').textContent='';
  legendObserver?.disconnect();
  figures.reset();chart.hidden=false;
  chart.style.minHeight='';
  if(window.Plotly&&chart.data)Plotly.purge(chart);
  chart.style.height='';
  if(!items.length&&!refs.length){feedback.textContent=cv?'請在實驗清單勾選要比較的變體。':'請勾選實驗或參考 front。';return}
  if(!cv&&(keys.length<2||keys.some(k=>!k)||new Set(keys).size!==keys.length)){
    feedback.textContent='請選擇不同的座標，或改選有共同指標的實驗。';return;
  }
  feedback.textContent='正在讀取圖表資料…';progress.hidden=false;progress.max=items.length+1;progress.value=0;
  try{
    const data=[],ds=prevDataset,run=$('run').value;
    const searchRefs=searchSpace?await readJSON('references/'+ds+'/index.bin'):null;
    if(rev!==state.revision)return;
    let mpl=$('engine').value==='mpl';
    const library=(mpl?figures.ready():loadLibrary()).then(()=>null,err=>err);
    for(let i=0;i<styles.length;i+=6){
      await Promise.all(styles.slice(i,i+6).map(async (item,j)=>{
        const e=item.e;
        const info=searchSpace?await searchCurves.load(ds,e,searchRefs):null;
        const records=info?info.records:await seedBlocks.records(ds,e);
        const pinned=e.extensions?.length&&e.groupSeeds?.[selectionGroup(e)];
        const choice=pinned&&/^\d+$/.test(run)?String(groupPositions(e)[Number(run)]):run;
        const runs=runChoices.select(records,runSet(e),choice).filter(r=>!cv||r.curve);
        for(const r of runs){
          r.physicalPosition=r.position;
          r.position=listedPosition(e,r.position);
        }
        // Decorate only the plotted label, never the saved experiment name.
        const name=item.name+(run!=='all'&&runs.length?' · #'+runs[0].position:'');
        data[i+j]={...item,name,runs,info,drawn:0};
        if(rev===state.revision)progress.value++;
      }));
      if(rev!==state.revision)return;
    }
    const history=showEvaluations();
    let unavailable=0;
    if(history){
      feedback.textContent='正在讀取所選 run 的完整評估歷程…';
      unavailable=await evaluationHistory.load(data,ds,keys,activePage==='validation',rev,progress);
      if(rev!==state.revision)return;
    }
    const scoreMode=runChoices.modes.get(run);
    const mapSeeds=data.some(d=>d.e.extensions?.length&&d.runs.length);
    const selectedSeeds=scoreMode||mapSeeds?
      new Set(data.flatMap(d=>d.runs.map(r=>seedBlocks.locate(d.e,r.physicalPosition).archSeed))):null;
    const referenceData=await referenceLines(ds,refs,keys,run,selectedSeeds);
    if(rev!==state.revision)return;
    progress.value++;
    const loadError=await library;
    if(rev!==state.revision)return;
    if(loadError){
      if(!mpl)throw loadError;
      console.warn(loadError);
      $('engine').value='plotly';mpl=false;
      message('Matplotlib 載入失敗，已改用 Plotly。');
      await loadLibrary();
      if(rev!==state.revision)return;
    }
    const shown=data.filter(item=>item.runs.length);
    const reasons=new Set(data.filter(item=>!item.runs.length).map(item=>item.info?.reason||
      (scoreMode?'勾選的 seed 沒有有效的最終'+(searchSpace?'搜尋':'驗證')+' '+(scoreMode.column===1?'HV':'IGD')+' 分數。':
      cv?'所選 run 沒有可核對的 HV／IGD。':'沒有所選位置的 run。')));
    const missingRun=[...reasons].join(' ');
    if(!shown.length&&!referenceData.lines.length)throw Error(referenceData.warnings.join('。')||missingRun);
    const traces=[],layout={title:{text:ds+' · '+(cv?'HV / IGD':$('front').selectedOptions[0].textContent+(history?' + 所有評估架構':'')),font:{size:16},x:.5},
      margin:{t:62,r:25,l:70,b:60},hovermode:'closest',font:{family:'Segoe UI, Microsoft JhengHei, sans-serif',color:'#183c38',size:12},
      showlegend:$('legend').checked,legend:$('chart').clientWidth<750?{orientation:'h',y:-.25}:{x:1.025,y:1,font:{size:12}}};
    const mixed=searchSpace&&searchCurves.describe(shown);
    if(searchSpace)layout.title.text+=' · 搜尋空間';
    const model=mpl?{ds,legend:$('legend').checked,all:run==='all',searchSpace}:null;
    const caption=cv?convergence(shown,traces,layout,model,mixed):fronts(shown,keys,traces,layout,referenceData.lines,model,history);
    if(mpl){
      if(!cv){
        model.entries=referenceData.legend.map(item=>({...item,reference:true}));
        model.entries.push(...data.map(({name,color,stroke,drawn})=>({name,color,stroke,drawn})));
      }
      try {await figures.show(model,rev)}
      catch(error){
        if(rev!==state.revision)return;
        console.warn(error);
        $('engine').value='plotly';
        message('Matplotlib 繪製失敗，已改用 Plotly。');
        return redraw();
      }
    }else{
      if((traces[0].type==='parcoords'||layout.meta?.styledParallel)&&$('legend').checked){
        const legend=parallelLegend(chart,[...referenceData.legend,...data]);
        layout.annotations=legend.annotations;
        layout.margin.b=legend.bottom;
        legendObserver=legend.observer;
      }
      if(['scatter','scattergl'].includes(traces[0].type))layout.dragmode='pan';
      if(layout.height)chart.style.height=layout.height+'px';
      feedback.textContent='正在繪圖…';
      await Plotly.newPlot(chart,traces,layout,{responsive:true,displaylogo:false,scrollZoom:true,modeBarButtonsToRemove:['toImage']});
      if(rev!==state.revision)return;
      if(traces[0].type==='parcoords')trackAxisOrder(chart,keys);
    }
    if(rev!==state.revision)return;
    await settingsTransfer.restoreChart();
    if(rev!==state.revision)return;
    feedback.textContent=items.length===shown.length?'':(items.length-shown.length)+' 個變體已略過。'+missingRun;
    if(layout.meta?.styledParallel)feedback.textContent+='自訂線條時，請勾選「固定指標與順序」並用箭頭移動座標軸。';
    if(referenceData.warnings.length)feedback.textContent+=referenceData.warnings.join('。');
    if(unavailable)feedback.textContent+=unavailable+' 個 run 的歷程讀取失敗，請重新繪製。';
    if(mixed&&$('sort').value==='rank')feedback.textContent+='不同搜尋空間不做總排名，圖例依勾選順序顯示。';
    $('caption').textContent=(searchSpace?'搜尋空間 · ':'')+caption;$('download').disabled=false;
  }catch(e){if(rev===state.revision)feedback.textContent=e.message}
  finally{if(rev===state.revision)progress.hidden=true}
}
