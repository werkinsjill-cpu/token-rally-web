import { viewer, credential, openBox } from './score.js';
const el=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
let access=null,serial=0,personal=null,remembered=false;
const [entry,legacyId]=location.hash.slice(1).split('.');
if(location.hash)history.replaceState(null,'','/');
let launch=/^connect-[a-f0-9-]{36}$/.test(entry)?entry:'';
const signout=new BroadcastChannel('rally-lock-v1');

// Structured cloning stores non-extractable, decrypt-only keys. No invitation,
// provider credentials, plaintext counts, or host signing key are persisted.
async function vault(action,value){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('rally-viewer',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('sessions');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('sessions',action==='read'?'readonly':'readwrite');
      const store=tx.objectStore('sessions');
      const req=action==='read'?store.get('current'):action==='forget'?store.clear():store.put(value,'current');
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
let queue=Promise.resolve();
function persist(action,value){
  const job=queue.then(()=>vault(action,value));
  queue=job.catch(()=>{});
  return job;
}
function showEmpty(){
  el('login').hidden=true;
  el('lock').hidden=el('board').hidden=false;
  el('racers').replaceChildren();
  el('status').textContent='Waiting for a signed update from the Windows tray app.';
  document.querySelector('.banner small').textContent='CODEX  /  PRIVATE BOARD';
  el('sum').textContent='Connecting…';
  el('result').textContent='Your browser will retry automatically.';
}
function banner(data){
  const heading=document.querySelector('.banner small');
  if(personal){
    heading.textContent=access.personal?'LIFETIME TOKENS':'CODEX  /  LIFETIME TOKENS';
    el('sum').textContent=fmt(personal.tokens);
    el('result').textContent=(access.personal?'Codex + Claude · ':'')+'Private · '+new Date(personal.checked).toLocaleString();
  }else if(access.personal){
    heading.textContent='LIFETIME TOKENS';
    el('sum').textContent='Updating…';
    el('result').textContent='Waiting for the tray app to check Codex.';
  }else{
    heading.textContent='CODEX  /  ALL TIME';
    const {a,b,state}=data;
    el('sum').textContent=state==='waiting'?'Invite pending':a&&b?'Shared standings':'Ready to race';
    el('result').textContent=state==='waiting'?'Join in the desktop app to start sharing.':
      a&&b?'Ranked by shared tokens on each computer.':'Waiting for both shared scores.';
  }
}
function theme(dark){
  document.documentElement.classList.toggle('dark',dark);
  el('theme').setAttribute('aria-pressed',dark);
}
theme(localStorage.theme ? localStorage.theme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches);
el('theme').onclick=()=>{theme(!document.documentElement.classList.contains('dark'));localStorage.theme=document.documentElement.className||'light';};
function clearSession(){
  access=null;personal=null;launch='';remembered=false;++serial;
  for(const k of ['localId','localCount','view'])sessionStorage.removeItem(k);
  el('board').hidden=el('lock').hidden=true;
  el('racers').replaceChildren();
  for(const id of ['sum','result','status','error']) el(id).textContent='';
  el('login').hidden=false;el('go').disabled=false;
}
signout.onmessage=()=>clearSession();
el('lock').onclick=async()=>{
  clearSession();
  signout.postMessage('lock');
  try{await persist('forget');}
  catch{el('error').textContent='Clear site data for this site to remove saved access.';}
};
function display(data,time){
  const racers=[data.a,data.b].filter(Boolean).sort((a,b)=>b.total-a.total);
  const [a,b]=racers;
  const waiting=data.state==='waiting';
  banner(data);
  el('racers').replaceChildren();
  for(let i=0;i<2;i++){
    const person=racers[i];
    const card=document.createElement('article');
    const [pos,img,name,score]=['small','img','span','b'].map(tag=>document.createElement(tag));
    pos.textContent=person?(b&&a.total===b.total?'=1':'0'+(i+1)):'—';
    img.alt='';img.src='/helmet'+(person?.icon??i)+'.png';
    name.textContent=person?.name??(waiting?(i?'Invite sent':'Host'):'Waiting for score');
    score.textContent=person?fmt(person.total):'—';
    card.append(pos,img,name,score);el('racers').append(card);
  }
  const lead=b?(a.total===b.total?'Tied':a.name+' leads by '+fmt(a.total-b.total)):waiting?'Invite pending':'Waiting for scores';
  el('status').textContent=lead+'  ·  Encrypted  ·  Last host update '+new Date(time).toLocaleTimeString()+'  ·  Checks every minute';
  if(access.personal)el('status').textContent+='  ·  Lifetime includes Codex across devices and enabled Claude usage on this PC.';
  el('board').hidden=el('lock').hidden=false;el('login').hidden=true;
}
async function read(route,auth){
  if(!auth)return null;
  const r=await fetch('/api/'+route,{method:'POST',headers:{'X-Rally-View':auth.id},signal:AbortSignal.timeout(25000)});
  if(r.status===404)return null;
  if(!r.ok)throw Error();
  const {box,time}=await r.json();
  return {data:await openBox(auth,box,time,route==='lifetime'),time};
}
async function update(){
  if(!access)return;
  const n=++serial;
  el('go').disabled=el('refresh').disabled=true;
  el('error').textContent='';
  try{
    const [shared,own]=await Promise.allSettled([read('board',access.board),read('lifetime',access.personal)]);
    if(n!==serial)return;
    const board=shared.value,privateData=own.value;
    personal=privateData?.data||null;
    if(!board&&!privateData){
      if(!remembered){
        clearSession();
        el('error').textContent='Couldn’t open this board. Check the code and make sure the host is running.';
      }else{
        showEmpty();
        el('error').textContent='No current update. Check the tray app or use Lock board to switch codes.';
      }
      return;
    }
    if(!remembered && el('remember').checked){
      try{await persist('save',access);if(n!==serial)return;remembered=true;sessionStorage.removeItem('view');}
      catch{el('error').textContent='Your browser could not save this sign-in.';}
    }
    if(n!==serial)return;
    if(board)display(board.data,board.time);
    else{
      showEmpty();banner({});
      el('status').textContent='Personal counter connected · Shared standings unavailable';
    }
    if(access.personal&&!personal)el('error').textContent='Waiting for a private update. The tray app checks Codex every two minutes.';
  }finally{if(n===serial)el('go').disabled=el('refresh').disabled=false;}
}
async function login(code,privateKey='',trusted=false){
  const n=++serial;
  try{
    const board=code?await credential(await viewer(code.trim())):null;
    const own=privateKey?await credential(privateKey):null;
    if(n!==serial||(!board&&!own))return;
    access={board,personal:own};
    remembered=trusted;
    if(trusted){
      showEmpty();
      try{await persist('save',access);}
      catch{el('error').textContent='Could not remember your browser. Enable site storage.';}
      if(n!==serial)return;
    }else if(code)sessionStorage.view=await viewer(code.trim());
    await update();
  }catch{if(n===serial)el('error').textContent='Check the full viewer or invitation code.';}
}
el('unlock').onsubmit=e=>{e.preventDefault();const code=el('code').value;el('code').value='';login(code);};
el('refresh').onclick=update;
setInterval(()=>{if(access&&!document.hidden)update();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&access)update();});
window.addEventListener('message',event=>{
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(event.origin))return;
  const msg=event.data;
  if(launch && msg?.type==='rally-connect'&&msg.id===launch&&/^[\w-]{43}$/.test(msg.personal)){
    launch='';
    event.ports[0]?.postMessage('received');
    sessionStorage.removeItem('view');
    login(msg.code,msg.personal,true);
  }else if(legacyId&&msg?.type==='rally-lifetime'&&msg.id===legacyId&&access&&!access.personal&&Number.isSafeInteger(msg.tokens)){
    personal=msg;banner({});
  }
});
async function restore(){
  if(launch){
    el('error').textContent='Connecting to Token Rally on this PC…';
    return;
  }
  if(entry.startsWith('TRV1-'))return login(entry);
  const n=serial;
  const saved=await persist('read').catch(()=>null);
  if(n!==serial)return;
  if(saved?.board||saved?.personal){
    access=saved;remembered=true;showEmpty();await update();
  }else if(sessionStorage.view)login('TRV1-'+sessionStorage.view);
}
restore();

