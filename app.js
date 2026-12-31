'use strict';
const $=id=>document.getElementById(id);
function el(tag,s) { const c=document.createElement(tag); if(s!=null)c.textContent=s;return c; }
const prefix='enas-stat-', cookieName=prefix+'view';
const memory={
 get(name,fallback){try{return JSON.parse(localStorage.getItem(prefix+name))??fallback}catch{return fallback}},
 set(name,value){try{localStorage.setItem(prefix+name,JSON.stringify(value))}catch{message('瀏覽器無法儲存設定，請檢查網站儲存權限或可用空間。')}}
};
// Keep the cookie small. Selections, free text and styles stay in browser storage.
const cookiePath=new URL('.',location.href).pathname;
const cookieScope='; Path='+cookiePath+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
const viewFields=['dataset','engine','format','dimension','scale','sort','legend','allArchitectures','band','pareto','ideal','front','mssMode','testValue','curveSpace'];
function readView(){
  try{
    const entry=document.cookie.split('; ').find(c=>c.startsWith(cookieName+'='));
    if(entry)return JSON.parse(decodeURIComponent(entry.slice(cookieName.length+1)))||{};
  }catch{}
  return memory.get('viewFallback',{});
}
function restoreView(){
  const saved=readView();
  for(const id of viewFields){
    const field=$(id),value=saved[id];
    if(field.type==='checkbox'){
      if(typeof value==='boolean')field.checked=value;
    }else if(Array.from(field.options).some(o=>o.value===value))field.value=value;
  }
  if(Number.isInteger(saved.val)&&valKeys[saved.val])state.dimension=saved.val;
  if(typeof saved.closed==='boolean')drawer(saved.closed);
  if(typeof saved.styles==='boolean')$('styles').open=saved.styles;
  if(!location.hash&&Array.from(document.querySelectorAll('nav a')).some(a=>a.hash===saved.page))
    history.replaceState(null,'',saved.page);
}
function currentView(){
  const view={page:'#'+activePage,val:state.dimension,closed:$('workspace').classList.contains('closed'),styles:$('styles').open};
  for(const id of viewFields)view[id]=$(id).type==='checkbox'?$(id).checked:$(id).value;
  return view;
}
function saveView(){
  if(!secret)return;
  try{writeView(currentView())}catch{message('瀏覽器無法儲存設定，請檢查網站儲存權限或可用空間。')}
}
function writeView(view){
  const entry=cookieName+'='+encodeURIComponent(JSON.stringify(view));
  try{
    if(!document.cookie.split('; ').includes(entry))document.cookie=entry+cookieScope+'; Max-Age=31536000';
    if(document.cookie.split('; ').includes(entry))return;
  }catch{}
  localStorage.setItem(prefix+'viewFallback',JSON.stringify(view));
  if(JSON.stringify(readView())!==JSON.stringify(view))throw Error('無法更新瀏覽器設定。');
}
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
  const current=nav.find(a=>a.hash===location.hash)||nav.find(a=>a.hash==='#correlation');
  nav.forEach(a=>{
    a.classList.toggle('active',a===current);
    if(a===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  const previous=activePage;
  activePage=current.hash.slice(1);
  document.title=current.textContent+' · JohnnyENAS 實驗統計';
  $('correlation').hidden=activePage!=='correlation';
  $('simulation').hidden=activePage!=='simulation';
  $('papers').hidden=activePage!=='papers';
  $('charts').hidden=['correlation','simulation','papers'].includes(activePage);
  if(previous==='papers')paperLibrary.leave();
  if(previous==='simulation')simulationView.pause();
  if(previous==='evolution')evolutionView.pause();
  if($('charts').hidden){
    ++state.revision;
    if(activePage==='simulation')simulationView.show();
    else if(activePage==='papers')paperLibrary.show();
    else showCorrelation();
    settingsTransfer.restorePanels();
  }else startPlot(previous).catch(e=>message(e.message));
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
$('lock').onclick=async()=>{
  try{sessionStorage.removeItem(storeKey)}catch{}
  if(typeof paperOnline!=='undefined'){
    try{await paperOnline.lock()}catch{alert('無法移除這個瀏覽器的全文權限。共用裝置請清除本站資料。')}
  }
  location.reload();
};
$('clearCookies').onclick=()=>{
  if(!confirm('確定要刪除本站 Cookie 並清除本機設定嗎？\n這會清除實驗勾選、篩選條件、圖表樣式和相關係數設定，保留目前登入狀態。\n刪除後無法復原。如需備份，請先取消並匯出 JSON。'))return;
  try{
    document.cookie=cookieName+'='+cookieScope+'; Max-Age=0';
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix))localStorage.removeItem(key);
    location.reload();
  }catch{message('無法清除設定，請檢查瀏覽器的網站儲存權限。')}
};
window.addEventListener('hashchange',()=>{route();saveView()});
window.addEventListener('DOMContentLoaded',()=>{
  restoreView();
  try{const t=sessionStorage.getItem(storeKey);if(t)enter(t)}catch{}
});
