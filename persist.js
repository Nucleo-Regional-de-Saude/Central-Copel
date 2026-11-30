'use strict';
/* Guarda dos dados (v0.7.1).
   - Toda gravação da base passa por aqui (mesmo as feitas direto por outros módulos).
   - Várias abas abertas: a aba desatualizada recebe os dados novos na hora e não consegue sobrescrevê-los.
   - Cópia em banco interno do navegador (IndexedDB, bem maior que o localStorage) + histórico automático.
   - Se o localStorage encher, os dados continuam salvos no banco interno.
   - Ao abrir, se a base rápida estiver vazia ou mais velha que o banco interno, os dados são recuperados. */
window.COPEL_NORMALIZE=window.COPEL_NORMALIZE||[];
const copelNormalize=()=>{for(const f of window.COPEL_NORMALIZE)try{f()}catch{}};
(function(){
 const REV_KEY=KEY+'.rev',DL_KEY=KEY+'.lastDownload',DB='copel-central',MAX_SNAPS=45;
 const ls=window.localStorage,origSet=Storage.prototype.setItem;
 const lsGet=k=>{try{return ls.getItem(k)}catch{return null}};
 const rawSet=(k,v)=>origSet.call(ls,k,v);
 let myRev=Number(lsGet(REV_KEY))||0,ready=false,held=null,db=null,quotaMode=false,mirrorTimer=null,lastMirror={rev:0,at:null},warned=false;
 const realCount=v=>{try{const s=typeof v==='string'?JSON.parse(v):v;return Array.isArray(s?.processes)?s.processes.filter(p=>!p.example).length:-1}catch{return -1}};
 /* ---------- IndexedDB ---------- */
 function openDb(){return new Promise((res,rej)=>{if(!window.indexedDB)return rej(Error('sem IndexedDB'));const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('kv'))d.createObjectStore('kv');if(!d.objectStoreNames.contains('snaps'))d.createObjectStore('snaps',{keyPath:'id',autoIncrement:true})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
 const tx=(store,mode,fn)=>new Promise((res,rej)=>{if(!db)return rej(Error('banco interno indisponível'));const t=db.transaction(store,mode),s=t.objectStore(store);let out;Promise.resolve(fn(s)).then(v=>{out=v});t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)});
 const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
 const getCurrent=()=>tx('kv','readonly',s=>req(s.get('current')));
 const putCurrent=(data,rev)=>tx('kv','readwrite',s=>req(s.put({data,rev,at:new Date().toISOString()},'current')));
 async function snapshot(reason,data){if(!db)return null;data=data??lsGet(KEY)??JSON.stringify(state);const n=realCount(data);if(n<0)return null;
  const id=await tx('snaps','readwrite',s=>req(s.add({at:new Date().toISOString(),reason,processes:n,size:data.length,data})));
  const all=await listSnapshots();if(all.length>MAX_SNAPS){const auto=all.filter(x=>x.reason==='Cópia automática do dia').slice(MAX_SNAPS-10);await tx('snaps','readwrite',s=>{for(const x of auto)s.delete(x.id)})}return id}
 async function listSnapshots(){if(!db)return [];const rows=await tx('snaps','readonly',s=>req(s.getAll()));return rows.map(({data,...x})=>x).sort((a,b)=>a.at<b.at?1:-1)}
 const getSnapshot=id=>tx('snaps','readonly',s=>req(s.get(id)));
 /* ---------- espelho e cópia diária ---------- */
 function scheduleMirror(){clearTimeout(mirrorTimer);mirrorTimer=setTimeout(mirror,1500)}
 async function mirror(){if(!db)return;const data=quotaMode?JSON.stringify(state):lsGet(KEY);if(!data)return;try{await putCurrent(data,myRev);lastMirror={rev:myRev,at:new Date().toISOString()};
  const n=realCount(data);if(n<=0)return;const day=k=>new Date(Date.parse(k)-3*3600e3).toISOString().slice(0,10);const snaps=await listSnapshots();const last=snaps.find(x=>x.reason==='Cópia automática do dia');
  if(last&&day(last.at)===day(new Date().toISOString()))await tx('snaps','readwrite',s=>req(s.put({id:last.id,at:new Date().toISOString(),reason:last.reason,processes:n,size:data.length,data})));else await snapshot('Cópia automática do dia',data)}catch{}}
 /* ---------- adotar dados mais novos de outra aba ---------- */
 async function adopt(note){let raw=lsGet(KEY),rev=Number(lsGet(REV_KEY))||0;if(quotaMode&&db){try{const c=await getCurrent();if(c&&c.rev>=rev){raw=c.data;rev=c.rev}}catch{}}
  try{const s=JSON.parse(raw);if(!validState(s))return false;state=s;copelNormalize();myRev=rev;if(typeof mLast!=='undefined')mLast=null;render();if(note)toast(note);return true}catch{return false}}
 window.addEventListener('storage',e=>{if(e.storageArea===ls&&e.key===REV_KEY&&Number(e.newValue)>myRev)adopt('Dados atualizados com uma alteração feita em outra aba.')});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(Number(lsGet(REV_KEY))||0)>myRev)adopt('Dados atualizados com uma alteração feita em outra aba.')});
 /* ---------- toda gravação da base passa por aqui ---------- */
 Storage.prototype.setItem=function(k,v){
  if(this!==ls||k!==KEY)return origSet.call(this,k,v);
  if(!ready){held=v;return}
  const stored=Number(lsGet(REV_KEY))||0;
  if(stored>myRev){adopt('Esta aba estava desatualizada e recebeu os dados mais recentes. Repita a última alteração, se for o caso.');throw new DOMException('Base alterada em outra aba.','InvalidStateError')}
  const prev=lsGet(KEY),before=realCount(prev),after=realCount(v);
  if(db&&before>=5&&after<before*0.8)snapshot(`Antes de uma alteração que reduziu os processos (${before} → ${after})`,prev).catch(()=>{});
  try{rawSet(KEY,v);quotaMode=false}
  catch(e){if(!db)throw e;quotaMode=true;try{ls.removeItem(KEY)}catch{}if(!warned){warned=true;setTimeout(()=>toast('O armazenamento rápido do navegador encheu. Os dados continuam salvos no banco interno. Veja Backup e histórico.'),50)}}
  myRev=stored+1;try{rawSet(REV_KEY,String(myRev))}catch{}
  if(quotaMode&&db)putCurrent(v,myRev).catch(()=>{});
  scheduleMirror();
 };
 /* ---------- verificação ao abrir ---------- */
 (async function init(){
  try{if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})}catch{}
  const timer=setTimeout(()=>{if(!ready){ready=true;flush()}},4000);
  try{db=await openDb();const cur=await getCurrent();const lsCount=realCount(lsGet(KEY));
   if(cur&&(cur.rev>myRev||(lsCount<=0&&realCount(cur.data)>0))){try{const s=JSON.parse(cur.data);if(validState(s)){state=s;copelNormalize();myRev=Math.max(myRev,cur.rev);held=null;quotaMode=lsCount<=0&&cur.rev>0&&!lsGet(KEY);try{rawSet(KEY,cur.data);quotaMode=false}catch{quotaMode=true}try{rawSet(REV_KEY,String(myRev))}catch{}ready=true;render();toast('Dados recuperados do banco interno do navegador.')}}catch{}}
   else if(!cur&&lsCount>0){await putCurrent(lsGet(KEY),myRev);await snapshot('Primeira cópia de segurança',lsGet(KEY))}
  }catch{}
  clearTimeout(timer);if(!ready){ready=true;flush()}
 })();
 function flush(){if(held!==null){const v=held;held=null;try{localStorage.setItem(KEY,v)}catch{}}}
 window.CopelPersist={snapshot:r=>snapshot(r||'Cópia manual'),listSnapshots,getSnapshot,
  status:async()=>{let est=null,persisted=null;try{est=await navigator.storage?.estimate?.()}catch{}try{persisted=await navigator.storage?.persisted?.()}catch{}return {db:!!db,quotaMode,rev:myRev,lastMirror,usage:est?.usage??null,quota:est?.quota??null,persisted,lastDownload:lsGet(DL_KEY)}},
  markDownload:()=>{try{rawSet(DL_KEY,new Date().toISOString())}catch{}},
  restore:async(data,reason)=>{const s=JSON.parse(data);if(!validState(s))throw Error('Arquivo de backup inválido.');await snapshot('Antes de restaurar: '+(reason||'backup'));state=s;copelNormalize();if(!save())throw Error('Não foi possível gravar.');if(typeof mLast!=='undefined')mLast=null;render();return true}};
})();
