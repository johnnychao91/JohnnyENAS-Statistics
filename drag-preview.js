'use strict';
// Matplotlib owns the plot and the final export. Move its cached axes during a
// drag so the browser doesn't need a full Python render on every pointer event.
const dragPreview=(()=>{
  const overlay=$('dragPreview'),ctx=overlay.getContext('2d');
  let active,raf=0;
  const span=r=>r[1]-r[0];
  const unit=(x,r)=>(x-r[0])/span(r);
  function cancel(){
    cancelAnimationFrame(raf);raf=0;active=null;
  }
  function hide(){
    cancel();overlay.hidden=true;
  }
  function cache(s,panels,image,bytes){
    if(s.spec.kind==='3d'){s.scene=panels[0];return}
    const layer=document.createElement('canvas');
    layer.width=image.width;layer.height=image.height;
    const c=layer.getContext('2d');
    c.putImageData(image,0,0);
    let offset=image.data.byteLength;
    for(const p of panels)if(p.legend){
      const [x,y,r,b]=p.legend,w=r-x,h=b-y;
      const pixels=new Uint8ClampedArray(bytes.buffer,bytes.byteOffset+offset,4*w*h);
      c.putImageData(new ImageData(pixels,w,h),x,y);
      offset+=pixels.byteLength;
    }
    s.raster={layer,panels};
    // Keep full-domain data for the regions revealed by panning a zoomed plot.
    s.whole??=s.raster;
  }
  function paintLayer(source,i,v,rect){
    const p=source.panels[i], [x,y,r,b]=p.rect, [l,t,right,bottom]=rect;
    const sx=(right-l)/(r-x)*span(p.x)/span(v.x);
    const sy=(bottom-t)/(b-y)*span(p.y)/span(v.y);
    const dx=l+unit(p.x[0],v.x)*(right-l),dy=bottom-unit(p.y[1],v.y)*(bottom-t);
    // Keep the axes spines stationary.
    const a=Math.ceil(x+1),c=Math.ceil(y+1),w=Math.floor(r-1)-a,h=Math.floor(b-1)-c;
    ctx.drawImage(source.layer,a,c,w,h,dx+(a-x)*sx,dy+(c-y)*sy,w*sx,h*sy);
  }
  function ticks(source,p,v,key){
    const labels=p['ticks'+key], horiz=key==='x', [l,t,r,b]=p.rect;
    const at=(n,lim)=>horiz?l+unit(n,lim)*(r-l):b-unit(n,lim)*(b-t);
    // Clear old tick marks as well as their labels, without covering the spine.
    if(horiz)ctx.fillRect(l-2,Math.ceil(b+1),r-l+4,6);
    else ctx.fillRect(Math.floor(l-1)-6,t-2,6,b-t+4);
    for(const [,x,y,right,bottom] of labels)ctx.fillRect(x,y,right-x,bottom-y);
    ctx.fillStyle='#161616';
    for(const [n,x,y,right,bottom] of labels){
      const f=unit(n,v[key]);
      if(f<0||f>1||right<=x||bottom<=y)continue;
      const pos=Math.round(at(n,v[key])),delta=pos-Math.round(at(n,p[key]));
      if(horiz)ctx.fillRect(pos,Math.round(b),1,5);
      else ctx.fillRect(Math.round(l)-5,pos,5,1);
      ctx.drawImage(source,x,y,right-x,bottom-y,x+(horiz?delta:0),y+(horiz?0:delta),right-x,bottom-y);
    }
    ctx.fillStyle='white';
  }
  function pan(s){
    const {layer,panels}=s.raster;
    ctx.fillStyle='white';
    for(const [i,p] of panels.entries()){
      const v=s.view[i],[l,t,r,b]=p.rect;
      ctx.save();ctx.beginPath();ctx.rect(l+1,t+1,r-l-2,b-t-2);ctx.clip();
      ctx.fillRect(l,t,r-l,b-t);
      if(s.whole!==s.raster)paintLayer(s.whole,i,v,p.rect);
      paintLayer(s.raster,i,v,p.rect);
      ctx.restore();
      ticks(layer,p,v,'x');ticks(layer,p,v,'y');
      if(p.legend)reveal(p.legend);
    }
  }
  function reveal([x,y,r,b]){ctx.clearRect(x,y,r-x,b-y)}
  function points(spec){
    const result=[];
    for(const line of spec.lines){
      const marker=document.createElement('canvas');
      marker.width=marker.height=14;
      const c=marker.getContext('2d');
      c.fillStyle=line.color;c.globalAlpha=.85;
      if(line.reference){c.translate(7,7);c.rotate(Math.PI/4);c.fillRect(-4,-4,8,8)}
      else{c.beginPath();c.arc(7,7,4.5,0,Math.PI*2);c.fill()}
      for(const xyz of line.pts)result.push({xyz,marker});
    }
    return result;
  }
  function orbit(s,m){
    const p=s.scene,v=s.view[0],[l,t,r,b]=p.rect;
    function project([x,y,z],out){
      const w=m[12]*x+m[13]*y+m[14]*z+m[15];
      out.x=(m[0]*x+m[1]*y+m[2]*z+m[3])/w;
      out.y=(m[4]*x+m[5]*y+m[6]*z+m[7])/w;
      out.depth=(m[8]*x+m[9]*y+m[10]*z+m[11])/w;
      return out;
    }
    ctx.fillStyle='white';ctx.fillRect(0,0,overlay.width,overlay.height);
    const corners=Array.from({length:8},(_,i)=>project([v.x[i&1],v.y[(i>>1)&1],v.z[i>>2]],{}));
    ctx.strokeStyle='#aeb9b6';ctx.beginPath();
    corners.forEach((a,i)=>[1,2,4].forEach(bit=>{
      if(!(i&bit)){const d=corners[i|bit];ctx.moveTo(a.x,a.y);ctx.lineTo(d.x,d.y)}
    }));
    ctx.stroke();ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
    s.points??=points(s.spec);
    for(const pt of s.points)project(pt.xyz,pt);
    s.points.sort((a,b)=>b.depth-a.depth);
    for(const pt of s.points)ctx.drawImage(pt.marker,pt.x-7,pt.y-7);
    ctx.restore();ctx.fillStyle='#263a38';ctx.font='12px sans-serif';ctx.textAlign='center';
    s.spec.labels.forEach((name,i)=>{const a=corners[1<<i];ctx.fillText(name,a.x,a.y+15)});
    for(const rect of p.keep)reveal(rect);
  }
  function schedule(){
    if(active?.dirty&&!active.waiting&&!raf)raf=requestAnimationFrame(frame);
  }
  async function frame(now){
    raf=0;
    const d=active;
    if(!d)return;
    if(now<d.next){schedule();return}
    d.next=frontFrameDeadline(d.next,now);
    d.dirty=false;
    const {s,request}=d;
    try{
      let matrix;
      if(s.scene){
        d.waiting=true;
        ({matrix}=await request({orbit:true,view:s.view}));
        if(active!==d)return;
        d.waiting=false;
      }
      const canvas=$('mplCanvas');
      if(overlay.width!==canvas.width)overlay.width=canvas.width;
      if(overlay.height!==canvas.height)overlay.height=canvas.height;
      ctx.clearRect(0,0,overlay.width,overlay.height);
      if(matrix)orbit(s,matrix);else pan(s);
      overlay.hidden=false;
      schedule();
    }catch(error){
      if(active===d){console.warn(error);hide()}
    }
  }
  function move(s,request){
    if(!active)active={s,request,next:0};
    active.dirty=true;s.previewing=true;schedule();
  }
  return {cache,move,cancel,hide};
})();
