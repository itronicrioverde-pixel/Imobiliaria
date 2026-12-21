import {TERRA_MEDIA,safeTerraMedia,DUO_MEDIA,safeDuoMedia,PROJECT_INVENTORY_KIND,STATUS_LABELS,inventorySnapshot,publicInventory,isFresh,inventoryCSV,parseInventory} from './launch-catalog.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency=v=>Number.isFinite(v)&&v>0?v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Sob consulta';
const dateLabel=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não informada';};
const localInput=v=>{const d=new Date(v);if(!Number.isFinite(d.getTime()))return '';const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);return p.replace(' ','T').slice(0,16);};
const directFilm=m=>{if(m?.kind!=='link')return '';if(/^img\/[a-z0-9-]+\.mp4$/i.test(m.url||''))return m.url;try{const u=new URL(m?.url);return u.protocol==='https:'&&!u.username&&!u.password&&/\.mp4$/i.test(u.pathname)?u.href:'';}catch{return '';}};
const FILM_POSTERS={
 'duo-official-video-marca':'img/duo-official-fachada.webp',
 'duo-official-video-arquiteto':'img/duo-official-hall.webp',
 'duo-official-video-ambientes':'img/duo-official-rooftop.webp',
 'terra-arbo-official-video-01':'img/terra-official-img-portaria.webp',
 'terra-arbo-official-video-02':'img/terra-official-galeria-rede-horizontal.webp',
 'brezza-book-tour':'img/brezza-fachada-aerea.webp'
};
const filmFiles=Object.freeze({"duo-official-video-marca":"img/duo-marca.mp4","duo-official-video-arquiteto":"img/duo-arquiteto.mp4","duo-official-video-ambientes":"img/duo-ambientes.mp4","terra-arbo-official-video-01":"img/terra-hero.mp4","terra-arbo-official-video-02":"img/terra-sobre.mp4"});
const builtInFilms=pid=>{
 const source=pid==='duo'?DUO_MEDIA:pid==='terracitta'?TERRA_MEDIA:[];
 return [...source.filter(m=>m.kind==='link').map(m=>({...m,source:m.url,url:filmFiles[m.id]||m.url,poster:FILM_POSTERS[m.id],description:'Filme oficial de divulgação'})),...(pid==='brezza'?[{id:'brezza-book-tour',pid,kind:'link',title:'Tour em imagens do Brezza',url:'img/brezza-book-tour.mp4',poster:FILM_POSTERS['brezza-book-tour'],description:'Montagem ApêHouse com as perspectivas do book. Não é uma filmagem do empreendimento.'}]:[])];
};
export function mountPublic({root,project,snapshot,materials,contact}){
 const kind=PROJECT_INVENTORY_KIND[project.id];if(!kind||!root.isConnected)return;
 const lot=kind==='lot',groupName=lot?'Quadra':'Pavimento',unitName=lot?'Lote':'Unidade';
 let selectedGroup='',selectedUnit='',timer=0;
 mountFilms(root,materials,project.id);
 const panel=document.createElement('section');panel.className='launch-showroom-section sr-panel';panel.innerHTML='<div class="sr-eyebrow">Explore o empreendimento</div><h2>'+esc(lot?'Encontre seu lote.':'Escolha um pavimento.')+'</h2><div data-inventory-body></div>';
 root.append(panel);
 function render(){
  if(!panel.isConnected){clearTimeout(timer);return;}
  const rows=publicInventory(snapshot),fresh=isFresh(snapshot),body=panel.querySelector('[data-inventory-body]');
  if(!rows.length){body.innerHTML='<p class="launch-note">Ainda não recebemos a tabela oficial de '+(lot?'quadras, lotes':'pavimentos, unidades')+' e disponibilidade. Valores e condições sob consulta.</p><button type="button" class="dark-action wa-interest" data-catalog-contact>Consultar informações · WhatsApp</button>';body.querySelector('[data-catalog-contact]').onclick=()=>contact('Olá, Rogério! Gostaria de receber as informações oficiais de '+project.name+'.');return;}
  const groups=[...new Set(rows.map(r=>r.group))].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}));if(!groups.includes(selectedGroup)){selectedGroup=groups[0];selectedUnit='';}
  const options=rows.filter(r=>r.group===selectedGroup).sort((a,b)=>a.unit.localeCompare(b.unit,'pt-BR',{numeric:true}));if(!options.some(r=>r.unit===selectedUnit))selectedUnit=options[0].unit;const unit=options.find(r=>r.unit===selectedUnit);
  body.innerHTML='<p class="launch-note">'+(fresh?'Tabela informada em '+esc(dateLabel(snapshot.asOf))+' · confirme antes de negociar.':'Mapa de referência '+esc(dateLabel(snapshot.asOf))+'. Cores representam a última situação informada, não estoque atual; preços aguardam confirmação.')+'<br>Fonte: '+esc(snapshot.source)+'</p><div class="catalog-inventory-layout"><div class="catalog-groups" role="group" aria-label="'+groupName+'">'+groups.map(g=>'<button type="button" class="sr-floor" data-inventory-group="'+esc(g)+'" aria-pressed="'+(g===selectedGroup)+'">'+esc(groupName+' '+g)+'</button>').join('')+'</div><div class="catalog-unit-body"><h3>'+esc(groupName+' '+selectedGroup)+'</h3><div class="catalog-legend">'+Object.entries(STATUS_LABELS).map(([k,l])=>'<span><i class="catalog-state-'+k+'"></i>'+esc(l)+'</span>').join('')+'</div><div class="catalog-units">'+options.map(r=>'<button type="button" class="catalog-unit catalog-state-'+r.status+'" data-inventory-unit="'+esc(r.unit)+'" aria-label="'+esc(unitName+' '+r.unit+', '+STATUS_LABELS[r.status]+(!fresh?' · referência':'') )+'" aria-pressed="'+(r.unit===selectedUnit)+'">'+esc(r.unit)+'<small class="duo-unit-status">'+esc(STATUS_LABELS[r.status])+(!fresh&&r.status!=='confirmar'?' · ref.':'')+'</small></button>').join('')+'</div><div class="catalog-unit-info"><span class="sr-eyebrow">'+esc(unitName+' '+unit.unit+' · '+STATUS_LABELS[unit.status])+'</span><div class="sr-price">'+esc(currency(['vendido','reservado','negociacao'].includes(unit.status)?null:unit.price))+'</div>'+(Number.isFinite(unit.area)?'<p>'+esc(unit.area.toLocaleString('pt-BR'))+' m²</p>':'')+(unit.terms&&!['vendido','reservado','negociacao'].includes(unit.status)?'<p class="catalog-terms">'+esc(unit.terms)+'</p>':'')+'<p class="launch-note">A disponibilidade e as condições exigem confirmação do responsável. Não representa estoque conectado em tempo real.</p><button type="button" class="dark-action wa-interest" data-catalog-contact>Consultar '+unitName.toLowerCase()+' · WhatsApp</button></div></div></div>';
  body.querySelectorAll('[data-inventory-group]').forEach(b=>b.onclick=()=>{selectedGroup=b.dataset.inventoryGroup;selectedUnit='';render();body.querySelector('[data-inventory-group][aria-pressed="true"]')?.focus({preventScroll:true});});
  body.querySelectorAll('[data-inventory-unit]').forEach(b=>b.onclick=()=>{selectedUnit=b.dataset.inventoryUnit;render();body.querySelector('[data-inventory-unit][aria-pressed="true"]')?.focus({preventScroll:true});});
  body.querySelector('[data-catalog-contact]').onclick=()=>contact('Olá, Rogério! Gostaria de confirmar as informações de '+project.name+', '+groupName.toLowerCase()+' '+unit.group+', '+unitName.toLowerCase()+' '+unit.unit+'.');
  clearTimeout(timer);
  if(fresh)timer=setTimeout(render,Math.max(100,Date.parse(snapshot.asOf)+7200100-Date.now()));
 }
 render();
}
export function mountFilms(root,materials,projectId){
 const films=builtInFilms(projectId),seen=new Set(films.flatMap(m=>[m.id,m.url,m.source].filter(Boolean)));
 for(const m of materials||[]){if(!directFilm(m)||seen.has(m.id)||seen.has(m.url))continue;if(String(m.id).startsWith('terra-arbo-official-')&&!safeTerraMedia(m.url,'link'))continue;if(String(m.id).startsWith('duo-official-')&&!safeDuoMedia(m.url,'link'))continue;films.push(m);seen.add(m.id);seen.add(m.url);}
 if(!films.length)return;
 const section=document.createElement('section');section.className='launch-showroom-section sr-panel catalog-films';
 section.innerHTML='<div class="sr-eyebrow">Apresentação multimídia</div><h2>Vídeos do empreendimento</h2><div class="catalog-film-grid">'+films.map((m,i)=>'<button class="catalog-film-choice" type="button" data-catalog-film="'+i+'" aria-pressed="false">'+(m.poster?'<img alt="" src="'+esc(m.poster)+'" loading="lazy">':'')+'<span><b>'+esc(m.title||'Vídeo')+'</b><small>▶ Assistir</small></span></button>').join('')+'</div><div class="catalog-video-player"></div><p class="launch-note">Perspectivas e materiais de divulgação. Não representam necessariamente o estado atual das obras.</p>';
 root.append(section);
 const player=section.querySelector('.catalog-video-player');
 function select(i,play=false){
  const m=films[i],url=directFilm(m);if(!url)return;
  section.querySelectorAll('[data-catalog-film]').forEach((x,j)=>x.setAttribute('aria-pressed',String(j===i)));
  player.innerHTML='<h3>'+esc(m.title||'Vídeo')+'</h3><video controls playsinline preload="none" '+(m.poster?'poster="'+esc(m.poster)+'" ':'')+'src="'+esc(url)+'" aria-label="'+esc(m.title||'Vídeo')+'"></video><p class="launch-note">'+esc(m.description||'Material de divulgação adicionado pelo corretor.')+'</p>'+(m.source?'<a href="'+esc(m.source)+'" target="_blank" rel="noopener noreferrer">Vídeo na fonte oficial ↗</a>':'');
  const video=player.querySelector('video');
  if(m.source&&m.source!==url)video.addEventListener('error',()=>{if(video.getAttribute('src')!==m.source){video.src=m.source;if(play)video.play().catch(()=>{});}},{once:true});
  if(play)video.play().catch(()=>{});
 }
 section.querySelectorAll('[data-catalog-film]').forEach(b=>b.onclick=()=>select(+b.dataset.catalogFilm,true));
 select(0);
}
export function mountAdmin({root,project,snapshot,referenceUnits=[],materials,addMaterial,saveInventory,notify,isActive,refresh}){
 const kind=PROJECT_INVENTORY_KIND[project.id];if(!kind||!root.isConnected||!isActive())return;
 const lot=kind==='lot',header=lot?'Quadra;Lote;Status;Área;Preço;Condições':'Pavimento;Unidade;Status;Área;Preço;Condições';
 const section=document.createElement('section');section.className='panel catalog-admin-stock';section.innerHTML='<h2>'+esc(lot?'Quadras e lotes':'Pavimentos e unidades')+'</h2><p class="check-note">Importe somente tabela comercial autorizada, com os dados que podem aparecer no site. Não inclua nomes de compradores ou dados privados. Após duas horas, as cores mantêm a última situação informada com indicação de referência histórica; valores e condições deixam de aparecer até nova confirmação. Não há conexão automática à incorporadora.</p><p class="check-note">'+(snapshot?.units?.length?esc(snapshot.units.length+' registros · referência '+dateLabel(snapshot.asOf)):'Nenhuma tabela oficial cadastrada.')+'</p><div class="catalog-stock-fields"><label>Fonte da tabela (ex.: incorporadora e versão)<input id="catalogStockSource" maxlength="140" value="'+esc(snapshot?.source||'')+'"></label><label>Data e hora da referência (horário de Rio Verde)<input id="catalogStockDate" type="datetime-local" value="'+esc(localInput(snapshot?.asOf))+'"></label><label>Arquivo CSV (separador ponto e vírgula)<input id="catalogStockFile" type="file" accept=".csv,text/csv"></label><label class="catalog-stock-wide">Tabela CSV<textarea id="catalogStockCsv" rows="7" spellcheck="false" placeholder="'+esc(header)+'">'+esc(inventoryCSV(snapshot,kind))+'</textarea></label></div><p class="check-note">Cabeçalho: '+esc(header)+'<br>Status aceitos: Liberado (ou Disponível), Reservado, Em negociação, Vendido, A confirmar. Área, preço e condições podem ficar em branco.</p><div class="catalog-stock-actions"><button type="button" class="subtle-btn" id="catalogStockCheck">Validar tabela</button><button type="button" class="dark-action" id="catalogStockSave">Publicar tabela autorizada</button><button type="button" class="subtle-btn" id="catalogStockClear">Remover tabela da vitrine</button></div><p role="status" id="catalogStockStatus" class="check-note"></p>';
 root.append(section);
 if(project.id==='brezza'){
  const ref=document.createElement('aside');ref.className='panel catalog-admin-stock';ref.innerHTML='<h2>Referências para conferência comercial</h2><p class="check-note">Informações enviadas pelo corretor em 20/12/2026, provenientes de anúncios; ainda não confirmadas em tabela oficial da incorporadora. Não são oferta, disponibilidade, promessa de entrega ou fluxo contratado e não aparecem na vitrine.</p><div class="sr-terms"><div><span>Preço anunciado de referência</span><b>R$ 390.990 a R$ 395.990</b></div><div><span>Parcelas anunciadas a partir de</span><b>R$ 1.847</b></div><div><span>Saldo direto anunciado</span><b>Até 70 meses após entrega</b></div><div><span>Entrega mencionada</span><b>Setembro/2029 (a confirmar)</b></div></div><p class="check-note">Conferir a tabela vigente, data-base dos 30 meses, registro, prazo contratual, correções, vagas, elevadores, posição e insolação antes de divulgar condições ao cliente.</p>';root.insertBefore(ref,section);
 }
 const find=id=>section.querySelector('#'+id),feedback=msg=>find('catalogStockStatus').textContent=msg;
 let busy=false,workingSnapshot=snapshot;
 if(project.id==='duo'&&referenceUnits.length){
  const editor=document.createElement('div');editor.className='duo-quick-editor';
  const floors=[...new Set(referenceUnits.map(r=>r.group))];
  editor.innerHTML='<h3>Atualizar situação por unidade</h3><p class="check-note">Escolha o pavimento, unidade e situação que a incorporadora confirmou. Para atualizar apenas uma unidade, informe a fonte e a data/hora abaixo e clique em Salvar situação confirmada. As outras mantém suas referências. Também é possível preparar várias alterações na tabela.</p><div class="catalog-stock-fields"><label>Pavimento<select id="duoEditFloor">'+floors.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'º</option>').join('')+'</select></label><label>Unidade<select id="duoEditUnit"></select></label><label>Situação<select id="duoEditStatus">'+Object.entries(STATUS_LABELS).map(([k,l])=>'<option value="'+k+'">'+esc(l)+'</option>').join('')+'</select></label><button type="button" class="subtle-btn" id="duoEditAdd">Aplicar à tabela</button><button type="button" class="dark-action" id="duoEditSave">Salvar situação confirmada</button></div>';
  section.insertBefore(editor,section.querySelector('.catalog-stock-fields'));
  const floor=editor.querySelector('#duoEditFloor'),unit=editor.querySelector('#duoEditUnit'),state=editor.querySelector('#duoEditStatus');
  const updateUnits=()=>{unit.innerHTML=referenceUnits.filter(r=>r.group===floor.value).map(r=>'<option value="'+esc(r.unit)+'">'+esc(r.unit)+(r.reference?' · na tabela de 05/12':' · planta')+'</option>').join('');state.value='confirmar';};
  floor.onchange=updateUnits;updateUnits();
  editor.querySelector('#duoEditAdd').onclick=()=>{if(busy||!isActive())return;try{
   const csv=find('catalogStockCsv').value.trim(),rows=csv.split(/\r?\n/).length>1?parseInventory(csv,kind):[];
   const entry=rows.find(r=>parseInt(r.group,10)===+floor.value&&r.unit===unit.value);
   if(entry)entry.status=state.value;else rows.push({group:floor.value,unit:unit.value,status:state.value,area:null,price:null,terms:''});
   find('catalogStockCsv').value=inventoryCSV({units:rows},kind);feedback('Unidade '+unit.value+' adicionada ao rascunho como '+STATUS_LABELS[state.value]+'. Confira fonte/data e publique a tabela.');
  }catch(e){feedback(e.message);}};
  editor.querySelector('#duoEditSave').onclick=async()=>{if(busy||!isActive())return;try{
   const source=find('catalogStockSource').value,dt=find('catalogStockDate').value;
   if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(dt))throw Error('Informe a data e hora da confirmação.');
   const one=inventorySnapshot(header+'\n'+floor.value+';'+unit.value+';'+STATUS_LABELS[state.value]+';;;',kind,source,dt+':00-03:00');
   if(!confirm('Confirma situação oficial da unidade '+unit.value+': '+STATUS_LABELS[state.value]+', na fonte e data informadas? A alteração será publicada.'))return;
   setBusy(true);
   const rows=(workingSnapshot?.units||[]).map(r=>({...r,confirmedAt:r.confirmedAt||workingSnapshot.asOf,referenceSource:r.referenceSource||workingSnapshot.source}));
   const row={...one.units[0],confirmedAt:one.asOf,referenceSource:one.source};
   const idx=rows.findIndex(r=>parseInt(r.group,10)===+floor.value&&r.unit===unit.value);
   if(idx>=0&&Date.parse(rows[idx].confirmedAt)>Date.parse(one.asOf))throw Error('Essa unidade já possui uma confirmação mais recente.');
   if(idx>=0)rows[idx]=row;else rows.push(row);
   const maxDate=rows.reduce((v,r)=>Date.parse(r.confirmedAt)>Date.parse(v)?r.confirmedAt:v,one.asOf);
   const data={source:'Confirmações individuais de unidades',asOf:maxDate,units:rows};
   await saveInventory(data);workingSnapshot=data;find('catalogStockCsv').value=inventoryCSV(data,kind);feedback('Situação publicada: unidade '+unit.value+' — '+STATUS_LABELS[state.value]+'.');notify('Unidade '+unit.value+' atualizada.');
  }catch(e){feedback(e.message||'Não consegui salvar a situação.');}finally{setBusy(false);}};
 }
 find('catalogStockFile').onchange=async()=>{const f=find('catalogStockFile').files?.[0];if(!f)return;if(f.size>250000){feedback('Arquivo grande demais.');return;}try{find('catalogStockCsv').value=await f.text();feedback('Arquivo carregado. Valide antes de publicar.');}catch{feedback('Não consegui ler o CSV.');}};
 function read(){const dt=find('catalogStockDate').value;if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(dt))throw Error('Informe a data e hora da referência.');return inventorySnapshot(find('catalogStockCsv').value,kind,find('catalogStockSource').value,dt+':00-03:00');}
 find('catalogStockCheck').onclick=()=>{try{const data=read();feedback(data.units.length+' registros validados. '+(isFresh(data)?'Referência dentro de duas horas.':'Referência anterior a duas horas; as cores serão históricas e os preços ficarão sob consulta.'));}catch(e){feedback(e.message);}};
 const setBusy=b=>{busy=b;section.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=b);};
 find('catalogStockSave').onclick=async()=>{if(busy||!isActive())return;try{const data=read();if(!confirm('Confirma que todos os status e condições desta tabela foram conferidos na data informada, são autorizados para divulgação pública e que a comercialização aplicável foi liberada? A publicação substituirá a tabela anterior deste empreendimento.'))return;setBusy(true);await saveInventory(data);workingSnapshot=data;feedback('Tabela salva.');notify('Tabela de '+project.name+' salva.');}catch(e){feedback(e.message||'Não consegui salvar.');}finally{setBusy(false);}};
 find('catalogStockClear').onclick=async()=>{if(busy||!isActive()||!confirm('Retirar a tabela de unidades deste empreendimento?'))return;try{setBusy(true);await saveInventory(null);workingSnapshot=null;find('catalogStockCsv').value=header;find('catalogStockSource').value='';find('catalogStockDate').value='';feedback('Tabela removida.');notify('Tabela retirada da vitrine.');}catch(e){feedback('Não consegui remover.');}finally{setBusy(false);}};
 if(['terracitta','duo'].includes(project.id)){
  const terra=project.id==='terracitta',media=terra?TERRA_MEDIA:DUO_MEDIA,valid=terra?safeTerraMedia:safeDuoMedia,photoCount=media.filter(m=>m.kind==='image').length,filmCount=media.filter(m=>m.kind==='link').length;
  const importBox=document.createElement('section');importBox.className='panel catalog-official-import';importBox.innerHTML='<h2>Catálogo da fonte oficial</h2><p class="check-note">'+photoCount+' imagens e '+filmCount+' vídeos oficiais já disponíveis na ficha pública de '+esc(project.name)+'. Os arquivos estão no acervo local do site. Salvar referências no banco administrativo é opcional.</p><button class="dark-action" type="button" id="importTerraOfficial">Guardar '+photoCount+' referências no banco</button><h3>Vídeos do acervo publicado</h3><p class="check-note">Abra os filmes na fonte oficial. Os players na ficha pública usam cópias locais dos arquivos.</p><div class="project-links">'+media.filter(m=>m.kind==='link').map((m,i)=>'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">Conferir '+esc(m.title)+' ↗</a><button type="button" class="subtle-btn" data-import-terra-film="'+i+'">Guardar referência no banco</button>').join('')+'</div><p class="check-note" role="status" id="catalogImportStatus"></p>';root.insertBefore(importBox,section);
  const out=importBox.querySelector('[role=status]');let importing=false;
  async function importApproved(list,message){
   if(!isActive()||importing||!confirm(message))return;importing=true;importBox.querySelectorAll('button').forEach(x=>x.disabled=true);let saved=0,skipped=0,failed=0;
   try{for(const m of list){if(!isActive())break;const url=m.kind==='image'?m.data:m.url;if(!valid(url,m.kind)){failed++;continue;}if(materials().some(x=>x.id===m.id||x.data===url||x.url===url)){skipped++;continue;}if(await addMaterial(m))saved++;else failed++;out.textContent='Importando '+(saved+skipped+failed)+'/'+list.length+'…';}const msg=saved+' referências adicionadas · '+skipped+' já cadastradas'+(failed?' · '+failed+' falharam.':'');notify(msg);if(isActive())refresh();}
   catch(e){out.textContent='Não foi possível concluir. Os materiais já salvos foram preservados.';}finally{importing=false;importBox.querySelectorAll('button').forEach(x=>x.disabled=false);}
  }
  importBox.querySelector('#importTerraOfficial').onclick=()=>importApproved(media.filter(m=>m.kind==='image'),'Confirma autorização de divulgação das perspectivas oficiais e que as imagens selecionadas não exibem marcas de imobiliárias terceiras?');
  importBox.querySelectorAll('[data-import-terra-film]').forEach(b=>b.onclick=()=>importApproved([media.filter(m=>m.kind==='link')[+b.dataset.importTerraFilm]],'Confirma que assistiu ao filme completo, que a divulgação foi autorizada e que não há publicidade ou marcas de imobiliárias terceiras?'));

 }
}
