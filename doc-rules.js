/* Regras de leitura de documentos do SEI (sem DOM, sem rede). Usado pela Central e pelo Conector.
   Recebe o texto já extraído da página do documento e devolve apenas conclusões curtas. */
(function(root){
 'use strict';
 const SEI_RX=/\d{3}\.\d{4,5}\.\d{4}\.\d{7}-\d{2}/g;
 const digits=s=>String(s||'').replace(/\D/g,'');
 const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
 const DEFAULT_PATTERNS={
  finalization:['alcancados os objetivos','autos para arquivamento','arquive-se','arquivamento do processo','processo concluido','finalizacao do processo','encerramento do processo'],
  reversal:['estorno dos instrumentos','estorno do empenho','estorno da nota de empenho','estornar o empenho','anulacao do empenho','cancelamento do empenho','cancelamento da nota de empenho','inadimplemento do fornecedor','inadimplencia do fornecedor','nao execucao do fornecimento','nao ocorreu a entrega','sem que tenha ocorrido a entrega','nao houve a entrega','rescisao contratual','rescisao do contrato','nao possui interesse em dar continuidade'],
  cancellation:['cancelamento do pce','cancelamento da compra','cancelamento do processo','pce cancelado','deserta','deserto','fracassad','revogacao','anulacao','sem propostas']
 };
 const has=(text,list)=>{const t=norm(text);return (list||[]).map(norm).filter(Boolean).find(p=>t.includes(p))||null};
 function money(s){const n=Number(String(s).replace(/R\$\s?/,'').replace(/\./g,'').replace(',','.'));return Number.isFinite(n)?n:null}
 const UNITS='KG|UN|UND|UNID|UNIDADE|UNIDADES|CX|CAIXA|CAIXAS|PC|PCT|PACOTE|PACOTES|L|LT|LITRO|LITROS|FR|FRASCO|FRASCOS|RL|ROLO|ROLOS|RESMA|RESMAS|GL|GALAO|PAR|PARES|KIT|KITS|M|MT|METRO|METROS|FD|FARDO|FARDOS|SC|SACO|SACOS|TB|TUBO|BL|BLOCO|DZ|DUZIA|CT|CARTELA|ML|G|GR';
 function items(text){
  const t=String(text||''),out=[],rx=/(\d{2}\.\d{2}\.\d{2}\.\d{8}-\d)/g;let m;const marks=[];
  while((m=rx.exec(t)))marks.push({code:m[1],i:m.index});
  marks.forEach((mk,k)=>{
   let seg=t.slice(mk.i+mk.code.length,k+1<marks.length?marks[k+1].i:Math.min(t.length,mk.i+900));
   const cut=seg.search(/\s\d{1,2}\.\s*D[AOE]S?\s|\s\d{2}\s+\d{2}\.\d{2}\./);if(cut>0)seg=seg.slice(0,cut);
   const q=[...seg.matchAll(new RegExp('(\\d{1,3}(?:\\.\\d{3})*(?:,\\d+)?|\\d+)\\s+('+UNITS+')\\b','gi'))].pop();
   if(!out.some(x=>x.code===mk.code))out.push({code:mk.code,qty:q?Number(q[1].replace(/\./g,'').replace(',','.')):null,unit:q?q[2]:''});
  });
  return out.slice(0,30);
 }
 /* text: texto do documento; sei: número do processo consultado; title: nome do documento na árvore. */
 function analyze(text,sei,title='',patterns=DEFAULT_PATTERNS){
  const t=String(text||'').replace(/\s+/g,' ').trim();
  const issues=[];
  const footerAt=t.search(/Refer[eê]ncia:\s*Processo/i);
  const body=footerAt>0?t.slice(0,footerAt):t;
  const head=body.slice(0,900);
  const hm=head.match(/PROCESSO\s*(?:N[º°O.]*)?\s*:?\s*(\d{3}\.\d{4,5}\.\d{4}\.\d{7}-\d{2})/i);
  if(hm&&sei&&digits(hm[1])!==digits(sei))issues.push({kind:'wrong_header',text:`O cabeçalho cita o processo ${hm[1]}, diferente deste processo.`});
  const ph=body.match(/\[\s*(?:insira|inserir|digite|preencha|informe|nome|objeto|interessad)[^\]]{0,60}\]/i);
  if(ph)issues.push({kind:'placeholder',text:`Sobrou texto de modelo: "${ph[0].slice(0,60)}".`});
  if(/OBJETO\s*:\s*(?:DESPACHO|INTERESSADO|ÓRGÃO|ORGAO)\b/i.test(head))issues.push({kind:'empty_object',text:'O campo "Objeto" do cabeçalho está em branco.'});
  const refs=[...new Set((body.match(SEI_RX)||[]).filter(n=>!sei||digits(n)!==digits(sei)))].slice(0,10);
  const valuesRaw=body.match(/R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}/g)||[];
  const total=(body.match(/valor (?:total|global|estimado)[^R]{0,40}(R\$\s?\d{1,3}(?:\.\d{3})*,\d{2})/i)||[])[1];
  const value=total?money(total):valuesRaw.length?Math.max(...valuesRaw.map(money).filter(v=>v!==null)):null;
  const fin=has(body,patterns.finalization),canc=has(body,patterns.cancellation),rev=has(body,patterns.reversal);
  let revNote='';if(rev){const i=norm(body).indexOf(norm(rev));if(i>=0){let s=Math.max(body.lastIndexOf(';',i),body.lastIndexOf('.',i),body.lastIndexOf(':',i));s=s<0||i-s>240?Math.max(0,i-120):s+1;let e=body.indexOf('.',i+rev.length);e=e<0||e-i>260?Math.min(body.length,i+rev.length+160):e+1;revNote=body.slice(s,e).trim()}}
  const signed=/assinado eletronicamente por/i.test(t);
  const footerSei=(t.match(/SEI\s*n[º°o]\s*(\d{6,20})/i)||[])[1]||'';
  return {issues,refs,value,values:valuesRaw.slice(0,4).map(money),finalization:fin?{match:fin}:null,cancellation:canc?{match:canc}:null,reversal:rev?{match:rev,note:revNote}:null,items:/memorando|requisi|dfd|formaliza/i.test(title)?items(body):[],signedText:signed,footerSei,excerpt:body.slice(0,280)};
 }
 const api={analyze,items,money,DEFAULT_PATTERNS,norm,digits};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CopelDocRules=api;
})(typeof globalThis!=='undefined'?globalThis:this);
