'use strict';
// One Matplotlib session per tab. Keep Python, the font cache and the current
// figure in the worker so navigation only sends new axis limits.
const figures=(()=>{
  const pane=$('mplPane'),canvas=$('mplCanvas'),stage=$('mplStage'),box=$('zoomBox');
  let worker,boot,seq=0,current,resizeTimer,gesture,wheelTimer;
  const pending=new Map();
  function ready(){
    if(boot)return boot;
    boot=new Promise((resolve,reject)=>{
      worker=new Worker('./mpl-worker.js?v=overlay1');
      const timeout=setTimeout(()=>fail(Error('Matplotlib 啟動逾時')),65000);
      function fail(error){
        clearTimeout(timeout);
        worker.terminate();
        for(const entry of pending.values())entry.reject(error);
        pending.clear();
        boot=null;
        reject(error);
      }
      worker.onerror=e=>fail(Error(e.message||'繪圖服務載入失敗'));
      worker.onmessage=({data})=>{
        if(data.step){
          if($('engine').value==='mpl')$('feedback').textContent=data.step;
          return;
        }
        if(data.ready){clearTimeout(timeout);resolve();return}
        const entry=pending.get(data.id);
        if(!entry){if(data.error)fail(Error(data.error));return}
        pending.delete(data.id);
        if(data.error)entry.reject(Error(data.error));
        else entry.resolve(data);
      };
    });
    return boot;
  }
  function request(message){
    return new Promise((resolve,reject)=>{
      const id=++seq;
      pending.set(id,{resolve,reject});
      worker.postMessage({...message,id});
    });
  }
  function size(){
    if(document.fullscreenElement===$('view')&&stage.clientHeight){
      return {width:pane.clientWidth,height:stage.clientHeight};
    }
    return {width:Math.max(280,Math.floor($('view').clientWidth-2*parseFloat(getComputedStyle($('view')).paddingLeft)-2)),
      height:Math.min(940,Math.max(460,Math.round(innerHeight*.58)))};
  }
  function buttons(s){
    $('mplBack').disabled=!s.index;
    $('mplNext').disabled=s.index===s.history.length-1;
    $('mplZoom').hidden=s.spec.kind==='3d';
    $('mplPan').textContent=s.spec.kind==='3d'?'旋轉':'平移';
    $('mplPan').setAttribute('aria-pressed',String(!s.zoom));
    $('mplZoom').setAttribute('aria-pressed',String(s.zoom));
    $('mplHint').textContent=(s.spec.kind==='3d'?'拖曳旋轉':'拖曳平移')+' · 滾輪縮放 · 雙擊還原'+
      (s.spec.kind==='parallel'?' · 拖曳軸名可排序':'');
  }
  function paint(s,{meta,bytes}){
    const {width,height,panels}=meta;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    const pixels=new ImageData(new Uint8ClampedArray(bytes.buffer,bytes.byteOffset,width*height*4),width,height);
    canvas.getContext('2d').putImageData(pixels,0,0);
    dragPreview.hide();
    dragPreview.cache(s,panels,pixels,bytes);
    s.rects=panels.map(p=>p.rect);
    if(!s.view){
      s.view=panels.map(({rect,x,y,z,elev,azim})=>({rect,x,y,z,elev,azim}));
      s.home=structuredClone(s.view);s.history=[structuredClone(s.view)];s.index=0;
    }
    buttons(s);
  }
  function reset(){
    dragPreview.hide();
    current=null;gesture=null;clearTimeout(wheelTimer);clearTimeout(resizeTimer);
    box.hidden=pane.hidden=true;
    $('mplCoords').textContent='';
  }
  async function show(spec,rev){
    $('feedback').textContent='Matplotlib 正在繪圖…';
    const dims=size();
    const result=await request({...dims,payload:spec});
    if(rev!==state.revision)return;
    const s=current={spec,dims,rev,zoom:false};
    canvas.setAttribute('aria-label',spec.ds+' '+$('title').textContent);
    $('chart').hidden=true;
    paint(s,result);
    pane.hidden=false;
    resized();
  }
  function resized(){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{
      const s=current;
      if(!s||!stage.clientWidth)return;
      const dims=size();
      if(dims.width===s.dims.width&&dims.height===s.dims.height)return;
      s.dims=dims;
      update(s,true);
    },120);
  }
  const observer=new ResizeObserver(resized);
  observer.observe($('view'));
  observer.observe(stage);
  window.addEventListener('resize',resized);
  document.addEventListener('fullscreenchange',resized);
  // Collapse bursts of mouse input into the newest pending frame.
  async function update(s,rebuild=false){
    if(s!==current)return;
    if(s.previewing){dragPreview.cancel();s.previewing=false}
    s.dirty=true;
    s.rebuild||=rebuild;
    if(s.busy)return;
    s.busy=true;
    try{
      while(s===current&&s.dirty){
        const data=s.rebuild?{payload:s.spec,...s.dims}:{};
        s.dirty=s.rebuild=false;
        const result=await request({...data,view:s.view});
        if(s===current&&!s.previewing&&!s.dirty)paint(s,result);
      }
    }catch(error){
      if(s===current){dragPreview.hide();console.warn(error);message('圖表更新失敗，請重新繪製。')}
    }finally{s.busy=false}
  }
  function record(s){
    if(s!==current||JSON.stringify(s.history[s.index])===JSON.stringify(s.view))return;
    s.history.splice(s.index+1);
    if(s.history.length>=60)s.history.shift();
    s.history.push(structuredClone(s.view));
    s.index=s.history.length-1;
    buttons(s);
  }
  function go(n){
    const s=current;
    if(!s||!s.history[n])return;
    s.index=n;s.view=structuredClone(s.history[n]);
    buttons(s);update(s);
  }
  function home(){
    const s=current;if(!s)return;
    s.view=structuredClone(s.home);record(s);update(s);
  }
  $('mplHome').onclick=home;
  $('mplBack').onclick=()=>go(current.index-1);
  $('mplNext').onclick=()=>go(current.index+1);
  $('mplPan').onclick=()=>{current.zoom=false;buttons(current)};
  $('mplZoom').onclick=()=>{current.zoom=!current.zoom;buttons(current)};
  canvas.ondblclick=home;
  function pointer(e){
    const r=canvas.getBoundingClientRect();
    return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height];
  }
  function panel(s,x,y){
    return s.rects.findIndex(([l,t,r,b])=>x>=l&&x<=r&&y>=t&&y<=b);
  }
  const clamp=t=>Math.max(0,Math.min(1,t));
  const at=([a,b],f)=>a+(b-a)*clamp(f);
  function setX(s,x){for(const p of s.view)p.x=x}
  function zoom(range,factor,center=.5){
    const c=at(range,center),next=range.map(x=>c+(x-c)*factor);
    return next.every(finite)&&next[0]<next[1]?next:range;
  }
  canvas.addEventListener('wheel',e=>{
    const s=current;
    if(!s||!e.deltaY||e.ctrlKey||e.metaKey)return;
    const [x,y]=pointer(e),i=gesture?.i??panel(s,x,y);
    if(i<0)return;
    e.preventDefault();
    const [l,t,r,b]=s.rects[i],v=s.view[i],factor=1.2**Math.max(-1,Math.min(1,e.deltaMode?e.deltaY:e.deltaY/100));
    setX(s,zoom(v.x,factor,v.z ? .5 : (x-l)/(r-l)));
    v.y=zoom(v.y,factor,v.z ? .5 : (b-y)/(b-t));
    if(v.z)v.z=zoom(v.z,factor);
    dragPreview.move(s,request);
    clearTimeout(wheelTimer);
    wheelTimer=setTimeout(()=>{if(!gesture&&s.previewing){record(s);update(s)}},130);
  },{passive:false});
  canvas.onpointerdown=e=>{
    const s=current;if(!s||e.button||!e.isPrimary)return;
    const [x,y]=pointer(e);
    let i=panel(s,x,y),axis=-1;
    if(i<0&&s.spec.kind==='parallel'){
      const [l,,r,b]=s.rects[0];
      if(x>=l&&x<=r&&y>b&&y<=b+95){
        i=0;axis=Math.round(at(s.view[0].x,(x-l)/(r-l)));
      }
    }
    if(i<0)return;
    canvas.setPointerCapture(e.pointerId);
    gesture={i,x,y,axis,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    const s=current;if(!s)return;
    const [x,y]=pointer(e),g=gesture,i=g?.i??panel(s,x,y);
    if(i<0){$('mplCoords').textContent='';return}
    const [l,t,r,b]=s.rects[i],v=s.view[i];
    if(!v.z)$('mplCoords').textContent='x '+Number(at(v.x,(x-l)/(r-l)).toPrecision(6))+'   y '+Number(at(v.y,(b-y)/(b-t)).toPrecision(6));
    if(!g||g.id!==e.pointerId||g.axis>=0)return;
    if(s.zoom){
      const sx=canvas.clientWidth/canvas.width,sy=canvas.clientHeight/canvas.height;
      box.hidden=false;
      Object.assign(box.style,{left:Math.min(x,g.x)*sx+'px',top:Math.min(y,g.y)*sy+'px',
        width:Math.abs(x-g.x)*sx+'px',height:Math.abs(y-g.y)*sy+'px'});
      return;
    }
    move(s,g,x,y);
  };
  function move(s,g,x,y){
    if(x===g.x&&y===g.y)return;
    const [l,t,r,b]=s.rects[g.i],v=s.view[g.i];
    const dx=(x-g.x)/(r-l),dy=(y-g.y)/(b-t);
    if(v.z){
      v.elev-=dy*180;v.azim-=dx*180;
    }else{
      setX(s,v.x.map(a=>a-dx*(v.x[1]-v.x[0])));
      v.y=v.y.map(a=>a+dy*(v.y[1]-v.y[0]));
    }
    g.x=x;g.y=y;
    dragPreview.move(s,request);
  }
  canvas.onpointerup=e=>{
    const s=current,g=gesture;if(!g||g.id!==e.pointerId)return;
    gesture=null;box.hidden=true;
    const [x,y]=pointer(e),[l,t,r,b]=s.rects[g.i],v=s.view[g.i];
    if(g.axis>=0){
      const k=s.spec.keys.slice(),to=Math.max(0,Math.min(k.length-1,Math.round(at(v.x,(x-l)/(r-l)))));
      if(g.axis<k.length&&to!==g.axis){
        k.splice(to,0,...k.splice(g.axis,1));
        rememberAxes(k);redraw();
      }
      if(s.previewing){record(s);update(s)}
      return;
    }
    if(s.zoom&&Math.abs(x-g.x)>4&&Math.abs(y-g.y)>4){
      setX(s,[Math.min(x,g.x),Math.max(x,g.x)].map(a=>at(v.x,(a-l)/(r-l))));
      v.y=[Math.max(y,g.y),Math.min(y,g.y)].map(a=>at(v.y,(b-a)/(b-t)));
      update(s);
    }
    if(!s.zoom)move(s,g,x,y);
    if(s.previewing)update(s);
    record(s);
  };
  function interrupted(){
    if(!gesture)return;
    gesture=null;box.hidden=true;
    if(current?.previewing){record(current);update(current)}
  }
  canvas.onlostpointercapture=canvas.onpointercancel=interrupted;
  window.addEventListener('blur',interrupted);
  canvas.onpointerleave=()=>{$('mplCoords').textContent=''};
  async function download(name,format){
    const s=current;if(!s)return;
    if(s.previewing){record(s);await update(s)}
    const {bytes}=await request({format});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([bytes],{type:'image/'+({jpg:'jpeg',svg:'svg+xml'}[format]||format)}));
    a.download=name+'.'+format;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
  }
  function snapshot(){
    const s=current;
    if(!s)return null;
    // Keep axis limits only. Pixel rectangles belong to the destination canvas.
    const panels=s.view.map(({x,y,z,elev,azim})=>({x,y,z,elev,azim}));
    return {engine:'mpl',kind:s.spec.kind,zoom:s.zoom,panels};
  }
  async function restore({kind,zoom,panels}){
    const s=current;
    if(!s||s.spec.kind!==kind||s.view.length!==panels.length)return;
    s.zoom=zoom;
    s.view=panels.map((p,i)=>({...p,rect:s.view[i].rect}));
    record(s);
    buttons(s);
    await update(s);
  }
  return {ready,show,reset,download,snapshot,restore};
})();
