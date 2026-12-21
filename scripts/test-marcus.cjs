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

test('material de imóvel individual preenche todos os campos explícitos sem confundir área construída, lote e valores',async()=>{
 const {deterministicExtract:d,mergeMaterials:m}=await load();
 const base=d({goal:'vender',text:'Quero vender'});
 const r=m(base,[{name:'Ficha fictícia.pdf',text:`Tipo: Casa
Cidade: Rio Verde
Bairro: Jardim América
Empreendimento: Residencial Exemplo
Construtora: Exemplo
Rua: Alameda Teste
CEP: 75900-000
Quadra: 10
Lote: 24
Área construída: 186,50 m²
Metragem do lote: 360 m²
Dormitórios: 3
2 suítes
Banheiros: 3
2 vagas de garagem
Salas: 1
Cozinhas: 1
Lavanderias: 1
Ocupação: Desocupado
Mobília: Sem mobília
Conservação: Excelente
Características: Piscina e área gourmet
Situação financeira: Ágio
Valor do ágio: 150.000,00
Saldo devedor: 350.000,00
Valor de cada parcela: 2.500,00
Parcelas pagas: 46
Total de parcelas contratadas: 180
Balões 4/15
Valor de cada balão: 10.000
Credor: Incorporadora Exemplo
Data do saldo: 18/12/2026
Índice contratual: INCC
Cessão autorizada: Em análise
Condomínio mensal: 550,00
IPTU anual: 1400
Documentação: Contrato de compra e venda
Aceita permuta: Não
Nome do proprietário: Cliente Exemplo
WhatsApp do proprietário: (64) 99999-0000
Vínculo: Proprietário`}]);
 const expected={type:'Casa',city:'Rio Verde',district:'Jardim América',development:'Residencial Exemplo',builder:'Exemplo',address:'Alameda Teste',cep:'75900-000',block:'10',lot:'24',area:'186.5',landArea:'360',rooms:'3',suites:'2',bathrooms:'3',parking:'2',livingRooms:'1',kitchens:'1',laundries:'1',occupancy:'Desocupado',furnished:'Sem mobília',condition:'Excelente',features:'Piscina e área gourmet',financial:'Ágio / cessão de direitos',value:'150000',balance:'350000',installment:'2500',installmentPaid:'46',installmentTotal:'180',balloonPaid:'4',balloonTotal:'15',balloonAmount:'10000',creditor:'Incorporadora Exemplo',balanceDate:'2026-12-18',correction:'INCC',transfer:'Em análise',condoFee:'550',iptu:'1400',docs:'Contrato de compra e venda',permuta:'Não',name:'Cliente Exemplo',phone:'(64) 99999-0000',relationship:'Proprietário'};
 for(const [k,v] of Object.entries(expected))assert.equal(r.fields[k],v,k);
 assert.equal(r.next,null);
});
test('tabela histórica multiunidades não vira disponibilidade nem preço de uma captação',async()=>{
 const {deterministicExtract:d,mergeMaterials:m}=await load();
 const r=m(d({goal:'vender',text:'Quero vender apartamento'}),[{name:'Tabela histórica.pdf',text:'Tabela de vendas – geração 05/12/2026\nUnidade Andar Área Preço total\n301 3º 34,93 406.389,04\n401 4º 34,93 408.882,59'}]);
 assert.equal(r.materialBlocked,true);assert.equal(r.fields.value,undefined);assert.equal(r.fields.floor,undefined);assert.match(r.message,/múltiplas unidades/);
});
test('anexos divergentes ou promocionais não inventam dados do cliente',async()=>{
 const {deterministicExtract:d,mergeMaterials:m}=await load();
 const base=d({goal:'vender',fields:{district:'Jardim América'},text:''});
 const r=m(base,[{name:'Ficha A',text:'Bairro: Jardim América\nMetragem: 300 m²'},{name:'Ficha B',text:'Bairro: Jardim Europa\nMetragem: 420 m²'},{name:'Book',text:'Perspectiva ilustrativa\nCliente: Incorporadora Exemplo\nWhatsApp: (64) 99999-0000'}]);
 assert.equal(r.fields.district,'Jardim América');assert.equal(r.fields.landArea,undefined);
 assert.equal(r.fields.phone,undefined);assert.equal(r.fields.name,undefined);assert.match(r.message,/divergentes/);
});
test('identifica dados no final de um PDF longo e não usa anexo como resposta curta',async()=>{
 const {deterministicExtract:d,mergeMaterials:m}=await load();
 const base=d({goal:'vender',question:'development',text:''});
 const long='Texto descritivo sem dado cadastral.\n'.repeat(850)+'\nEmpreendimento: Residencial Exemplo\nMetragem: 360 m²';
 const r=m(base,[{name:'Documento extenso',text:long}]);
 assert.equal(r.fields.development,'Residencial Exemplo');assert.equal(r.fields.landArea,'360');
 const missing=m(base,[{name:'Texto sem campo',text:'Apresentação do projeto'}]);assert.equal(missing.fields.development,undefined);
});
test('preço total não é ágio e IA não usa número de outro campo',async()=>{
 const {deterministicExtract:d,combineLocalModel:c}=await load();
 const base=d({goal:'vender',text:'Ágio; preço total: 400.000; saldo devedor: 200.000'});
 assert.equal(base.fields.value,undefined);assert.equal(base.fields.balance,'200000');
 const extra=c(base,'saldo devedor: 200.000',{fields:{value:{value:'200000',evidence:'saldo devedor: 200.000'}}});
 assert.equal(extra.fields.value,undefined);
});
