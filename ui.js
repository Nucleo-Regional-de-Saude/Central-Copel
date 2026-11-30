'use strict';
/* Busca rápida (Ctrl+K) por nome ou número SEI e pequenos ajustes de interface. */
(function(){
 const input=document.getElementById('qsearch'),list=document.getElementById('qs-list');if(!input||!list)return;
 const label=p=>`${p.name}${p.sei?' · '+p.sei:''}`;
 const fill=()=>{list.innerHTML=state.processes.filter(p=>!p.example).slice(0,600).map(p=>`<option value="${esc(label(p))}"></option>`).join('')};
 const go=()=>{const v=input.value.trim();if(!v)return;const dig=v.replace(/\D/g,'');const n=v.toLowerCase();
  const p=state.processes.find(p=>label(p)===v)||(dig.length>=6&&state.processes.find(p=>p.sei&&p.sei.replace(/\D/g,'').includes(dig)))||state.processes.find(p=>p.name.toLowerCase().includes(n));
  if(p){location.hash='esquema/'+encodeURIComponent(p.id);input.value='';input.blur()}else toast('Nenhum processo encontrado para "'+v.slice(0,40)+'".')};
 input.addEventListener('focus',fill);input.addEventListener('change',()=>{if(state.processes.some(p=>label(p)===input.value))go()});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}if(e.key==='Escape')input.blur()});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.focus()}});
})();
