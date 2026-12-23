// Testa as regras de segurança do banco no emulador (npm run test:rules).
// Se algum item falhar, a publicação automática é cancelada.
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';

const ADMIN = 'admin@captacaoimobi.web.app';
const env = await initializeTestEnvironment({
  projectId: 'demo-imobiliaria',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});

let ok = 0;
const check = async (label, promise) => { await promise; ok++; console.log('  ✓ ' + label); };

try {
  const visitor = env.unauthenticatedContext().firestore();
  const admin = env.authenticatedContext('uid-admin', { email: ADMIN, firebase: { sign_in_provider: 'password' } }).firestore();
  const stranger = env.authenticatedContext('uid-x', { email: 'qualquer@gmail.com', firebase: { sign_in_provider: 'password' } }).firestore();
  const fakeAdmin = env.authenticatedContext('uid-y', { email: ADMIN, firebase: { sign_in_provider: 'anonymous' } }).firestore();

  const leadId = '7dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45';
  const valid = {
    name: 'Pessoa de teste', phone: '(64) 99999-9999', goal: 'vender',
    detailsJson: '{"city":"Rio Verde"}', consent: true, source: 'site-v51', createdAt: serverTimestamp(),
  };

  console.log('Rascunhos privados do assistente:');
  const draft={payloadJson:JSON.stringify({goal:'vender',fields:{type:'Apartamento'}}),updatedAt:serverTimestamp()};
  await check('admin salva próprio rascunho',assertSucceeds(setDoc(doc(admin,'marcusDrafts','uid-admin'),draft)));
  await check('admin recupera o próprio rascunho',assertSucceeds(getDoc(doc(admin,'marcusDrafts','uid-admin'))));
  await check('visitante não lê rascunho',assertFails(getDoc(doc(visitor,'marcusDrafts','uid-admin'))));
  await check('outro usuário não lê rascunho',assertFails(getDoc(doc(stranger,'marcusDrafts','uid-admin'))));
  await check('visitante não grava rascunho',assertFails(setDoc(doc(visitor,'marcusDrafts','uid-admin'),draft)));
  await check('admin não grava rascunho de outro UID',assertFails(setDoc(doc(admin,'marcusDrafts','uid-x'),draft)));
  await check('rascunho rejeita arquivos ou campos extras',assertFails(setDoc(doc(admin,'marcusDrafts','uid-admin'),{...draft,attachment:'data:arquivo'})));
  await check('admin apaga próprio rascunho',assertSucceeds(deleteDoc(doc(admin,'marcusDrafts','uid-admin'))));

  console.log('Cadastros (dados pessoais):');
  await check('visitante envia cadastro válido', assertSucceeds(setDoc(doc(visitor, 'incomingLeads', leadId), valid)));
  await check('visitante NÃO lê o cadastro', assertFails(getDoc(doc(visitor, 'incomingLeads', leadId))));
  await check('visitante NÃO lista os cadastros', assertFails(getDocs(collection(visitor, 'incomingLeads'))));
  await check('visitante NÃO altera cadastro', assertFails(updateDoc(doc(visitor, 'incomingLeads', leadId), { name: 'X' })));
  await check('visitante NÃO apaga cadastro', assertFails(deleteDoc(doc(visitor, 'incomingLeads', leadId))));
  await check('cadastro com campo extra é recusado', assertFails(setDoc(doc(visitor, 'incomingLeads', '1dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), { ...valid, extra: 1 })));
  await check('cadastro sem autorização é recusado', assertFails(setDoc(doc(visitor, 'incomingLeads', '2dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), { ...valid, consent: false })));
  await check('outro usuário logado NÃO lê cadastros', assertFails(getDocs(collection(stranger, 'incomingLeads'))));
  await check('login falso com e-mail do admin NÃO lê', assertFails(getDocs(collection(fakeAdmin, 'incomingLeads'))));
  await check('admin lê os cadastros', assertSucceeds(getDocs(collection(admin, 'incomingLeads'))));
  await check('admin edita cadastro', assertSucceeds(updateDoc(doc(admin, 'incomingLeads', leadId), { record: { status: 'Em atendimento' } })));

  const copyId='9dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45';
  const privateCopy={...valid,record:{listingPublished:false,featured:false,publicConsent:false}};
  await check('visitante NÃO cria cadastro com registro administrativo',assertFails(setDoc(doc(visitor,'incomingLeads',copyId),privateCopy)));
  await check('ADMIN cria cópia privada',assertSucceeds(setDoc(doc(admin,'incomingLeads',copyId),privateCopy)));
  await check('visitante NÃO lê cadastro duplicado',assertFails(getDoc(doc(visitor,'incomingLeads',copyId))));

  // Origem reservada ao corretor: visitante não pode suprimir o alerta fingindo ser admin.
  const incomingId='3dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45';
  const manualId='4dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45';
  await check('visitante envia nova origem pública',assertSucceeds(setDoc(doc(visitor,'incomingLeads',incomingId),{...valid,source:'site-v52'})));
  await check('visitante NÃO envia origem reservada ao corretor',assertFails(setDoc(doc(visitor,'incomingLeads',manualId),{...valid,source:'admin-v52'})));
  await check('usuário comum NÃO envia origem reservada ao corretor',assertFails(setDoc(doc(stranger,'incomingLeads',manualId),{...valid,source:'admin-v52'})));
  await check('ADMIN envia cadastro com origem manual',assertSucceeds(setDoc(doc(admin,'incomingLeads',manualId),{...valid,source:'admin-v52'})));
  await check('visitante não inicia atendimento',assertFails(updateDoc(doc(visitor,'incomingLeads',incomingId),{record:{status:'Em atendimento'}})));


  console.log('Financeiro comercial (privado):');
  const fin={schema:1,label:'Teste financeiro',stage:'contratada',proposalCents:50000000,closedCents:50000000,rateBp:600,fixedGrossCents:null,myBp:4000,captorBp:2500,captorName:'Captador teste',expensesCents:50000,contractDate:'2026-01-01',notes:'',payments:[{id:'p1',date:'2026-01-15',amountCents:300000}],revision:1,updatedAt:serverTimestamp()};
  await check('visitante NÃO cria cálculo financeiro',assertFails(setDoc(doc(visitor,'commercialFinance',leadId),fin)));
  await check('admin salva cálculo financeiro privado',assertSucceeds(setDoc(doc(admin,'commercialFinance',leadId),fin)));
  await check('visitante NÃO lê cálculo',assertFails(getDoc(doc(visitor,'commercialFinance',leadId))));
  await check('usuário comum NÃO lista finanças',assertFails(getDocs(collection(stranger,'commercialFinance'))));
  await check('login falso com e-mail de admin NÃO lê finanças',assertFails(getDoc(doc(fakeAdmin,'commercialFinance',leadId))));
  await check('admin recupera cálculo',assertSucceeds(getDoc(doc(admin,'commercialFinance',leadId))));
  await check('taxa superior a 100% recusada',assertFails(updateDoc(doc(admin,'commercialFinance',leadId),{myBp:10001,revision:2,updatedAt:serverTimestamp()})));
  await check('revisão antiga recusada',assertFails(updateDoc(doc(admin,'commercialFinance',leadId),{notes:'antiga',revision:1,updatedAt:serverTimestamp()})));
  await check('admin atualiza cálculo com revisão nova',assertSucceeds(updateDoc(doc(admin,'commercialFinance',leadId),{notes:'Atualizado',revision:2,updatedAt:serverTimestamp()})));
  await check('visitante NÃO cria taxas padrão',assertFails(setDoc(doc(visitor,'commercialFinanceSettings','default'),{rateBp:600,myBp:4000,updatedAt:serverTimestamp()})));
  await check('admin salva taxas padrão privadas',assertSucceeds(setDoc(doc(admin,'commercialFinanceSettings','default'),{rateBp:600,myBp:4000,updatedAt:serverTimestamp()})));
  await check('visitante NÃO lê taxas padrão',assertFails(getDoc(doc(visitor,'commercialFinanceSettings','default'))));
  await check('admin NÃO apaga histórico financeiro',assertFails(deleteDoc(doc(admin,'commercialFinance',leadId))));

  console.log('Pré-captações privadas:');
  const pendingId='8dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45';
  const pending={name:'Proprietário pendente',phone:'',type:'',city:'Rio Verde',district:'',development:'',nextDate:'',notes:'Buscar dados',status:'A contatar',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  await check('visitante NÃO cria pré-captação',assertFails(setDoc(doc(visitor,'preCaptures',pendingId),pending)));
  await check('admin cria pré-captação sem telefone',assertSucceeds(setDoc(doc(admin,'preCaptures',pendingId),pending)));
  await check('visitante NÃO lê pré-captação',assertFails(getDoc(doc(visitor,'preCaptures',pendingId))));
  await check('outro usuário NÃO lista pré-captações',assertFails(getDocs(collection(stranger,'preCaptures'))));
  await check('admin lista pré-captações',assertSucceeds(getDocs(collection(admin,'preCaptures'))));
  await check('admin altera situação',assertSucceeds(updateDoc(doc(admin,'preCaptures',pendingId),{status:'Agendado',updatedAt:serverTimestamp()})));
  await check('admin salva dados financeiros opcionais',assertSucceeds(updateDoc(doc(admin,'preCaptures',pendingId),{value:'350000',financial:'Ágio / cessão de direitos',landArea:'450',permuta:'Sim',updatedAt:serverTimestamp()})));
  await check('visitante não altera dados de pré-captação',assertFails(updateDoc(doc(visitor,'preCaptures',pendingId),{value:'1',updatedAt:serverTimestamp()})));
  await check('status inválido é recusado',assertFails(updateDoc(doc(admin,'preCaptures',pendingId),{status:'Inválido',updatedAt:serverTimestamp()})));
  await check('admin remove pré-captação',assertSucceeds(deleteDoc(doc(admin,'preCaptures',pendingId))));

  console.log('Vitrine pública:');
  const listing = { type: 'Casa', publicCategory: 'residencial', district: 'Jardim Europa', city: 'Rio Verde', value: '500000', featured: false, cover: '', photoCount: 0, publicVideos: [], development: 'Residencial Teste', condoFee: '450', iptu: '1200', furnished: 'Semimobiliado', condition: 'Bom', occupancy:'Desocupado',docs:'Contrato de compra e venda' };
  await check('visitante NÃO publica imóvel', assertFails(setDoc(doc(visitor, 'publicListings', leadId), listing)));
  await check('admin NÃO publica nome/telefone na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, name: 'Pessoa', phone: '64999999999' })));
  await check('admin NÃO publica CPF na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), {...listing, cpf:'123.456.789-00'})));
  await check('admin NÃO publica texto privado em situação documental', assertFails(setDoc(doc(admin, 'publicListings', leadId), {...listing, docs:'Contrato de Pessoa com CPF 123.456.789-00'})));
  await check('admin NÃO publica ocupação com nome pessoal', assertFails(setDoc(doc(admin, 'publicListings', leadId), {...listing, occupancy:'Ocupado pelo cliente Fulano'})));
  await check('admin NÃO publica saldo devedor na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, balance: '100000' })));
  await check('admin NÃO publica quadra/lote na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, block: '3', lot: '12' })));
  await check('admin NÃO publica endereço na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, address: 'Rua X' })));
  await check('admin publica imóvel sem dados pessoais', assertSucceeds(setDoc(doc(admin, 'publicListings', leadId), listing)));
  await check('visitante vê a vitrine', assertSucceeds(getDocs(collection(visitor, 'publicListings'))));
  await check('ADMIN publica galeria acima de dez fotos',assertSucceeds(setDoc(doc(admin,'publicListings',leadId),{...listing,photoCount:13,photoFrames:Array.from({length:13},()=>({fit:'contain',x:50,y:50,zoom:1}))})));
  await check('regras ainda rejeitam enquadramento fora de lista',assertFails(setDoc(doc(admin,'publicListings',leadId),{...listing,photoFrames:'inválido'})));

  const extendedListing={...listing,builder:'Construtora Teste',publicFeatures:'Área de lazer',publicAddress:'Avenida Teste',publicNumber:'100',publicCep:'75912-500',publicUnit:'Andar 4',publicBalance:'100000',publicInstallment:'1500',publicCorrection:'INCC'};
  await check('endereço exato exige autorização específica',assertFails(setDoc(doc(admin,'publicListings',leadId),{...listing,publicAddress:'Avenida Teste'})));
  await check('unidade exige autorização específica',assertFails(setDoc(doc(admin,'publicListings',leadId),{...listing,publicUnit:'Andar 4'})));
  await check('saldo exige autorização específica',assertFails(setDoc(doc(admin,'publicListings',leadId),{...listing,publicBalance:'100000'})));
  await assertSucceeds(updateDoc(doc(admin,'incomingLeads',leadId),{'record.publicLocationConsent':true,'record.publicUnitConsent':true,'record.publicTermsConsent':true}));
  await check('ADMIN publica detalhes adicionais autorizados',assertSucceeds(setDoc(doc(admin,'publicListings',leadId),extendedListing)));
  await check('dados privados continuam proibidos',assertFails(setDoc(doc(admin,'publicListings',leadId),{...extendedListing,notes:'interno',email:'cliente@example.com'})));
  await check('visitante não consegue ler a ficha privada',assertFails(getDoc(doc(visitor,'incomingLeads',leadId))));
  await assertSucceeds(updateDoc(doc(admin,'incomingLeads',leadId),{'record.publicLocationConsent':false,'record.publicUnitConsent':false,'record.publicTermsConsent':false}));
  await check('ADMIN pode retirar detalhes adicionais',assertSucceeds(setDoc(doc(admin,'publicListings',leadId),listing)));

  console.log('Fotos e oportunidades:');
  await assertSucceeds(setDoc(doc(admin, 'photos', 'pub'), { owner: 'listing:1', public: true, src: 'x', order: 0 }));
  await assertSucceeds(setDoc(doc(admin, 'photos', 'priv'), { owner: 'listing:2', public: false, src: 'y', order: 0 }));
  await check('visitante vê foto pública', assertSucceeds(getDocs(query(collection(visitor, 'photos'), where('owner', '==', 'listing:1'), where('public', '==', true)))));
  await check('visitante NÃO vê foto não publicada', assertFails(getDoc(doc(visitor, 'photos', 'priv'))));
  await check('visitante NÃO lista todas as fotos', assertFails(getDocs(collection(visitor, 'photos'))));
  await check('visitante NÃO envia foto', assertFails(setDoc(doc(visitor, 'photos', 'z'), { owner: 'facade', public: true, src: 'z' })));
  await assertSucceeds(setDoc(doc(admin, 'offers', 'rascunho'), { title: 'R', published: false }));
  await assertSucceeds(setDoc(doc(admin, 'offers', 'pub'), { title: 'P', published: true }));
  await check('visitante NÃO vê oportunidade em rascunho', assertFails(getDoc(doc(visitor, 'offers', 'rascunho'))));
  await check('visitante vê oportunidades publicadas', assertSucceeds(getDocs(query(collection(visitor, 'offers'), where('published', '==', true)))));

  console.log('Configuração e materiais:');
  await check('visitante lê configuração', assertSucceeds(getDoc(doc(visitor, 'config', 'site'))));
  await check('visitante NÃO altera configuração', assertFails(setDoc(doc(visitor, 'config', 'site'), { x: 1 })));
  const profile={bio:'Perfil de teste',instagram:'https://www.instagram.com/perfil_teste/',videos:[]};
  await check('visitante NÃO edita perfil público',assertFails(setDoc(doc(visitor,'config','aboutProfile'),profile)));
  await check('admin salva perfil público',assertSucceeds(setDoc(doc(admin,'config','aboutProfile'),profile)));
  await check('visitante lê perfil público',assertSucceeds(getDoc(doc(visitor,'config','aboutProfile'))));
  await check('visitante NÃO envia material', assertFails(setDoc(doc(visitor, 'materials', 'm'), { pid: 'duo' })));
  await check('admin salva configuração', assertSucceeds(setDoc(doc(admin, 'config', 'site'), { projectVisibility: { duo: true } }, { merge: true })));
  await check('pasta desconhecida fica fechada', assertFails(getDocs(collection(admin, 'qualquerCoisa'))));

  console.log(`\nRegras verificadas: ${ok} testes passaram.`);
} finally {
  await env.cleanup();
}

