'use strict';
const simulationView=(()=>{
  const {methods,create,steps,size,count}=parentSimulation;
  const layers={
    cloud:['架構','#91a3ab'],ideal:['理想前緣','#49585d'],validation:['已探索前緣','#007661'],
    initial:['初始族群','#196ab4'],pool:['父代池','#196ab4'],special:['特殊候選','#d99b05'],
    first:['第一父代','#d95505'],second:['第二父代','#008782'],children:['子代','#8440be']
  };
  const defaults={method:'BP',seed:0,step:20,start:0,end:100,cross:'1X',scope:'step',links:false,pair:1,
    novelty:'architecture',gain:'dominance',hidden:[]};
  const inRange=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
  function valid(v){
    return !!v&&typeof v==='object'&&Object.keys(v).every(k=>Object.hasOwn(defaults,k))&&
      typeof v.method==='string'&&Object.hasOwn(methods,v.method)&&inRange(v.seed,0,999999)&&
      inRange(v.step,0,steps)&&inRange(v.start,0,100)&&inRange(v.end,v.start,100)&&
      ['1X','2X','UX'].includes(v.cross)&&['architecture','objective'].includes(v.novelty)&&
      ['dominance','hv'].includes(v.gain)&&['step','all'].includes(v.scope)&&
      inRange(v.pair,1,size/2)&&typeof v.links==='boolean'&&Array.isArray(v.hidden)&&
      v.hidden.length<=Object.keys(layers).length&&v.hidden.every(k=>typeof k==='string'&&Object.hasOwn(layers,k));
  }
  const saved=memory.get('simulation',null);
  let cfg=valid(saved)?saved:{...defaults},run,timer,visible,chosen,targets,initialized=false;
  const num=n=>n.toLocaleString('en-US');
  const title=()=>cfg.method+' '+methods[cfg.method].name;
  const id=p=>'#'+String(p.id).padStart(4,'0');
  const fields=['seed','step','start','end','cross','scope','links','pair','novelty','gain'];
  const field=k=>$('sim'+k[0].toUpperCase()+k.slice(1));
  const canvas=$('simCanvas'),tip=$('simTip');
  const buttons={},legend={};
  function snapshot(){return {...cfg,hidden:cfg.hidden.slice()}}
  function pause(){
    clearInterval(timer);timer=null;
    $('simPlay').textContent=cfg.step===steps?'重播':'播放';
  }
  function refresh(restart=false){
    if(restart||!run)run=create(cfg);
    const f=run.at(cfg.step);
    const all=cfg.scope==='all';
    const series=all?Array.from({length:cfg.step},(_,i)=>run.at(i+1)):[f];
    const unique=points=>[...new Set(points)];
    const pairs=series.flatMap(x=>x.pairs);
    visible={cloud:run.points,ideal:run.ideal,validation:f.validation,initial:f.initial||[],
      special:unique(series.flatMap(x=>x.special)),
      pool:unique(series.flatMap(x=>x.pool)),first:unique(pairs.map(x=>x.a)),
      second:unique(pairs.map(x=>x.b)),children:unique(series.flatMap(x=>x.children))};
    chosen=f.pairs[cfg.pair-1];
    for(const key of fields){
      const input=field(key);
      if(key==='links')input.checked=cfg.links;
      else if(input.value!==String(cfg[key]))input.value=cfg[key];
    }
    for(const [key,button] of Object.entries(buttons))button.setAttribute('aria-pressed',cfg.method===key);
    for(const [key,button] of Object.entries(legend)){
      button.hidden=key==='initial'?!f.initial:key==='special'&&cfg.method==='Original';
      button.setAttribute('aria-pressed',!cfg.hidden.includes(key));
      button.lastChild.textContent=layers[key][0]+' '+num(visible[key].length);
    }
    $('simProgress').textContent='第 '+cfg.step+' 代 · '+num(cfg.step*size)+' / '+num(count)+' · '+cfg.step+'%';
    $('simStep').setAttribute('aria-valuetext',$('simProgress').textContent);
    $('simBack').disabled=!cfg.step;$('simNext').disabled=cfg.step===steps;
    if(cfg.step===steps)pause();
    if(!timer)$('simPlay').textContent=cfg.step===steps?'重播':'播放';
    $('simName').textContent=title();
    $('simRule').textContent=methods[cfg.method].tip;
    $('simWindow').hidden=cfg.method==='Original';
    $('simNoveltyRow').hidden=cfg.method!=='NP';
    $('simGainRow').hidden=cfg.method!=='Breakthrough';
    $('simPool').textContent=f.pool.length;
    $('simEligible').textContent=f.special.length;
    $('simUsed').textContent=(f.special.length?f.pairs.length:0)+' / '+f.pairs.length;
    const badge=$('simBadge');
    badge.dataset.fallback=String(f.active&&!f.special.length);
    badge.textContent=cfg.step<2?'初始化':!f.active?'隨機配對':f.special.length?'PS 啟用':'回退隨機';
    $('simFind').hidden=cfg.method==='Original'||!!f.special.length||cfg.step>=cfg.end||cfg.start===cfg.end;
    const reason={EP:f.stale<5?'代理損失已停滯 '+f.stale+' 代，未達 5 代。':'池中沒有與冠軍恰差兩個位置的架構。',
      FBN:'池中尚無符合首次改善條件的子代。',NP:'缺少可比較的歷史前緣。',KP:'當代前緣沒有符合條件的內部膝點。',
      SP:'當代前緣少於兩個架構。',Breakthrough:'上一代沒有留存且具正貢獻的新架構。'};
    $('simReason').textContent=cfg.step===0?'尚未評估。按播放開始初始化。':cfg.step===1?
      '已隨機評估 50 個架構，下一代開始配對。':cfg.method==='Original'?'本代 25 對均使用隨機配對。':
      '配對前進度 '+(cfg.step-1)+'%。'+(!f.active?'本代未進入 PS 區間，使用隨機配對。':
        !f.special.length?reason[cfg.method]+'本代改用隨機配對。':
        '本代由 '+new Set(f.pairs.map(x=>x.a)).size+' 個不同架構擔任第一父代。');
    family();
    draw();
    memory.set('simulation',snapshot());saveView();
  }
  function family(){
    const rows=$('simFamilyRows'),genes=$('simGenes');
    rows.replaceChildren();genes.replaceChildren();
    $('simPair').disabled=$('simLinks').disabled=!chosen;
    $('simFamily').hidden=genes.hidden=$('simLinks').parentElement.hidden=!chosen;
    $('simHelp').textContent=chosen?'基因由左至右排列。選擇其他配對或點選圖中子代，即可查看親子連線。':'第 2 代起可檢視每對父母與兩個子代。';
    if(!chosen)return;
    const names=['第一父代','第二父代','子代 A','子代 B'];
    [chosen.a,chosen.b,...chosen.kids].forEach((p,i)=>{
      const line=el('tr'),name=el('td',names[i]);
      name.style.color=layers[['first','second','children','children'][i]][1];
      line.append(name,el('td',id(p)),el('td',p.cost.toFixed(2)),el('td',p.error.toFixed(2)));
      rows.append(line);
      const gene=el('div');
      gene.append(el('span',names[i]),el('b',p.genes.join('')));
      genes.append(gene);
    });
  }
  function symbol(ctx,key,x,y,r){
    ctx.beginPath();
    if(key==='first'){
      ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();
    }else if(key==='second')ctx.rect(x-r,y-r,r*2,r*2);
    else ctx.arc(x,y,r,0,Math.PI*2);
    const outline=key==='pool'||key==='special';
    ctx.lineWidth=key==='special'?2.5:outline?1.6:1;
    ctx.strokeStyle=outline?layers[key][1]:'white';
    ctx.fillStyle=layers[key][1];
    if(!outline)ctx.fill();
    ctx.stroke();
  }
  const radius={initial:4.2,pool:6.7,special:10,first:7.8,second:4.2,children:3.5};
  function keyMark(ctx,key,x,y){
    if(key==='cloud'||radius[key])return symbol(ctx,key,x,y,key==='cloud'?3:Math.min(radius[key],6));
    ctx.beginPath();ctx.strokeStyle=layers[key][1];ctx.lineWidth=2;
    ctx.setLineDash(key==='ideal'?[4,2]:[]);ctx.moveTo(x-8,y);ctx.lineTo(x+8,y);ctx.stroke();ctx.setLineDash([]);
  }
  function draw(){
    if(!visible||$('simulation').hidden)return;
    tip.hidden=true;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.max(1,Math.min(3,window.devicePixelRatio));
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    const ctx=canvas.getContext('2d');
    ctx.scale(ratio,ratio);ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
    const left=w<480?42:58,right=w-16,top=15,bottom=h-45;
    const dx=(right-left)/100,dy=(bottom-top)/100;
    const x=p=>left+p.cost*dx,y=p=>bottom-p.error*dy;
    ctx.font='12px "Segoe UI",sans-serif';ctx.fillStyle='#46635c';ctx.strokeStyle='#e2eae8';
    ctx.textBaseline='middle';
    for(let tick=0;tick<=100;tick+=w<480?20:10){
      const a=left+dx*tick,b=bottom-dy*tick;
      ctx.beginPath();ctx.moveTo(a,top);ctx.lineTo(a,bottom);ctx.moveTo(left,b);ctx.lineTo(right,b);ctx.stroke();
      ctx.textAlign='center';ctx.fillText(tick,a,bottom+14);
      ctx.textAlign='right';ctx.fillText(tick,left-9,b);
    }
    ctx.strokeStyle='#92aaa4';ctx.strokeRect(left,top,right-left,bottom-top);
    ctx.font='13px "Segoe UI",sans-serif';ctx.fillStyle='#203f38';ctx.textAlign='center';
    ctx.fillText('FLOPs',(left+right)/2,h-8);
    ctx.save();ctx.translate(w<480?7:12,(top+bottom)/2);ctx.rotate(-Math.PI/2);ctx.fillText('Test error',0,0);ctx.restore();
    const showing=k=>!cfg.hidden.includes(k);
    const focus=cfg.links&&chosen;
    const small=w<480 ? .74 : 1;
    targets=[];
    if(showing('cloud')){
      ctx.fillStyle='#8395a379';
      for(const p of visible.cloud){
        ctx.beginPath();ctx.arc(x(p),y(p),small*1.65,0,Math.PI*2);ctx.fill();
      }
    }
    for(const k of ['ideal','validation']){
      if(!showing(k))continue;
      ctx.setLineDash(k==='ideal'?[5,4]:[]);ctx.strokeStyle=layers[k][1];ctx.lineWidth=1.9;
      ctx.beginPath();
      for(const p of visible[k])ctx.lineTo(x(p),y(p));
      ctx.stroke();ctx.setLineDash([]);
    }
    const dots=(k,list,alpha)=>{
      if(!showing(k))return;
      ctx.globalAlpha=alpha;
      for(const p of list){
        symbol(ctx,k,x(p),y(p),radius[k]*small);
        targets.push({p,x:x(p),y:y(p),k});
      }
      ctx.globalAlpha=1;
    };
    for(const k of ['initial','pool','second','children','special','first']){
      dots(k,visible[k],focus ? .28 : cfg.scope==='all'&&k!=='first' ? .7 : 1);
    }
    if(focus){
      ctx.strokeStyle='#183f4c';ctx.lineWidth=1.6;ctx.setLineDash([5,3]);
      for(const [k,p] of [['first',chosen.a],['second',chosen.b]]){
        if(!showing(k))continue;
        if(showing('children'))for(const q of chosen.kids){
          ctx.beginPath();ctx.moveTo(x(p),y(p));ctx.lineTo(x(q),y(q));ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      dots('children',chosen.kids,1);dots('second',[chosen.b],1);dots('first',[chosen.a],1);
    }
  }
  function locate(e){
    let nearest,dist=11;
    for(const t of targets||[]){
      const d=Math.hypot(e.offsetX-t.x,e.offsetY-t.y);
      if(d<=dist){dist=d;nearest=t}
    }
    return nearest;
  }
  function inspect(e){
    const hit=locate(e);
    if(!hit){tip.hidden=true;return}
    const {p,x,y}=hit;
    const roles=Object.keys(radius).filter(k=>visible[k].includes(p)).map(k=>layers[k][0]);
    tip.textContent=id(p)+' · '+roles.join('、')+'\nFLOPs '+p.cost.toFixed(2)+' · Error '+p.error.toFixed(2)+'\n代理損失 '+p.proxy.toFixed(2)+' · 基因 '+p.genes.join('');
    tip.hidden=false;
    tip.style.left=Math.max(0,Math.min(x+14,canvas.clientWidth-tip.offsetWidth))+'px';
    tip.style.top=Math.max(0,y-tip.offsetHeight-10)+'px';
  }
  function trace(e){
    const hit=locate(e);
    if(!hit)return;
    const {p,k}=hit;
    if(k==='initial'){message('初始族群從第 2 代開始配對。');return}
    for(let g=cfg.step;g>=2;g--){
      const i=run.at(g).pairs.findIndex(pair=>k==='children'?pair.kids.includes(p):
        k==='first'?pair.a===p:k==='second'?pair.b===p:pair.a===p||pair.b===p);
      if(i!==-1){
        pause();cfg.step=g;cfg.pair=i+1;cfg.links=true;refresh();return;
      }
      if(cfg.scope==='step')break;
    }
    message('此架構在父代池中，未參與目前顯示的配對。');
  }
  function download(){
    pause();
    const out=el('canvas'),width=Math.max(960,canvas.clientWidth),height=canvas.clientHeight*width/canvas.clientWidth;
    out.width=width*2;out.height=(height+78)*2;
    const ctx=out.getContext('2d');
    ctx.scale(2,2);ctx.fillStyle='white';ctx.fillRect(0,0,width,height+78);
    ctx.fillStyle='#17342f';ctx.font='bold 16px sans-serif';
    ctx.fillText('驗證 Front · '+title()+' · '+cfg.cross+' · 合成架構 · seed '+cfg.seed+' · 第 '+cfg.step+' 代 · '+$('simScope').selectedOptions[0].textContent,16,23);
    ctx.font='13px sans-serif';ctx.textBaseline='middle';
    let x=24;
    for(const [k,[label]] of Object.entries(layers)){
      if(cfg.hidden.includes(k)||legend[k].hidden)continue;
      keyMark(ctx,k,x,51);
      ctx.fillStyle='#17342f';ctx.fillText(label,x+14,51);x+=ctx.measureText(label).width+42;
    }
    ctx.drawImage(canvas,0,70,width,height);
    const link=el('a');link.download='simulation_'+cfg.method+'_'+cfg.seed+'_gen'+cfg.step+'.png';
    link.href=out.toDataURL();link.click();
  }
  function move(step){cfg.step=step;refresh()}
  function init(){
    for(const [key,m] of Object.entries(methods)){
      const button=el('button',key+' '+m.name);
      button.title=m.tip;
      button.onclick=()=>{pause();cfg.method=key;refresh(true)};
      buttons[key]=button;
      $('simMethods').append(button);
    }
    for(const [key,[label]] of Object.entries(layers)){
      const button=el('button'),icon=el('canvas');
      icon.width=36;icon.height=32;icon.setAttribute('aria-hidden','true');
      const ctx=icon.getContext('2d');ctx.scale(2,2);keyMark(ctx,key,9,8);
      button.append(icon,el('span',label));
      button.title='顯示或隱藏'+label;
      button.onclick=()=>{
        cfg.hidden=cfg.hidden.includes(key)?cfg.hidden.filter(k=>k!==key):[...cfg.hidden,key];
        refresh();
      };
      legend[key]=button;$('simLegend').append(button);
    }
    for(let i=1;i<=size/2;i++)$('simPair').add(new Option('第 '+i+' 對',i));
    for(const key of fields){
      const input=field(key);
      input[key==='step'?'oninput':'onchange']=()=>{
        pause();
        if(!input.checkValidity()){input.value=cfg[key];return}
        cfg[key]=key==='links'?input.checked:typeof defaults[key]==='number'?Number(input.value):input.value;
        if(cfg.start>cfg.end){
          if(key==='start')cfg.end=cfg.start;
          else cfg.start=cfg.end;
        }
        if(key==='pair')cfg.links=true;
        refresh(!['pair','step','links','scope'].includes(key));
      };
    }
    $('simPlay').onclick=()=>{
      if(timer){pause();return}
      if(cfg.step===steps)move(0);
      $('simPlay').textContent='暫停';
      timer=setInterval(()=>move(cfg.step+1),500);
    };
    $('simReset').onclick=()=>{pause();cfg={...defaults};refresh(true)};
    $('simBack').onclick=()=>{pause();move(cfg.step-1)};
    $('simNext').onclick=()=>{pause();move(cfg.step+1)};
    $('simFind').onclick=()=>{
      pause();
      for(let g=cfg.step+1;g<=cfg.end;g++){
        if(run.at(g).special.length){move(g);return}
      }
      message('本次模擬的剩餘區間沒有符合條件的特殊父代。');
    };
    $('simDownload').onclick=download;
    canvas.onpointermove=inspect;
    canvas.onpointerleave=()=>tip.hidden=true;
    canvas.onclick=trace;
    new ResizeObserver(draw).observe($('simStage'));
    initialized=true;
  }
  function show(){
    if(!initialized)init();
    refresh();
  }
  return {show,pause,valid,snapshot};
})();
