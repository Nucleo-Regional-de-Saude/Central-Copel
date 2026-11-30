'use strict';
/* Compartilhamento: login Google + Firestore, status, presença, página "Equipe e acesso". */
(function(){
const CFG=window.COPEL_FIREBASE||{},FB_VER='10.12.2',META_KEY='copel.sync.meta',ON_KEY='copel.sync.on';
const test=window.__COPEL_TEST_BACKEND||null,configured=!!test||!!(CFG.apiKey&&CFG.projectId&&CFG.authDomain&&CFG.appId);
const baseSave=save,baseRender2=render,baseBind2=bindPage;
let engine=null,backend=null,user=null,status={state:configured?'login':'local',pending:0,lastSync:null,error:null},presence={},hb=null,denied=false;
const lsGet=k=>{try{return localStorage.getItem(k)}catch{return null}},lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const norm=e=>String(e||'').trim().toLowerCase();
const allowed=()=>(CFG.allowedEmails||[]).map(norm).filter(Boolean);
const nameOf=email=>String(email||'').split('@')[0].replace(/[._-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
/* ---------- estado ↔ documentos ---------- */
const trimTl=(t,n)=>({...t,movements:(t.movements||[]).slice(-Math.max(150,Math.floor((t.movements||[]).length*0.6))),documents:n>3?(t.documents||[]).map(d=>({...d,analysis:d.analysis?{...d.analysis,excerpt:''}:null})):t.documents});
function collect(){
 const m=new Map();
 for(const p of state.processes)m.set('processes.'+p.id,JSON.stringify(p));
 for(const d of state.documents)m.set('documents.'+d.id,JSON.stringify(d));
 for(const [sei,t] of Object.entries(state.sei||{}))m.set('sei.'+sei,CopelSync.fitJson(t,trimTl));
 for(const i of state.planning?.items||[])m.set('items.'+i.id,JSON.stringify(i));
 m.set('settings.main',JSON.stringify(state.settings||{}));
 m.set('planmeta.main',JSON.stringify(state.planning?.meta||{}));
 m.set('planlog.main',JSON.stringify(state.planning?.log||[]));
 return m;
}
function upsert(arr,val,id){const i=arr.findIndex(x=>x.id===id);if(val===null){if(i>=0)arr.splice(i,1)}else if(i>=0)arr[i]=val;else arr.push(val)}
function apply(key,val){
 const dot=key.indexOf('.'),col=key.slice(0,dot),id=key.slice(dot+1);
 if(col==='processes')upsert(state.processes,val,id);
 else if(col==='documents')upsert(state.documents,val,id);
 else if(col==='sei'){state.sei=state.sei||{};if(val===null)delete state.sei[id];else state.sei[id]=val}
 else if(col==='items'){state.planning=state.planning||{items:[],meta:{},log:[]};upsert(state.planning.items,val,id)}
 else if(col==='settings'&&val&&typeof val==='object')state.settings=val;
 else if(col==='planmeta'&&val&&typeof val==='object')state.planning.meta={...state.planning.meta,...val};
 else if(col==='planlog'&&Array.isArray(val)){const seen=new Set(state.planning.log.map(l=>l.t+l.by+l.txt)),add=val.filter(l=>l&&!seen.has(l.t+l.by+l.txt));state.planning.log=[...state.planning.log,...add].sort((a,b)=>a.t<b.t?-1:1).slice(-300)}
}
function afterApplied(){
 if(typeof mLast!=='undefined')mLast=null;baseSave();
 const a=document.activeElement;if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&!a.id?.startsWith('pl-q'))return;
 if(document.getElementById('pl-dr')?.classList.contains('on'))return;
 render();
}
/* ---------- adaptador Firebase ---------- */
async function firebaseBackend(){
 const base='https://www.gstatic.com/firebasejs/'+FB_VER+'/';
 const [A,Au,F]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
 const app=A.initializeApp({apiKey:CFG.apiKey,authDomain:CFG.authDomain,projectId:CFG.projectId,appId:CFG.appId}),auth=Au.getAuth(app),db=F.getFirestore(app),col=F.collection(db,'workspaces','copel','docs');
 let unsub=null;
 return {
  onAuth:cb=>Au.onAuthStateChanged(auth,u=>cb(u?{email:u.email,verified:u.emailVerified,name:u.displayName||nameOf(u.email)}:null)),
  signIn:()=>Au.signInWithPopup(auth,new Au.GoogleAuthProvider()),
  signOut:()=>Au.signOut(auth),
  adapter:{
   set:(key,d)=>F.setDoc(F.doc(col,encodeURIComponent(key)),{u:d.u,by:d.by,json:d.json}),
   subscribe:(cb,err)=>{unsub=F.onSnapshot(col,s=>cb(s.docChanges().filter(c=>c.type!=='removed').map(c=>({key:decodeURIComponent(c.doc.id),doc:c.doc.data()}))),e=>{if(e.code==='permission-denied')denied=true;err(e)})},
   unsubscribe:()=>{unsub?.();unsub=null}
  }
 };
}
/* ---------- status e interface ---------- */
const LABEL={local:'● Salvo neste navegador',login:'○ Entre para sincronizar',connecting:'◌ Conectando…',saving:'◌ Salvando…',synced:'● Sincronizado',error:'▲ Sem conexão com o compartilhamento'};
function paintStatus(){
 const el=document.querySelector('.local-label');if(!el)return;
 const s=status,txt=LABEL[s.state]||LABEL.local+(s.pending?` · ${s.pending} pendente(s)`:'');
 el.textContent=txt+(s.state==='error'&&s.pending?` · ${s.pending} pendente(s)`:'');el.className='local-label sync-'+s.state;
 el.title=s.lastSync?'Última sincronização: '+new Date(s.lastSync).toLocaleString('pt-BR'):'';
 let box=document.getElementById('sync-people');
 if(!box&&user){el.insertAdjacentHTML('afterend','<span id="sync-people" class="sync-people"></span>');box=document.getElementById('sync-people')}
 if(box){const people=onlineList();box.innerHTML=people.map(p=>`<i class="${p.online?'on':'off'}" title="${esc(p.name)}${p.online?' · online':''}">${esc(p.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase())}</i>`).join('')}
}
function onlineList(){
 const now=Date.now(),list=Object.values(presence).map(p=>({...p,online:now-Date.parse(p.u)<3*60000}));
 if(user&&!list.some(p=>norm(p.email)===norm(user.email)))list.push({email:user.email,name:user.name,online:true,u:new Date().toISOString()});
 return list.sort((a,b)=>b.online-a.online||a.name.localeCompare(b.name));
}
function loginOverlay(msg){
 let el=document.getElementById('sync-login');
 if(!el){document.body.insertAdjacentHTML('beforeend','<div id="sync-login" role="dialog" aria-modal="true"></div>');el=document.getElementById('sync-login')}
 el.innerHTML=`<div class="sync-card"><img src="assets/copel.png" alt="COPEL — NRS Extremo Sul"><h1>COPEL · NRS Extremo Sul</h1><p>Entre com a conta Google autorizada para ver e editar os dados compartilhados.</p>${msg?`<div class="sync-msg">${esc(msg)}</div>`:''}<button class="button" id="sync-go">Entrar com Google</button><small>Somente os e-mails autorizados pelo administrador têm acesso. Seus dados deste navegador só são enviados depois que você confirmar.</small></div>`;
 el.classList.add('on');document.getElementById('sync-go').onclick=async()=>{try{await backend.signIn()}catch(e){loginOverlay(e.code==='auth/popup-closed-by-user'?'Login cancelado.':'Não foi possível entrar: '+(e.message||e.code||'erro'))}};
}
const hideLogin=()=>document.getElementById('sync-login')?.classList.remove('on');
function deniedOverlay(){
 let el=document.getElementById('sync-login');if(!el)return;
 el.innerHTML=`<div class="sync-card"><h1>Sem acesso</h1><p>A conta <b>${esc(user?.email||'')}</b> não está autorizada neste espaço. Peça ao administrador para incluir este e-mail ou entre com outra conta.</p><button class="button" id="sync-out">Sair e trocar de conta</button></div>`;el.classList.add('on');document.getElementById('sync-out').onclick=()=>backend.signOut();
}
/* ---------- ciclo de vida ---------- */
async function onUser(u){
 if(!u){user=null;window.COPEL_USER=null;engine?.stop();engine=null;clearInterval(hb);status={state:'login',pending:0};paintStatus();loginOverlay();return}
 if(!u.verified||(allowed().length&&!allowed().includes(norm(u.email)))){user=u;denied=true;status={state:'error',pending:0,error:'sem acesso'};loginOverlay();deniedOverlay();return}
 user=u;window.COPEL_USER={email:u.email,name:u.name};denied=false;hideLogin();
 if(lsGet(ON_KEY)!==norm(u.email)){
  const ok=confirm('Primeiro acesso neste navegador.\n\nSerá baixado um backup dos dados atuais deste navegador e, em seguida, eles serão sincronizados com o espaço compartilhado. Itens que já existem na nuvem prevalecem sobre os locais. Continuar?');
  if(!ok){await backend.signOut();return}
  download('copel-backup-antes-de-sincronizar-'+today()+'.json',JSON.stringify(state,null,2),'application/json');lsSet(ON_KEY,norm(u.email));
 }
 engine=CopelSync.createEngine({adapter:{set:(k,d)=>backend.adapter.set(k,d),unsubscribe:()=>backend.adapter.unsubscribe(),subscribe:(cb,err)=>backend.adapter.subscribe(ch=>{const pres=[],rest=[];for(const c of ch)(c.key.startsWith('presence.')?pres:rest).push(c);for(const c of pres){try{presence[c.key]={...JSON.parse(c.doc.json),u:c.doc.u}}catch{}}paintStatus();cb(rest)},err)},
  io:{collect,apply,onApplied:afterApplied},store:{load:()=>{try{return JSON.parse(lsGet(META_KEY)||'null')}catch{return null}},save:m=>lsSet(META_KEY,JSON.stringify(m))},user:{email:u.email},onStatus:s=>{status=s;paintStatus();if(location.hash==='#equipe')render()}});
 await engine.start();
 const beat=()=>backend.adapter.set('presence.'+u.email.replace(/[^\w.@-]/g,'_'),{u:new Date().toISOString(),by:u.email,json:JSON.stringify({name:u.name,email:u.email})}).catch(()=>{});
 beat();clearInterval(hb);hb=setInterval(beat,60000);
}
save=function(){const ok=baseSave();if(ok&&engine)engine.schedule();return ok};
save.scheduleSync=()=>{if(engine)engine.schedule()};
/* ---------- página Equipe e acesso ---------- */
function ago(iso){if(!iso)return '—';const m=(Date.now()-Date.parse(iso))/60000;return m<1?'agora':m<60?'há '+Math.round(m)+' min':new Date(iso).toLocaleString('pt-BR')}
function equipePage(){
 const log=(state.planning?.log||[]).slice(-40).reverse();
 const state_=configured?(user?(denied?'Sem acesso':'Conectado como '+esc(user.email)):'Aguardando login'):'Somente neste navegador';
 const people=onlineList();
 const intro=configured?'':`<div class="notice" style="margin:0 0 20px"><strong>Compartilhamento ainda não ligado.</strong> Os dados estão salvos somente neste navegador. Para você e a chefia verem e editarem as mesmas informações, siga o <b>GUIA-COMPARTILHAMENTO.md</b> (cerca de 10 minutos) e preencha o arquivo <code>firebase-config.js</code>.</div>`;
 return heading('COMPARTILHAMENTO','Equipe e acesso','Quem entra, o que mudou e se tudo está sincronizado.','<div class="actions"><button class="button secondary" id="eq-backup">Baixar backup</button>'+(user?'<button class="button secondary" id="eq-out">Sair</button>':'')+'</div>')+intro+
 `<div class="metrics"><div class="metric"><div class="metric-top">Situação</div><strong class="tp-text">${state_}</strong><small>${esc(LABEL[status.state]||'')}</small></div><div class="metric"><div class="metric-top">Pendentes de envio</div><strong>${status.pending||0}</strong><small>alterações aguardando a nuvem</small></div><div class="metric"><div class="metric-top">Última sincronização</div><strong class="tp-text">${esc(ago(status.lastSync))}</strong><small>${status.error?esc(status.error):'sem erros'}</small></div><div class="metric"><div class="metric-top">Pessoas autorizadas</div><strong>${allowed().length||'—'}</strong><small>definidas no firebase-config.js e nas regras</small></div></div>`+
 `<div class="pl-two-col"><section class="card"><div class="card-head"><div><h2>Usuários</h2><small>quem já entrou</small></div></div><div class="card-body">${people.length?people.map(p=>`<div class="eq-user"><i class="${p.online?'on':'off'}">${esc(p.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase())}</i><div><strong>${esc(p.name)}</strong><small>${esc(p.email||'')} · ${p.online?'online agora':'visto '+esc(ago(p.u))}</small></div><span class="pill ${p.online?'green':'gray'}">${p.online?'Online':'Offline'}</span></div>`).join(''):'<p class="inline-note">Nenhum usuário conectado.</p>'}<p class="inline-note" style="margin-top:12px">Todos os autorizados podem ver e editar. A regra de conflito é a gravação mais recente por item. Exclusões também são compartilhadas.</p></div></section>
 <section class="card"><div class="card-head"><div><h2>Atividade da equipe</h2><small>últimas alterações do planejamento</small></div></div><div class="card-body">${log.length?log.map(l=>`<div class="eq-log"><strong>${esc(l.by)}</strong> ${esc(l.txt)}<small>${esc(ago(l.t))}</small></div>`).join(''):'<p class="inline-note">Sem alterações registradas ainda.</p>'}</div></section></div>`;
}
render=function(){
 if(location.hash==='#equipe'){$('#main').innerHTML=equipePage();$('#crumb').textContent='Equipe e acesso';document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.dataset.page==='equipe'));$('#nav-count').textContent=state.processes.length;bindPage();paintStatus();return}
 baseRender2();paintStatus();
};
bindPage=function(){baseBind2();$('#eq-backup')?.addEventListener('click',()=>download('copel-backup-'+today()+'.json',JSON.stringify(state,null,2),'application/json'));$('#eq-out')?.addEventListener('click',()=>backend?.signOut())};
/* ---------- início ---------- */
(async function init(){
 paintStatus();if(!configured){if(location.hash==='#equipe')render();return}
 try{
  backend=test||await firebaseBackend();
  loginOverlay();backend.onAuth(onUser);
 }catch(e){status={state:'error',pending:0,error:'Não foi possível carregar o Firebase: '+(e.message||e)};paintStatus()}
})();
window.CopelSyncUI={get engine(){return engine},get status(){return status},collect,apply};
})();
