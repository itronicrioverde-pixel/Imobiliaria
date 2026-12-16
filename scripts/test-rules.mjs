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

  console.log('Vitrine pública:');
  const listing = { type: 'Casa', publicCategory: 'residencial', district: 'Jardim Europa', city: 'Rio Verde', value: '500000', featured: false, cover: '', photoCount: 0, publicVideos: [], development: 'Residencial Teste', condoFee: '450', iptu: '1200', furnished: 'Semimobiliado', condition: 'Bom' };
  await check('visitante NÃO publica imóvel', assertFails(setDoc(doc(visitor, 'publicListings', leadId), listing)));
  await check('admin NÃO publica nome/telefone na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, name: 'Pessoa', phone: '64999999999' })));
  await check('admin NÃO publica saldo devedor na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, balance: '100000' })));
  await check('admin NÃO publica quadra/lote na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, block: '3', lot: '12' })));
  await check('admin NÃO publica endereço na vitrine', assertFails(setDoc(doc(admin, 'publicListings', leadId), { ...listing, address: 'Rua X' })));
  await check('admin publica imóvel sem dados pessoais', assertSucceeds(setDoc(doc(admin, 'publicListings', leadId), listing)));
  await check('visitante vê a vitrine', assertSucceeds(getDocs(collection(visitor, 'publicListings'))));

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
  await check('visitante NÃO envia material', assertFails(setDoc(doc(visitor, 'materials', 'm'), { pid: 'duo' })));
  await check('admin salva configuração', assertSucceeds(setDoc(doc(admin, 'config', 'site'), { projectVisibility: { duo: true } }, { merge: true })));
  await check('pasta desconhecida fica fechada', assertFails(getDocs(collection(admin, 'qualquerCoisa'))));

  console.log('Catálogo geográfico público:');
  const geo = {kind:'development',name:'Empreendimento de teste',district:'Jardim Europa',address:'Rua de teste',cep:'75912-500',builder:'',source:'https://example.com/catalogo',status:'confirmed',updatedAt:serverTimestamp()};
  const geoRef = ctx => doc(ctx,'geoCatalog','development-empreendimentodeteste');
  await check('admin cria endereço de referência', assertSucceeds(setDoc(geoRef(admin),geo)));
  await check('visitante lê catálogo geográfico', assertSucceeds(getDocs(collection(visitor,'geoCatalog'))));
  await check('visitante NÃO edita catálogo', assertFails(setDoc(geoRef(visitor),geo)));
  await check('outro usuário NÃO edita catálogo', assertFails(setDoc(geoRef(stranger),geo)));
  await check('catálogo NÃO aceita campos pessoais', assertFails(setDoc(geoRef(admin),{...geo,phone:'64999999999'})));
  await check('catálogo NÃO confirma fonte ausente', assertFails(setDoc(geoRef(admin),{...geo,source:''})));
  await check('catálogo NÃO aceita CEP inválido', assertFails(setDoc(geoRef(admin),{...geo,cep:'759'})));
  await check('admin exclui revisão', assertSucceeds(deleteDoc(geoRef(admin))));

  console.log(`\nRegras verificadas: ${ok} testes passaram.`);
} finally {
  await env.cleanup();
}
