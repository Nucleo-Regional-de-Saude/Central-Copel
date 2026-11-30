/* Motor de sincronização (sem DOM, sem Firebase). Cada documento é {u:ISO, by:e-mail, json:texto}.
   Regra: vence o documento com "u" mais recente (última gravação vence), por documento.
   json "null" significa exclusão. Quem fala com a nuvem é um adaptador injetado. */
(function(root){
 'use strict';
 const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36)+':'+s.length};
 const MAX_DOC=900*1024;
 function createEngine({adapter,io,store,now=()=>new Date().toISOString(),user,onStatus=()=>{}}){
  let meta=store.load()||{},dirty=new Set(),busy=false,timer=null,started=false,lastError=null,lastSync=null;
  const persist=()=>store.save(meta);
  const status=s=>onStatus({state:s,pending:dirty.size,lastSync,error:lastError});
  /* Compara o estado local com o que já foi visto; marca o que mudou. */
  function scan(){
   const cur=io.collect(),stamp=now();
   for(const [key,json] of cur){
    if(json.length>MAX_DOC){lastError='Documento grande demais: '+key;continue}
    const h=hash(json),m=meta[key];
    if(!m||m.h!==h){meta[key]={u:stamp,h,pending:true};dirty.add(key)}
   }
   for(const key of Object.keys(meta)){if(!cur.has(key)&&meta[key].h!==hash('null')){meta[key]={u:stamp,h:hash('null'),pending:true};dirty.add(key)}}
   persist();return dirty.size;
  }
  async function push(){
   if(busy||!dirty.size)return;busy=true;status('saving');
   try{
    const cur=io.collect();
    for(const key of [...dirty]){
     const json=cur.has(key)?cur.get(key):'null',m=meta[key];
     await adapter.set(key,{u:m.u,by:user.email,json});
     m.pending=false;dirty.delete(key);
    }
    lastError=null;lastSync=now();persist();status('synced');
   }catch(e){lastError=String(e&&e.message||e);status('error')}
   finally{busy=false}
  }
  function schedule(delay=800){if(!started)return;clearTimeout(timer);timer=setTimeout(()=>{scan();push()},delay)}
  /* Mudanças vindas da nuvem. */
  function handleRemote(changes){
   let applied=0;
   for(const {key,doc} of changes){
    if(!doc||typeof doc.u!=='string'||typeof doc.json!=='string')continue;
    const m=meta[key],h=hash(doc.json);
    if(m&&m.pending&&m.u>=doc.u)continue;           /* alteração local mais nova, vai subir */
    if(m&&m.u===doc.u&&m.h===h)continue;               /* eco da própria gravação */
    if(m&&!m.pending&&m.h===h){meta[key]={u:doc.u,h};continue}
    if(m&&m.u>doc.u&&!m.pending)continue;              /* já temos versão mais nova */
    let val;try{val=JSON.parse(doc.json)}catch{continue}
    io.apply(key,val);meta[key]={u:doc.u,h};dirty.delete(key);applied++;
   }
   if(applied){persist();io.onApplied?.(applied)}
   if(changes.length&&started&&!dirty.size&&!busy&&!lastError){lastSync=now();status('synced')}
   return applied;
  }
  async function start(){
   started=true;status('connecting');
   await adapter.subscribe(handleRemote,e=>{lastError=String(e&&e.message||e);status('error')});
   scan();await push();
   if(started&&!dirty.size&&!busy&&!lastError){lastSync=lastSync||now();status('synced')}
  }
  function stop(){started=false;clearTimeout(timer);adapter.unsubscribe?.()}
  return {scan,push,schedule,handleRemote,start,stop,get meta(){return meta},get pending(){return dirty.size},hash};
 }
 /* Corta um documento de timeline para caber no limite. */
 function fitJson(obj,trim){
  let json=JSON.stringify(obj);
  for(let n=0;json.length>MAX_DOC&&n<8;n++){obj=trim(obj,n);json=JSON.stringify(obj)}
  return json;
 }
 const api={hash,createEngine,fitJson,MAX_DOC};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CopelSync=api;
})(typeof globalThis!=='undefined'?globalThis:this);
