import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-imobiliaria',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});

try {
  const db = env.unauthenticatedContext().firestore();
  const lead = doc(db, 'incomingLeads', '7dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45');
  const valid = {
    name: 'Pessoa de teste', phone: '(64) 99999-9999', goal: 'comprar',
    detailsJson: '{"city":"Rio Verde"}', protocol: 'CAP-ABCD-EFGH-JKLM', consent: true,
    source: 'site-v50', createdAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(lead, valid));
  await assertFails(getDoc(lead));
  await assertFails(getDocs(collection(db, 'incomingLeads')));
  await assertFails(updateDoc(lead, { name: 'Alterado' }));
  await assertFails(deleteDoc(lead));
  await assertFails(setDoc(doc(db, 'incomingLeads', '1dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), { ...valid, extra: 'proibido' }));
  await assertFails(setDoc(doc(db, 'incomingLeads', '2dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), { ...valid, consent: false }));
  await assertFails(setDoc(doc(db, 'incomingLeads', '4dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), { ...valid, protocol: 'CAP-INVALIDO' }));
  const { protocol: _protocol, ...legacy } = valid;
  await assertSucceeds(setDoc(doc(db, 'incomingLeads', '5dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), legacy));
  await assertFails(setDoc(doc(db, 'other', '3dfb25e5-3fb3-49a4-8c2a-e82f07cb8c45'), valid));
  console.log('Regras verificadas: envio válido aceito; leitura, alteração, exclusão e dados inválidos negados.');
} finally {
  await env.cleanup();
}
