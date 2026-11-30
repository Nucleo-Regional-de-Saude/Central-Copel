'use strict';
/* Página "Planejamento de compras": reproduz a planilha de demandas (plano × compra × processo SEI). */
const plBaseRender=render,plBaseBind=bindPage,plBaseHome=home,PL=CopelPlanning;
const plNormalize=()=>{if(!state.planning||!Array.isArray(state.planning.items))state.planning={items:[],meta:{},log:[]};state.planning.meta=state.planning.meta||{};state.planning.log=Array.isArray(state.planning.log)?state.planning.log:[]};plNormalize();(window.COPEL_NORMALIZE=window.COPEL_NORMALIZE||[]).push(plNormalize);
let plF={q:'',chip:'todos',fam:''},plAvg=false,plEdit=null,plSel=null;
const PL_SEI=/^\d{3}\.\d{4}\.\d{4}\.\d{7}-\d{2}$/;
const PL_CHIPS=[['todos','Todos'],['integral','✔ Integral'],['parcial','◐ Parcial'],['sem_compra','– Sem compra'],['sei','Com processo SEI'],['semsei','Compra sem processo'],['obs','Com observação'],['conferir','Conferir']];
const PL_PILL={integral:'green',parcial:'orange',sem_compra:'gray',desconsiderado:'red',fora:'red',sem_plano:'gray'};
const plFmt=n=>n===null||n===undefined||n===''?'—':new Intl.NumberFormat('pt-BR').format(n);
const plPct=v=>v===null||v===undefined?'—':Math.round(v*100)+'%';
const plWho=()=>(window.COPEL_USER&&(window.COPEL_USER.name||window.COPEL_USER.email))||'Você';
const plNow=()=>new Date().toISOString();
const plWhen=iso=>{if(!iso||!Number.isFinite(Date.parse(iso)))return '';const d=new Date(iso),diff=(Date.now()-d)/60000;if(diff<1)return 'agora';if(diff<60)return 'há '+Math.round(diff)+' min';return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(d)};
const plItems=()=>state.planning.items;
const plById=id=>plItems().find(i=>i.id===id);
const plShort=i=>String(i.desc||i.cod).split(',')[0].slice(0,60);
function plLog(txt,it){const L=state.planning.log=state.planning.log||[];L.push({t:plNow(),by:plWho(),txt,id:it?.id||null});if(L.length>300)L.splice(0,L.length-300)}
function plStamp(it,txt){it.u=plNow();it.by=plWho();it.hist=[...(it.hist||[]),{t:it.u,by:it.by,txt}].slice(-25);plLog(txt+' — '+plShort(it),it)}
function plSeiInfo(sei){
 const list=PL.seiList(sei);if(!list.length)return null;const dig=x=>String(x||'').replace(/\D/g,'');
 for(const n of list){const m=mModels().find(x=>x.sei&&dig(x.sei)===dig(n));if(m){const level=m.status!=='ativo'?'ok':m.idle>=mCfg().criticalDays?'critical':m.idle>=mCfg().attentionDays?'attention':'ok';return {p:state.processes.find(p=>p.id===m.id),level,days:m.status==='ativo'?m.idle:null,stage:m.hasRead?m.situation:m.trelloList,m}}}
 return {p:null};
}
/* processo do SEI cujo memorando pede este código SIMPAS */
function plSuggest(code){const c=String(code||'').trim();if(!c)return null;for(const m of mModels()){const it=(m.items||[]).find(x=>x.code===c);if(it&&m.sei)return {sei:m.sei,qty:it.qty,unit:it.unit,name:m.name,status:m.status}}return null}
function plFamilies(){return [...new Set(plItems().map(i=>PL.family(i.desc)))].sort((a,b)=>a.localeCompare(b,'pt-BR'))}
function plMatch(i,chip){
 const st=PL.itemStatus(i);
 if(['integral','parcial','sem_compra'].includes(chip))return st===chip;
 if(chip==='sei')return PL.seiList(i.sei).length>0;
 if(chip==='semsei')return st!=='desconsiderado'&&(PL.num(i.compra)||0)>0&&!PL.seiList(i.sei).length;
 if(chip==='obs')return !!i.obs;
 if(chip==='conferir')return !!i.outsideTotal||st==='desconsiderado'||st==='fora'||((PL.num(i.plan)||0)>0&&(PL.num(i.compra)||0)>PL.num(i.plan));
 return true;
}
function plFiltered(){
 const q=PL.norm(plF.q);
 return plItems().filter(i=>{if(plF.fam&&PL.family(i.desc)!==plF.fam)return false;if(q&&!PL.norm(i.desc+' '+i.cod+' '+(i.sei||'')).includes(q))return false;return plMatch(i,plF.chip)});
}
function plChipCount(k){const q=PL.norm(plF.q);return plItems().filter(i=>(!plF.fam||PL.family(i.desc)===plF.fam)&&(!q||PL.norm(i.desc+' '+i.cod+' '+(i.sei||'')).includes(q))&&plMatch(i,k)).length}
function plRow(i){
 const st=PL.itemStatus(i),p=PL.pct(i),info=plSeiInfo(i.sei),editing=(k)=>plEdit&&plEdit.id===i.id&&plEdit.k===k;
 const compra=editing('compra')?`<input class="pl-in" id="pl-ein" type="number" min="0" step="any" value="${esc(i.compra??0)}" aria-label="Quantidade comprada">`:`<button class="pl-ed" data-pl-ed="compra" data-id="${esc(i.id)}" title="Clique para editar">${plFmt(i.compra)}</button>`;
 const dot=info&&info.p?`<span class="pl-dot ${info.level==='critical'?'red':info.level==='attention'?'orange':'green'}" title="${esc(info.stage)}${Number.isFinite(info.days)?' · '+info.days+' dias úteis sem movimentação':''}"></span>`:'';
 const sei=editing('sei')?`<input class="pl-in" id="pl-ein" value="${esc(i.sei||'')}" placeholder="000.0000.0000.0000000-00" aria-label="Processo SEI">`:(i.sei?`<button class="pl-ed left" data-pl-ed="sei" data-id="${esc(i.id)}">${dot}${esc(i.sei)}</button>`:(()=>{const sg=plSuggest(i.cod);return sg?`<button class="pl-sug" data-pl-sug="${esc(i.id)}" data-sei="${esc(sg.sei)}" title="O memorando do processo ${esc(sg.name)} pede ${sg.qty??'?'} ${esc(sg.unit||'')} deste item">↳ ${esc(sg.sei)}<small>sugerido pelo SEI · vincular</small></button>`:`<button class="pl-ed left muted" data-pl-ed="sei" data-id="${esc(i.id)}">vincular…</button>`})());
 const mark=i.by&&i.u?`<span class="pl-edm">${esc(i.by)} · ${esc(plWhen(i.u))}</span>`:'';
 return `<tr class="${i.obs?'pl-obs':''}"><td class="pl-cod">${esc(i.cod)}</td><td class="pl-desc"><div class="pl-clamp" data-pl-open="${esc(i.id)}" tabindex="0" role="button" title="${esc(i.desc)}">${esc(i.desc)}</div>${mark}</td><td>${esc(i.um)}</td><td class="pl-n">${plFmt(i.plan)}</td><td class="pl-n">${compra}</td><td class="pl-sei ${i.sei?'ok':''}">${sei}</td><td>${p===null?'':`<span class="pl-pc">${plPct(p)}</span><span class="pl-bar"><i style="width:${Math.min(100,p*100)}%"></i></span>`}</td><td><span class="pill ${PL_PILL[st]}">${esc(PL.STATUS_LABEL[st])}</span></td><td class="pl-obstxt">${esc(i.obs)}</td></tr>`;
}
function plMetrics(s){
 return `<div class="metrics pl-metrics"><div class="metric"><div class="metric-top">Itens no plano</div><strong>${s.inPlan}</strong><small>itens com quantidade planejada</small></div><div class="metric"><div class="metric-top">Itens com compra</div><strong>${s.bought}</strong><small>${s.inPlan-s.bought} ainda sem compra</small></div><div class="metric"><div class="metric-top">% do plano comprado</div><strong>${plPct(plAvg?s.pctAvg:s.pct)}</strong><small>${plAvg?'média do percentual de cada item (máx. 100%)':'soma das quantidades, como na planilha'}</small><button class="pl-link" data-pl-avg>${plAvg?'Ver pela soma das quantidades':'Ver pela média por item'}</button></div><div class="metric"><div class="metric-top">Processos SEI abertos</div><strong>${s.seis}</strong><small>números distintos informados</small></div></div>`;
}
function plAlerts(s){
 if(!s.alerts.length)return '';
 return `<details class="pl-alerts"><summary>⚠ Conferências nos dados <span class="pill orange">${s.alerts.length}</span></summary><ul>${s.alerts.map(a=>`<li><span class="pill ${a.level==='warn'?'orange':'gray'}">${a.level==='warn'?'Conferir':'Nota'}</span> ${esc(a.text)}${a.id==='fora_total'||a.id==='fora_plano'||a.id==='acima'||a.id==='desconsiderado'?'<button class="button secondary" data-pl-chip="conferir">Ver itens</button>':a.id==='sem_sei'?'<button class="button secondary" data-pl-chip="semsei">Ver itens</button>':a.id==='unidades'?'<button class="button secondary" data-pl-avg>Alternar</button>':''}</li>`).join('')}</ul></details>`;
}
function plEmpty(){
 return heading('PLANEJAMENTO × COMPRAS','Planejamento de compras','Traga a planilha de demandas para dentro da Central: plano, compra e processo SEI no mesmo lugar.','<div class="actions"><button class="button" data-pl-import>⬆ Importar planilha</button></div>')+`<section class="card"><div class="card-body"><div class="empty">Ainda não há itens no planejamento.<br><br>Clique em <b>Importar planilha</b> e escolha o arquivo .xlsx de demandas (colunas: Cód. Item, Descrição, U.M., Qtd Planejada, COMPRA, Processo SEI, Obs.). Você verá uma prévia antes de gravar.</div></div></section><input type="file" id="pl-file" accept=".xlsx" hidden>`;
}
function planejamentoPage(){
 const items=plItems();if(!items.length)return plEmpty();
 const s=PL.summarize(items),rows=plFiltered(),tot=rows.filter(i=>PL.itemStatus(i)!=='desconsiderado'&&(PL.num(i.plan)||0)>0),TD=tot.reduce((a,i)=>a+PL.num(i.plan),0),TE=tot.reduce((a,i)=>a+(PL.num(i.compra)||0),0),m=state.planning.meta||{};
 return heading('PLANEJAMENTO × COMPRAS × ESTOQUE × CONSUMO','Planejamento de compras',esc(m.subtitle||'Mesmas colunas e cores da sua planilha, com as fórmulas automáticas.'),'<div class="actions pl-actions"><button class="button secondary" data-pl-present>▶ Modo apresentação</button><button class="button secondary" data-pl-import>⬆ Importar planilha</button><button class="button secondary" data-pl-export>⬇ Exportar .xlsx</button><button class="button" data-pl-new>＋ Novo item</button></div>')
 +plMetrics(s)+plAlerts(s)
 +`<section class="card pl"><div class="pl-tools"><input class="search" id="pl-q" aria-label="Buscar itens" placeholder="Buscar por descrição, código ou nº do processo…" value="${esc(plF.q)}"><select id="pl-fam" aria-label="Família"><option value="">Todas as famílias</option>${plFamilies().map(f=>`<option ${plF.fam===f?'selected':''}>${esc(f)}</option>`).join('')}</select><label class="pl-chk"><input type="checkbox" id="pl-stock" disabled> Mostrar estoque e consumo</label></div>
 <div class="pl-chips">${PL_CHIPS.map(([k,l])=>`<button class="pl-chip ${plF.chip===k?'on':''}" data-pl-chip="${k}">${l}<b>${plChipCount(k)}</b></button>`).join('')}</div>
 <div class="pl-tw"><table id="pl-table"><thead><tr><th>Cód. item</th><th>Descrição do item</th><th>U.M.</th><th class="r">Qtd planejada</th><th class="r">Compra</th><th>Processo SEI</th><th>% comprado</th><th>Situação</th><th>Obs. / situação do código</th></tr></thead><tbody>${rows.map(plRow).join('')||'<tr><td colspan="9" class="empty">Nenhum item nesta seleção.</td></tr>'}</tbody><tfoot><tr><td colspan="3">TOTAL GERAL — PLANEJAMENTO${rows.length!==items.length?' (seleção atual)':''}</td><td class="pl-n">${plFmt(TD)}</td><td class="pl-n">${plFmt(TE)}</td><td></td><td colspan="3">${TD?plPct(TE/TD):'—'}</td></tr></tfoot></table></div></section>
 <p class="pl-note">Clique em <b>Compra</b> ou <b>Processo SEI</b> para editar na própria linha. Clique na descrição para abrir a ficha. Colunas de estoque e consumo serão ativadas quando o relatório do SIMPAS for importado. Itens marcados "NÃO CONSIDERAR" ficam fora dos totais.</p><input type="file" id="pl-file" accept=".xlsx" hidden>`;
}
/* ---------- gravação ---------- */
function plCommit(msg){if(!save()){return false}if(msg)toast(msg);return true}
function plSetField(i,field,value){
 const before=i[field];
 if(field==='compra'){const n=value===''||value===null?0:Number(value);if(!Number.isFinite(n)||n<0){toast('Informe uma quantidade válida (zero ou mais).');return false}if(n===(PL.num(before)||0))return true;const old=PL.num(before)||0;i.compra=n;plStamp(i,`alterou a COMPRA (${plFmt(old)} → ${plFmt(n)})`);return plCommit()}
 if(field==='sei'){const v=String(value||'').trim();const bad=PL.seiList(v).find(s=>!PL_SEI.test(s));if(bad){toast('Número SEI em formato inválido. Use 000.0000.0000.0000000-00');return false}if(v===(before||''))return true;i.sei=v;plStamp(i,v?'vinculou o processo SEI '+v:'removeu o processo SEI');return plCommit()}
 if(field==='obs'){const v=String(value||'').trim();if(v===(before||''))return true;i.obs=v;plStamp(i,'editou a observação');return plCommit()}
 return false;
}
/* ---------- ficha do item ---------- */
function plDrawer(id){
 const i=plById(id);if(!i)return;plSel=id;let dr=document.getElementById('pl-dr');
 if(!dr){document.body.insertAdjacentHTML('beforeend','<div class="pl-dr-bg" id="pl-drbg"></div><aside class="pl-dr" id="pl-dr" role="dialog" aria-modal="true" aria-label="Ficha do item"></aside>');dr=document.getElementById('pl-dr');$('#pl-drbg').onclick=plCloseDr}
 const st=PL.itemStatus(i),p=PL.pct(i),info=plSeiInfo(i.sei);
 dr.innerHTML=`<div class="pl-dr-h"><div><span class="pill ${PL_PILL[st]}" id="pl-drst">${esc(PL.STATUS_LABEL[st])}</span><h2>${esc(i.desc)}</h2><small>${esc(i.cod)} · ${esc(i.um)}${i.outsideTotal?' · fora do total na planilha de origem':''}</small></div><button class="button secondary" data-pl-close>Fechar</button></div>
 <div class="pl-dr-b"><div class="pl-live"><div><small>Planejado</small><b>${plFmt(i.plan)} ${esc(i.um)}</b></div><div><small>Comprado</small><b id="pl-drbuy">${plFmt(i.compra)}</b></div><div><small>% comprado</small><b id="pl-drpc">${plPct(p)}</b></div></div>
 <div class="pl-fld"><label for="pl-dq">Quantidade comprada</label><div class="pl-stepper"><button type="button" data-pl-step="-1" aria-label="Diminuir">−</button><input id="pl-dq" type="number" min="0" step="any" value="${esc(i.compra??0)}"><button type="button" data-pl-step="1" aria-label="Aumentar">＋</button></div></div>
 <div class="pl-fld"><label for="pl-ds">Processo SEI <small>(vários: separe por ponto e vírgula)</small></label><input id="pl-ds" value="${esc(i.sei||'')}" placeholder="000.0000.0000.0000000-00">${info?(info.p?`<div class="pl-mini"><span class="pl-dot ${info.level==='critical'?'red':info.level==='attention'?'orange':'green'}"></span><b>${esc(info.stage)}</b>${Number.isFinite(info.days)?' · '+info.days+' dias úteis sem movimentação':''}<br><a href="#processo/${encodeURIComponent(info.p.id)}">Abrir processo →</a></div>`:'<div class="pl-mini">Este número ainda não está cadastrado em Processos. <a href="#processos">Cadastrar →</a></div>'):'<div class="pl-help">Ao vincular, o painel mostra a etapa e a parada do processo.</div>'}</div>
 <div class="pl-fld"><label for="pl-do">Observação</label><textarea id="pl-do" rows="3">${esc(i.obs||'')}</textarea></div>
 <div class="pl-fld"><label>Estoque e consumo</label><div class="pl-ph">${i.stock!==undefined||i.cons!==undefined?`Estoque: <b>${plFmt(i.stock)}</b> · Consumo médio mensal: <b>${plFmt(i.cons)}</b>`:'Estoque, consumo médio mensal e cobertura em meses aparecerão aqui quando o relatório do SIMPAS for importado.'}</div></div>
 <div class="pl-fld"><label>Histórico de alterações</label><div class="pl-hist">${(i.hist||[]).length?[...i.hist].reverse().map(h=>`<div>${esc(h.by)} ${esc(h.txt)}<small>${esc(plWhen(h.t))}</small></div>`).join(''):'<div>Sem alterações registradas neste item.<small>desde a importação</small></div>'}</div></div></div>
 <div class="pl-dr-f"><button class="button secondary" data-pl-close>Cancelar</button>${i.created?'<button class="button secondary" data-pl-del>Excluir item</button>':''}<button class="button" data-pl-save>Salvar</button></div>`;
 dr.classList.add('on');$('#pl-drbg').classList.add('on');
 const live=()=>{const v=Math.max(0,Number($('#pl-dq').value)||0),t={...i,compra:v},s=PL.itemStatus(t);$('#pl-drbuy').textContent=plFmt(v);$('#pl-drpc').textContent=plPct(PL.pct(t));const e=$('#pl-drst');e.textContent=PL.STATUS_LABEL[s];e.className='pill '+PL_PILL[s]};
 $('#pl-dq').oninput=live;
 dr.querySelectorAll('[data-pl-step]').forEach(b=>b.onclick=()=>{const e=$('#pl-dq');e.value=Math.max(0,(Number(e.value)||0)+Number(b.dataset.plStep));live()});
 dr.querySelectorAll('[data-pl-close]').forEach(b=>b.onclick=plCloseDr);
 dr.querySelector('[data-pl-save]').onclick=()=>{if(plSetField(i,'compra',$('#pl-dq').value)&&plSetField(i,'sei',$('#pl-ds').value)&&plSetField(i,'obs',$('#pl-do').value)){plCloseDr();toast('Item salvo.');render()}};
 dr.querySelector('[data-pl-del]')?.addEventListener('click',()=>{if(!confirm('Excluir este item criado manualmente?'))return;state.planning.items=plItems().filter(x=>x.id!==i.id);plLog('excluiu o item '+plShort(i));plCommit('Item excluído.');plCloseDr();render()});
 $('#pl-dq').focus();
}
function plCloseDr(){document.getElementById('pl-dr')?.classList.remove('on');document.getElementById('pl-drbg')?.classList.remove('on');plSel=null}
/* ---------- novo item ---------- */
function plNewItem(){
 let d=document.getElementById('pl-new-dlg');if(d)d.remove();
 document.body.insertAdjacentHTML('beforeend',`<dialog id="pl-new-dlg"><form method="dialog" id="pl-new-form"><div class="dialog-head"><h2>Novo item do plano</h2><button type="button" class="icon-button" data-close aria-label="Fechar">×</button></div><div class="pl-fld"><label>Código do item<input name="cod" required></label></div><div class="pl-fld"><label>Descrição<textarea name="desc" rows="2" required></textarea></label></div><div class="pl-two"><div class="pl-fld"><label>U.M.<input name="um"></label></div><div class="pl-fld"><label>Qtd planejada<input name="plan" type="number" min="0" step="any" required></label></div></div><div class="dialog-foot"><button type="button" class="button secondary" data-close>Cancelar</button><button class="button">Adicionar</button></div></form></dialog>`);
 d=document.getElementById('pl-new-dlg');d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());
 d.querySelector('form').onsubmit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),cod=f.cod.trim(),desc=f.desc.trim(),plan=Number(f.plan);
  if(!cod||!desc||!Number.isFinite(plan)||plan<0){toast('Confira código, descrição e quantidade.');return}
  if(plItems().some(i=>PL.norm(i.cod)===PL.norm(cod))){toast('Já existe um item com este código.');return}
  const it={id:crypto.randomUUID(),cod,desc,um:f.um.trim(),plan,compra:0,sei:'',obs:'',created:true};plStamp(it,'criou o item');plItems().push(it);
  if(plCommit('Item adicionado.')){d.close();render()}};
 d.showModal();
}
/* ---------- importar / exportar ---------- */
async function plImportFile(file){
 if(!file)return;
 try{
  if(!/\.xlsx$/i.test(file.name))throw Error('Escolha um arquivo .xlsx (Excel).');
  const wb=await CopelXlsx.readWorkbook(await file.arrayBuffer()),incoming=PL.parseSheetRows(wb.rows);
  if(!incoming.length)throw Error('Nenhum item encontrado na planilha.');
  const merged=PL.mergeImport(plItems(),incoming,plNow()),c=merged.changes,sNew=PL.summarize(merged.items);
  let d=document.getElementById('pl-imp-dlg');if(d)d.remove();
  document.body.insertAdjacentHTML('beforeend',`<dialog id="pl-imp-dlg"><div class="dialog-head"><h2>Prévia da importação</h2><button class="icon-button" data-close aria-label="Fechar">×</button></div><p><b>${esc(file.name)}</b> · aba "${esc(wb.name)}"</p><ul class="pl-prev"><li><b>${c.added}</b> itens novos</li><li><b>${c.changed}</b> itens com valores diferentes (serão atualizados)</li><li><b>${c.same}</b> itens iguais</li><li><b>${c.kept}</b> itens do sistema que não estão na planilha (serão mantidos)</li></ul><p class="pl-help">Depois: ${sNew.inPlan} itens no plano, ${plPct(sNew.pct)} comprado. Estoque, consumo e histórico dos itens são preservados.</p><div class="dialog-foot"><button class="button secondary" data-close>Cancelar</button><button class="button" id="pl-imp-ok">Gravar importação</button></div></dialog>`);
  d=document.getElementById('pl-imp-dlg');d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());
  d.querySelector('#pl-imp-ok').onclick=()=>{const prev=state.planning;state.planning={...prev,items:merged.items,meta:{...prev.meta,title:wb.rows[0]?.[0]||prev.meta?.title,subtitle:wb.rows[1]?.[0]||prev.meta?.subtitle,file:file.name,importedAt:plNow()}};
   plLog(`importou ${file.name} (${c.added} novos, ${c.changed} alterados)`);
   if(!save()){state.planning=prev;toast('Não foi possível salvar. Exporte um backup e libere espaço.');return}
   d.close();toast('Planilha importada.');render()};
  d.showModal();
 }catch(e){toast('Não foi possível importar: '+(e.message||'arquivo inválido'))}
}
function plExport(){
 try{
  const m=state.planning.meta||{},items=plItems().map(i=>({cod:i.cod,desc:i.desc,um:i.um,plan:PL.num(i.plan),compra:PL.num(i.compra),sei:i.sei,obs:i.obs}));
  const bytes=CopelXlsx.buildPlanningXlsx({title:m.title||undefined,subtitle:m.subtitle||'',items,sheetName:'COMPRAS 3 TRI'});
  download('copel-planejamento-'+today()+'.xlsx',bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');toast('Planilha exportada.');
 }catch(e){toast('Não foi possível exportar: '+(e.message||'erro'))}
}
/* ---------- modo apresentação ---------- */
function plPresent(){mPresent()}
function plClosePresent(){document.getElementById('pl-present')?.classList.remove('on');document.body.classList.remove('pl-presenting')}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){plClosePresent();plCloseDr()}});
/* ---------- integração com a Central ---------- */
render=function(){
 if(location.hash==='#planejamento'){
  $('#main').innerHTML=planejamentoPage();$('#crumb').textContent='Planejamento de compras';
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.dataset.page==='planejamento'));
  $('#nav-count').textContent=state.processes.length;bindPage();return;
 }
 plBaseRender();
};
home=function(){
 const base=plBaseHome();if(!plItems().length)return base;
 const s=PL.summarize(plItems()),card=`<section class="card pl-home"><div class="card-head"><div><h2>Planejamento de compras</h2><small>${s.inPlan} itens no plano · ${s.seis} processos SEI</small></div><a class="button text" href="#planejamento">Abrir →</a></div><div class="card-body pl-home-b"><div><strong>${plPct(s.pct)}</strong><small>do plano comprado</small></div><div><strong>${s.bought}</strong><small>itens com compra</small></div><div><strong>${s.counts.sem_compra}</strong><small>sem compra</small></div><button class="button secondary" data-pl-present>▶ Modo apresentação</button></div></section>`;
 const i=base.indexOf('<div class="metrics">');return i>=0?base.slice(0,i)+card+base.slice(i):card+base;
};
bindPage=function(){
 plBaseBind();
 const on=(sel,fn)=>document.querySelectorAll(sel).forEach(el=>el.onclick=fn);
 on('[data-pl-present]',plPresent);on('[data-pl-sug]',e=>{const b=e.currentTarget,it=plById(b.dataset.plSug);if(it&&plSetField(it,'sei',b.dataset.sei)){toast('Processo SEI vinculado ao item.');render()}});on('[data-pl-import]',()=>$('#pl-file')?.click());on('[data-pl-export]',plExport);on('[data-pl-new]',plNewItem);
 on('[data-pl-avg]',()=>{plAvg=!plAvg;render()});on('[data-pl-chip]',e=>{plF.chip=e.currentTarget.dataset.plChip;render()});
 $('#pl-file')?.addEventListener('change',e=>{plImportFile(e.target.files[0]);e.target.value=''});
 const q=$('#pl-q');if(q)q.oninput=e=>{plF.q=e.target.value;const pos=e.target.selectionStart;render();const n=$('#pl-q');n.focus();n.setSelectionRange(pos,pos)};
 $('#pl-fam')?.addEventListener('change',e=>{plF.fam=e.target.value;render()});
 document.querySelectorAll('[data-pl-open]').forEach(el=>{el.onclick=()=>plDrawer(el.dataset.plOpen);el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();plDrawer(el.dataset.plOpen)}}});
 document.querySelectorAll('[data-pl-ed]').forEach(b=>b.onclick=()=>{
  plEdit={id:b.dataset.id,k:b.dataset.plEd};render();const x=$('#pl-ein');if(!x)return;x.focus();x.select?.();
  const finish=commit=>{if(!plEdit)return;const cur=plEdit,it=plById(cur.id);plEdit=null;if(commit&&it&&!plSetField(it,cur.k,x.value.trim())){}render()};
  x.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish(true)}else if(e.key==='Escape'){e.stopPropagation();finish(false)}};
  x.onblur=()=>finish(true);
 });
};
if(location.hash==='#planejamento')render();
