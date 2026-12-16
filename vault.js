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
async function unlockedBytes(path,key) {
  const res=await fetch('./'+path);
  if(!res.ok) throw new Error('資料載入失敗，請稍後重新整理。');
  const bytes=new Uint8Array(await res.arrayBuffer());
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:codec.encode(path)},key,bytes.subarray(12));
}
async function decompress(path,key){
  const data=await unlockedBytes(path,key);
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')));
}
