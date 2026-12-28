'use strict';
// The access card uses a fragment. Remove it before the site router or preferences see it.
const paperOnline=(()=>{
  let pending='',index,key,commit,remembered=false;
  let ids=new Set(),initError='';
  function capture(){
    const match=location.hash.match(/^#papers\/reader\/([0-9a-f]{32})$/i);
    if(!match)return;
    pending=match[1];
    history.replaceState(null,'','#papers');
  }
  capture();
  window.addEventListener('hashchange',capture);
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function decrypt(name,data,k){
    return crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:codec.encode(name)},k,data.subarray(12));
  }
  // IndexedDB structured-clones a non-exportable WebCrypto key, never the reading code.
  async function storage(op,value){
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('johnny-enas-online-reader',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('reader');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('reader',op==='get'?'readonly':'readwrite'),s=tx.objectStore('reader');
        const req=op==='get'?s.get('device'):op==='put'?s.put(value,'device'):s.delete('device');
        tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
      });
    }finally{db.close()}
  }
  async function verify(k){
    const rev=new TextDecoder().decode(await decrypt('reader-v1',bytes(index.proof),k));
    if(!/^[a-f0-9]{40}$/.test(rev))throw Error();
    return rev;
  }
  async function unlock(input,remember){
    const normalized=input.toLowerCase().replace(/[\s-]/g,'');
    if(!/^[0-9a-f]{32}$/.test(normalized))throw Error();
    const raw=await crypto.subtle.digest('SHA-256',codec.encode(normalized));
    const k=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    commit=await verify(k);key=k;remembered=false;
    if(remember)try{await storage('put',key);remembered=true}catch{}
  }
  async function init(){
    if(!index){
      try{
        const data=await readJSON('papers/reader.bin');
        if(!data.ids.every(id=>/^[0-9a-f]{12}$/.test(id))||!data.proof)throw Error();
        ids=new Set(data.ids);index=data;initError='';
      }catch{initError='無法取得線上全文清單，請檢查網路再重試。';return}
    }
    if(pending){
      const input=pending;pending='';
      try{await unlock(input,true)}catch{}
    }
    if(!key)try{
      const saved=await storage('get');
      if(saved){commit=await verify(saved);key=saved;remembered=true}
    }catch{}
  }
  async function lock(){
    pending='';
    await storage('delete');
    remembered=false;commit=key=null;
  }
  function doc(p){
    if(ids.has(p.id))return {online:true,paper:p,name:p.name,dual:true};
  }
  async function article(r){
    if(!key||!ids.has(r.paper.id))throw Error();
    const file='papers/full/'+r.paper.id+'.bin';
    return (await decompress(file,key)).json();
  }
  async function figures(id,signal){
    if(!key||!ids.has(id))throw Error();
    const name='figures/'+id+'.bin',k=key;
    const res=await fetch('https://raw.githubusercontent.com/johnnychao91/JohnnyENAS-Statistics/'+commit+'/'+name,
      {credentials:'omit',referrerPolicy:'no-referrer',signal});
    if(!res.ok)throw Error();
    const data=await decrypt(name,new Uint8Array(await res.arrayBuffer()),k);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  async function image(r,name,signal){
    if(!/^\d+\.webp$/.test(name))throw Error();
    r.bundle??=figures(r.paper.id,signal).catch(err=>{r.bundle=null;throw err});
    const data=(await r.bundle)[name];
    if(!data)throw Error();
    return new Blob([bytes(data)],{type:'image/webp'});
  }
  function label(){
    if(initError)return '重試線上全文';
    return (key?'中英全文已解鎖':'解鎖中英全文')+' · '+ids.size+' 篇';
  }
  return {doc,article,image,label,init,unlock,lock,get ready(){return !!key},
    get error(){return initError},get saved(){return remembered}};
})();
