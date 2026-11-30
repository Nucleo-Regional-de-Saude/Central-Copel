/* Regras do Planejamento de compras (sem DOM). Espelha a planilha "DEMANDAS – PROCESSOS PARA COMPRAS". */
(function(root){
 'use strict';
 const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().trim();
 const NOT_CONSIDER=/N[ÃA]O\s+CONSIDERAR/i;
 const num=v=>{if(v===null||v===undefined||v==='')return null;if(typeof v==='number')return Number.isFinite(v)?v:null;const n=Number(String(v).replace(/\./g,'').replace(',','.'));return Number.isFinite(n)?n:null};
 const text=v=>v===null||v===undefined?'':String(v).trim();
 const family=desc=>{const f=norm(desc).split(/[,(;]/)[0].trim().split(/\s+/).slice(0,3).join(' ');return f||'OUTROS'};
 const seiList=s=>text(s).split(/[\n;]+/).map(x=>x.trim()).filter(Boolean);
 function itemStatus(it){
  if(NOT_CONSIDER.test(it.obs||''))return 'desconsiderado';
  const plan=num(it.plan)||0,compra=num(it.compra)||0;
  if(plan<=0)return compra>0?'fora':'sem_plano';
  if(compra<=0)return 'sem_compra';
  return compra>=plan?'integral':'parcial';
 }
 const STATUS_LABEL={integral:'✔ Integral',parcial:'◐ Parcial',sem_compra:'– Sem compra',desconsiderado:'Desconsiderado',fora:'Compra fora do plano',sem_plano:'Sem plano'};
 const pct=it=>{const p=num(it.plan)||0;return p>0?(num(it.compra)||0)/p:null};
 /* Converte linhas da planilha (matriz) em itens. Reconhece o cabeçalho pelo texto "Cód". */
 function parseSheetRows(rows){
  let h=rows.findIndex(r=>r&&r.some(c=>/^c[oó]d/i.test(text(c))));
  if(h<0)throw Error('Não encontrei a linha de cabeçalho (coluna "Cód. Item").');
  const head=rows[h].map(c=>norm(c)),col=(re,fallback)=>{const i=head.findIndex(x=>re.test(x));return i>=0?i:fallback};
  const c={cod:col(/^COD/,0),desc:col(/DESCRI/,1),um:col(/^U\.?M/,2),plan:col(/PLANEJ/,3),compra:col(/^COMPRA/,4),sei:col(/SEI|PROCESSO/,5),obs:col(/^OBS/,8)};
  const items=[];let afterTotal=false;
  for(let i=h+1;i<rows.length;i++){
   const r=rows[i]||[];const cod=text(r[c.cod]);if(!cod)continue;
   if(/^TOTAL/i.test(norm(cod))){afterTotal=true;continue}
   items.push({cod,desc:text(r[c.desc]),um:text(r[c.um]),plan:num(r[c.plan]),compra:num(r[c.compra]),sei:text(r[c.sei]),obs:text(r[c.obs]),...(afterTotal?{outsideTotal:true}:{})});
  }
  return items;
 }
 function summarize(items,opts={}){
  const act=items.filter(i=>itemStatus(i)!=='desconsiderado');
  const inPlan=act.filter(i=>(num(i.plan)||0)>0),bought=inPlan.filter(i=>(num(i.compra)||0)>0);
  const sumPlan=inPlan.reduce((a,i)=>a+num(i.plan),0),sumBought=inPlan.reduce((a,i)=>a+(num(i.compra)||0),0);
  const avg=inPlan.length?inPlan.reduce((a,i)=>a+Math.min(1,pct(i)||0),0)/inPlan.length:null;
  const seis=new Set();for(const i of act)for(const s of seiList(i.sei))seis.add(s);
  const counts={integral:0,parcial:0,sem_compra:0,desconsiderado:0,fora:0,sem_plano:0};for(const i of items)counts[itemStatus(i)]++;
  const units=new Set(inPlan.map(i=>norm(i.um)).filter(Boolean));
  const alerts=[];
  const out=items.filter(i=>i.outsideTotal&&itemStatus(i)!=='desconsiderado').length;if(out)alerts.push({id:'fora_total',level:'warn',text:`${out} ite${out>1?'ns estão':'m está'} abaixo da linha de total na planilha de origem`});
  if(units.size>1)alerts.push({id:'unidades',level:'info',text:'O % comprado soma unidades diferentes (kg, caixa, unidade…). Use "média por item" para uma leitura sem esse efeito.'});
  const noSei=act.filter(i=>(num(i.compra)||0)>0&&!seiList(i.sei).length).length;if(noSei)alerts.push({id:'sem_sei',level:'warn',text:`${noSei} ite${noSei>1?'ns têm':'m tem'} compra sem processo SEI informado`});
  const dis=counts.desconsiderado;if(dis)alerts.push({id:'desconsiderado',level:'info',text:`${dis} ite${dis>1?'ns marcados':'m marcado'} como "não considerar" ${dis>1?'ficam':'fica'} fora dos totais`});
  const over=act.filter(i=>(num(i.plan)||0)>0&&(num(i.compra)||0)>num(i.plan)).length;if(over)alerts.push({id:'acima',level:'warn',text:`${over} ite${over>1?'ns têm':'m tem'} compra acima do planejado`});
  const fora=counts.fora;if(fora)alerts.push({id:'fora_plano',level:'warn',text:`${fora} compra${fora>1?'s':''} sem quantidade planejada`});
  return {total:items.length,inPlan:inPlan.length,bought:bought.length,sumPlan,sumBought,pct:sumPlan>0?sumBought/sumPlan:null,pctAvg:avg,seis:seis.size,counts,alerts,noSei};
 }
 /* Mesclagem de importação: por código. Mantém estoque/consumo e histórico; devolve resumo das diferenças. */
 function mergeImport(current,incoming,stamp){
  const byCod=new Map(current.map(i=>[norm(i.cod),i])),out=[],changes={added:0,changed:0,same:0};
  for(const n of incoming){
   const o=byCod.get(norm(n.cod));
   if(!o){out.push({id:crypto.randomUUID?.()||'i'+Math.random().toString(36).slice(2),...n,u:stamp});changes.added++;continue}
   byCod.delete(norm(n.cod));
   const diff=['desc','um','plan','compra','sei','obs'].some(k=>(o[k]??'')!==(n[k]??'')),m={...o,...n,id:o.id};
   if(diff){m.u=stamp;changes.changed++}else changes.same++;
   out.push(m);
  }
  const kept=[...byCod.values()];
  return {items:[...out,...kept],changes:{...changes,kept:kept.length}};
 }
 const api={norm,num,family,seiList,itemStatus,STATUS_LABEL,pct,parseSheetRows,summarize,mergeImport,NOT_CONSIDER};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CopelPlanning=api;
})(typeof globalThis!=='undefined'?globalThis:this);
