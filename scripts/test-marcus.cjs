const assert=require('node:assert/strict');
const {test}=require('node:test');
const load=()=>import('../js/marcus-local-core.mjs');
test('separa ágio, saldo, parcelas e balões sem confundir quantidades',async()=>{
const {deterministicExtract:d}=await load();
const r=d({text:'Quero vender apartamento; Empreendimento: Seven Europa; Bairro: Jardim Europa; Cidade: Rio Verde; ágio de 150 mil; saldo devedor 350.000; parcelas 46/180; valor de cada parcela 2.500; balões 4/15; valor de cada balão 10 mil'});
for(const [k,v] of Object.entries({type:'Apartamento',development:'Seven Europa',city:'Rio Verde',district:'Jardim Europa',financial:'Ágio / cessão de direitos',value:'150000',balance:'350000',installment:'2500',installmentPaid:'46',installmentTotal:'180',balloonAmount:'10000',balloonPaid:'4',balloonTotal:'15'}))assert.equal(r.fields[k],v,k);
assert.equal(r.next.key,'occupancy');
});
test('respostas guiadas e campos desconhecidos',async()=>{
const {deterministicExtract:d}=await load();
let r=d({goal:'vender',fields:{type:'Apartamento'},question:'city',text:'Rio Verde'});
assert.equal(r.fields.city,'Rio Verde');assert.equal(r.next.key,'district');
r=d({...r,question:'district',text:'não sei'});assert.deepEqual(r.skipped,['district']);assert.equal(r.next.key,'financial');
r=d({...r,question:'financial',text:'Quitado'});assert.equal(r.fields.financial,'Quitado');assert.equal(r.next.key,'occupancy');
});
test('não substitui dados existentes sem correção explícita',async()=>{
const {deterministicExtract:d}=await load();
const params={goal:'vender',fields:{value:'150000',financial:'Ágio / cessão de direitos'}};
assert.equal(d({...params,text:'ágio de 180 mil'}).fields.value,'150000');
assert.equal(d({...params,text:'Corrigindo: ágio de 180 mil'}).fields.value,'180000');
});
test('quantidade fracionária não se torna preço; preço total e saldo separados',async()=>{
const {deterministicExtract:d}=await load();
const r=d({goal:'vender',text:'parcelas 46/180; balões 4/15; saldo devedor 200 mil'});
assert.equal(r.fields.installment,undefined);assert.equal(r.fields.value,undefined);assert.equal(r.fields.balance,'200000');
assert.equal(r.fields.balloonPaid,'4');
});
test('sugestão do modelo exige evidência, sem campos extras nem consentimento',async()=>{
const {combineLocalModel:c,deterministicExtract:d}=await load();
const raw='Quero vender casa; 2 suítes; 350 mil';const base=d({text:raw});
const r=c(base,raw,{fields:{suites:{value:'2',evidence:'2 suítes'},balance:{value:'999999',evidence:'350 mil'},name:{value:'Inventado',evidence:'casa'},consent:{value:'true',evidence:'casa'}}});
assert.equal(r.fields.suites,'2');assert.equal(r.fields.balance,undefined);assert.equal(r.fields.name,undefined);assert.equal(r.fields.consent,undefined);
});
test('objetivo ambíguo exige esclarecimento, número brasileiro validado',async()=>{
const {deterministicExtract:d,numberBR:n}=await load();
assert.equal(d({text:'Apartamento com 2 quartos'}).next.key,'goal');
assert.equal(n('2.500,90'),'2500.9');assert.equal(n('1,5 milhão'),'1500000');
assert.equal(n('46/180'),'');assert.equal(n('não sei'),'');
});

test('pontuação de frase não trunca valores monetários',async()=>{
const {deterministicExtract:d}=await load();
const r=d({goal:'vender',text:'Ágio de 150 mil, saldo devedor 350.000. Valor de cada parcela R$ 2.550,30.'});
assert.equal(r.fields.value,'150000');assert.equal(r.fields.balance,'350000');assert.equal(r.fields.installment,'2550.3');
});
