import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyANWVbK9NJOfEM_qwNYU5xT3wQG--ryyU8',
  authDomain: 'imobiliario-e62c6.firebaseapp.com',
  projectId: 'imobiliario-e62c6',
  appId: '1:788466586624:web:311afd2fd8372ef4bf34e5',
});
const db = getFirestore(app);

function newProtocol() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const characters = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => alphabet[byte & 31]).join('');
  return `CAP-${characters.slice(0, 4)}-${characters.slice(4, 8)}-${characters.slice(8)}`;
}

const detailFields = [
  'type', 'segment', 'city', 'district', 'development', 'cep', 'address',
  'block', 'lot', 'rooms', 'suites', 'bathrooms', 'livingRooms', 'kitchens',
  'laundries', 'parking', 'floor', 'occupancy', 'furnished', 'condition',
  'builder', 'area', 'landArea', 'features', 'financial', 'value', 'balance',
  'installment', 'remaining', 'creditor', 'arrears', 'balanceDate', 'transfer',
  'correction', 'condoFee', 'iptu', 'docs', 'permuta', 'entry', 'payment',
  'objective', 'notes', 'relationship',
];

export async function sendLead(form) {
  const name = String(form.name || '').trim();
  const phone = String(form.phone || '').trim();
  const goal = String(form.goal || '');
  if (name.length < 2 || name.length > 120 || !/^[\d\s()+-]{10,22}$/.test(phone)
    || phone.replace(/\D/g, '').length < 10 || !['comprar', 'vender', 'investir'].includes(goal)
    || form.consent !== true) {
    throw new Error('Confira nome, telefone e autorização de contato.');
  }
  if (form.attachments?.length || form.photos?.length) {
    throw new Error('O envio de arquivos não está disponível. Remova os anexos e tente novamente.');
  }
  const details = {};
  for (const field of detailFields) {
    const value = form[field];
    if (value === undefined || value === null || value === '') continue;
    details[field] = String(value).slice(0, field === 'notes' || field === 'features' ? 2000 : 200);
  }
  details.publicConsent = form.publicConsent === true;
  const detailsJson = JSON.stringify(details);
  if (new TextEncoder().encode(detailsJson).length > 16000) {
    throw new Error('O cadastro é grande demais. Reduza as observações e tente novamente.');
  }
  const leadId = crypto.randomUUID();
  const protocol = newProtocol();
  await setDoc(doc(db, 'incomingLeads', leadId), {
    name, phone, goal, detailsJson, protocol, consent: true, source: 'site-v50',
    createdAt: serverTimestamp(),
  });
  return protocol;
}
