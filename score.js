const utf8=new TextEncoder();
const url64=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
const bytes=s=>Uint8Array.from(atob(s.replaceAll('_','/').replaceAll('-','+')),c=>c.charCodeAt(0));
export async function viewer(code){
  if(!/^TR[V]?1-[\w-]{43}$/.test(code)) throw Error('Paste the full viewer or invitation code.');
  const raw=code.split(/^[^-]+-/)[1];
  if(url64(bytes(raw))!==raw) throw Error('Check the end of your code.');
  if(code.startsWith('TRV1-')) return raw;
  const k=await crypto.subtle.importKey('raw',utf8.encode(raw),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return url64(await crypto.subtle.sign('HMAC',k,utf8.encode('token-rally:v1:web-view-v1')));
}
export async function idFor(raw){
  const sum=await crypto.subtle.digest('SHA-256',bytes(raw));
  return Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,'0')).join('');
}
function valid(p){
  return p===null || (p && Object.keys(p).sort().join()==='icon,name,total' &&
    typeof p.name==='string' && p.name.trim() && [...p.name].length<=22 &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(p.name) && Number.isInteger(p.icon) &&
    p.icon>=0 && p.icon<=5 && Number.isSafeInteger(p.total) && p.total>=0 && p.total<=2**51);
}
export async function credential(raw){
  if(!/^[\w-]{43}$/.test(raw)||url64(bytes(raw))!==raw)throw Error('Invalid key');
  const key=await crypto.subtle.importKey('raw',bytes(raw),'AES-GCM',false,['decrypt']);
  return {key,id:await idFor(raw)};
}
export async function openBox(access,box,time,personal=false){
  if(!/^[\w-]{720}$/.test(box)||!Number.isSafeInteger(time)) throw Error();
  const {key,id}=typeof access==='string'?await credential(access):access;
  const block=bytes(box);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:block.slice(0,12),
    additionalData:utf8.encode((personal?'lifetime-v1:':'')+time+'.'+id)},key,block.slice(12));
  const data=JSON.parse(new TextDecoder().decode(plain));
  if(personal){
    if(Object.keys(data).sort().join()!=='checked,tokens'||!Number.isSafeInteger(data.tokens)||
       data.tokens<0||!Number.isSafeInteger(data.checked)||data.checked<=0||data.checked>time+1000)throw Error();
    return data;
  }
  if(!['waiting','paired'].includes(data.state)||!valid(data.a)||!valid(data.b))throw Error();
  return data;
}
