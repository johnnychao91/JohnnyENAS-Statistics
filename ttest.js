'use strict';
// Validation report convention in visualization101.ipynb (also used for NAS201 here).
const studentTest=(()=>{
  // Continued fraction for the incomplete beta. Evaluate the smaller tail directly
  // to avoid losing significant digits for very small two-sided p values.
  function fraction(a,b,x){
    let c=1,d=1/(1-(a+b)*x/(a+1)),value=d;
    for(let m=1;m<=200;m++){
      const k=a+2*m;
      const even=m*(b-m)*x/((k-1)*k);
      const odd=-(a+m)*(a+b+m)*x/(k*(k+1));
      for(const term of [even,odd]){
        d=1/((1+term*d)||1e-300);
        c=(1+term/c)||1e-300;
        value*=c*d;
      }
      if(Math.abs(c*d-1)<1e-15)return value;
    }
    throw Error('無法計算此組 t 檢定的機率。');
  }
  function probability(t2,df){
    if(t2===0)return 1;
    if(t2===Infinity)return 0;
    const a=df/2,b=.5,x=df/(df+t2),y=t2/(df+t2);
    // Integer df gives a half-integer or integer a. Recur from B(1/2,1/2) or B(1,1/2).
    let norm=df%2?1/Math.PI:.5;
    for(let k=df%2 ? .5 : 1;k<a;k++)norm*=(k+b)/k;
    const factor=norm*Math.pow(x,a)*Math.sqrt(y);
    const p=x<(a+1)/(a+b+2)?factor*fraction(a,b,x)/a:1-factor*fraction(b,a,y)/b;
    return Math.max(0,Math.min(1,p));
  }
  function sample(values){
    const n=values.length;
    if(!n)return {n,mean:null,std:null};
    const mean=values.reduce((s,v)=>s+v,0)/n;
    const ss=values.reduce((s,v)=>s+(v-mean)**2,0);
    return {n,mean,ss,std:Math.sqrt(ss/n)};
  }
  function compare(x,y,metric,alpha){
    if(!x.n||!y.n)return null;
    const df=x.n+y.n-2,delta=y.mean-x.mean,ss=x.ss+y.ss;
    const denom=Math.sqrt((x.std**2+y.std**2)/2);
    const d=denom?Math.abs(delta)/denom:0;
    const effect=d>=.8?'large':d>=.5?'medium':d>=.2?'small':'trivial';
    const close=Math.abs(delta)<=1e-8+1e-5*Math.abs(y.mean);
    const direction=close?0:Math.sign(delta)*(metric==='HV'?1:-1);
    // The report maps undefined p to 1 and a zero effect denominator to d=0.
    const t2=df&&ss ? delta**2/((ss/df)*(1/x.n+1/y.n)) : df&&delta ? Infinity : 0;
    const p=probability(t2,df);
    return {p,d,effect,direction,reject:p<=alpha,df,degenerate:!df||!ss};
  }
  const usesBaseline=mode=>mode==='baseline'||mode==='baseline_raw';
  const unadjusted=mode=>mode==='none'||mode==='baseline_raw';
  // Each unordered hypothesis enters the family only once, before display filtering.
  function adjust(pairs,mode){
    if(!unadjusted(mode)&&!['bonferroni','holm','baseline'].includes(mode))throw Error('未知的檢定模式。');
    const holm=mode==='holm'||mode==='baseline';
    if(holm)pairs.sort((a,b)=>a.p-b.p);
    let previous=0;
    for(const [i,pair] of pairs.entries()){
      const factor=holm?pairs.length-i:mode==='bonferroni'?pairs.length:1;
      pair.adjusted=Math.min(1,Math.max(previous,pair.p*factor));
      if(holm)previous=pair.adjusted;
      pair.reject=pair.adjusted<=.05;
    }
  }
  function matrix(items,metric,{mode='baseline',baseline=0}={}){
    const samples=items.map(item=>{
      const runs=item.runs.filter(r=>Number.isFinite(r[metric]));
      return {...sample(runs.map(r=>r[metric])),seeds:runs.map(r=>r.seed)};
    });
    // The original report changes the cutoff, leaving the displayed p values raw.
    const count=samples.filter((s,i)=>s.n&&items[i].included!==false).length;
    const alpha=mode==='legacy' ? (count>=2 ? .05/count : null) : .05;
    const pairs=[];
    const rows=samples.map(()=>Array(items.length).fill(null));
    let degenerate=0;
    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
      // As in the text report, the later experiment (row j) is evaluated against column i.
      const pair=compare(samples[i],samples[j],metric,alpha);
      if(!pair)continue;
      pair.adjusted=null;
      rows[j][i]=pair;
      if(items[i].included!==false&&items[j].included!==false&&
          (!usesBaseline(mode)||i===baseline||j===baseline))pairs.push(pair);
      else pair.reject=null;
      if(pair.degenerate)degenerate++;
    }
    if(mode!=='legacy')adjust(pairs,mode);
    for(let i=0;i<items.length;i++)for(let j=0;j<i;j++){
      const pair=rows[i][j];
      if(pair)rows[j][i]={...pair,direction:-pair.direction};
    }
    return {metric,samples,rows,alpha,count,compared:pairs.length,
      significant:pairs.filter(p=>p.reject).length,degenerate};
  }
  return {sample,compare,matrix,adjust,usesBaseline,unadjusted};
})();
