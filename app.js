import { viewer, idFor, openBox } from './score.js';
const el=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
let raw='', serial=0;
// A private, tab-specific channel from the desktop. Only the browser draws
// the account number. Nothing from this handler goes into a network request.
const [entry,launchId]=location.hash.slice(1).split('.');
if(location.hash) history.replaceState(null,'','/');
if(entry) {
  sessionStorage.removeItem('localCount');
  sessionStorage.removeItem('localId');
  if(/^TRV1-[\w-]{43}$/.test(entry)&&/^[0-9a-f-]{36}$/.test(launchId||'')) sessionStorage.localId=launchId;
}
let latestBoard=null;
function banner(){
  if(!latestBoard) return;
  const local=JSON.parse(sessionStorage.getItem('localCount')||'null');
  const heading=document.querySelector('.banner small');
  if(local && sessionStorage.localId && Number.isSafeInteger(local.tokens)){
    heading.textContent='CODEX  /  LIFETIME TOKENS';
    el('sum').textContent=fmt(local.tokens);
    el('result').textContent='Whole account · Private · '+new Date(local.checked).toLocaleTimeString();
  }else{
    heading.textContent='CODEX  /  ALL TIME';
    const {a,b,state}=latestBoard;
    el('sum').textContent=state==='waiting'?'Invite pending':a&&b?'Shared standings':'Ready to race';
    el('result').textContent=state==='waiting'?'Join in the desktop app to start sharing.':
      a&&b?'Ranked by shared tokens on each computer.':'Waiting for both shared scores.';
  }
}
window.addEventListener('message',e=>{
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(e.origin)||!sessionStorage.localId||
     e.data?.type!=='rally-lifetime'||e.data.id!==sessionStorage.localId)return;
  const {tokens,checked}=e.data;
  if(tokens===null)sessionStorage.removeItem('localCount');
  else if(Number.isSafeInteger(tokens)&&tokens>=0&&Number.isSafeInteger(checked))
    sessionStorage.localCount=JSON.stringify({tokens,checked});
  banner();
});
function theme(dark){
  document.documentElement.classList.toggle('dark',dark);
  el('theme').setAttribute('aria-pressed',dark);
}
theme(localStorage.theme ? localStorage.theme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches);
el('theme').onclick=()=>{theme(!document.documentElement.classList.contains('dark'));localStorage.theme=document.documentElement.className||'light';};
function lock(){
  latestBoard=null;
  sessionStorage.removeItem('localId');sessionStorage.removeItem('localCount');
  ++serial;raw='';sessionStorage.removeItem('view');
  el('board').hidden=el('lock').hidden=true;
  el('racers').replaceChildren();
  for(const id of ['sum','result','status','error']) el(id).textContent='';
  el('login').hidden=false;el('go').disabled=false;
}
el('lock').onclick=lock;
function display(data,time){
  const racers=[data.a,data.b].filter(Boolean).sort((a,b)=>b.total-a.total);
  const [a,b]=racers;
  const waiting=data.state==='waiting';
  latestBoard=data;
  banner();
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
  el('board').hidden=el('lock').hidden=false;el('login').hidden=true;
}
async function update(){
  const n=++serial;
  if(!raw) return;
  el('go').disabled=el('refresh').disabled=true;
  el('error').textContent='';
  try{
    const r=await fetch('/api/board',{method:'POST',headers:{'X-Rally-View':await idFor(raw)},signal:AbortSignal.timeout(20000)});
    if(n!==serial)return;
    if(r.status===404){
      lock();
      el('error').textContent='Board unavailable. Check your code and make sure the host app is running. After a restart, allow two minutes for the next update.';
      return;
    }
    if(!r.ok)throw Error();
    const {box,time}=await r.json();
    const data=await openBox(raw,box,time);
    if(n!==serial)return;
    sessionStorage.view=raw;
    display(data,time);
  }catch{
    if(n===serial) el('error').textContent='Couldn’t verify a fresh update. Check your connection and retry.';
  }finally{if(n===serial) el('go').disabled=el('refresh').disabled=false;}
}
async function login(code){
  try{raw=await viewer(code.trim());await update();}
  catch{el('error').textContent='Check the full viewer or invitation code.';}
}
el('unlock').onsubmit=e=>{e.preventDefault();const code=el('code').value;el('code').value='';login(code);};
el('refresh').onclick=update;
setInterval(()=>{if(raw&&!document.hidden)update();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&raw)update();});
if(entry.startsWith('TRV1-'))login(entry);
else if(sessionStorage.view) login('TRV1-'+sessionStorage.view);
