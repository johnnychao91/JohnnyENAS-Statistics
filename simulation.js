'use strict';
// Standalone, synthetic two-objective teaching model. Coordinates are fixed by
// architecture and seed. Selection sees cost and proxy loss, never validation error.
const parentSimulation=(()=>{
  const radices=[5,5,5,5,4,2], size=50, count=radices.reduce((a,b)=>a*b), steps=count/size;
  function random(seed){
    let x=seed|0;
    return n=>{
      x=(Math.imul(x,1664525)+1013904223)>>>0;
      const u=x/4294967296;
      return n===undefined?u:Math.floor(u*n);
    };
  }
  function shuffle(items,rng){
    const a=items.slice();
    for(let i=a.length-1;i>0;i--){
      const j=rng(i+1);
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }
  function landscape(seed){
    const rng=random(seed);
    const points=Array.from({length:count},(_,id)=>{
      let code=id;
      const genes=radices.map(n=>{const gene=code%n;code=Math.floor(code/n);return gene});
      const [a,b,c,d,e,f]=genes.map((v,i)=>v/(radices[i]-1));
      const cost=.58*a+.21*b+.1*c+.05*d+.06*rng();
      const floor=.035+.79/(1+6.8*cost);
      const loss=.32*Math.abs(b-c)+.19*Math.abs(d-e)+.1*Math.abs(f-a)+.39*rng();
      const error=floor+(1-floor)*loss;
      const proxy=floor+(1-floor)*(.62*loss+.38*rng());
      return {id,genes,cost,error,proxy};
    });
    for(const key of ['cost','error','proxy']){
      const values=points.map(p=>p[key]),lo=Math.min(...values),hi=Math.max(...values);
      for(const p of points)p[key]=(p[key]-lo)/(hi-lo)*100;
    }
    return points;
  }
  const distinct=points=>[...new Set(points)];
  const order=(key='proxy')=>(a,b)=>a.cost-b.cost||a[key]-b[key];
  function front(points,key='proxy'){
    let low=Infinity;
    return distinct(points).sort(order(key)).filter(p=>{
      if(p[key]>=low)return false;
      low=p[key];return true;
    });
  }
  function scale(points){
    const xs=points.map(p=>p.cost),ys=points.map(p=>p.proxy);
    const x=Math.min(...xs),y=Math.min(...ys);
    const dx=Math.max(...xs)-x||1,dy=Math.max(...ys)-y||1;
    return p=>[(p.cost-x)/dx,(p.proxy-y)/dy];
  }
  // In 2D, a front sorted by ascending cost has descending proxy loss.
  function survivors(points){
    const layers=[];
    for(const p of distinct(points).sort(order())){
      let layer=layers.find(l=>l.at(-1).proxy>p.proxy);
      if(!layer){layer=[];layers.push(layer)}
      layer.push(p);
    }
    const kept=[];
    for(const layer of layers){
      if(kept.length+layer.length>size){
        const coords=layer.map(scale(layer));
        const crowd=layer.map((p,i)=>[p,i===0||i===layer.length-1?Infinity:
          coords[i+1][0]-coords[i-1][0]+coords[i-1][1]-coords[i+1][1]]);
        kept.push(...crowd.sort((a,b)=>b[1]-a[1]).slice(0,size-kept.length).map(pair=>pair[0]));
        break;
      }
      kept.push(...layer);
      if(kept.length===size)break;
    }
    return kept;
  }
  const hamming=(p,q)=>p.genes.reduce((n,g,i)=>n+(g!==q.genes[i]),0);
  const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
  function top(points,score){
    const scores=points.map(score),best=Math.max(...scores);
    return points.filter((p,i)=>Number.isFinite(scores[i])&&Math.abs(scores[i]-best)<=Math.abs(best)*1e-13);
  }
  function novel({pool,archive},opts){
    const normalize=scale([...pool,...archive]);
    return top(pool,p=>{
      const ref=archive.filter(q=>q!==p);
      return ref.length?ref.reduce((sum,q)=>sum+(opts.novelty==='architecture'?
        hamming(p,q)/radices.length:distance(normalize(p),normalize(q))),0)/ref.length:-Infinity;
    });
  }
  function knee({pool}){
    const edge=front(pool);
    if(edge.length<3)return [];
    const normalize=scale(edge);
    return top(edge,p=>{
      const [x,y]=normalize(p),gap=1-x-y;
      return gap>1e-14?gap:-Infinity;
    });
  }
  function sparse({pool}){
    const edge=front(pool);
    if(edge.length<2)return [];
    const coords=edge.map(scale(edge));
    return top(edge,(_,i)=>Math.min(...coords.map((q,j)=>i===j?Infinity:distance(coords[i],q))));
  }
  function hvScale(initial){
    function axis(k){
      const a=initial.map(p=>p[k]).sort((a,b)=>a-b);
      const median=(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2;
      const span=a.at(-1)-a[0]||1;
      return v=>.5+Math.atan((v-median)/span)/Math.PI;
    }
    const x=axis('cost'),y=axis('proxy');
    return p=>[x(p.cost),y(p.proxy)];
  }
  function hypervolume(edge,transform){
    let y=1,sum=0;
    for(const p of edge){
      const [x,next]=transform(p);
      sum+=(1-x)*(y-next);y=next;
    }
    return sum;
  }
  function breakthrough({pool,previous,archive,fresh,hv},opts){
    if(!previous.length)return [];
    const eligible=pool.filter(p=>fresh.has(p)&&archive.includes(p));
    const base=hypervolume(previous,hv);
    return top(eligible,p=>{
      const gain=opts.gain==='hv'?hypervolume(front([...previous,p]),hv)-base:
        previous.filter(q=>p.cost<=q.cost&&p.proxy<=q.proxy&&(p.cost<q.cost||p.proxy<q.proxy)).length;
      return gain>0?gain:-Infinity;
    });
  }
  const methods={
    Original:{name:'隨機',pick:()=>[],tip:'從父代池隨機取兩個不同的架構配對，作為其他方法的對照。'},
    BP:{name:'最佳',pick:({pool})=>top(pool,p=>-p.proxy),tip:'從當代父代池挑代理損失最低的架構。FLOPs 不參與冠軍評選。'},
    EP:{name:'逃脫',pick:({pool,stale,best})=>stale<5?[]:pool.filter(p=>hamming(p,best)===2),
      tip:'歷史最佳代理損失連續 5 代未改善時，挑與冠軍恰好相差兩個基因位置的架構。'},
    FBN:{name:'首次改善',pick:({pool,first})=>pool.filter(p=>first.has(p)),
      tip:'對每個父代，記住第一個只改一個基因且代理損失下降的直接子代。從仍在池中的紀錄抽取。'},
    NP:{name:'新穎',pick:novel,tip:'挑與歷史搜尋前緣平均距離最遠的架構。比較時排除自己。'},
    KP:{name:'膝點',pick:knee,tip:'將當代搜尋前緣的兩軸正規化，挑向左下方突出、距兩端連線最遠的內點。'},
    SP:{name:'稀疏',pick:sparse,tip:'在正規化的當代搜尋前緣上，挑與最近鄰距離最大的架構。'},
    Breakthrough:{name:'突破',pick:breakthrough,tip:'只考慮上一代首次出現、進入搜尋前緣且留在池中的架構，挑對舊前緣貢獻最大且大於零者。'}
  };
  function cross(a,b,kind,rng){
    const n=radices.length;
    let left=1+rng(n-1),right=n;
    if(kind==='2X'){
      left=1+rng(n-2);
      do{right=1+rng(n-2)}while(left===right);
      if(left>right)[left,right]=[right,left];
    }
    const mask=radices.map((_,i)=>kind==='UX'?!!rng(2):i>=left&&i<right);
    return [a,b].map((p,k)=>p.genes.map((v,i)=>mask[i]?(k?a:b).genes[i]:v));
  }
  const encode=genes=>genes.reduceRight((code,v,i)=>code*radices[i]+v,0);
  function mutate(genes,rng){
    const i=rng(genes.length),n=radices[i];
    genes[i]=(genes[i]+1+rng(n-1))%n;
  }
  function create(opts){
    const points=landscape(opts.seed);
    const init=shuffle(points,random(opts.seed^0x1458)).slice(0,size);
    const frames=[{pool:[],pairs:[],children:[],special:[],validation:[],active:false,stale:0}];
    const seen=new Set(init),improved=new Set();
    const state={pool:init,archive:front(init),previous:[],fresh:seen,first:new Set(),stale:0,
      best:init.reduce((a,b)=>a.proxy<b.proxy?a:b)};
    state.hv=hvScale(state.archive);
    frames.push({...frames[0],validation:front(init,'error'),initial:init});
    function advance(){
      const gen=frames.length-1,rng=random(opts.seed+Math.imul(gen,0x9e3779b1));
      const {pool,stale}=state;
      const active=opts.method!=='Original'&&opts.start<=gen&&gen<opts.end;
      const special=active?methods[opts.method].pick(state,opts):[];
      const shuffled=shuffle(pool,rng),pairs=[],children=[],fresh=new Set(),batch=new Set();
      let best=state.best;
      for(let i=0;i<size;i+=2){
        const a=special.length?special[rng(special.length)]:shuffled[i];
        const b=a===shuffled[i+1]?shuffled[i]:shuffled[i+1];
        const pair={a,b,kids:[]};
        for(const genes of cross(a,b,opts.cross,rng)){
          // One-point mutation on half the children. Resolve batch collisions
          // by walking to another genotype, always inside the same landscape.
          if(rng()<.5)mutate(genes,rng);
          let child=points[encode(genes)];
          while(batch.has(child)){mutate(genes,rng);child=points[encode(genes)]}
          batch.add(child);
          for(const parent of [a,b]){
            if(!improved.has(parent)&&child.proxy<parent.proxy&&hamming(parent,child)===1){
              improved.add(parent);state.first.add(child);
            }
          }
          if(!seen.has(child)){fresh.add(child);seen.add(child)}
          if(child.proxy<best.proxy)best=child;
          children.push(child);pair.kids.push(child);
        }
        pairs.push(pair);
      }
      const validation=front([...frames.at(-1).validation,...children],'error');
      frames.push({pool,pairs,children,special,validation,active,stale});
      state.stale=best===state.best?stale+1:0;
      state.best=best;
      state.fresh=fresh;
      state.previous=state.archive;
      state.archive=front([...state.archive,...fresh]);
      state.pool=survivors([...pool,...children]);
    }
    function at(g){
      if(!Number.isInteger(g)||g<0||g>steps)throw RangeError('Invalid generation');
      while(frames.length<=g)advance();
      return frames[g];
    }
    return {points,at,ideal:front(points,'error')};
  }
  return {size,steps,count,create,methods,front,hamming};
})();
