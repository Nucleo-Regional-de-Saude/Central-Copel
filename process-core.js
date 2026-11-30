/* Núcleo do monitoramento: fases, finalização, parada, avisos e produtividade (sem DOM). */
(function(root){
 'use strict';
 const R=(typeof module!=='undefined'&&module.exports)?require('./doc-rules.js'):root.CopelDocRules;
 const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
 const digits=s=>String(s||'').replace(/\D/g,'');
 /* ---------- dias úteis (horário de Brasília, sem horário de verão) ---------- */
 const dayKey=iso=>{const t=Date.parse(iso);if(!Number.isFinite(t))return null;return new Date(t-3*3600e3).toISOString().slice(0,10)};
 function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),da=((h+l-7*m+114)%31)+1;return Date.UTC(y,mo-1,da)}
 const holCache=new Map();
 function holidays(y,extra=[]){const key=y+'|'+extra.join(',');if(holCache.has(key))return holCache.get(key);const s=new Set(['01-01','04-21','05-01','07-02','09-07','10-12','11-02','11-15','11-20','12-25'].map(x=>y+'-'+x));const e=easter(y),add=d=>s.add(new Date(e+d*864e5).toISOString().slice(0,10));add(-48);add(-47);add(-2);add(60);for(const x of extra)if(String(x).startsWith(y))s.add(x);holCache.set(key,s);return s}
 function isWork(k,extra){const d=new Date(k+'T12:00:00Z'),w=d.getUTCDay();return w!==0&&w!==6&&!holidays(d.getUTCFullYear(),extra).has(k)}
 /* dias úteis completos entre a e b (conta os dias após a, até b inclusive) */
 function bd(a,b,extra=[]){const ka=dayKey(a),kb=dayKey(b);if(!ka||!kb||kb<=ka)return 0;let n=0,t=Date.parse(ka+'T12:00:00Z');const end=Date.parse(kb+'T12:00:00Z');while(t<end&&n<5000){t+=864e5;if(isWork(new Date(t).toISOString().slice(0,10),extra))n++}return n}
 const pct=(arr,p)=>{const a=arr.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const i=(a.length-1)*p/100,lo=Math.floor(i),hi=Math.ceil(i);return Math.round(a[lo]+(a[hi]-a[lo])*(i-lo))};
 /* ---------- fases (mesma ordem das listas do Trello da COPEL) ---------- */
 const PHASES=[
  {id:'demanda',name:'Demanda',trello:/^DEMANDA/,doc:/^memorando|^oficio|^solicitacao/},
  {id:'autorizacao',name:'Autorização',trello:/^AUTORIZAD/,doc:/^autorizacao$|^autorizacao de compra|^autorizacao da despesa/},
  {id:'instrucao',name:'Instrução',trello:/DELEGACAO RM/,doc:/relatorio (item catalogo|estoque|registro de preco|precos praticados|valor referencial)|formalizacao da demanda|\(dfd\)|^dfd|termo de referencia|mapa comparativo|relatorio rm|estudo tecnico|\(etp\)/},
  {id:'financeiro',name:'Financeiro DED/DOD',trello:/DED\/DOD|ANALISE DE EMISS/,doc:/\(ded\)|\(dod\)|demonstrativo de execucao|declaracao do ordenador/},
  {id:'disputa',name:'Disputa PCE',trello:/FASE DE DISPUTA/,doc:/pce|relatorio srd|resultado|disputa|diario oficial|requisicao de material|emissao de requisicao/},
  {id:'afm',name:'AFM e empenho',trello:/ASSINATURA AFM|INSTRUMENTOS CONTRAT/,doc:/\(afm\)|autorizacao de fornecimento|relatorio lid|instrumento contratual|pedido de empenho|^empenho|nota de empenho|extrato de fornecedor/},
  {id:'entrega',name:'Entrega',trello:/ENTREGA/,doc:/nota fiscal|atestado de recebimento|termo de recebimento/},
  {id:'liquidacao',name:'Liquidação',trello:/FINANCEIRO LIQ/,doc:/\(rdh\)|\(rdr\)|\(adh\)|documento habil|receita orcamentaria|liquidacao/},
  {id:'nob',name:'NOB',trello:null,doc:/ordem bancaria|\(nob\)/},
  {id:'final',name:'Finalizado',trello:/FINALIZA/,doc:null}
 ];
 const lower=s=>norm(s).toLowerCase();
 function phaseOfDoc(title){const t=lower(title);if(PHASES[8].doc.test(t))return 8;if(/autorizacao do documento habil/.test(t))return 7;if(PHASES[5].doc.test(t))return 5;for(let i=0;i<8;i++)if(PHASES[i].doc&&PHASES[i].doc.test(t))return i;return -1}
 function phaseOfTrello(list){const n=norm(list);if(/CANCELAD/.test(n))return {cancelled:true};for(let i=0;i<PHASES.length;i++)if(PHASES[i].trello&&PHASES[i].trello.test(n))return {index:i};return null}
 /* ---------- andamentos ---------- */
 const NOISE=/bloco|^assinado documento|cancelamento de assinatura|cancelada disponibiliza|ciencia|acesso externo|credencial|visualiza|anotacao|marcador|retorno programado/;
 const isNoise=desc=>NOISE.test(lower(desc));
 const short=u=>String(u||'').replace(/^SESAB\//,'').replace(/^NRS-EXT\.S\//,'');
 function transfers(movs){
  const ev=[];for(const m of movs){const d=lower(m.description);
   if(/^processo (publico |restrito |sigiloso )?gerado/.test(d))ev.push({date:m.date,type:'open',unit:short(m.unit)});
   else if(/^processo remetido pela unidade/.test(d))ev.push({date:m.date,type:'in',unit:short(m.unit),from:short((m.description.match(/unidade\s+(\S+)/i)||[])[1])});
   else if(/^processo recebido na unidade/.test(d))ev.push({date:m.date,type:'recv',unit:short(m.unit)});
   else if(/^conclusao do processo na unidade/.test(d))ev.push({date:m.date,type:'close',unit:short(m.unit)});
   else if(/^reabertura do processo/.test(d))ev.push({date:m.date,type:'open',unit:short(m.unit)});}
  const open=new Map();for(const e of ev){if(e.type==='close')open.delete(e.unit);else open.set(e.unit,e.date)}
  return {events:ev,open:[...open.entries()].sort((a,b)=>a[1]<b[1]?1:-1).map(([unit,since])=>({unit,since}))};
 }
 /* ---------- configuração ---------- */
 const DEFAULTS={attentionDays:5,criticalDays:10,signatureDays:3,otherUnitDays:10,staleDays:2,returnDays:10,deliveryDays:10,copelUnit:'COPEL',extraHolidays:[],finalization:R.DEFAULT_PATTERNS.finalization,cancellation:R.DEFAULT_PATTERNS.cancellation,reversal:R.DEFAULT_PATTERNS.reversal};
 const config=c=>({...DEFAULTS,...(c||{})});
 /* ---------- modelo de um processo ---------- */
 /* p: processo da Central; deep: leitura completa do SEI (state.sei[numero]); now: ISO */
 function model(p,deep,cfgIn,now=new Date().toISOString()){
  const cfg=config(cfgIn),X=cfg.extraHolidays,days=(a,b)=>bd(a,b,X);
  const m={id:p.id,name:p.name,sei:p.sei||'',owner:p.owner||(p.members||[])[0]||'',trelloList:p.stage||'',category:p.category||'ativo',hasRead:!!deep,read:deep?{at:deep.capturedAt,status:deep.status,complete:!!deep.movementsComplete&&!!deep.documentsComplete}:null};
  const tp=phaseOfTrello(p.stage);m.trelloPhase=tp?.index??null;m.trelloCancelled=!!tp?.cancelled;
  if(!deep){m.phase=null;m.status=m.category==='finalizado'?'finalizado_trello':m.category==='cancelado'?'cancelado_trello':'sem_leitura';return m}
  const docs=(deep.documents||[]).map((d,i)=>({...d,order:i,phase:phaseOfDoc(d.title)})).sort((a,b)=>(a.date||'9')<(b.date||'9')?-1:(a.date||'9')>(b.date||'9')?1:a.order-b.order);
  const movs=(deep.movements||[]).slice().sort((a,b)=>a.date<b.date?-1:1);
  m.docs=docs;
  const ph={};for(const d of docs)if(d.phase>=0&&d.date&&!ph[d.phase])ph[d.phase]=d.date;
  const nob=docs.find(d=>d.phase===8);
  const finDoc=docs.slice().reverse().find(d=>d.analysis?.finalization);
  const cancDoc=docs.slice().reverse().find(d=>d.analysis?.cancellation&&!d.analysis?.finalization);
  /* Despacho que desfaz a compra depois de emitida (fornecedor não entregou, estorno do empenho...). */
  const revDoc=docs.slice().reverse().find(d=>d.analysis?.reversal&&!d.analysis?.finalization);
  if(finDoc&&finDoc.date)ph[9]=finDoc.date;
  m.phaseDates=PHASES.map((x,i)=>ph[i]||null);
  const reached=Object.keys(ph).map(Number);m.phase=reached.length?Math.max(...reached):0;
  const ov=p.finalOverride;
  if(ov?.status==='ativo'){m.status='ativo'}
  else if(ov?.status==='finalizado'){m.status='finalizado';m.finishedAt=ov.date||nob?.date||finDoc?.date||now;m.finishedBy='manual'}
  else if(ov?.status==='cancelado'){m.status='cancelado';m.cancelledAt=ov.date||now;m.cancelDoc=revDoc?.number||cancDoc?.number||'';m.cancelKind='manual'}
  else if(revDoc&&(!nob||!revDoc.date||!nob.date||revDoc.date>=nob.date)){
   m.status='cancelado';m.cancelKind='reversal';m.cancelledAt=revDoc.date;m.cancelDoc=revDoc.number;
   m.reversal={doc:revDoc.number,title:revDoc.title,at:revDoc.date,match:revDoc.analysis.reversal.match,note:revDoc.analysis.reversal.note||''};
   m.cancelClosed=!!(finDoc&&finDoc.date&&revDoc.date&&finDoc.date>revDoc.date);
   m.voidFrom=6}
  else if(nob){m.status='finalizado';m.finishedAt=nob.date;m.finishedBy='nob';m.finishDoc=nob.number}
  else if(finDoc){m.status='finalizado';m.finishedAt=finDoc.date;m.finishedBy='despacho';m.finishDoc=finDoc.number}
  else if(cancDoc){m.status='cancelado';m.cancelKind='deserto';m.cancelledAt=cancDoc.date;m.cancelDoc=cancDoc.number||''}
  else m.status='ativo';
  const first=movs.find(x=>/gerado/i.test(x.description))?.date||docs[0]?.date||movs[0]?.date||null;
  m.openedAt=first;const demand=docs.find(d=>d.phase===0)?.date||first;
  if(m.status==='finalizado'){m.leadTime=days(demand,m.finishedAt);m.age=days(first,m.finishedAt)}else m.age=first?days(first,now):null;
  /* parada: último fato real (documento ou tramitação), sem blocos e assinaturas */
  const realMov=movs.filter(x=>!isNoise(x.description));const lastMov=realMov.at(-1);const lastDoc=docs.filter(d=>d.date).at(-1);
  const lastAt=[lastMov?.date,lastDoc?.date].filter(Boolean).sort().at(-1)||null;
  m.lastFactAt=lastAt;m.lastFact=lastMov&&lastMov.date===lastAt?lastMov.description:lastDoc?`${lastDoc.title} ${lastDoc.number}`:'';
  m.idle=lastAt?days(lastAt,now):null;
  const tr=transfers(movs);m.openUnits=tr.open;
  const copel=norm(cfg.copelUnit);
  m.atCopel=tr.open.some(o=>norm(o.unit).includes(copel));
  m.currentUnit=tr.open.length?tr.open.map(o=>o.unit).join(', '):'';
  const ins=tr.events.filter(e=>e.type==='in');const li=ins.at(-1);
  m.returned=li&&norm(li.unit).includes(copel)&&li.from&&!norm(li.from).includes(copel)?{from:li.from,at:li.date,days:days(li.date,now)}:null;
  /* situação legível */
  const has=rx=>docs.some(d=>rx.test(lower(d.title)));
  if(m.status==='finalizado')m.situation='Finalizado ('+(m.finishedBy==='nob'?'NOB':m.finishedBy==='despacho'?'despacho':'confirmado')+')';
  else if(m.status==='cancelado')m.situation=m.cancelKind==='reversal'?(m.cancelClosed?'Cancelado após a compra':'Cancelado após a compra · estorno pendente'):'Cancelado / deserto';
  else if(m.phase===5&&has(/empenho$|^empenho|nota de empenho/)&&!has(/nota fiscal/))m.situation='Aguardando entrega';
  else if(m.phase===4&&!has(/resultado/))m.situation='PCE sem resultado';
  else if(m.phase===7)m.situation='Aguardando NOB';
  else m.situation=PHASES[m.phase].name;
  /* assinaturas */
  m.unsigned=docs.filter(d=>d.origin==='gerado'&&!d.signedAt&&d.date&&m.status==='ativo').map(d=>({number:d.number,title:d.title,date:d.date,days:days(d.date,now)})).filter(x=>x.days>=cfg.signatureDays);
  m.lateSignatures=docs.filter(d=>d.origin==='gerado'&&d.signedAt&&d.date&&days(d.date,d.signedAt)>cfg.signatureDays).map(d=>({number:d.number,title:d.title,days:days(d.date,d.signedAt)}));
  /* revisor */
  m.docIssues=docs.flatMap(d=>(d.analysis?.issues||[]).map(i=>({...i,number:d.number,title:d.title,date:d.date})));
  m.otherRefs=docs.flatMap(d=>(d.analysis?.refs||[]).map(r=>({ref:r,number:d.number,title:d.title})));
  /* valor e itens */
  const fin=docs.filter(d=>d.analysis?.value&&(d.phase===3||/despacho/i.test(d.title)));m.value=fin.find(d=>d.phase===3)?.analysis.value??fin[0]?.analysis.value??null;
  m.items=docs.filter(d=>d.analysis?.items?.length).flatMap(d=>d.analysis.items.map(it=>({...it,doc:d.number})));
  /* Trello */
  m.afterFinish=null;
  if(m.status==='finalizado'&&m.finishedBy==='nob'){const later=docs.filter(d=>d.date&&m.finishedAt&&d.date>m.finishedAt&&!(d.phase>=0)&&!d.analysis?.finalization&&!NOISE.test(lower(d.title)));if(later.length){const l=later[later.length-1];m.afterFinish={n:later.length,title:l.title,number:l.number,at:l.date}}}
  m.suggestedList=m.status==='finalizado'?'FINALIZAÇÃO DO PROCESSO':m.status==='cancelado'?(m.cancelKind==='reversal'?'CASOS EM ANÁLISE/ESPERA':'PCE CANCELADO'):m.situation==='Aguardando entrega'?'ENTREGA DA MERCADORIA':m.phase>=7?'FINANCEIRO LIQ, RDH, ADH, NOB':PHASES[m.phase].name;
  m.divergence=null;
  if(m.trelloCancelled&&m.status!=='cancelado'&&m.status!=='finalizado')m.divergence={kind:'cancel_no_proof',text:'No Trello está como cancelado, mas não há no SEI documento de cancelamento, deserção ou fracasso.'};
  else if(m.trelloPhase===9&&m.status==='ativo')m.divergence={kind:'final_no_proof',text:'No Trello está como finalizado, mas o SEI ainda não tem NOB nem despacho de arquivamento.'};
  else if(m.status==='cancelado'&&!m.trelloCancelled&&!(m.cancelKind==='reversal'&&!m.cancelClosed&&m.trelloPhase!==9))m.divergence={kind:'trello_late',text:`Cancelado no SEI${m.cancelKind==='reversal'&&!m.cancelClosed?' (estorno pendente)':''}, mas o Trello ainda mostra "${p.stage}".`};
  else if(m.status==='finalizado'&&m.trelloPhase!==9&&!m.trelloCancelled)m.divergence={kind:'trello_late',text:`Finalizado no SEI (${m.finishedBy==='nob'?'NOB':'despacho'}), mas o Trello ainda mostra "${p.stage}".`};
  else if(m.trelloPhase!=null&&m.trelloPhase<9&&m.status==='ativo'&&(m.situation==='Aguardando entrega'?6:m.phase)>m.trelloPhase+(m.trelloPhase===7?1:0))m.divergence={kind:'trello_late',text:`O SEI já está em "${m.situation}", mas o Trello mostra "${p.stage}".`};
  /* durações por fase */
  m.phaseDays={};const marks=m.phaseDates.map((d,i)=>d?[i,d]:null).filter(Boolean);
  marks.forEach(([i,d],k)=>{if(i===9)return;const next=marks[k+1]?.[1]||(m.status==='ativo'?now:null);if(next)m.phaseDays[i]=days(d,next)});
  return m;
 }
 /* ---------- avisos ---------- */
 function alerts(models,cfgIn,now=new Date().toISOString(),acks={}){
  const cfg=config(cfgIn),out=[];const add=(m,lane,level,kind,title,evidence,todo,key)=>{const id=(m?.sei||m?.id||'geral')+'|'+kind+'|'+(key||'');const a=acks[id];if(a&&(a.until?a.until>now:a.factAt===(m?.lastFactAt||'')))return;out.push({id,lane,level,kind,title,evidence,todo,process:m?{id:m.id,name:m.name,sei:m.sei}:null,factAt:m?.lastFactAt||''})};
  for(const m of models){
   if(m.category==='modelo'||m.category==='arquivado')continue;
   if(!m.sei){if(m.category==='ativo')add(m,'dados','n','no_sei','Processo sem número SEI','O cartão não tem número SEI no título ou no cadastro.','Informar o número SEI para entrar na varredura.');continue}
   if(!m.hasRead){if(m.category==='ativo')add(m,'dados','n','no_read','Ainda não lido no SEI','Nenhuma leitura completa registrada.','Clique em "Varrer agora" com o SEI aberto.');continue}
   if(m.read.status==='failed'){add(m,'dados','n','read_failed','A leitura do SEI falhou','Última tentativa: '+fmt(m.read.at),'Entrar no SEI e varrer de novo.',m.read.at);}
   else if(m.status==='ativo'&&bd(m.read.at,now,cfg.extraHolidays)>cfg.staleDays)add(m,'dados','n','stale','Leitura desatualizada',`Última leitura completa em ${fmt(m.read.at)}.`,'Varrer de novo para ter a situação de hoje.',dayKey(m.read.at));
   if(m.divergence){const lane=m.divergence.kind==='cancel_no_proof'?'dados':'acao';add(m,lane,m.divergence.kind==='cancel_no_proof'?'r':'y','div_'+m.divergence.kind,m.divergence.kind==='cancel_no_proof'?'Cancelado sem prova no SEI':m.divergence.kind==='final_no_proof'?'Finalizado no Trello sem NOB':'Trello desatualizado',m.divergence.text,m.divergence.kind==='cancel_no_proof'?'Registrar no SEI o despacho de cancelamento/deserção e concluir o processo.':`Mover o cartão para "${m.suggestedList}".`,m.status+m.phase)}
   const byDoc={};for(const i of m.docIssues)(byDoc[i.number]=byDoc[i.number]||[]).push(i);
   for(const [n,list] of Object.entries(byDoc))add(m,'acao','r','doc_issue',`Erro no documento ${list[0].title} ${n}`,list.map(i=>i.text).join(' '),'Corrigir o documento ou registrar uma retificação.',n);
   if(m.afterFinish&&m.status==='finalizado')add(m,'acao','y','post_finish','Movimentação depois da NOB',`${m.afterFinish.n} documento(s) depois da NOB; o último é "${m.afterFinish.title}" em ${fmt(m.afterFinish.at)}.`,'Abrir o processo e conferir se terminou mesmo. Se foi cancelado ou desfeito, usar "Marcar cancelado".',m.afterFinish.number);
   if(m.status==='finalizado'){if(m.finishedAt&&bd(m.finishedAt,now,cfg.extraHolidays)<=10)add(m,'novo','g','finished','Finalizado com sucesso',`${m.finishedBy==='nob'?'Nota de Ordem Bancária':'Despacho de arquivamento'} ${m.finishDoc||''} em ${fmt(m.finishedAt)}. ${m.leadTime!=null?'Duração: '+m.leadTime+' dias úteis.':''}`,'Entrou no quadro de produtividade.',m.finishDoc);continue}
   if(m.status==='cancelado'&&m.cancelKind==='reversal'&&!m.cancelClosed){add(m,'acao','r','reversal_pending','Compra desfeita: estorno pendente',`Despacho ${m.reversal.doc} em ${fmt(m.reversal.at)}${m.reversal.note?': "'+m.reversal.note+'"':''}. O processo segue aberto${m.currentUnit?' em '+m.currentUnit:''}${m.idle!=null?', '+m.idle+' dias úteis sem fato novo':''}.`,'Conferir se o estorno do empenho e dos instrumentos foi feito e, depois, arquivar o processo e ajustar o Trello.',m.reversal.doc);continue}
   if(m.status==='cancelado'){add(m,'novo','n','cancelled','Cancelado / deserto',`Documento ${m.cancelDoc} em ${fmt(m.cancelledAt)}.`,'Avaliar se é preciso abrir novo processo.',m.cancelDoc);continue}
   for(const u of m.unsigned)add(m,'acao','y','unsigned','Documento sem assinatura',`${u.title} ${u.number}, criado em ${fmt(u.date)}: ${u.days} dias úteis sem assinatura.`,'Assinar ou cobrar a assinatura.',u.number);
   if(m.returned&&m.returned.days<=cfg.returnDays&&m.atCopel)add(m,'acao','r','returned','Voltou para a COPEL',`Remetido por ${m.returned.from} em ${fmt(m.returned.at)} (${m.returned.days} d.u.).`,'Dar andamento: o processo depende da COPEL.',m.returned.at);
   if(m.idle!=null){
    if(m.situation==='Aguardando entrega'){if(m.idle>=cfg.deliveryDays)add(m,'acomp','y','delivery','Aguardando entrega há '+m.idle+' dias úteis',`Empenho emitido; nenhuma nota fiscal ou atesto registrado. Último fato: ${m.lastFact} (${fmt(m.lastFactAt)}).`,'Cobrar o fornecedor e o almoxarifado.',m.lastFactAt)}
    else if(m.atCopel&&m.idle>=cfg.attentionDays)add(m,'acao',m.idle>=cfg.criticalDays?'r':'y','idle_copel',(m.idle>=cfg.criticalDays?'Parado (crítico)':'Parado (atenção)')+' na COPEL',`${m.idle} dias úteis sem fato novo. Último: ${m.lastFact} (${fmt(m.lastFactAt)}).`,`Próximo passo esperado: ${nextStep(m)}.`,m.lastFactAt);
    else if(!m.atCopel&&m.idle>=cfg.otherUnitDays)add(m,'acomp','y','idle_other','Parado fora da COPEL'+(m.currentUnit?' ('+m.currentUnit+')':''),`${m.idle} dias úteis sem fato novo. Último: ${m.lastFact} (${fmt(m.lastFactAt)}).`,'Cobrar o setor responsável.',m.lastFactAt);
   }
  }
  const order={acao:0,novo:1,acomp:2,dados:3},lv={r:0,y:1,b:2,g:3,n:4};
  return out.sort((a,b)=>order[a.lane]-order[b.lane]||lv[a.level]-lv[b.level]);
 }
 function nextStep(m){const n=['Autorização','DFD e Termo de Referência','DED e DOD do financeiro','publicação do PCE','AFM e empenho','nota fiscal e atesto','liquidação','NOB','despacho de arquivamento','—'];if(m.situation==='PCE sem resultado')return 'resultado da disputa (ou registro de deserção)';if(m.situation==='Aguardando entrega')return 'nota fiscal e atesto de recebimento';return n[m.phase]||'—'}
 function fmt(iso){const k=dayKey(iso);return k?k.slice(8,10)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—'}
 /* ---------- produtividade ---------- */
 function productivity(models,{from,to,owner}={},cfgIn){
  const inR=d=>d&&(!from||d>=from)&&(!to||d<=to+'T23:59:59');
  const ms=models.filter(m=>m.hasRead&&(!owner||m.owner===owner));
  const fin=ms.filter(m=>m.status==='finalizado'&&inR(m.finishedAt));
  const entries=ms.filter(m=>inR(m.openedAt));
  const leads=fin.map(m=>m.leadTime).filter(Number.isFinite);
  const byMonth={};for(const m of ms){if(m.status==='finalizado'&&m.finishedAt){const k=dayKey(m.finishedAt).slice(0,7);(byMonth[k]=byMonth[k]||{fin:0,ent:0}).fin++}if(m.openedAt){const k=dayKey(m.openedAt).slice(0,7);(byMonth[k]=byMonth[k]||{fin:0,ent:0}).ent++}}
  const byOwner={};for(const m of fin){const k=m.owner||'Sem responsável';(byOwner[k]=byOwner[k]||[]).push(m.leadTime)}
  const done=ms.filter(m=>m.status==='finalizado');
  const byPhase=PHASES.slice(0,9).map((p,i)=>{const v=done.map(m=>m.phaseDays[i]).filter(Number.isFinite);return {name:p.name,median:pct(v,50),p90:pct(v,90),n:v.length}}).filter(x=>x.n);
  const wip=ms.filter(m=>m.status==='ativo');
  return {finished:fin.sort((a,b)=>a.finishedAt<b.finishedAt?1:-1),entries:entries.length,leadMedian:pct(leads,50),leadP90:pct(leads,90),throughput:entries.length?fin.length/entries.length:null,
   byMonth:Object.entries(byMonth).sort().map(([k,v])=>({month:k,...v})),byOwner:Object.entries(byOwner).map(([k,v])=>({owner:k,n:v.length,median:pct(v,50)})).sort((a,b)=>b.n-a.n),byPhase,
   wip:wip.length,wipCritical:wip.filter(m=>m.idle>=config(cfgIn).criticalDays).length,value:fin.reduce((a,m)=>a+(m.value||0),0),cancelled:ms.filter(m=>m.status==='cancelado'&&inR(m.cancelledAt)).length};
 }
 const api={bd,dayKey,holidays,pct,PHASES,phaseOfDoc,phaseOfTrello,isNoise,transfers,model,alerts,productivity,config,DEFAULTS,fmt,nextStep};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CopelProcess=api;
})(typeof globalThis!=='undefined'?globalThis:this);
