'use strict';
const codec=new TextEncoder();
async function derive(pass) {
  const k=await crypto.subtle.importKey('raw',codec.encode(pass),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:codec.encode('7cc100ffd7dbc4f740f28fcf')},k,256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
async function importKey(base64) {
  return crypto.subtle.importKey('raw',Uint8Array.from(atob(base64),s=>s.charCodeAt(0)),'AES-GCM',false,['decrypt']);
}
// A published experiment can point at a fixed data commit in this repository.
// Keep the commit in the cache key so coordinate tables never mix across exports.
function experimentFile(experiment,path) {
  if(!experiment.pack)return path;
  if(!/^[a-f0-9]{40}$/.test(experiment.pack))throw Error('實驗資料版本無效。');
  return '@'+experiment.pack+'/'+path;
}
async function unlockedBytes(path,key) {
  let res;
  if(path.startsWith('@')){
    const match=/^@([a-f0-9]{40})\/((?:plots|evaluations|evolution)\/(?:NAS101|NAS201-(?:C10|C100|IN16))\/[a-z0-9-]+\.bin)$/.exec(path);
    if(!match)throw Error('實驗資料位置無效。');
    path=match[2];
    res=await fetch('https://raw.githubusercontent.com/johnnychao91/JohnnyENAS-Statistics/'+match[1]+'/'+path,
      {credentials:'omit',referrerPolicy:'no-referrer'});
  }else res=await fetch('./'+path);
  if(!res.ok) throw new Error('資料載入失敗，請稍後重新整理。');
  const bytes=new Uint8Array(await res.arrayBuffer());
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:codec.encode(path)},key,bytes.subarray(12));
}
async function decompress(path,key){
  const data=await unlockedBytes(path,key);
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')));
}
