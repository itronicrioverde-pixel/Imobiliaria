'use strict';
const MARCUS_LABELS={
 name:'Nome',phone:'WhatsApp',type:'Tipo',city:'Cidade',district:'Bairro',development:'Empreendimento',address:'Endereço',cep:'CEP',block:'Quadra',lot:'Lote',floor:'Andar / unidade',builder:'Construtora',frontage:'Frente (m)',rear:'Fundo (m)',rightSide:'Lateral direita (m)',leftSide:'Lateral esquerda (m)',ownerName:'Proprietário conforme matrícula',registry:'Matrícula',zoning:'Zoneamento indicado',
 rooms:'Dormitórios',suites:'Suítes',bathrooms:'Banheiros',livingRooms:'Salas',kitchens:'Cozinhas',laundries:'Lavanderias',parking:'Vagas',area:'Área construída (m²)',landArea:'Metragem (m²)',occupancy:'Ocupação',furnished:'Mobília',condition:'Conservação',features:'Diferenciais',
 financial:'Situação financeira',value:'Valor informado (R$)',balance:'Saldo devedor (R$)',installment:'Parcela (R$)',installmentPaid:'Parcelas pagas',installmentTotal:'Parcelas contratadas',remaining:'Parcelas restantes',balloonAmount:'Balão (R$)',balloonPaid:'Balões pagos',balloonTotal:'Balões contratados',creditor:'Credor',arrears:'Atrasos (R$)',balanceDate:'Data do saldo',correction:'Índice de correção',transfer:'Cessão',condoFee:'Condomínio (R$)',iptu:'IPTU (R$)',docs:'Documentação',permuta:'Permuta',entry:'Entrada (R$)',payment:'Pagamento',objective:'Objetivo',relationship:'Vínculo',notes:'Observações'
};
const MARCUS_GOALS=['vender','comprar','investir'];
const MARCUS_MIMES=new Set(['image/jpeg','image/png','image/webp','application/pdf','audio/mpeg','audio/mp3','audio/x-m4a','audio/mp4','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/flac','audio/3gpp']);
const MARCUS_LIMIT=220*1024*1024, MARCUS_SMALL_LIMIT=6*1024*1024;
let marcusSession=null,marcusSequence=0,marcusReviewPending=false;
let marcusPreferences={enabled:true,publicEnabled:false},marcusPreferencesLoaded=false;
let marcusCore,marcusMedia;
const loadMarcusCore=()=>marcusCore||(marcusCore=import('./marcus-local-core.mjs').catch(e=>{marcusCore=null;throw e;}));
const loadMarcusMedia=()=>marcusMedia||(marcusMedia=import('./marcus-local-media.mjs').catch(e=>{marcusMedia=null;throw e;}));
function marcusPublicEnabled(){return marcusPreferencesLoaded&&marcusPreferences.enabled&&marcusPreferences.publicEnabled;}
function marcusUpdatePublicButtons(){
 const visible=marcusPublicEnabled();
 document.querySelectorAll('#publicMarcus,[data-intake-method="ai"]').forEach(el=>{el.hidden=!visible;});
}
async function refreshMarcusPreferences(){
 try{const db=await backend();marcusPreferences=await db.loadMarcusPreferences();marcusPreferencesLoaded=true;}
 catch{marcusPreferencesLoaded=false;}
 marcusUpdatePublicButtons();return marcusPreferencesLoaded;
}

function marcusClearPrivate(){
 if(marcusSession?.admin){marcusMedia?.then(m=>m.releaseLocalMedia()).catch(()=>{});marcusStopRecording(marcusSession,true);marcusSession=null;marcusSequence++;const d=document.getElementById('marcusDialog');if(d?.open)d.close();}
 marcusReviewPending=false;
}
function marcusClearSavedDraft(){marcusSession=null;backend().then(db=>db.deleteMarcusDraft()).catch(()=>toast('Cadastro salvo. Não foi possível limpar o rascunho do assistente.'));}

function marcusSafeSeed(raw,goal){
 const out={};
 if(!raw||typeof raw!=='object')return out;
 const sellerOnly=new Set(['address','cep','block','lot','floor','builder','occupancy','condition','financial','balance','installment','installmentPaid','installmentTotal','remaining','balloonAmount','balloonPaid','balloonTotal','creditor','arrears','balanceDate','correction','transfer','condoFee','iptu','docs','permuta','relationship','frontage','rear','rightSide','leftSide','ownerName','registry','zoning']);
 const buyerOnly=new Set(['entry','payment','objective']);
 for(const [k,v] of Object.entries(raw)){
  if(!Object.hasOwn(MARCUS_LABELS,k)||typeof v!=='string'||goal==='vender'&&buyerOnly.has(k)||goal!=='vender'&&sellerOnly.has(k))continue;
  const value=v.trim().slice(0,['notes','features'].includes(k)?2000:200);
  if(!value)continue;
  if(['rooms','suites','bathrooms','livingRooms','kitchens','laundries','parking','area','landArea','frontage','rear','rightSide','leftSide','value','balance','installment','installmentPaid','installmentTotal','remaining','balloonAmount','balloonPaid','balloonTotal','arrears','condoFee','iptu','entry'].includes(k)&&(!/^\d+(?:\.\d+)?$/.test(value)||Number(value)>1e9))continue;
  out[k]=value;
 }
 return {...out,consent:false,publicConsent:false};
}
// O formulário legado não tem campos próprios para confrontações e matrícula.
const MARCUS_EXTRA=['frontage','rear','rightSide','leftSide','ownerName','registry','zoning'];
function marcusReviewSeed(raw,goal){
 const seed=marcusSafeSeed(raw,goal),notes=[seed.notes];
 for(const k of MARCUS_EXTRA){if(seed[k]){notes.push(MARCUS_LABELS[k]+': '+seed[k]);delete seed[k];}}
 if(notes.filter(Boolean).length)seed.notes=notes.filter(Boolean).join('\n');
 return seed;
}
function marcusPreCapturePayload(raw){
 const seed=marcusSafeSeed(raw,'vender');
 const data={name:seed.ownerName||seed.name||'',status:'Aguardando informações'};
 for(const k of ['type','city','district','development','value','financial','landArea','permuta'])if(seed[k])data[k]=seed[k];
 if(seed.phone&&(!seed.ownerName||seed.ownerName===seed.name))data.phone=seed.phone;
 const notes=[seed.notes];
 for(const [k,v] of Object.entries(seed)){
  if(k==='notes'||k==='consent'||k==='publicConsent'||(Object.hasOwn(data,k)&&data[k]===v))continue;
  notes.push(MARCUS_LABELS[k]+': '+v);
 }
 data.notes=notes.filter(Boolean).join('\n');
 return data;
}
function marcusCleanFields(raw,goal){
 if(!MARCUS_GOALS.includes(goal))return Object.fromEntries(Object.entries(raw||{}).filter(([k,v])=>Object.hasOwn(MARCUS_LABELS,k)&&typeof v==='string'&&v.length<=2000));
 const {consent,publicConsent,...fields}=marcusSafeSeed(raw,goal);return fields;
}
function marcusNewSession(goal,admin){return {admin,goal:MARCUS_GOALS.includes(goal)?goal:'',fields:{},skipped:[],question:goal?'':'goal',messages:[{role:'assistant',text:goal==='vender'?'Cole todos os dados do imóvel em uma única mensagem ou envie um material. Preencho a ficha e deixo o que faltar como pendência.':'Cole os dados que deseja cadastrar ou envie fotos, PDFs e áudios. Preencho a ficha sem uma entrevista.'}],files:[],input:'',consent:false,quick:goal?[]:['Vender','Comprar','Investir'],available:false,busy:false,status:'Verificando disponibilidade…',recorder:null,recordStream:null};}
function marcusStopRecording(s,discard=false){
 if(!s)return;
 if(discard)s.discardAudio=true;
 if(s.recorder?.state==='recording')try{s.recorder.stop();}catch{}
 s.recordStream?.getTracks().forEach(t=>t.stop());s.recordStream=null;
 if(s.recordTimer)clearTimeout(s.recordTimer);s.recordTimer=null;
}
function openMarcus(goal=''){
 const dialog=document.getElementById('marcusDialog');if(!dialog||dialog.open)return;
 const admin=isAdmin===true;
 if(!admin&&!marcusPublicEnabled())return;
 const restoreDraft=admin&&!marcusSession;
 if(!marcusSession||marcusSession.admin!==admin||goal&&marcusSession.goal!==goal)marcusSession=marcusNewSession(goal,admin);
 const s=marcusSession;const token=++marcusSequence;
 s.available=false;s.status='Verificando configuração do assistente…';
 dialog.innerHTML=`<div class="marcus-shell">
 <header class="marcus-header"><div class="marcus-brand"><span class="marcus-symbol" aria-hidden="true">✦</span><div><h2 id="marcusTitle">MARCUS</h2><p>Assistente de captação</p></div></div>
 <div class="marcus-header-controls"><button type="button" class="marcus-header-btn" id="marcusSheetToggle" aria-controls="marcusSheet" aria-expanded="false" title="Ver ficha de captação">Ficha <span id="marcusSheetCount">0</span></button>
 <details class="marcus-settings-menu" id="marcusSettingsMenu"><summary class="marcus-header-btn marcus-gear" id="marcusSettingsToggle" aria-label="Configurações" title="Configurações"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M9 3l-.6 2.4-2 .9-2.1-1.2-2.3 4 .8 2.1v1.6L2 14.9l2.3 4 2.1-1.2 2 .9L9 21h6l.6-2.4 2-.9 2.1 1.2 2.3-4-.8-2.1v-1.6l.8-2.1-2.3-4-2.1 1.2-2-.9L15 3Z"/></svg></summary>
 <div class="marcus-settings-popover"><h3>Configurações</h3>
 ${admin?'<div class="marcus-settings"><label><input type="checkbox" id="marcusEnabled"><span>Ativar assistente</span></label><label><input type="checkbox" id="marcusPublicEnabled"><span>Liberar para clientes</span></label></div>':''}
 <div class="marcus-local-mode"><span id="marcusMode">Modo guiado · processamento local</span><button type="button" class="subtle-btn" id="marcusLoadModel" title="Modelo de linguagem de código aberto; download inicial de aproximadamente 500–800 MB">Ativar IA local</button></div><div class="marcus-menu-actions"><button type="button" class="subtle-btn" id="marcusManual">Formulário manual</button><button type="button" class="subtle-btn" id="marcusReset">Nova conversa</button></div></div></details>
 <button type="button" class="close-round" id="marcusClose" aria-label="Fechar assistente">×</button></div></header>
 <div class="marcus-body"><section class="marcus-chat" aria-label="Conversa"><div class="marcus-conversation" role="log" aria-live="polite" id="marcusMessages"></div><div id="marcusQuick" class="marcus-quick" aria-label="Respostas sugeridas"></div></section>
 <details class="marcus-progress" id="marcusSheet"><summary>Ficha de captação <span id="marcusCount">0 campos</span></summary><p id="marcusProgressMeta" class="marcus-progress-meta">Aguardando informações do imóvel.</p><div class="marcus-meter" role="progressbar" aria-label="Campos essenciais preenchidos" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="marcusMeter"><span></span></div><div class="marcus-fields" id="marcusFields"></div><p class="check-note">Confira as informações antes de salvar. Nada é publicado automaticamente.</p></details></div>
 <div class="marcus-bottom">
 <label class="marcus-consent" title="Autorize a leitura dos seus textos e anexos no dispositivo e, se administrador, o rascunho privado. Não envie dados sem autorização."><input type="checkbox" id="marcusConsent"><span>Autorizo leitura local${admin?' e rascunho privado':''} dos materiais.</span></label>
 <div id="marcusFiles" class="marcus-files"></div>
 <form id="marcusForm"><label class="marcus-sr" for="marcusInput">O que deseja cadastrar?</label>
 <label class="marcus-tool marcus-attachment" for="marcusFileInput" role="button" tabindex="0" title="Anexar foto, PDF ou áudio" aria-label="Anexar foto, PDF ou áudio"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/></svg></label><input id="marcusFileInput" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/*" multiple hidden>
 <button type="button" id="marcusRecord" class="marcus-tool" title="Gravar áudio" aria-label="Gravar áudio"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></svg><span class="marcus-sr">Áudio</span></button>
 <textarea id="marcusInput" rows="1" maxlength="12000" placeholder="Cole os dados do imóvel…"></textarea><button type="submit" id="marcusSend" class="marcus-send" aria-label="Enviar mensagem" title="Enviar mensagem"><span>Enviar</span> <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button></form>
 <div class="marcus-bottom-actions"><p id="marcusStatus" class="marcus-status" role="status"></p><div class="marcus-actions">${admin?'<button type="button" class="subtle-btn" id="marcusSavePre" hidden>Salvar pré-captação</button>':''}<button type="button" class="dark-action" id="marcusReview">Revisar ficha</button></div></div></div></div>`;
 const sheet=dialog.querySelector('#marcusSheet'),sheetToggle=dialog.querySelector('#marcusSheetToggle'),settingsMenu=dialog.querySelector('#marcusSettingsMenu');
 sheetToggle.onclick=()=>{sheet.open=!sheet.open;settingsMenu.open=false;};
 sheet.addEventListener('toggle',()=>{sheetToggle.setAttribute('aria-expanded',String(sheet.open));sheetToggle.title=sheet.open?'Fechar ficha de captação':'Ver ficha de captação';if(!sheet.open)requestAnimationFrame(()=>{const chat=dialog.querySelector('#marcusMessages');chat.scrollTop=chat.scrollHeight;});});
 dialog.addEventListener('click',e=>{if(settingsMenu.open&&!settingsMenu.contains(e.target))settingsMenu.open=false;},{signal:(()=>{dialog.marcusClickController?.abort();dialog.marcusClickController=new AbortController();return dialog.marcusClickController.signal;})()});
 const get=k=>dialog.querySelector('#'+k),messages=get('marcusMessages'),inp=get('marcusInput'),files=get('marcusFiles'),consent=get('marcusConsent'),status=get('marcusStatus'),send=get('marcusSend'),record=get('marcusRecord'),fileInput=get('marcusFileInput');
 const active=()=>dialog.open&&marcusSession===s&&marcusSequence===token&&s.admin===(isAdmin===true);
 function draw(){
  messages.replaceChildren();
  for(const m of s.messages){const div=document.createElement('div');div.className='marcus-message '+(m.role==='user'?'marcus-user':'marcus-assistant');div.textContent=m.text;messages.append(div);}
  if(s.busy){const div=document.createElement('div');div.className='marcus-message marcus-assistant marcus-thinking';div.textContent='Analisando as informações…';messages.append(div);}
  messages.scrollTop=messages.scrollHeight;
  const count=Object.keys(s.fields).length;
  get('marcusCount').textContent=count+' '+(count===1?'campo':'campos');get('marcusSheetCount').textContent=String(count);
  const required=s.goal==='vender'?['type','city','district','financial','occupancy','furnished','relationship','name','phone']:['type','city','name','phone'];
  const filled=s.goal?required.filter(k=>Object.hasOwn(s.fields,k)).length:0,percent=s.goal?Math.round(filled/required.length*100):0;
  get('marcusMeter').setAttribute('aria-valuenow',String(percent));get('marcusMeter').firstElementChild.style.width=percent+'%';
  get('marcusProgressMeta').textContent=s.goal?filled+' de '+required.length+' campos essenciais identificados':'Escolha o objetivo da captação.';
  const fields=get('marcusFields');fields.replaceChildren();
  const groups=[['Imóvel',['type','city','district','development','address','cep','block','lot','floor','builder','area','landArea','frontage','rear','rightSide','leftSide']],['Características',['rooms','suites','bathrooms','livingRooms','kitchens','laundries','parking','occupancy','furnished','condition','features']],['Valores e negociação',['financial','value','balance','installment','installmentPaid','installmentTotal','remaining','balloonAmount','balloonPaid','balloonTotal','creditor','arrears','balanceDate','correction','transfer','condoFee','iptu','permuta','entry','payment','objective']],['Documentação',['ownerName','registry','zoning','docs']],['Contato e observações',['name','phone','relationship','notes']]];
  const currency=new Set(['value','balance','installment','balloonAmount','arrears','condoFee','iptu','entry']);
  for(const [title,keys] of groups){const entries=keys.filter(k=>Object.hasOwn(s.fields,k));if(!entries.length)continue;
   const section=document.createElement('section'),heading=document.createElement('h3'),dl=document.createElement('dl');section.className='marcus-field-group';heading.textContent=title;
   for(const k of entries){const row=document.createElement('div'),term=document.createElement('dt'),val=document.createElement('dd');row.className='marcus-field-row';term.textContent=MARCUS_LABELS[k]||k;val.textContent=currency.has(k)?Number(s.fields[k]).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):['area','landArea','frontage','rear','rightSide','leftSide'].includes(k)?Number(s.fields[k]).toLocaleString('pt-BR',{maximumFractionDigits:2}):s.fields[k];row.append(term,val);dl.append(row);}section.append(heading,dl);fields.append(section);}
  if(!fields.children.length){const e=document.createElement('p');e.className='check-note';e.textContent='Os dados extraídos do material aparecerão aqui.';fields.append(e);}
  const quick=get('marcusQuick');quick.replaceChildren();
  for(const choice of s.quick||[]){const b=document.createElement('button');b.type='button';b.textContent=choice;b.disabled=s.busy||!s.available||!s.consent; b.onclick=()=>{if(s.input.trim()||s.files.length){s.status='Envie ou remova o material pendente antes de usar uma resposta rápida.';status.textContent=s.status;inp.focus();return;}inp.value=choice;s.input=choice;get('marcusForm').requestSubmit();};quick.append(b);}
  files.replaceChildren();s.files.forEach((f,i)=>{const chip=document.createElement('button');chip.type='button';chip.className='marcus-chip';chip.textContent=f.name+' ×';chip.setAttribute('aria-label','Remover '+f.name);chip.disabled=s.busy;chip.onclick=()=>{s.files.splice(i,1);draw();};files.append(chip);});
  consent.checked=s.consent;status.textContent=s.status||'';
  const disabled=s.busy||!s.available||!s.consent||!!s.preCaptureId;
  if(admin){get('marcusEnabled').checked=marcusPreferences.enabled;get('marcusEnabled').disabled=s.busy||!marcusPreferencesLoaded;get('marcusPublicEnabled').checked=marcusPreferences.publicEnabled&&marcusPreferences.enabled;get('marcusPublicEnabled').disabled=s.busy||!marcusPreferencesLoaded||!marcusPreferences.enabled;}
  get('marcusLoadModel').disabled=disabled||s.modelReady===true;
  get('marcusMode').textContent=s.modelReady?'IA local ativa · confira as sugestões':'Modo guiado · processamento local';
  get('marcusLoadModel').textContent=s.modelReady?'IA local ativa':'Ativar IA local';
  send.disabled=disabled;inp.disabled=disabled;fileInput.disabled=disabled;dialog.querySelector('label[for=marcusFileInput]').setAttribute('aria-disabled',String(disabled));record.disabled=disabled||(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)&&!s.recorder;consent.disabled=s.busy;
  get('marcusReset').disabled=s.busy;
  get('marcusReview').disabled=s.busy||!!s.preCaptureId||!MARCUS_GOALS.includes(s.goal)||!Object.keys(s.fields).length;
  get('marcusManual').disabled=s.busy;
  if(admin){const pre=get('marcusSavePre');pre.hidden=!(s.goal==='vender'&&(s.fields.ownerName||s.fields.name));pre.disabled=s.busy||!s.consent||!!s.preCaptureId;}
  const recording=s.recorder?.state==='recording';record.querySelector('span').textContent=recording?'Parar':'Áudio';record.setAttribute('aria-label',recording?'Parar gravação':'Gravar áudio');record.title=recording?'Parar gravação':'Gravar áudio';record.classList.toggle('recording',recording);
 }
 function addFiles(items){
  const list=Array.from(items||[]);
  for(const item of list){if(s.files.length>=3){s.status='Limite de 3 arquivos por mensagem.';break;}const mime=item.type.split(';')[0].toLowerCase();if(!MARCUS_MIMES.has(mime)||!item.size){s.status='Formato não compatível. Use JPG, PNG, WebP, PDF ou áudio MP3/M4A/WAV/OGG/WebM.';continue;}if((mime!=='application/pdf'&&item.size>MARCUS_SMALL_LIMIT)||s.files.reduce((n,f)=>n+f.size,0)+item.size>MARCUS_LIMIT){s.status='Limite: 6 MB por imagem/áudio e 220 MB de anexos por mensagem. Divida arquivos maiores.';continue;}if(mime==='application/pdf'&&item.size>40*1024*1024&&!confirm('PDF grande: a leitura local pode demorar ou falhar em celulares com pouca memória. Continuar?'))continue;s.files.push(item);}
  draw();
 }
 const resizeInput=()=>{inp.style.height='auto';inp.style.height=Math.min(100,Math.max(40,inp.scrollHeight))+'px';};
 inp.value=s.input;inp.oninput=()=>{s.input=inp.value;resizeInput();};consent.onchange=()=>{s.consent=consent.checked;draw();};
 dialog.querySelector('.marcus-attachment').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!fileInput.disabled){e.preventDefault();fileInput.click();}};
 fileInput.onchange=()=>{if(active()&&s.consent&&!s.busy)addFiles(fileInput.files);fileInput.value='';};
 record.onclick=async()=>{
  if(!active()||!s.consent||s.busy)return;
  if(s.recorder?.state==='recording'){marcusStopRecording(s);return;}
  try{
   s.discardAudio=false;const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!active()){stream.getTracks().forEach(t=>t.stop());return;}
   const supported=['audio/webm','audio/mp4','audio/ogg'].find(m=>MediaRecorder.isTypeSupported?.(m));
   const recorder=new MediaRecorder(stream,supported?{mimeType:supported}:undefined);s.recorder=recorder;s.recordStream=stream;let chunks=[];
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(s.recordTimer)clearTimeout(s.recordTimer);s.recorder=null;s.recordStream=null;if(!active()||s.discardAudio)return;const mime=(recorder.mimeType||'audio/webm').split(';')[0];const ext=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';const file=new File(chunks,'Gravação.'+ext,{type:mime});s.status='Áudio gravado. Envie quando estiver pronto.';addFiles([file]);};
   recorder.start();s.recordTimer=setTimeout(()=>marcusStopRecording(s),120000);s.status='Gravando áudio. Toque em Parar para concluir.';draw();
  }catch(e){marcusStopRecording(s,true);s.status='Microfone indisponível. Você pode anexar um áudio ou digitar.';draw();}
 };
 async function savePreference(next){
  if(!admin||!active()||s.busy)return;
  const prior={...marcusPreferences};marcusPreferences=next;s.busy=true;draw();
  try{
   const db=await backend();await db.saveMarcusPreferences(next);
   marcusPreferences=next;marcusPreferencesLoaded=true;marcusUpdatePublicButtons();
   s.available=next.enabled;
   if(!next.enabled){s.modelReady=false;const media=marcusMedia?await marcusMedia:null;await media?.releaseLocalMedia();s.status='Assistente desativado. Formulário e voz continuam disponíveis.';}
   else s.status='Assistente disponível no modo local. Comece com um exemplo sem dados sensíveis.';
  }catch{marcusPreferences=prior;s.status='Não foi possível salvar a configuração. Tente novamente.';}
  finally{s.busy=false;if(active())draw();}
 }
 if(admin){
  get('marcusEnabled').onchange=()=>{const enabled=get('marcusEnabled').checked;savePreference({enabled,publicEnabled:enabled&&marcusPreferences.publicEnabled});};
  get('marcusPublicEnabled').onchange=()=>{const enabled=get('marcusPublicEnabled').checked;if(enabled&&!confirm('Liberar a versão experimental aos clientes? Eles poderão precisar baixar modelos grandes e usar dispositivos compatíveis.')){draw();return;}savePreference({enabled:true,publicEnabled:enabled});};
 }
 const progress=message=>{if(active()){s.status=message;status.textContent=message;}};
 get('marcusLoadModel').onclick=async()=>{
  if(!active()||s.busy||!s.available||!s.consent)return;
  if(!confirm('O modelo de linguagem será baixado para este dispositivo (aproximadamente 500–800 MB). Use Wi-Fi. Não há cobrança por uso de API; pode demorar ou não funcionar em alguns celulares. Continuar?'))return;
  s.busy=true;s.status='Carregando o modelo de código aberto…';draw();
  try{const media=await loadMarcusMedia();s.modelReady=await media.initTextModel(progress);if(active())s.status=s.modelReady?'IA local pronta para sugestões adicionais.':'Modelo indisponível; modo guiado mantido.';}
  catch{if(active()){s.modelReady=false;s.status='O modelo não funcionou neste dispositivo. O modo guiado permanece disponível.';}}
  finally{s.busy=false;if(active())draw();}
 };
 get('marcusForm').onsubmit=async e=>{
  e.preventDefault();if(!active()||s.busy||!s.available||!s.consent)return;
  if(s.recorder?.state==='recording'){s.status='Pare a gravação antes de enviar.';draw();return;}
  const text=inp.value.trim(),selected=[...s.files];if(!text&&!selected.length){s.status='Digite uma mensagem ou anexe um material.';draw();return;}
  s.busy=true;s.status='';draw();
  try{
   const core=await loadMarcusCore();
   let warnings=[],failed=[],materials=[];
   if(selected.length){
    const media=await loadMarcusMedia();
    const r=await media.readMaterials(selected,progress);
    warnings=r.warnings||[];failed=r.failed||[];materials=r.materials||[];const pages=materials.filter(m=>m.pages).reduce((n,m)=>n+m.pages,0);if(pages)warnings.unshift(pages+' páginas verificadas.');
   }
   if(!active())return;
   if(!text.trim()&&!materials.some(m=>m.text.trim())){s.status='Não encontrei conteúdo legível. '+failed.map(f=>f.name+': '+f.error).join(' | ');return;}
   const g=s.goal||core.inferGoal(text,''),mode=g==='comprar'||g==='investir'?'buyer':'seller';
   let hints={};try{if(text)hints=extractVoiceFields(text,mode,s.fields.city||'Rio Verde');}catch{}
   let result=core.deterministicExtract({goal:s.goal,fields:s.fields,question:s.question,skipped:s.skipped,text,hints});
   const initialCount=Object.keys(s.fields).length;
   if(materials.length){
    for(const item of materials){try{const found=extractVoiceFields(item.text,mode,s.fields.city||'Rio Verde');if(found.development)item.hints={development:found.development};}catch{}}
    result=core.mergeMaterials(result,materials);
   }
   // Nunca envie um catálogo de várias unidades ao modelo nem trate uma tabela antiga como disponibilidade atual.
   const modelText=core.materialModelText(text,materials);
   if(s.modelReady&&modelText&&!result.materialBlocked&&!core.isStructuredIntake(text)){
    try{const media=await loadMarcusMedia();if(media.textModelReady()){progress('IA local conferindo as informações…');const extra=await media.runTextModel(core.localModelPrompt(result.goal,result.fields,s.question,modelText),progress);if(extra)result=core.combineLocalModel(result,modelText,extra);}}
    catch{warnings.push('IA adicional indisponível; a extração guiada foi mantida.');s.modelReady=false;}
   }
   const added=Object.keys(result.fields).length-initialCount;
   result.message=[added>0?'Identifiquei '+added+' '+(added===1?'novo campo.':'novos campos.'):'',result.message].filter(Boolean).join(' ');
   if(!active())return;
   if(!result||typeof result.fields!=='object')throw Error('Resposta incompleta.');
   if(MARCUS_GOALS.includes(result.goal))s.goal=result.goal;
   s.fields=marcusCleanFields(result.fields,s.goal);s.skipped=Array.isArray(result.skipped)?result.skipped.filter(k=>Object.hasOwn(MARCUS_LABELS,k)):[];
   const next=result.next&&typeof result.next.text==='string'?result.next:null;
   s.question=next?.key||'';s.quick=core.questionOptions(s.question);
   s.messages.push({role:'user',text:[text,...selected.map(f=>'Anexo: '+f.name)].filter(Boolean).join('\n')});
   const msg=typeof result.message==='string'?result.message.trim().slice(0,400):'';
   s.messages.push({role:'assistant',text:[msg,next?.text||(!result.materialBlocked?core.intakeMessage(s.goal,s.fields,s.skipped):'')].filter(Boolean).join('\n\n')});
   s.status=[...warnings,...failed.map(f=>f.name+': '+f.error)].join(' | ');s.files=failed.map(f=>f.file);s.input='';inp.value='';resizeInput();
   if(s.admin){
    try{const db=await backend();await db.saveMarcusDraft({goal:s.goal,fields:s.fields,skipped:s.skipped,question:s.question,next:next?.text||''});if(active())s.status=[s.status,'Rascunho privado salvo. Revise a ficha para concluir.'].filter(Boolean).join(' | ');}
    catch{if(active())s.status='Campos identificados, mas o rascunho não foi salvo. Você ainda pode revisar a ficha.';}
   }
  }catch(e){if(active())s.status='Não foi possível analisar. Seu texto e anexos continuam aqui: tente novamente ou use o formulário manual.';}
  finally{s.busy=false;if(active())draw();}
 };
 get('marcusReset').onclick=async()=>{if(s.busy)return;if((s.messages.length>1||Object.keys(s.fields).length||s.input||s.files.length)&&!confirm('Iniciar nova conversa e descartar o rascunho atual?'))return;marcusStopRecording(s,true);if(admin){s.busy=true;draw();try{const db=await backend();await db.deleteMarcusDraft();}catch{if(active()){s.busy=false;s.status='Não foi possível limpar o rascunho. Tente novamente.';draw();}return;}s.busy=false;if(!active())return;}marcusSession=marcusNewSession(goal,admin);dialog.close();openMarcus(goal);};
 function review(manual=false){
  if(s.busy||s.preCaptureId)return;const g=MARCUS_GOALS.includes(s.goal)?s.goal:goal||'atendimento';const seed=marcusReviewSeed(s.fields,g);
  if(seed.notes?.length>2000){s.status='As observações ultrapassam o limite de 2.000 caracteres. Revise o rascunho antes de transferir.';draw();return;}
  if(s.input||s.files.length){if(!confirm('Há uma mensagem ou material ainda não analisado. Abrir a ficha com os dados já identificados?'))return;}
  marcusStopRecording(s,true);marcusSession=null;dialog.close();if(g==='atendimento')start(g);else start(g,null,admin&&g==='comprar','ai',seed);
 }
 if(admin)get('marcusSavePre').onclick=async()=>{
  if(!active()||s.busy||!s.consent||s.preCaptureId)return;
  if(s.input.trim()||s.files.length){s.status='Envie ou remova o material pendente antes de salvar.';draw();return;}
  const data=marcusPreCapturePayload(s.fields);
  if(data.notes.length>2000){s.status='As observações ultrapassam 2.000 caracteres. Use a ficha para revisar.';draw();return;}
  s.busy=true;draw();
  try{
   const db=await backend();s.preCaptureId=await db.savePreCapture(data);
   let draftCleared=true;try{await db.deleteMarcusDraft();}catch{draftCleared=false;}
   s.status='Pré-captação salva na lista privada. Nada publicado.'+(draftCleared?'':' Rascunho não apagado; evite salvá-lo novamente.');
   s.messages.push({role:'assistant',text:'Pré-captação salva. Você pode complementar os dados pela lista privada.'});
   if(typeof reloadAdminData==='function')await reloadAdminData().catch(()=>{});
   toast('Pré-captação salva.');
  }catch{if(!s.preCaptureId)s.status='Não foi possível salvar a pré-captação. Tente novamente.';}
  finally{s.busy=false;if(active())draw();}
 };
 get('marcusManual').onclick=()=>review(true);get('marcusReview').onclick=()=>review();
 get('marcusClose').onclick=()=>{if(s.busy){if(!confirm('Interromper a análise? O rascunho salvo será preservado.'))return;marcusMedia?.then(m=>m.releaseLocalMedia()).catch(()=>{});s.modelReady=false;}dialog.close();};
 dialog.oncancel=e=>{if(s.busy){e.preventDefault();s.status='Aguarde a análise em andamento.';draw();}};
 dialog.onclose=()=>{marcusStopRecording(s,true);if(marcusSession===s&&s.preCaptureId){marcusSession=null;}else if(marcusSession===s&&s.busy){marcusSequence++;s.busy=false;}};
 dialog.showModal();draw();
 (async()=>{try{const db=await backend();
  if(restoreDraft){
   try{const saved=await db.loadMarcusDraft();if(active()&&saved&&(!goal||saved.goal===goal)&&saved.fields){if(MARCUS_GOALS.includes(saved.goal))s.goal=saved.goal;s.fields=marcusCleanFields(saved.fields,s.goal);s.skipped=Array.isArray(saved.skipped)?saved.skipped.filter(k=>Object.hasOwn(MARCUS_LABELS,k)):[];const core=await loadMarcusCore();if(active()){s.question=core.nextQuestion(s.goal,s.fields,s.skipped)?.key||'';s.messages.push({role:'assistant',text:'Retomei seu rascunho privado. '+core.intakeMessage(s.goal,s.fields,s.skipped)});s.quick=core.questionOptions(s.question);draw();}}}catch{/* formulário manual permanece acessível */}
  }
  await refreshMarcusPreferences();if(!active())return;s.available=marcusPreferencesLoaded&&marcusPreferences.enabled&&(admin||marcusPreferences.publicEnabled);if(marcusMedia){const media=await marcusMedia;s.modelReady=media.textModelReady();}s.status=s.available?'Assistente local disponível. '+(s.consent?'Envie um texto ou material.':'Autorize a leitura para começar.'):'Assistente desativado ou indisponível. O cadastro manual continua funcionando.';}catch{if(active())s.status='Assistente indisponível. O formulário manual continua funcionando.';}finally{if(active())draw();}})();
}

// O fluxo de colagem fica dentro do formulário, independente do chat experimental.
const MARCUS_INLINE_DEBT=['balance','installment','remaining','creditor','arrears','balanceDate','transfer','correction','installmentPaid','installmentTotal','balloonAmount','balloonPaid','balloonTotal'];
const MARCUS_INLINE_AGIO=['installmentPaid','installmentTotal','balloonAmount','balloonPaid','balloonTotal'];
function marcusInlinePatch(current,raw,keys){
 const selected=Object.fromEntries(keys.filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
 const seed=marcusReviewSeed(selected,'vender');
 delete seed.consent;delete seed.publicConsent;
 const finance=seed.financial||current.financial||'',isDebt=['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(finance);
 if(seed.financial&&current.financial&&seed.financial!==current.financial){
  if(current.value&&!seed.value)return {error:'A situação financeira mudou. Desmarque-a ou confirme também o novo valor pedido para não confundir preço e ágio.'};
  if(MARCUS_INLINE_DEBT.some(k=>current[k]&&!Object.hasOwn(seed,k)))return {error:'Já há condições financeiras preenchidas. Confirme-as manualmente antes de alterar a situação financeira.'};
 }
 if(Object.hasOwn(seed,'value')&&raw.financial&&raw.financial!==finance)return {error:'Confirme a situação financeira sugerida ou desmarque o valor pedido para não confundir preço e ágio.'};
 if(MARCUS_INLINE_DEBT.some(k=>Object.hasOwn(seed,k))&&(!isDebt||raw.financial&&raw.financial!==finance))return {error:'Selecione a situação financeira correta (ou desmarque os campos de saldo e parcelas) antes de aplicar.'};
 if(MARCUS_INLINE_AGIO.some(k=>Object.hasOwn(seed,k))&&finance!=='Ágio / cessão de direitos')return {error:'As quantidades de parcelas e balões do ágio precisam de uma situação financeira compatível. Confira ou desmarque esses campos.'};
 if(seed.area&&(seed.type||current.type)==='Apartamento'){seed.notes=[seed.notes,'Área construída informada: '+seed.area+' m²'].filter(Boolean).join('\n');delete seed.area;}
 if(seed.notes&&current.notes&&seed.notes!==current.notes)seed.notes=[current.notes,...seed.notes.split('\n').filter(line=>!current.notes.split('\n').includes(line))].join('\n');
 if(seed.notes?.length>2000)return {error:'As observações combinadas excedem 2.000 caracteres. Desmarque parte das sugestões ou revise as observações.'};
 return {patch:seed};
}
function mountMarcusInline(form,options){
 const root=document.createElement('section');root.className='inline-intake';root.setAttribute('aria-label','Preenchimento inteligente');
 root.innerHTML=`<button class="inline-intake-trigger" type="button" id="intakePasteToggle" aria-expanded="false" aria-controls="intakePastePanel"><span class="inline-intake-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="11" height="16" rx="2"/><path d="M10 9h5m-5 4h5M4 16V7a2 2 0 0 1 2-2M18 2v4m-2-2h4"/></svg></span><span><strong>Colar informações</strong><small>Texto, contrato, PDF ou foto</small></span><span class="inline-intake-chevron" aria-hidden="true">⌄</span></button>
 <div id="intakePastePanel" class="inline-intake-panel" hidden>
 <label for="intakePasteText">Cole os dados do imóvel</label><textarea id="intakePasteText" rows="5" maxlength="250000" placeholder="Cole uma conversa do WhatsApp, descrição do imóvel ou informações de um contrato…"></textarea>
 <div class="inline-intake-upload"><label for="intakePasteFiles" class="inline-intake-file-label">Anexar documento ou foto</label><input id="intakePasteFiles" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" multiple aria-label="Anexar documento ou foto"><small>Até 3 arquivos · PDF, JPG, PNG ou WebP</small></div>
 <div id="intakePasteFilesList" class="inline-intake-files"></div>
 <p class="inline-intake-privacy">A leitura é feita no seu dispositivo. O documento não será enviado nem anexado ao cadastro. Use somente materiais autorizados.</p>
 <button id="intakeInterpret" type="button" class="dark-action">Interpretar texto ou documento</button>
 <p id="intakePasteStatus" class="inline-intake-status" role="status" aria-live="polite"></p>
 <div id="intakePasteReview" class="inline-intake-review" hidden><h3>Confira os dados identificados</h3><p>Selecione os campos que deseja preencher. Dados já preenchidos com valores diferentes ficam desmarcados.</p><div id="intakePasteSuggestions"></div><button id="intakeApply" type="button" class="dark-action">Completar automaticamente os campos</button></div>
 </div>`;
 form.prepend(root);
 const q=id=>root.querySelector('#'+id),toggle=q('intakePasteToggle'),panel=q('intakePastePanel'),input=q('intakePasteText'),pick=q('intakePasteFiles'),list=q('intakePasteFilesList'),interpret=q('intakeInterpret'),status=q('intakePasteStatus'),review=q('intakePasteReview'),suggestions=q('intakePasteSuggestions'),apply=q('intakeApply');
 let files=[],result={},busy=false,version=0;
 const active=()=>root.isConnected&&options.active();
 const setStatus=t=>{if(active())status.textContent=t;};
 const invalidate=()=>{version++;result={};review.hidden=true;suggestions.replaceChildren();status.textContent='';};
 function updateFiles(){
  list.replaceChildren();
  for(const [i,f] of files.entries()){
   const b=document.createElement('button');b.type='button';b.className='inline-intake-chip';b.textContent=f.name+' ×';b.setAttribute('aria-label','Remover '+f.name);b.disabled=busy;b.onclick=()=>{files.splice(i,1);invalidate();updateFiles();};list.append(b);
  }
 }
 function setBusy(on){busy=on;input.disabled=pick.disabled=interpret.disabled=toggle.disabled=on;apply.disabled=on||getSelected().length===0;root.setAttribute('aria-busy',String(on));interpret.textContent=on?'Interpretando…':'Interpretar texto ou documento';updateFiles();}
 toggle.onclick=()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)input.focus();};
 input.addEventListener('input',invalidate);
 pick.onchange=()=>{
  if(busy)return;invalidate();const warnings=[];
  for(const file of Array.from(pick.files||[])){
   const mime=String(file.type||'').toLowerCase();
   if(files.length>=3){warnings.push('Limite de 3 arquivos.');break;}
   if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(mime)||!file.size){warnings.push('Formato não compatível: '+file.name);continue;}
   if(file.size>(mime==='application/pdf'?40*1024*1024:6*1024*1024)||files.reduce((n,f)=>n+f.size,0)+file.size>40*1024*1024){warnings.push('Arquivo muito grande: '+file.name+'. Limite de 40 MB no total e 6 MB por imagem.');continue;}
   if(files.some(f=>f.name===file.name&&f.size===file.size&&f.lastModified===file.lastModified))continue;
   files.push(file);
  }
  pick.value='';updateFiles();setStatus(warnings.join(' '));
 };
 const display=(k,v)=>['value','balance','installment','balloonAmount','arrears','condoFee','iptu'].includes(k)?Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):v;
 const getSelected=()=>[...suggestions.querySelectorAll('input:checked')].map(e=>e.dataset.field);
 const refreshApply=()=>{apply.disabled=busy||getSelected().length===0;};
 function show(fields,warnings){
  result=fields;const current=options.current();suggestions.replaceChildren();
  const rows=Object.entries(fields);
  for(const [k,v] of rows){
   const row=document.createElement('label');row.className='inline-intake-row';
   const box=document.createElement('input');box.type='checkbox';box.dataset.field=k;
   const existing=current[k],different=existing!==undefined&&String(existing).trim()!==''&&String(existing)!==v;
   const finance=fields.financial||current.financial;
   const incompatible=MARCUS_INLINE_DEBT.includes(k)&&!['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(finance)||MARCUS_INLINE_AGIO.includes(k)&&finance!=='Ágio / cessão de direitos';
   box.checked=!different&&!incompatible;box.onchange=refreshApply;
   const content=document.createElement('span'),label=document.createElement('strong'),val=document.createElement('span');label.textContent=MARCUS_LABELS[k]||k;val.textContent=display(k,v);content.append(label,val);
   if(different||incompatible){const info=document.createElement('small');info.textContent=different?'Já preenchido: '+display(k,existing):'Requer situação financeira compatível';content.append(info);}
   row.append(box,content);suggestions.append(row);
  }
  review.hidden=!rows.length;refreshApply();setStatus([rows.length?rows.length+' campos identificados. Revise antes de aplicar.':'Nenhum dado claro encontrado. Tente outro documento ou cole o texto.',...warnings].join(' '));
 }
 interpret.onclick=async()=>{
  if(busy||!active())return;
  if(!input.value.trim()&&!files.length){setStatus('Cole algum texto ou anexe um arquivo antes de interpretar.');input.focus();return;}
  invalidate();const token=version;setBusy(true);setStatus('Analisando as informações…');
  try{
   const core=await loadMarcusCore();let materials=[],warnings=[];
   if(files.length){
    const media=await loadMarcusMedia();
    const r=await media.readMaterials([...files],message=>{if(active()&&token===version)setStatus(message);});
    materials=r.materials||[];warnings=[...(r.warnings||[]),...(r.failed||[]).map(f=>f.name+': '+f.error)];
    const pages=materials.reduce((n,m)=>n+(m.pages||0),0);if(pages)warnings.unshift(pages+' páginas verificadas.');
   }
   if(!active()||token!==version)return;
   const extracted=core.inlineIntakeExtract(input.value,materials);
   setBusy(false);show(extracted.fields,[...warnings,...extracted.warnings]);
  }catch{if(active()&&token===version){setBusy(false);setStatus('Não consegui interpretar agora. Seus materiais continuam aqui; tente novamente ou preencha manualmente.');}}
  finally{if(active()&&token===version)setBusy(false);}
 };
 apply.onclick=()=>{
  if(busy||!active())return;
  const current=options.current(),keys=getSelected();
  if(!keys.length)return;
  // Se houve preenchimento manual depois da interpretação, confirme novamente a substituição.
  const conflicts=keys.filter(k=>current[k]!==undefined&&String(current[k]).trim()!==''&&String(current[k])!==result[k]&&k!=='notes');
  if(conflicts.length&&!confirm('Substituir os campos já preenchidos: '+conflicts.map(k=>MARCUS_LABELS[k]).join(', ')+'?'))return;
  const prepared=marcusInlinePatch(current,result,keys);
  if(prepared.error){setStatus(prepared.error);return;}
  const changed=options.apply(prepared.patch);
  if(changed!==false){files=[];input.value='';invalidate();}
 };
 root.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName!=='TEXTAREA'&&e.target.tagName!=='BUTTON'&&e.target.type!=='checkbox'&&e.target.type!=='file')e.preventDefault();};
}

// Calculadora de venda por m². A área usada é explícita; o valor manual continua editável.
function capturePriceM2(area,rate){
 const a=Number(area),r=Number(rate);
 if(!Number.isFinite(a)||!Number.isFinite(r)||a<=0||r<=0||a*r>1e9)return '';
 return String(Math.round((a*r+Number.EPSILON)*100)/100);
}
function mountCapturePriceM2(form,state,options={}){
 const price=form.elements.value,finance=form.elements.financial,anchor=options.anchor||form.elements.iptu?.closest('.field');
 if(!price||!finance||!anchor)return null;
 const root=document.createElement('section');root.className='capture-price-m2';root.setAttribute('aria-label','Cálculo por metro quadrado');
 root.innerHTML=`<div class="capture-price-m2-head"><strong>Calcular valor por m²</strong><small>O valor manual permanece disponível.</small></div><div class="capture-price-m2-grid">
 <label class="field"><span>Área utilizada</span><select id="captureM2Basis"><option value="landArea">Metragem do imóvel (m²)</option><option value="area">Área construída (m²)</option></select></label>
 <label class="field"><span>Valor do m² (R$)</span><input id="captureM2Rate" type="text" data-brl inputmode="decimal" autocomplete="off" placeholder="0,00"></label>
 <div class="capture-price-m2-total"><span>Valor calculado</span><strong id="captureM2Total">—</strong><small id="captureM2Formula"></small></div>
 <button id="captureM2Apply" type="button" class="dark-action" disabled>Confirmar e usar valor</button>
 </div><div id="captureM2ModeWrap" class="capture-price-m2-mode" hidden><label class="field"><span>O valor calculado representa</span><select id="captureM2Mode"><option value="pedido">Valor pedido (sem saldo devedor)</option><option value="integral">Valor integral do imóvel (inclui saldo)</option></select></label><div id="captureM2Transfer" class="capture-price-m2-transfer"></div></div><p id="captureM2Status" class="capture-price-m2-status" role="status"></p><button type="button" id="captureM2Manual" class="subtle-btn" hidden>Manter valor manual</button>`;
 if(options.prefix)root.innerHTML=root.innerHTML.replace(/id="captureM2/g,'id="'+options.prefix);
 anchor.after(root);const q=id=>root.querySelector('#'+(options.prefix?id.replace('captureM2',options.prefix):id)),basis=q('captureM2Basis'),rate=q('captureM2Rate'),total=q('captureM2Total'),formula=q('captureM2Formula'),apply=q('captureM2Apply'),status=q('captureM2Status'),manual=q('captureM2Manual'),modeWrap=q('captureM2ModeWrap'),mode=q('captureM2Mode'),transfer=q('captureM2Transfer');
 const isDebtType=f=>['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(f);
 const currency=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 basis.value=state.basis||(Number(form.elements.landArea?.value)>0?'landArea':Number(form.elements.area?.value)>0?'area':'landArea');rate.value=brlDisplay(state.rate||'');mode.value=state.mode||'pedido';bindBRL(root);
 const current=()=>{
  const el=form.elements[basis.value],a=el&&!el.disabled&&!el.closest('[hidden]')?el.value:'',r=brlCanonical(rate.value),value=capturePriceM2(a,r),financial=finance.value,debt=isDebtType(financial),destination=debt?mode.value:'pedido';
  const balance=destination==='integral'?brlCanonical(form.elements.balance?.value):'';
  const difference=value!==''&&balance!==''?Math.round((Number(value)-Number(balance))*100)/100:NaN;
  const applyValue=destination==='integral'?(Number.isFinite(difference)&&difference>0?String(difference):''):value;
  return {a,r,value,applyValue,basis:basis.value,financial,debt,destination,balance};
 };
 const changed=()=>{const v=current(),p=state.applied;return !!(p&&(p.basis!==v.basis||p.a!==v.a||p.r!==v.r||p.financial!==v.financial||p.destination!==v.destination||p.balance!==v.balance)&&brlCanonical(price.value)===p.applyValue);};
 function refresh(){
  const builtOption=basis.querySelector('option[value=area]');builtOption.disabled=form.elements.area?.disabled===true;
  if(builtOption.disabled&&basis.value==='area')basis.value='landArea';
  state.basis=basis.value;state.rate=brlCanonical(rate.value);state.mode=mode.value;const v=current();
  total.textContent=v.value?currency(v.value):'—';
  formula.textContent=v.value?Number(v.a).toLocaleString('pt-BR',{maximumFractionDigits:2})+' m² × '+currency(v.r):'Informe a área e o valor do m².';
  modeWrap.hidden=!v.debt;
  const agio=v.financial==='Ágio / cessão de direitos',fieldLabel=agio?'Valor do ágio':'Valor pedido';
  mode.options[0].textContent=fieldLabel+' (sem saldo devedor)';
  transfer.textContent=v.debt&&v.value&&v.applyValue?fieldLabel+' a preencher: '+currency(v.applyValue)+(v.destination==='integral'?' (saldo '+currency(v.balance)+' deduzido).':' (saldo devedor separado).'):'';
  apply.disabled=!v.applyValue;
  const stale=changed();manual.hidden=!stale;
  if(stale)status.textContent='A área, preço por m², saldo ou condição mudou. Confirme novamente ou mantenha manualmente após conferir.';
  else if(v.value&&v.debt&&v.destination==='integral'&&v.balance==='')status.textContent='Informe o saldo devedor atual na ficha para deduzir do valor integral.';
  else if(v.value&&v.debt&&v.destination==='integral'&&!v.applyValue)status.textContent='O saldo deve ser menor que o valor integral para calcular um valor pedido positivo. Confira o saldo ou use a opção manual.';
  else if(state.applied&&brlCanonical(price.value)===state.applied.applyValue)status.textContent='Valor confirmado na ficha. Você ainda pode alterá-lo manualmente.';
  else if(v.value&&v.debt)status.textContent='Escolha se o cálculo representa o valor pedido ou o valor integral com saldo devedor. Confira antes de confirmar.';
  else if(v.value)status.textContent='Confira o cálculo e confirme para usar este valor na ficha.';
  else status.textContent='';
 }
 rate.addEventListener('input',refresh);basis.addEventListener('change',refresh);mode.addEventListener('change',refresh);
 form.addEventListener('input',e=>{if([form.elements.area,form.elements.landArea,form.elements.balance,price].includes(e.target)){if(e.target===price&&state.applied&&brlCanonical(price.value)!==state.applied.applyValue)state.applied=null;refresh();}});
 finance.addEventListener('change',refresh);form.elements.type?.addEventListener('change',refresh);
 apply.onclick=()=>{const v=current();if(!v.applyValue)return;price.value=brlDisplay(v.applyValue);state.applied=v;price.dispatchEvent(new Event('input',{bubbles:true}));refresh();};
 manual.onclick=()=>{state.applied=null;refresh();price.focus();};
 refresh();
 return {validate:()=>changed()?'Confira o valor após a alteração do cálculo por m²: confirme o novo valor ou escolha manter manualmente.':''};
}
