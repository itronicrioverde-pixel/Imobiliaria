'use strict';
const MARCUS_LABELS={
 name:'Nome',phone:'WhatsApp',type:'Tipo',city:'Cidade',district:'Bairro',development:'Empreendimento',address:'Endereço',cep:'CEP',block:'Quadra',lot:'Lote',floor:'Andar / unidade',builder:'Construtora',
 rooms:'Dormitórios',suites:'Suítes',bathrooms:'Banheiros',livingRooms:'Salas',kitchens:'Cozinhas',laundries:'Lavanderias',parking:'Vagas',area:'Área construída (m²)',landArea:'Metragem (m²)',occupancy:'Ocupação',furnished:'Mobília',condition:'Conservação',features:'Diferenciais',
 financial:'Situação financeira',value:'Valor informado (R$)',balance:'Saldo devedor (R$)',installment:'Parcela (R$)',installmentPaid:'Parcelas pagas',installmentTotal:'Parcelas contratadas',remaining:'Parcelas restantes',balloonAmount:'Balão (R$)',balloonPaid:'Balões pagos',balloonTotal:'Balões contratados',creditor:'Credor',arrears:'Atrasos (R$)',balanceDate:'Data do saldo',correction:'Índice de correção',transfer:'Cessão',condoFee:'Condomínio (R$)',iptu:'IPTU (R$)',docs:'Documentação',permuta:'Permuta',entry:'Entrada (R$)',payment:'Pagamento',objective:'Objetivo',relationship:'Vínculo',notes:'Observações'
};
const MARCUS_GOALS=['vender','comprar','investir'];
const MARCUS_MIMES=new Set(['image/jpeg','image/png','image/webp','application/pdf','audio/mpeg','audio/mp3','audio/x-m4a','audio/mp4','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/flac','audio/3gpp']);
const MARCUS_LIMIT=6*1024*1024;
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
 const sellerOnly=new Set(['address','cep','block','lot','floor','builder','occupancy','condition','financial','balance','installment','installmentPaid','installmentTotal','remaining','balloonAmount','balloonPaid','balloonTotal','creditor','arrears','balanceDate','correction','transfer','condoFee','iptu','docs','permuta','relationship']);
 const buyerOnly=new Set(['entry','payment','objective']);
 for(const [k,v] of Object.entries(raw)){
  if(!Object.hasOwn(MARCUS_LABELS,k)||typeof v!=='string'||goal==='vender'&&buyerOnly.has(k)||goal!=='vender'&&sellerOnly.has(k))continue;
  const value=v.trim().slice(0,['notes','features'].includes(k)?2000:200);
  if(!value)continue;
  if(['rooms','suites','bathrooms','livingRooms','kitchens','laundries','parking','area','landArea','value','balance','installment','installmentPaid','installmentTotal','remaining','balloonAmount','balloonPaid','balloonTotal','arrears','condoFee','iptu','entry'].includes(k)&&(!/^\d+(?:\.\d+)?$/.test(value)||Number(value)>1e9))continue;
  out[k]=value;
 }
 return {...out,consent:false,publicConsent:false};
}
function marcusCleanFields(raw,goal){
 if(!MARCUS_GOALS.includes(goal))return Object.fromEntries(Object.entries(raw||{}).filter(([k,v])=>Object.hasOwn(MARCUS_LABELS,k)&&typeof v==='string'&&v.length<=2000));
 const {consent,publicConsent,...fields}=marcusSafeSeed(raw,goal);return fields;
}
function marcusNewSession(goal,admin){return {admin,goal:MARCUS_GOALS.includes(goal)?goal:'',fields:{},skipped:[],question:goal?'':'goal',messages:[{role:'assistant',text:goal==='vender'?'Vamos cadastrar seu imóvel. Conte o que sabe ou envie uma foto, PDF ou áudio. Vou perguntando o que faltar.':'Olá! Conte o que você quer cadastrar. Posso ler textos, fotos, PDFs e áudios e ajudar a preencher a ficha.'}],files:[],input:'',consent:false,available:false,busy:false,status:'Verificando disponibilidade…',recorder:null,recordStream:null};}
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
 dialog.innerHTML=`<div class="marcus-shell"><header class="marcus-header"><div class="marcus-brand"><span class="marcus-symbol" aria-hidden="true">✦</span><div><h2 id="marcusTitle">MARCUS</h2><p>Assistente de captação</p></div></div><button type="button" class="close-round" id="marcusClose" aria-label="Fechar assistente">×</button></header><div class="marcus-body"><div class="marcus-conversation" role="log" aria-live="polite" id="marcusMessages"></div><details class="marcus-progress"><summary>Ficha em preenchimento <span id="marcusCount"></span></summary><dl id="marcusFields"></dl><p class="check-note">Sugestões para conferir. Nenhum dado foi publicado.</p></details></div><div class="marcus-bottom"><label class="marcus-consent"><input type="checkbox" id="marcusConsent"> Autorizo a leitura local de informações e anexos para preencher esta ficha. Os campos identificados podem ser salvos no rascunho privado do administrador. Não envie documentos pessoais, senhas ou dados sem autorização.</label>${admin?'<div class="marcus-settings"><label><input type="checkbox" id="marcusEnabled"> Ativar assistente</label><label><input type="checkbox" id="marcusPublicEnabled"> Liberar para clientes</label></div>':''}<div class="marcus-local-mode"><span id="marcusMode">Modo guiado local (sem API paga)</span><button type="button" class="subtle-btn" id="marcusLoadModel" title="Modelo de linguagem de código aberto; download inicial de aproximadamente 500–800 MB">Ativar IA local</button></div><div id="marcusFiles" class="marcus-files"></div><form id="marcusForm"><label class="marcus-sr" for="marcusInput">O que deseja cadastrar?</label><textarea id="marcusInput" rows="2" maxlength="3500" placeholder="Escreva ou envie um material…"></textarea><div class="marcus-toolbar"><label class="marcus-tool" for="marcusFileInput" title="Anexar foto, PDF ou áudio" aria-label="Anexar foto, PDF ou áudio"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/></svg><span>Anexar</span></label><input id="marcusFileInput" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/*" multiple hidden><button type="button" id="marcusRecord" class="marcus-tool" aria-label="Gravar áudio"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></svg><span>Áudio</span></button><button type="submit" id="marcusSend" class="marcus-send">Enviar <span aria-hidden="true">↑</span></button></div></form><p id="marcusStatus" class="marcus-status" role="status"></p><div class="marcus-actions"><button type="button" class="subtle-btn" id="marcusReset">Nova conversa</button><button type="button" class="subtle-btn" id="marcusManual">Formulário manual</button><button type="button" class="dark-action" id="marcusReview">Revisar ficha</button></div></div></div>`;
 const get=k=>dialog.querySelector('#'+k),messages=get('marcusMessages'),inp=get('marcusInput'),files=get('marcusFiles'),consent=get('marcusConsent'),status=get('marcusStatus'),send=get('marcusSend'),record=get('marcusRecord'),fileInput=get('marcusFileInput');
 const active=()=>dialog.open&&marcusSession===s&&marcusSequence===token&&s.admin===(isAdmin===true);
 function draw(){
  messages.replaceChildren();
  for(const m of s.messages){const div=document.createElement('div');div.className='marcus-message '+(m.role==='user'?'marcus-user':'marcus-assistant');div.textContent=m.text;messages.append(div);}
  if(s.busy){const div=document.createElement('div');div.className='marcus-message marcus-assistant marcus-thinking';div.textContent='Analisando as informações…';messages.append(div);}
  messages.scrollTop=messages.scrollHeight;
  get('marcusCount').textContent=Object.keys(s.fields).length+' campo(s)';
  const fields=get('marcusFields');fields.replaceChildren();
  for(const [k,v] of Object.entries(s.fields)){const term=document.createElement('dt'),val=document.createElement('dd');term.textContent=MARCUS_LABELS[k]||k;val.textContent=v;fields.append(term,val);}
  if(!fields.children.length){const e=document.createElement('div');e.className='check-note';e.textContent='Nenhum campo identificado ainda.';fields.append(e);}
  files.replaceChildren();s.files.forEach((f,i)=>{const chip=document.createElement('button');chip.type='button';chip.className='marcus-chip';chip.textContent=f.name+' ×';chip.setAttribute('aria-label','Remover '+f.name);chip.disabled=s.busy;chip.onclick=()=>{s.files.splice(i,1);draw();};files.append(chip);});
  consent.checked=s.consent;status.textContent=s.status||'';
  const disabled=s.busy||!s.available||!s.consent;
  if(admin){get('marcusEnabled').checked=marcusPreferences.enabled;get('marcusEnabled').disabled=s.busy||!marcusPreferencesLoaded;get('marcusPublicEnabled').checked=marcusPreferences.publicEnabled&&marcusPreferences.enabled;get('marcusPublicEnabled').disabled=s.busy||!marcusPreferencesLoaded||!marcusPreferences.enabled;}
  get('marcusLoadModel').disabled=disabled||s.modelReady===true;
  get('marcusMode').textContent=s.modelReady?'IA de código aberto ativa (local)':'Modo guiado local (sem API paga)';
  get('marcusLoadModel').textContent=s.modelReady?'IA local ativa':'Ativar IA local';
  send.disabled=disabled;inp.disabled=disabled;fileInput.disabled=disabled;record.disabled=disabled||(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)&&!s.recorder;consent.disabled=s.busy;
  get('marcusReset').disabled=s.busy;
  get('marcusReview').disabled=s.busy||!MARCUS_GOALS.includes(s.goal)||!Object.keys(s.fields).length;
  get('marcusManual').disabled=s.busy;
  record.querySelector('span').textContent=s.recorder?.state==='recording'?'Parar':'Áudio';
 }
 function addFiles(items){
  const list=Array.from(items||[]);
  for(const item of list){if(s.files.length>=3){s.status='Limite de 3 arquivos por mensagem.';break;}const mime=item.type.split(';')[0].toLowerCase();if(!MARCUS_MIMES.has(mime)||!item.size){s.status='Formato não compatível. Use JPG, PNG, WebP, PDF ou áudio MP3/M4A/WAV/OGG/WebM.';continue;}if(s.files.reduce((n,f)=>n+f.size,0)+item.size>MARCUS_LIMIT){s.status='O limite total é 6 MB por mensagem.';continue;}s.files.push(item);}
  draw();
 }
 inp.value=s.input;inp.oninput=()=>{s.input=inp.value;};consent.onchange=()=>{s.consent=consent.checked;draw();};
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
   let raw=text,warnings=[],failed=[];
   if(selected.length){
    const media=await loadMarcusMedia();
    const r=await media.readMaterials(selected,progress);
    raw=[text,r.text].filter(Boolean).join('\n\n');warnings=r.warnings||[];failed=r.failed||[];
   }
   if(!active())return;
   if(!raw.trim()){s.status='Não encontrei conteúdo legível. '+failed.map(f=>f.name+': '+f.error).join(' | ');return;}
   const g=s.goal||core.inferGoal(raw,''),mode=g==='comprar'||g==='investir'?'buyer':'seller';
   let hints={};try{hints=extractVoiceFields(raw,mode,s.fields.city||'Rio Verde');}catch{}
   let result=core.deterministicExtract({goal:s.goal,fields:s.fields,question:s.question,skipped:s.skipped,text:raw,hints});
   if(s.modelReady){
    try{const media=await loadMarcusMedia();if(media.textModelReady()){progress('IA local analisando o texto…');const extra=await media.runTextModel(core.localModelPrompt(result.goal,result.fields,s.question,raw),progress);if(extra)result=core.combineLocalModel(result,raw,extra);else warnings.push('A IA não retornou sugestões adicionais; mantive os dados seguros do modo guiado.');}}
    catch{warnings.push('O modelo local não respondeu; mantive o modo guiado.');s.modelReady=false;}
   }
   if(!active())return;
   const db=await backend();
   if(!result||typeof result.fields!=='object')throw Error('Resposta incompleta.');
   if(MARCUS_GOALS.includes(result.goal))s.goal=result.goal;
   s.fields=marcusCleanFields(result.fields,s.goal);s.skipped=Array.isArray(result.skipped)?result.skipped.filter(k=>Object.hasOwn(MARCUS_LABELS,k)):[];
   const next=result.next&&typeof result.next.text==='string'?result.next:null;
   s.question=next?.key||'';
   s.messages.push({role:'user',text:[text,...selected.map(f=>'Anexo: '+f.name)].filter(Boolean).join('\n')});
   const msg=typeof result.message==='string'?result.message.trim().slice(0,400):'';
   s.messages.push({role:'assistant',text:[msg,next?.text||'Já posso preparar a ficha para revisão. Se quiser, envie mais informações.'].filter(Boolean).join('\n\n')});
   s.status=[...warnings,...failed.map(f=>f.name+': '+f.error)].join(' | ');s.files=failed.map(f=>f.file);s.input='';inp.value='';
   if(s.admin){
    try{await db.saveMarcusDraft({goal:s.goal,fields:s.fields,skipped:s.skipped,question:s.question,next:next?.text||''});if(active())s.status=[s.status,'Rascunho privado salvo. Revise a ficha para concluir.'].filter(Boolean).join(' | ');}
    catch{if(active())s.status='Campos identificados, mas o rascunho não foi salvo. Você ainda pode revisar a ficha.';}
   }
  }catch(e){if(active())s.status='Não foi possível analisar. Seu texto e anexos continuam aqui: tente novamente ou use o formulário manual.';}
  finally{s.busy=false;if(active())draw();}
 };
 get('marcusReset').onclick=async()=>{if(s.busy)return;if((s.messages.length>1||Object.keys(s.fields).length||s.input||s.files.length)&&!confirm('Iniciar nova conversa e descartar o rascunho atual?'))return;marcusStopRecording(s,true);if(admin){s.busy=true;draw();try{const db=await backend();await db.deleteMarcusDraft();}catch{if(active()){s.busy=false;s.status='Não foi possível limpar o rascunho. Tente novamente.';draw();}return;}s.busy=false;if(!active())return;}marcusSession=marcusNewSession(goal,admin);dialog.close();openMarcus(goal);};
 function review(manual=false){
  if(s.busy)return;const g=MARCUS_GOALS.includes(s.goal)?s.goal:goal||'atendimento';const seed=marcusSafeSeed(s.fields,g);
  if(s.input||s.files.length){if(!confirm('Há uma mensagem ou material ainda não analisado. Abrir a ficha com os dados já identificados?'))return;}
  marcusStopRecording(s,true);marcusSession=null;dialog.close();if(g==='atendimento')start(g);else start(g,null,admin&&g==='comprar','ai',seed);
 }
 get('marcusManual').onclick=()=>review(true);get('marcusReview').onclick=()=>review();
 get('marcusClose').onclick=()=>{if(s.busy){if(!confirm('Interromper a análise? O rascunho salvo será preservado.'))return;marcusMedia?.then(m=>m.releaseLocalMedia()).catch(()=>{});s.modelReady=false;}dialog.close();};
 dialog.oncancel=e=>{if(s.busy){e.preventDefault();s.status='Aguarde a análise em andamento.';draw();}};
 dialog.onclose=()=>{marcusStopRecording(s,true);if(marcusSession===s&&s.busy){marcusSequence++;s.busy=false;}};
 dialog.showModal();draw();
 (async()=>{try{const db=await backend();
  if(restoreDraft){
   try{const saved=await db.loadMarcusDraft();if(active()&&saved&&(!goal||saved.goal===goal)&&saved.fields){if(MARCUS_GOALS.includes(saved.goal))s.goal=saved.goal;s.fields=marcusCleanFields(saved.fields,s.goal);s.skipped=Array.isArray(saved.skipped)?saved.skipped.filter(k=>Object.hasOwn(MARCUS_LABELS,k)):[];s.question=typeof saved.question==='string'?saved.question:'';s.messages.push({role:'assistant',text:'Retomei seu rascunho privado. '+(typeof saved.next==='string'?saved.next:'')});draw();}}catch{/* formulário manual permanece acessível */}
  }
  await refreshMarcusPreferences();if(!active())return;s.available=marcusPreferencesLoaded&&marcusPreferences.enabled&&(admin||marcusPreferences.publicEnabled);if(marcusMedia){const media=await marcusMedia;s.modelReady=media.textModelReady();}s.status=s.available?'Assistente local disponível. Autorize a leitura para começar.':'Assistente desativado ou indisponível. O cadastro manual continua funcionando.';}catch{if(active())s.status='Assistente indisponível. O formulário manual continua funcionando.';}finally{if(active())draw();}})();
}
