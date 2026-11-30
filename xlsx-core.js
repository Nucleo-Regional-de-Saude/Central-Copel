/* Leitura e geração de .xlsx sem bibliotecas externas. Roda no navegador (DecompressionStream) e no Node 18+.
   A leitura só extrai texto e números das células; não executa macros nem fórmulas. */
(function(root){
 'use strict';
 const MAX_FILE=20*1024*1024,MAX_ENTRY=60*1024*1024,MAX_ENTRIES=500,MAX_CELLS=300000;
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8');

 /* ---------- ZIP: leitura ---------- */
 async function inflateRaw(u8){const ds=new DecompressionStream('deflate-raw');const out=new Blob([u8]).stream().pipeThrough(ds);return new Uint8Array(await new Response(out).arrayBuffer())}
 async function unzip(buffer){
  const u8=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  if(u8.length>MAX_FILE)throw Error('Arquivo grande demais para importar (limite de 20 MB).');
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  let e=u8.length-22;for(;e>=Math.max(0,u8.length-65557);e--)if(dv.getUint32(e,true)===0x06054b50)break;
  if(e<0||u8.length<22)throw Error('O arquivo não é um .xlsx válido.');
  const count=dv.getUint16(e+10,true);if(count>MAX_ENTRIES)throw Error('Arquivo com itens demais para um .xlsx comum.');
  let p=dv.getUint32(e+16,true);const entries=new Map();
  for(let i=0;i<count;i++){
   if(p+46>u8.length||dv.getUint32(p,true)!==0x02014b50)throw Error('O arquivo não é um .xlsx válido.');
   const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),usize=dv.getUint32(p+24,true),nlen=dv.getUint16(p+28,true),xlen=dv.getUint16(p+30,true),clen=dv.getUint16(p+32,true),lho=dv.getUint32(p+42,true);
   entries.set(dec.decode(u8.subarray(p+46,p+46+nlen)),{method,csize,usize,lho});p+=46+nlen+xlen+clen;
  }
  return {names:[...entries.keys()],async read(name){
   const en=entries.get(name);if(!en)return null;if(en.usize>MAX_ENTRY)throw Error('Arquivo interno grande demais.');
   const nl=dv.getUint16(en.lho+26,true),xl=dv.getUint16(en.lho+28,true),start=en.lho+30+nl+xl,data=u8.subarray(start,start+en.csize);
   if(en.method===0)return data.slice();if(en.method===8)return inflateRaw(data);throw Error('Compactação do .xlsx não suportada.');
  }};
 }
 const text=async(zip,name)=>{const d=await zip.read(name);return d?dec.decode(d):null};

 /* ---------- Planilha: leitura ---------- */
 const colIndex=ref=>{const m=/^([A-Z]+)/.exec(ref);let n=0;for(const ch of m[1])n=n*26+ch.charCodeAt(0)-64;return n-1};
 const rowIndex=ref=>Number(/(\d+)$/.exec(ref)[1])-1;
 function parseXml(parser,s){const d=parser.parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('Conteúdo do .xlsx ilegível.');return d}
 const kids=(el,name)=>[...el.getElementsByTagName(name)];
 function sharedStrings(parser,xml){if(!xml)return [];const d=parseXml(parser,xml);return kids(d,'si').map(si=>kids(si,'t').map(t=>t.textContent).join(''))}
 function sheetRows(parser,xml,shared){
  const d=parseXml(parser,xml),rows=[];let cells=0;
  for(const c of kids(d,'c')){
   if(++cells>MAX_CELLS)throw Error('Planilha grande demais para importar.');
   const ref=c.getAttribute('r');if(!ref)continue;const t=c.getAttribute('t'),v=c.getElementsByTagName('v')[0]?.textContent;let val=null;
   if(t==='s')val=shared[Number(v)]??null;else if(t==='inlineStr')val=kids(c,'t').map(x=>x.textContent).join('');else if(t==='str')val=v??null;else if(t==='b')val=v==='1';else if(t==='e')val=null;else if(v!==undefined&&v!==''){const n=Number(v);val=Number.isFinite(n)?n:v}
   if(val===null||val==='')continue;const r=rowIndex(ref),k=colIndex(ref);if(r>100000||k>200)continue;(rows[r]=rows[r]||[])[k]=val;
  }
  return Array.from(rows,r=>r?Array.from(r,x=>x===undefined?null:x):[]);
 }
 /* Lê a primeira planilha. Retorna {sheets:[nomes], name, rows}. */
 async function readWorkbook(buffer,opts={}){
  const parser=opts.parser||new DOMParser(),zip=await unzip(buffer);
  const wbXml=await text(zip,'xl/workbook.xml');if(!wbXml)throw Error('O arquivo não parece ser uma planilha do Excel (.xlsx).');
  const wb=parseXml(parser,wbXml),sheets=kids(wb,'sheet').map(s=>({name:s.getAttribute('name'),rid:s.getAttributeNS?.('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id')}));
  if(!sheets.length)throw Error('A planilha não tem abas.');
  const rels=parseXml(parser,await text(zip,'xl/_rels/workbook.xml.rels')||'<Relationships/>'),target=new Map(kids(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const want=Math.max(0,Number(opts.sheetIndex)||0),sh=sheets[Math.min(want,sheets.length-1)];let path=target.get(sh.rid)||'worksheets/sheet1.xml';path=path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,'');
  const sx=await text(zip,path);if(!sx)throw Error('Não foi possível ler a primeira aba.');
  return {sheets:sheets.map(s=>s.name),name:sh.name,rows:sheetRows(parser,sx,sharedStrings(parser,await text(zip,'xl/sharedStrings.xml')))};
 }

 /* ---------- ZIP: escrita (sem compressão) ---------- */
 const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
 const crc32=u8=>{let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRC[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
 function zip(files,date=new Date()){
  const dosTime=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1),dosDate=((date.getFullYear()-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
  const parts=[],central=[];let offset=0;
  for(const f of files){
   const name=enc.encode(f.name),data=typeof f.data==='string'?enc.encode(f.data):f.data,crc=crc32(data);
   const lh=new DataView(new ArrayBuffer(30));lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(8,0,true);lh.setUint16(10,dosTime,true);lh.setUint16(12,dosDate,true);lh.setUint32(14,crc,true);lh.setUint32(18,data.length,true);lh.setUint32(22,data.length,true);lh.setUint16(26,name.length,true);lh.setUint16(28,0,true);
   parts.push(new Uint8Array(lh.buffer),name,data);
   const ch=new DataView(new ArrayBuffer(46));ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(10,0,true);ch.setUint16(12,dosTime,true);ch.setUint16(14,dosDate,true);ch.setUint32(16,crc,true);ch.setUint32(20,data.length,true);ch.setUint32(24,data.length,true);ch.setUint16(28,name.length,true);ch.setUint32(42,offset,true);
   central.push(new Uint8Array(ch.buffer),name);offset+=30+name.length+data.length;
  }
  const cdSize=central.reduce((a,b)=>a+b.length,0),end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cdSize,true);end.setUint32(16,offset,true);
  const all=[...parts,...central,new Uint8Array(end.buffer)],out=new Uint8Array(all.reduce((a,b)=>a+b.length,0));let p=0;for(const a of all){out.set(a,p);p+=a.length}return out;
 }

 /* ---------- Planilha de planejamento: escrita ---------- */
 const xe=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
 const colName=n=>{let s='';for(n++;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
 /* Estilos (índice em cellXfs): 0 padrão, 1 título, 2 subtítulo, 3 rótulo KPI, 4 valor KPI, 5 cabeçalho, 6 texto, 7 texto com quebra, 8 número, 9 percentual, 10 centralizado, 11 total texto, 12 total número, 13 total percentual, 14 KPI percentual */
 const STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0%"/></numFmts><fonts count="6"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><i/><sz val="9"/><color rgb="FF5B6B80"/><name val="Arial"/></font><font><b/><sz val="9"/><color rgb="FF5B6B80"/><name val="Arial"/></font><font><b/><sz val="18"/><color rgb="FF152C50"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF152C50"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF294E9B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5F7FA"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFE5EAF0"/></left><right style="thin"><color rgb="FFE5EAF0"/></right><top style="thin"><color rgb="FFE5EAF0"/></top><bottom style="thin"><color rgb="FFE5EAF0"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="15"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="5" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="3" fontId="5" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="164" fontId="5" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="4"><dxf><fill><patternFill><bgColor rgb="FFD6EFD8"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor rgb="FFFDF0CE"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor rgb="FFF1F3F5"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor rgb="FFFCE4E4"/></patternFill></fill></dxf></dxfs></styleSheet>`;
 const NOT_CONS='ISERROR(SEARCH("NÃO CONSIDERAR",I9:I{L}))';
 function planningSheetXml(model){
  const items=model.items,first=9,last=Math.max(first,first+items.length-1),total=last+1,L=n=>String(n).replace('{L}',last);
  const rows=[];const cell=(ref,style,{s,n,f}={})=>f!==undefined?`<c r="${ref}" s="${style}"><f>${xe(f)}</f></c>`:s!==undefined?`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xe(s)}</t></is></c>`:n!==undefined&&n!==null?`<c r="${ref}" s="${style}"><v>${n}</v></c>`:`<c r="${ref}" s="${style}"/>`;
  const row=(r,cells,ht)=>rows.push(`<row r="${r}"${ht?` ht="${ht}" customHeight="1"`:''}>${cells.join('')}</row>`);
  const merges=['A1:I1','A2:I2','A4:B4','C4:D4','E4:F4','G4:I4','A5:B5','C5:D5','E5:F5','G5:I5',`A${total}:C${total}`];
  row(1,[cell('A1',1,{s:model.title||'CRUZAMENTO — PLANEJAMENTO × COMPRAS × ESTOQUE × CONSUMO'}),...'BCDEFGHI'.split('').map(c=>cell(c+'1',1))],30);
  row(2,[cell('A2',2,{s:model.subtitle||''}),...'BCDEFGHI'.split('').map(c=>cell(c+'2',2))],30);
  row(4,[cell('A4',3,{s:'ITENS NO PLANO'}),cell('B4',3),cell('C4',3,{s:'ITENS COM COMPRA'}),cell('D4',3),cell('E4',3,{s:'% DO PLANO COMPRADO'}),cell('F4',3),cell('G4',3,{s:'PROCESSOS SEI ABERTOS'}),cell('H4',3),cell('I4',3)],20);
  const nc=NOT_CONS.replace('{L}',last);
  row(5,[cell('A5',4,{f:`SUMPRODUCT((D9:D${last}>0)*${nc})`}),cell('B5',4),cell('C5',4,{f:`SUMPRODUCT((D9:D${last}>0)*(E9:E${last}>0)*${nc})`}),cell('D5',4),cell('E5',14,{f:`IF(D${total}=0,"",E${total}/D${total})`}),cell('F5',14),cell('G5',4,{f:`SUMPRODUCT((F9:F${last}<>"")/COUNTIF(F9:F${last},F9:F${last}&""))`}),cell('H5',4),cell('I5',4)],34);
  row(8,['Cód. Item','Descrição do Item','U.M.','Qtd Planejada','COMPRA','Processo SEI','% Comprado','Situação','Obs. / Situação do Código'].map((h,i)=>cell(colName(i)+'8',5,{s:h})),32);
  items.forEach((it,k)=>{const r=first+k;row(r,[cell('A'+r,6,{s:it.cod}),cell('B'+r,7,{s:it.desc}),cell('C'+r,10,{s:it.um||''}),cell('D'+r,8,{n:Number.isFinite(it.plan)?it.plan:null}),cell('E'+r,8,{n:Number.isFinite(it.compra)?it.compra:null}),cell('F'+r,10,it.sei?{s:it.sei}:{}),cell('G'+r,9,{f:`IF(D${r}=0,"",E${r}/D${r})`}),cell('H'+r,10,{f:`IF(D${r}=0,"",IF(E${r}=0,"– Sem compra",IF(E${r}>=D${r},"✔ Integral","◐ Parcial")))`}),cell('I'+r,7,it.obs?{s:it.obs}:{})])});
  const sumD=`SUMPRODUCT(${nc.replace('I9:I'+last,'I9:I'+last)}*D9:D${last})`,sumE=`SUMPRODUCT(${nc}*(D9:D${last}>0)*E9:E${last})`;
  row(total,[cell('A'+total,11,{s:'TOTAL GERAL — PLANEJAMENTO'}),cell('B'+total,11),cell('C'+total,11),cell('D'+total,12,{f:sumD}),cell('E'+total,12,{f:sumE}),cell('F'+total,11),cell('G'+total,13,{f:`IF(D${total}=0,"",E${total}/D${total})`}),cell('H'+total,11),cell('I'+total,11)],22);
  const cf=`<conditionalFormatting sqref="H${first}:H${last}"><cfRule type="containsText" dxfId="0" priority="1" operator="containsText" text="Integral"><formula>NOT(ISERROR(SEARCH("Integral",H${first})))</formula></cfRule><cfRule type="containsText" dxfId="1" priority="2" operator="containsText" text="Parcial"><formula>NOT(ISERROR(SEARCH("Parcial",H${first})))</formula></cfRule><cfRule type="containsText" dxfId="2" priority="3" operator="containsText" text="Sem compra"><formula>NOT(ISERROR(SEARCH("Sem compra",H${first})))</formula></cfRule></conditionalFormatting><conditionalFormatting sqref="F${first}:F${last}"><cfRule type="expression" dxfId="0" priority="4"><formula>LEN($F${first})&gt;0</formula></cfRule></conditionalFormatting><conditionalFormatting sqref="A${first}:E${last} I${first}:I${last}"><cfRule type="expression" dxfId="3" priority="5"><formula>LEN($I${first})&gt;0</formula></cfRule></conditionalFormatting><conditionalFormatting sqref="G${first}:G${last}"><cfRule type="dataBar" priority="6"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FF6F9BDB"/></dataBar></cfRule></conditionalFormatting>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:I${total}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="8" topLeftCell="A9" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A9" sqref="A9"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="2" width="52" customWidth="1"/><col min="3" max="3" width="6" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="5" width="15" customWidth="1"/><col min="6" max="6" width="26" customWidth="1"/><col min="7" max="7" width="12" customWidth="1"/><col min="8" max="8" width="14" customWidth="1"/><col min="9" max="9" width="38" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join('')}</mergeCells>${cf}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;
 }
 /* model: {title, subtitle, items:[{cod,desc,um,plan,compra,sei,obs}], sheetName} → Uint8Array (.xlsx) */
 function buildPlanningXlsx(model){
  const name=xe((model.sheetName||'PLANEJAMENTO').slice(0,31).replace(/[\[\]:*?\/\\]/g,' '));
  return zip([
   {name:'[Content_Types].xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`},
   {name:'_rels/.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
   {name:'xl/workbook.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`},
   {name:'xl/_rels/workbook.xml.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
   {name:'xl/styles.xml',data:STYLES},
   {name:'xl/worksheets/sheet1.xml',data:planningSheetXml(model)},
  ]);
 }
 const api={unzip,readWorkbook,zip,crc32,buildPlanningXlsx,colName};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CopelXlsx=api;
})(typeof globalThis!=='undefined'?globalThis:this);
