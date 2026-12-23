// Ligação do site com o banco (Cloud Firestore) e o login do painel (Firebase Authentication).
// Visitantes só conseguem ENVIAR cadastros e LER a vitrine pública.
// Os dados pessoais dos clientes (pasta incomingLeads) só podem ser lidos pelo usuário admin.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc,
  collection, query, where, serverTimestamp, writeBatch, runTransaction, onSnapshot, deleteField,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import {
  getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';

// Testes locais: abra com ?emulador em 127.0.0.1 para usar os emuladores do Firebase.
const EMULATOR = ['127.0.0.1', 'localhost'].includes(location.hostname)
  && new URLSearchParams(location.search).has('emulador');

const app = initializeApp({
  apiKey: 'AIzaSyANWVbK9NJOfEM_qwNYU5xT3wQG--ryyU8',
  authDomain: 'imobiliario-e62c6.firebaseapp.com',
  projectId: EMULATOR ? 'demo-imobiliaria' : 'imobiliario-e62c6',
  appId: '1:788466586624:web:311afd2fd8372ef4bf34e5',
});
const db = getFirestore(app);
const auth = getAuth(app);
if (EMULATOR) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

// O usuário "admin" do painel. O mesmo e-mail está nas regras do banco (firestore.rules).
export const ADMIN_EMAIL = 'admin@captacaoimobi.web.app';

/* ------------------------------ Login do painel ------------------------------ */

function toEmail(user) {
  const u = String(user || '').trim().toLowerCase();
  if (u.includes('@')) return u;
  return u === 'admin' ? ADMIN_EMAIL : `${u}@captacaoimobi.web.app`;
}

export async function login(user, password) {
  try {
    const cred = await signInWithEmailAndPassword(auth, toEmail(user), String(password || ''));
    if (cred.user.email !== ADMIN_EMAIL) {
      await signOut(auth);
      throw Object.assign(new Error('Este usuário não tem acesso ao painel.'), { friendly: true });
    }
    return cred.user;
  } catch (error) {
    if (error.friendly) throw error;
    const code = String(error.code || '');
    if (code.includes('too-many-requests')) throw new Error('Muitas tentativas. Espere alguns minutos e tente de novo.');
    if (code.includes('network')) throw new Error('Sem conexão. Confira a internet e tente de novo.');
    if (code.includes('operation-not-allowed') || code.includes('configuration-not-found')) {
      throw new Error('O login por senha ainda não foi ativado no Firebase (Authentication > Email/Senha).');
    }
    throw new Error('Usuário ou senha incorretos.');
  }
}

export const logout = () => signOut(auth);

// MARCUS local: só configurações e campos de rascunho usam o Firestore; não há API de IA.
export async function loadMarcusPreferences(){
  const snapshot=await getDoc(doc(db,'config','marcusLocal'));
  const p=snapshot.exists()?snapshot.data():{};
  return {enabled:p.enabled!==false,publicEnabled:p.publicEnabled===true};
}
export async function saveMarcusPreferences(p){
  await auth.authStateReady();
  if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso restrito.');
  await setDoc(doc(db,'config','marcusLocal'),{enabled:p.enabled===true,publicEnabled:p.enabled===true&&p.publicEnabled===true});
}
export async function loadMarcusDraft(){
  await auth.authStateReady();const user=auth.currentUser;
  if(user?.email!==ADMIN_EMAIL)return null;
  const snap=await getDoc(doc(db,'marcusDrafts',user.uid));
  if(!snap.exists())return null;
  try{return JSON.parse(snap.data().payloadJson);}catch{return null;}
}
export async function saveMarcusDraft(draft){
  await auth.authStateReady();const user=auth.currentUser;
  if(user?.email!==ADMIN_EMAIL)throw Error('Acesso restrito.');
  const payloadJson=JSON.stringify(draft);
  if(new TextEncoder().encode(payloadJson).length>12000)throw Error('Rascunho muito grande.');
  await setDoc(doc(db,'marcusDrafts',user.uid),{payloadJson,updatedAt:serverTimestamp()});
}
export async function deleteMarcusDraft(){
  await auth.authStateReady();const user=auth.currentUser;
  if(user?.email!==ADMIN_EMAIL)throw Error('Acesso restrito.');
  await deleteDoc(doc(db,'marcusDrafts',user.uid));
}
export function watchAdmin(callback) {
  return onAuthStateChanged(auth, user => callback(!!user && user.email === ADMIN_EMAIL));
}

/* --------------------------- Cadastro do formulário --------------------------- */

const detailFields = [
  'type', 'segment', 'city', 'district', 'development', 'cep', 'address', 'number',
  'block', 'lot', 'rooms', 'suites', 'bathrooms', 'livingRooms', 'kitchens',
  'laundries', 'parking', 'floor', 'occupancy', 'furnished', 'condition',
  'builder', 'area', 'landArea', 'features', 'financial', 'value', 'balance',
  'installment', 'remaining', 'installmentPaid', 'installmentTotal', 'balloonAmount', 'balloonPaid', 'balloonTotal', 'creditor', 'arrears', 'balanceDate', 'transfer',
  'correction', 'condoFee', 'iptu', 'docs', 'permuta', 'entry', 'payment',
  'objective', 'notes', 'relationship',
];

export async function sendLead(form, pendingId = '') {
  const name = String(form.name || '').trim();
  const phone = String(form.phone || '').trim();
  const goal = String(form.goal || '');
  if (name.length < 2 || name.length > 120 || !/^[\d\s()+-]{10,22}$/.test(phone)
    || phone.replace(/\D/g, '').length < 10 || !['comprar', 'vender', 'investir'].includes(goal)
    || form.consent !== true) {
    throw Object.assign(new Error('Confira nome, telefone e a autorização de contato.'), { friendly: true });
  }
  const details = {};
  for (const field of detailFields) {
    const value = form[field];
    if (value === undefined || value === null || value === '') continue;
    details[field] = String(value).slice(0, field === 'notes' || field === 'features' ? 2000 : 200);
  }
  details.publicConsent = form.publicConsent === true;
  if (goal === 'comprar' && form.waitingProperty === true) {
    await auth.authStateReady();
    if(auth.currentUser?.email===ADMIN_EMAIL) details.waitingProperty = true;
  }
  if (pendingId) details.origin = 'Pré-captação convertida pelo corretor';
  const detailsJson = JSON.stringify(details);
  if (new TextEncoder().encode(detailsJson).length > 16000) {
    throw Object.assign(new Error('O cadastro ficou grande demais. Diminua as observações e tente de novo.'), { friendly: true });
  }
  const leadId = crypto.randomUUID();
  const leadRef = doc(db, 'incomingLeads', leadId);
  await auth.authStateReady();
  const source = auth.currentUser?.email === ADMIN_EMAIL ? 'admin-v52' : 'site-v52';
  const payload = {name, phone, goal, detailsJson, consent: true, source, createdAt: serverTimestamp()};
  if (pendingId) {
    await auth.authStateReady();
    if(auth.currentUser?.email!==ADMIN_EMAIL || goal!=='vender')throw Error('Conversão não autorizada.');
    const pendingRef=doc(db,'preCaptures',pendingId);
    await runTransaction(db,async tx=>{
      const pending=await tx.get(pendingRef);
      if(!pending.exists())throw Object.assign(Error('O cadastro pendente já foi convertido ou removido.'),{friendly:true});
      tx.set(leadRef,payload);
      tx.delete(pendingRef);
    });
  } else await setDoc(leadRef,payload);
  return leadId;
}

/* ------------------------- Cadastros (somente o admin) ------------------------- */

function leadBase(x) {
  if (x.record && typeof x.record === 'object' && !Array.isArray(x.record)) return {...x.record};
  try {const raw=JSON.parse(x.detailsJson || '{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?{...raw}:{};}catch{return {};}
}
function leadFromDoc(snap) {
  const x = snap.data();
  const base=leadBase(x);
  const created = x.createdAt?.toDate?.()?.toISOString?.() || base.created || '';
  // A origem v52 fica no documento, fora do JSON enviado pelo visitante.
  // Nos registros anteriores, reaproveita a origem histórica quando conhecida.
  const legacySite = ['site-v50','site-v51'].includes(x.source) && (!base.origin || base.origin === 'Site');
  const receivedFromSite = x.source === 'site-v52' || legacySite;
  const origin = x.source === 'site-v52' ? 'Site' : x.source === 'admin-v52' ? (base.origin || 'Cadastro do corretor') : (base.origin || (legacySite ? 'Site' : 'Cadastro manual'));
  // O estado da fila depende somente da origem do cadastro e do registro confiável
  // salvo pelo administrador, nunca dos campos enviados pelo visitante.
  const adminRecord=x.record&&typeof x.record==='object'&&!Array.isArray(x.record)?x.record:null;
  const storedStage=adminRecord?.status||'Nova captação';
  const incomingReviewed=receivedFromSite&&(adminRecord?.incomingReviewed===true||!['Nova captação','Aguardando atendimento'].includes(storedStage));
  const status=receivedFromSite
    ? incomingReviewed?(storedStage==='Aguardando atendimento'?'Nova captação':storedStage):'Aguardando atendimento'
    : (base.status==='Aguardando atendimento'?'Nova captação':base.status||'Nova captação');
  return {
    status: 'Nova captação', temperature: 'Não classificado', segment: 'A definir', city: 'Rio Verde',
    history: [], nextDate: '', nextAction: '', commission: '',
    ...base,
    origin, receivedFromSite, incomingReviewed, status,
    ...(x.source === 'site-v52' && !x.record ? {history:[]} : {}),
    registrationStatus: x.registrationStatus === 'Completo' ? 'Completo' : 'Incompleto',
    id: snap.id, name: x.name ?? base.name ?? '', phone: x.phone ?? base.phone ?? '', goal: x.goal ?? base.goal, created,
  };
}

// Lista privada de proprietários com captação ainda pendente.
export async function loadPreCaptures() {
  const snap=await getDocs(collection(db,'preCaptures'));
  return snap.docs.map(d=>({...d.data(),id:d.id}));
}
export async function savePreCapture(value) {
  await auth.authStateReady();
  if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso não autorizado.');
  const data={};
  for(const [key,limit] of Object.entries({name:120,phone:22,type:80,city:120,district:120,development:120,value:30,financial:80,landArea:30,permuta:10,nextDate:10,notes:2000,status:50}))data[key]=String(value[key]||'').trim().slice(0,limit);
  if(data.name.length<2||!['A contatar','Aguardando informações','Agendado'].includes(data.status))throw Object.assign(Error('Confira o nome e a situação da pré-captação.'),{friendly:true});
  if(data.phone&&!/^[\d\s()+-]{10,22}$/.test(data.phone))throw Object.assign(Error('Confira o telefone ou deixe o campo em branco.'),{friendly:true});
  if(['value','landArea'].some(k=>data[k]&&(!/^\d+(?:\.\d{1,2})?$/.test(data[k])||!Number.isFinite(Number(data[k]))||Number(data[k])<0)))throw Object.assign(Error('Confira o valor e a metragem.'),{friendly:true});
  if(!['','Quitado','Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora','A confirmar'].includes(data.financial)||!['','Sim','Não'].includes(data.permuta))throw Object.assign(Error('Confira a situação financeira e a permuta.'),{friendly:true});
  const ref=doc(db,'preCaptures',value.id||crypto.randomUUID());
  if(value.id)await updateDoc(ref,{...data,updatedAt:serverTimestamp()});
  else await setDoc(ref,{...data,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  return ref.id;
}
export async function deletePreCapture(id) {
  await auth.authStateReady();
  if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso não autorizado.');
  await deleteDoc(doc(db,'preCaptures',id));
}

export async function loadLeads() {
  const snap = await getDocs(collection(db, 'incomingLeads'));
  return snap.docs.map(leadFromDoc).sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

// A lista é privada e o observador só é iniciado após o login administrativo.
export function watchLeads(callback, onError) {
  if(auth.currentUser?.email!==ADMIN_EMAIL) throw Error('Acesso não autorizado.');
  return onSnapshot(collection(db,'incomingLeads'),{includeMetadataChanges:true},snap=>{
    callback(snap.docs.map(leadFromDoc).sort((a,b)=>String(b.created).localeCompare(String(a.created))),snap.metadata.fromCache);
  },onError);
}

const NOT_IN_RECORD = new Set(['id', 'created', 'publicPhotos', 'publicPhoto', 'photos', 'attachments', '_autoAddress', 'registrationStatus', 'receivedFromSite', '_photosLoaded']);
const clean = v => JSON.parse(JSON.stringify(v ?? null));

// Alteração isolada: preserva os dados privados e não modifica a publicação.
export async function setRegistrationStatus(id, status) {
  await auth.authStateReady();
  if (auth.currentUser?.email !== ADMIN_EMAIL || !['Completo', 'Incompleto'].includes(status)) {
    throw Error('Status inválido ou acesso não autorizado.');
  }
  await updateDoc(doc(db, 'incomingLeads', id), {
    registrationStatus: status, updatedAt: serverTimestamp(),
  });
}

export async function saveLead(r) {
  const record = {};
  for (const [k, v] of Object.entries(r)) if (!NOT_IN_RECORD.has(k) && v !== undefined) record[k] = v;
  const ref=doc(db,'incomingLeads',r.id);
  const payload=()=>({name:String(r.name||''),phone:String(r.phone||''),goal:r.goal||'vender',record:clean(record),updatedAt:serverTimestamp()});
  if(r.receivedFromSite===true){
    // Ao confirmar uma etapa fora da fila, a triagem fica registrada para que
    // uma captação aceita como Nova captação não reapareça após atualizar.
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists())throw Error('Cadastro não encontrado.');
      const current=leadFromDoc(snap);
      if(current.incomingReviewed&&record.status==='Aguardando atendimento')throw Object.assign(Error('Esta captação já saiu da fila. Feche e reabra a ficha.'),{friendly:true});
      record.incomingReviewed=current.incomingReviewed||record.status!=='Aguardando atendimento';
      tx.update(ref,payload());
    });
  }else await updateDoc(ref,payload());
}

// Inicia atendimento sem alterar publicação, fotos ou dados financeiros. A transação
// preserva os dados legados e evita duplicar anotações em cliques simultâneos.
export async function startLeadService(id) {
  await auth.authStateReady();
  if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso não autorizado.');
  const ref=doc(db,'incomingLeads',id);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists())return false;
    const lead=leadFromDoc(snap);
    if(!lead.receivedFromSite||lead.incomingReviewed||lead.status!=='Aguardando atendimento')return false;
    // Copia o conteúdo bruto para preservar inclusive campos históricos e anexos.
    const record=leadBase(snap.data());
    record.status='Em atendimento';
    record.incomingReviewed=true;
    record.history=[...(Array.isArray(lead.history)?lead.history:[]),{text:'Atendimento iniciado pelo corretor.',date:new Date().toISOString()}];
    tx.update(ref,{record:clean(record),updatedAt:serverTimestamp()});
    return true;
  });
}

// Cria uma unidade independente em uma única gravação, sem publicar ou copiar arquivos.
export async function duplicateLead(source) {
  await auth.authStateReady();
  if(auth.currentUser?.email !== ADMIN_EMAIL || source.goal !== 'vender')throw Error('Apenas o ADMIN pode duplicar imóveis.');
  const record={};
  const shared=['name','phone','relationship','type','city','development','district','address','cep','number','builder','segment','email'];
  for(const key of shared)if(source[key]!==undefined&&source[key]!==null)record[key]=String(source[key]).slice(0,200);
  Object.assign(record,{goal:'vender',status:'Nova captação',temperature:'Não classificado',publicConsent:false,listingPublished:false,featured:false,publicCategory:String(source.publicCategory||''),commission:'',nextDate:'',nextAction:'',origin:'Cadastro duplicado pelo corretor',history:[{text:'Cadastro duplicado. Revise as informações específicas da nova unidade.',date:new Date().toISOString()}]});
  const name=String(source.name||'').trim(),phone=String(source.phone||'').trim();
  if(name.length<2||name.length>120||phone.length<10||phone.length>22)throw Error('Confira nome e telefone do proprietário.');
  const leadId=crypto.randomUUID();
  await setDoc(doc(db,'incomingLeads',leadId),{name,phone,goal:'vender',detailsJson:'{}',consent:true,source:'admin-v52',createdAt:serverTimestamp(),record});
  return {...record,id:leadId,name,phone,created:new Date().toISOString(),receivedFromSite:false,publicPhotos:[],_photosLoaded:true};
}

export async function deleteLead(id) {
  await deleteDoc(doc(db, 'publicListings', id));
  await deletePhotos('listing:' + id);
  await deleteDoc(doc(db, 'incomingLeads', id));
}

/* ----------------------------------- Fotos ----------------------------------- */
// Cada foto é um documento da pasta "photos" (o plano gratuito não tem Storage).
// Visitantes só leem fotos marcadas como públicas.

async function photoDocs(owner, onlyPublic) {
  const filters = [where('owner', '==', owner)];
  if (onlyPublic) filters.push(where('public', '==', true));
  const snap = await getDocs(query(collection(db, 'photos'), ...filters));
  return snap.docs.sort((a, b) => (a.data().order ?? 0) - (b.data().order ?? 0));
}

export async function getPhotos(owner, onlyPublic = true) {
  return (await photoDocs(owner, onlyPublic)).map(d => d.data().src).filter(Boolean);
}

export async function replacePhotos(owner, photos, isPublic) {
  const old = await photoDocs(owner, false);
  const same = old.length === photos.length && old.every((d, i) => d.data().src === photos[i]);
  if (same) {
    for (const d of old) if (d.data().public !== !!isPublic) await updateDoc(d.ref, { public: !!isPublic });
    return;
  }
  // Um documento antigo é reutilizado uma única vez, inclusive se as fotos forem idênticas.
  const reused = new Set();
  for (let i = 0; i < photos.length; i++) {
    const existing = old.find(d => !reused.has(d.id) && d.data().src === photos[i]);
    if (existing) {
      reused.add(existing.id);
      await updateDoc(existing.ref, { order: i, public: !!isPublic });
    } else {
      await setDoc(doc(collection(db, 'photos')), { owner, order: i, src: photos[i], public: !!isPublic, createdAt: serverTimestamp() });
    }
  }
  for (const d of old) if (!reused.has(d.id)) await deleteDoc(d.ref);
}

async function deletePhotos(owner) {
  for (const d of await photoDocs(owner, false)) await deleteDoc(d.ref);
}

/* ----------------------- Vitrine: imóveis captados ----------------------- */
// Lista positiva: características e condições do imóvel. Identificadores pessoais,
// documentos, observações internas e comissão não são copiados para a vitrine.
// Endereço, unidade e condições de saldo exigem autorização específica.
const PUBLIC_FIELDS = [
  'type', 'publicCategory', 'district', 'city', 'value', 'financial', 'rooms', 'suites',
  'bathrooms', 'livingRooms', 'kitchens', 'laundries', 'parking', 'landArea', 'area',
  'permuta', 'publicTitle', 'publicDescription',
  'development', 'condoFee', 'iptu', 'furnished', 'condition', 'builder', 'publicFeatures',
];

// Somente estados padronizados: nunca texto livre nem anexos em docs/ocupação.
const PUBLIC_OCCUPANCY=['Desocupado','Ocupado pelo proprietário','Locado','Em construção','Outro','Não se aplica'];
const PUBLIC_DOCS=['Matrícula / escritura regularizada','Contrato de compra e venda','Em regularização','Inventário'];
const PUBLIC_CORRECTION=['INCC','INCC-M','IPCA','IGP-M','CUB','TR','Sem correção'];
function correctionStatus(r){
 const v=String(r.correction||'').trim();
 return r.publicTermsConsent===true&&['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(r.financial)?PUBLIC_CORRECTION.find(x=>x.toLowerCase()===v.toLowerCase()):undefined;
}
function publicStatusFields(r){
  const out={};
  if(PUBLIC_OCCUPANCY.includes(r.occupancy))out.occupancy=r.occupancy;
  if(PUBLIC_DOCS.includes(r.docs))out.docs=r.docs;
  return out;
}
// Atualização de fichas existentes, sem republicar rascunhos nem tocar em fotos,
// título, preço, textos livres ou autorizações. Lê novamente a origem no servidor.
export async function refreshPublicListingStatus(id){
  await auth.authStateReady();
  if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso não autorizado.');
  return runTransaction(db,async tx=>{
    const leadRef=doc(db,'incomingLeads',id),listingRef=doc(db,'publicListings',id);
    const [lead,listing]=await Promise.all([tx.get(leadRef),tx.get(listingRef)]);
    const r=lead.exists()?leadFromDoc(lead):null;
    if(!listing.exists()||!r||r.goal!=='vender'||r.publicConsent!==true||r.listingPublished!==true||['Concluído','Arquivado'].includes(r.status))return false;
    const fields=publicStatusFields(r);
    tx.update(listingRef,{occupancy:fields.occupancy??deleteField(),docs:fields.docs??deleteField(),publicCorrection:correctionStatus(r)??deleteField(),updatedAt:serverTimestamp()});
    return true;
  });
}
// Dados do anúncio, nunca dados de contato, documentos ou observações privadas.
function publicDetailFields(r){
  const out={};
  const add=(target,key,max=200)=>{const v=r[key];if(v!==undefined&&v!==null&&String(v).trim()!=='')out[target]=String(v).trim().slice(0,max);};
  if(r.publicLocationConsent===true){
    add('publicAddress','address');add('publicNumber','number',40);
    const cep=String(r.cep||'').replace(/\D/g,'');if(cep.length===8)out.publicCep=cep.slice(0,5)+'-'+cep.slice(5);
    add('publicBlock','block',40);add('publicLot','lot',40);
  }
  if(r.publicUnitConsent===true)add('publicUnit','floor',80);
  if(r.publicTermsConsent===true&&['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(r.financial)){
    for(const [target,key] of [['publicBalance','balance'],['publicInstallment','installment'],['publicRemaining','remaining'],['publicInstallmentPaid','installmentPaid'],['publicInstallmentTotal','installmentTotal'],['publicBalloonAmount','balloonAmount'],['publicBalloonPaid','balloonPaid'],['publicBalloonTotal','balloonTotal']]){
      const v=r[key];if(v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)>=0)out[target]=String(Number(v));
    }
    if(/^\d{4}-\d{2}-\d{2}$/.test(String(r.balanceDate||'')))add('publicBalanceDate','balanceDate',10);
    if(['Sim','Não','Em análise','Não sei'].includes(r.transfer))add('publicTransfer','transfer',20);
    const correction=correctionStatus(r);if(correction)out.publicCorrection=correction;
  }
  return out;
}
const safeVideos = list => (Array.isArray(list) ? list : [])
  .filter(v => v && v.kind !== 'local' && typeof v.url === 'string')
  .map(v => ({ id: String(v.id), title: String(v.title || 'Vídeo').slice(0, 100), kind: String(v.kind), url: v.url }));

const safePhotoFrames = (frames, count) => Array.from({length:count},(_,i)=>{
  const v=Array.isArray(frames)?frames[i]||{}:{};
  const num=(x,f,min,max)=>typeof x==='number'&&Number.isFinite(x)?Math.min(max,Math.max(min,x)):f;
  return {fit:v.fit==='cover'?'cover':'contain',x:num(v.x,50,0,100),y:num(v.y,50,0,100),zoom:num(v.zoom,1,1,2)};
});
export async function syncListing(r, photos, publish) {
  const owner = 'listing:' + r.id;
  await replacePhotos(owner, photos, publish);
  if (!publish) {
    await deleteDoc(doc(db, 'publicListings', r.id));
    return;
  }
  const data = {};
  for (const k of PUBLIC_FIELDS) {
    const v = r[k];
    if (v === undefined || v === null || v === '') continue;
    data[k] = String(v).slice(0, ['publicDescription','publicFeatures'].includes(k) ? 2000 : 200);
  }
  Object.assign(data, publicStatusFields(r), publicDetailFields(r));
  data.featured = r.featured === true;
  data.cover = photos[0] || '';
  data.photoCount = photos.length;
  data.photoFrames = safePhotoFrames(r.photoFrames, photos.length);
  data.publicVideos = safeVideos(r.publicVideos);
  data.updatedAt = serverTimestamp();
  await setDoc(doc(db, 'publicListings', r.id), data);
}

/* ------------------------- Oportunidades manuais ------------------------- */

export async function loadOffers(all) {
  const ref = all ? collection(db, 'offers') : query(collection(db, 'offers'), where('published', '==', true));
  const snap = await getDocs(ref);
  return snap.docs.map(d => ({ ...d.data(), id: d.id, photo: d.data().cover || '' }))
    .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
}

export async function saveOffer(o, photos) {
  await replacePhotos('offer:' + o.id, photos, o.published === true);
  await setDoc(doc(db, 'offers', o.id), {
    title: String(o.title || '').slice(0, 100), type: String(o.type || ''), district: String(o.district || '').slice(0, 120),
    development: String(o.development || '').slice(0, 140),
    price: String(o.price || ''), condition: String(o.condition || '').slice(0, 140),
    description: String(o.description || '').slice(0, 1500), published: o.published === true,
    cover: photos[0] || '', photoCount: photos.length, photoFrames: safePhotoFrames(o.photoFrames, photos.length), publicVideos: safeVideos(o.publicVideos),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteOffer(id) {
  await deletePhotos('offer:' + id);
  await deleteDoc(doc(db, 'offers', id));
}

/* ------------------ Configuração do site, materiais e fachada ------------------ */

export async function loadAboutProfile() {
  const snapshot=await getDoc(doc(db,'config','aboutProfile'));
  return snapshot.exists()?snapshot.data():null;
}
export async function saveAboutProfile(profile) {
  await setDoc(doc(db,'config','aboutProfile'),clean(profile));
}

// Consulta pequena e periódica: não relê todos os imóveis/fotos.
export async function loadLaunchInventory(){
  const snap=await getDoc(doc(db,'config','site'));
  return snap.exists()?snap.data().projectInventory||{}:{};
}

export async function saveConfig(patch) {
  await setDoc(doc(db, 'config', 'site'), clean(patch), { merge: true });
}

export async function addMaterial(m) {
  const { id, ...rest } = m;
  await setDoc(doc(db, 'materials', id), { ...clean(rest), createdAt: serverTimestamp() });
}

export const removeMaterial = id => deleteDoc(doc(db, 'materials', id));

// Mantém imagens de alta resolução sem exceder 1 MiB por documento.
// As partes são gravadas antes da troca atômica da galeria publicada.
const FACADE_PART_SIZE = 600000;
const FACADE_MAX_SRC = 3600000;
const facadeDataUrl = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const facadePartRef = partId => doc(db, 'photos', partId);

// A lista publicada é uma referência ordenada no config/site. A galeria antiga
// continua legível; novas fotos são preparadas em documentos individuais antes
// de trocar a referência, sem limite artificial ou um enorme writeBatch.
async function facadeDocs(cfg, onlyPublic=true) {
  if(!Array.isArray(cfg?.photoIds))return photoDocs('facade',onlyPublic);
  const photos=[];
  // Grupos de leitura limitam a concorrência, não o número de imagens.
  for(let i=0;i<cfg.photoIds.length;i+=16){
    const part=await Promise.all(cfg.photoIds.slice(i,i+16).map(id=>getDoc(doc(db,'photos',id))));
    if(part.some(p=>!p.exists()||(onlyPublic&&p.data().public!==true)||!['facade','facade-indexed'].includes(p.data().owner)))throw Error('Galeria incompleta: recarregue o site.');
    photos.push(...part);
  }
  return photos;
}
async function loadFacadePhotos(cfg) {
  const photos = await facadeDocs(cfg,true);
  const result=[];
  for(let offset=0;offset<photos.length;offset+=8){
    const group=await Promise.all(photos.slice(offset,offset+8).map(async d => {
    const data = d.data();
    let src = data.src;
    if (Array.isArray(data.parts) && data.parts.length) {
      const parts = await Promise.all(data.parts.map(partId => getDoc(facadePartRef(partId))));
      if (parts.some((part, i) => !part.exists() || part.data().owner !== 'facade-part:' + d.id || part.data().order !== i || typeof part.data().src !== 'string')) {
        throw new Error('Galeria incompleta: recarregue o site.');
      }
      src = parts.map(part => part.data().src).join('');
      if (src.length !== data.srcLength || !facadeDataUrl.test(src)) throw new Error('Imagem da fachada incompleta.');
    }
    if (typeof src !== 'string') throw new Error('Imagem da fachada ausente.');
    return { id: d.id, name: data.name || 'Fachada', src };
    }));
    result.push(...group);
  }
  return result;
}

export async function saveFacades(items, cover) {
  await auth.authStateReady();
  if (auth.currentUser?.email !== ADMIN_EMAIL) {
    throw Object.assign(new Error('Sua sessão expirou. Entre novamente no ADMIN.'), { friendly: true });
  }
  if (!Array.isArray(items) || new Set(items.map(p => p.id)).size !== items.length || (cover !== 'original' && !items.some(p => p.id === cover))) {
    throw Object.assign(new Error('Galeria inválida. Confira as fotos e a capa selecionada.'), { friendly: true });
  }
  for (const p of items) {
    if (typeof p.id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(p.id) || p.id === 'original' ||
      typeof p.src !== 'string' || p.src.length > FACADE_MAX_SRC ||
      !(facadeDataUrl.test(p.src) || (p.id === 'fachada-anterior' && p.src === 'img/fachada-anterior.webp'))) {
      throw Object.assign(new Error('Imagem inválida ou acima do limite: ' + String(p.name || 'Fachada')), { friendly: true });
    }
  }
  const configRef=doc(db,'config','site');
  const cfg=await getDoc(configRef);
  const old=await facadeDocs(cfg.exists()?cfg.data().facades:null,false);
  const oldById=new Map(old.map(p=>[p.id,p]));
  const keep=new Set(items.map(p=>p.id));
  const removed=old.filter(p=>!keep.has(p.id));
  for (let i = 0; i < items.length; i++) {
    const p = items[i];
    const existing = oldById.get(p.id);
    // IDs imutáveis: reordenar ou escolher outra capa só altera a referência.
    if(existing&&existing.data().public===true)continue;
    const staged=existing||await getDoc(doc(db,'photos',p.id));
    if(staged.exists()&&staged.data().owner==='facade-indexed'&&staged.data().public===true)continue;
    const meta = { owner: 'facade-indexed', order: i, name: String(p.name || 'Fachada').slice(0, 120), public: true, createdAt: serverTimestamp() };
    if (p.src.length > FACADE_PART_SIZE) {
      const revision = doc(collection(db, 'photos')).id;
      const parts = [];
      const stage = writeBatch(db);
      for (let start = 0; start < p.src.length; start += FACADE_PART_SIZE) {
        const partId = 'facade-part-' + revision + '-' + parts.length;
        stage.set(facadePartRef(partId), { owner: 'facade-part:' + p.id, order: parts.length, src: p.src.slice(start, start + FACADE_PART_SIZE), public: true, createdAt: serverTimestamp() });
        parts.push(partId);
      }
      // Um lote por foto, até 3,6 MB de texto, bem abaixo dos 10 MiB.
      await stage.commit();
      meta.parts = parts;
      meta.srcLength = p.src.length;
    } else {
      meta.src = p.src;
    }
    await setDoc(doc(db, 'photos', p.id), meta);
  }
  // A troca da referência é atômica e não depende da soma dos tamanhos das fotos.
  await setDoc(configRef,{facades:{cover,saved:true,photoIds:items.map(p=>p.id)}},{merge:true});
  // Limpeza só após a publicação: falha de limpeza não invalida a galeria salva.
  for (const d of removed) {
    try{await deleteDoc(d.ref);}catch(error){console.warn('Não foi possível limpar uma foto antiga:',error);continue;}
    for (const partId of d.data().parts || []) {
      try { await deleteDoc(facadePartRef(partId)); } catch (error) { console.warn('Não foi possível limpar uma parte antiga da fachada:', error); }
    }
  }
}

/* ------------------------------ Dados públicos ------------------------------ */

export async function loadPublic() {
  const safe = p => p.catch(error => { console.warn('Falha ao carregar parte da vitrine:', error); return null; });
  const configPromise=safe(getDoc(doc(db,'config','site')));
  const [listings, offers, config, materials, facades] = await Promise.all([
    safe(getDocs(collection(db, 'publicListings'))),
    safe(loadOffers(false)),
    configPromise,
    safe(getDocs(collection(db, 'materials'))),
    configPromise.then(cfg=>cfg?safe(loadFacadePhotos(cfg.exists()?cfg.data().facades:null)):null),
  ]);
  return {
    listings: listings ? listings.docs.map(d => ({ ...d.data(), id: d.id })) : [],
    offers: offers || [],
    config: config?.exists() ? config.data() : {},
    materials: materials ? materials.docs.map(d => ({ ...d.data(), id: d.id })) : [],
    facades: config && facades ? facades : null,
  };
}

// Financeiro comercial: coleção privada, isolada dos dados da vitrine.
import {emptyFinance,validateFinance} from './finance-core.mjs';
async function assertFinanceAdmin(){
  await auth.authStateReady();if(auth.currentUser?.email!==ADMIN_EMAIL)throw Error('Acesso restrito ao administrador.');
}
export async function loadCommercialFinance(){
  await assertFinanceAdmin();const snap=await getDocs(collection(db,'commercialFinance'));
  if(snap.metadata.fromCache)throw Error('Financeiro indisponível offline.');
  return snap.docs.map(d=>({...d.data(),id:d.id}));
}
export async function saveCommercialFinance(id,record,expectedRevision=0){
  await assertFinanceAdmin();if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Cadastro inválido.');
  const keys=Object.keys(emptyFinance());const data=Object.fromEntries(keys.map(k=>[k,record[k]]));
  const issue=validateFinance(data,null);if(issue)throw Error(issue);
  const ref=doc(db,'commercialFinance',id);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref),revision=snap.exists()?Number(snap.data().revision||0):0;
    if(revision!==expectedRevision)throw Error('Outro dispositivo alterou o cálculo. Atualize os dados antes de editar novamente.');
    if(!snap.exists()&&!(await tx.get(doc(db,'incomingLeads',id))).exists())throw Error('Cadastro original não existe.');
    const next=revision+1;tx.set(ref,{...clean(data),revision:next,updatedAt:serverTimestamp()});return next;
  });
}
function validFinanceRate(v){return v===null||(Number.isSafeInteger(v)&&v>=0&&v<=10000);}
export async function loadFinanceDefaults(){
  await assertFinanceAdmin();const snap=await getDoc(doc(db,'commercialFinanceSettings','default'));
  if(snap.metadata.fromCache)throw Error('Taxas indisponíveis offline.');
  return snap.exists()?{rateBp:snap.data().rateBp,myBp:snap.data().myBp}:null;
}
export async function saveFinanceDefaults(r){
  await assertFinanceAdmin();if(!validFinanceRate(r.rateBp)||!validFinanceRate(r.myBp)||((r.rateBp===null)!==(r.myBp===null)))throw Error('Taxas inválidas.');
  await setDoc(doc(db,'commercialFinanceSettings','default'),{rateBp:r.rateBp,myBp:r.myBp,updatedAt:serverTimestamp()});
}

