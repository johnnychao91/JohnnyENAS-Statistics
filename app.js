'use strict';
const $=id=>document.getElementById(id);
function el(tag,s) { const c=document.createElement(tag); if(s!=null)c.textContent=s;return c; }
const memory={
 get(name,fallback){try{return JSON.parse(localStorage.getItem('enas-stat-'+name))??fallback}catch{return fallback}},
 set(name,value){try{localStorage.setItem('enas-stat-'+name,JSON.stringify(value))}catch{}}
};
const info={}, storeKey='enas-display';
let secret,worker,abortJob,activePage,toastTimer;
function message(msg){
  $('toast').textContent=msg;$('toast').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);
}
const files=new Map();
function readJSON(path) {
  if(!files.has(path)) files.set(path,decompress(path,secret).then(r=>r.json()).catch(e=>{files.delete(path);throw e}));
  return files.get(path);
}
function api(action,q) {
  if(action!=='correlation')throw Error('不支援此操作。');
  if(worker) {worker.terminate();abortJob(new Error('已重新計算。'))}
  return new Promise((resolve,reject)=>{
    const w=new Worker('./rank-worker.js'); worker=w; abortJob=reject;
    const done=()=>{w.terminate();worker=null};
    const p=$('corrProgress'); p.max=q.runs;p.value=0;
    w.onerror=()=>{done();reject(new Error('無法計算矩陣，請重新載入。'))};
    w.onmessage=({data})=>{
      if(data.progress){p.value=data.progress;return}
      done();
      if(data.error)reject(Error(data.error));else resolve(data.result);
    };
    readJSON('ranks/'+q.dataset+'/meta.bin').then(meta=>{
      if(worker===w)w.postMessage({...q,meta,key:secret});
    }).catch(e=>{if(worker===w){done();reject(e)}});
  });
}
function route() {
  if(!secret)return;
  const nav=Array.from(document.querySelectorAll('nav a'));
  const current=nav.find(a=>a.hash===location.hash)||nav[3];
  nav.forEach(a=>{
    a.classList.toggle('active',a===current);
    if(a===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  const previous=activePage;
  activePage=current.hash.slice(1);
  document.title=current.textContent+' · JohnnyENAS 實驗統計';
  $('correlation').hidden=activePage!=='correlation';
  $('charts').hidden=activePage==='correlation';
  if(activePage==='correlation')showCorrelation();
  else startPlot(previous).catch(e=>message(e.message));
}
async function enter(saved) {
  $('unlock').disabled=true;$('notice').textContent='驗證中…';
  try {
    if(!crypto.subtle||!window.DecompressionStream)throw Error('請使用新版瀏覽器並以 HTTPS 開啟。');
    const token=saved||await derive($('code').value);
    const key=await importKey(token);
    const meta=await (await decompress('ranks/NAS201-C10/meta.bin',key)).json();
    secret=key;
    files.set('ranks/NAS201-C10/meta.bin',Promise.resolve(meta));
    info.correlation=meta.options;
    try{sessionStorage.setItem(storeKey,token)}catch{}
    $('code').value=''; $('gate').hidden=true;$('site').hidden=false;
    route();
  } catch(e) {
    try{sessionStorage.removeItem(storeKey)}catch{}
    $('notice').textContent= e.name==='OperationError' ? (saved?'請重新輸入展示密碼。':'密碼不正確，請再試一次。') : '無法開啟展示。'+e.message;
    $('code').select();
  } finally {$('unlock').disabled=false}
}
$('entry').onsubmit=e=>{e.preventDefault();enter()};
$('lock').onclick=()=>{try{sessionStorage.removeItem(storeKey)}catch{}location.reload()};
window.addEventListener('hashchange',route);
window.addEventListener('DOMContentLoaded',()=>{
  try{const t=sessionStorage.getItem(storeKey);if(t)enter(t)}catch{}
});
