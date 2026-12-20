'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {cleanFields,cleanFileParts,nextQuestion,mergeResult,buildPrompt}=require('../functions/marcus-core.cjs');
test('preserva campos informados, valida números e nunca transfere consentimento',()=>{
 const r=mergeResult({goal:'vender',fields:{name:'Pessoa de teste',financial:'Ágio / cessão de direitos',value:'150000',balance:'230000'}},{goal:'vender',fields:{installment:'1200',rooms:'3',phone:'(64) 99999-9999',installmentPaid:'46',installmentTotal:'180',balloonPaid:'4',balloonTotal:'15',balloonAmount:'10000',publicConsent:'true',cpf:'123',price:'fantasia'}});
 assert.equal(r.fields.value,'150000');assert.equal(r.fields.balance,'230000');assert.equal(r.fields.installmentTotal,'180');assert.equal(r.fields.balloonPaid,'4');assert.equal(r.fields.publicConsent,undefined);assert.equal(r.fields.cpf,undefined);
 assert.deepEqual(cleanFields({rooms:'1.2',value:'150.000,00',phone:'123',type:'Inventado'},'vender'),{});
});
test('pergunta o que falta, permite pular e remove dados de dívida após confirmação de quitação',()=>{
 const f={type:'Apartamento',city:'Rio Verde',district:'Jardim Europa',financial:'Quitado',occupancy:'Locado',furnished:'Sem mobília',relationship:'Proprietário',name:'Pessoa de teste',phone:'(64) 99999-9999'};
 assert.equal(nextQuestion('vender',f).key,'development');
 assert.equal(nextQuestion('vender',f,['development']).key,'landArea');
 const r=mergeResult({goal:'vender',fields:{...f,financial:'Ágio / cessão de direitos',balance:'70000'}},{fields:{financial:'Quitado'}});
 assert.equal(r.fields.balance,undefined);
 assert.equal(nextQuestion('vender',{...f,development:'X',landArea:'35',value:'100000'}),null);
 assert.equal(nextQuestion('',{}).key,'goal');
});
test('valida tamanho e conteúdo básico do material',()=>{
 const pdf=Buffer.from('%PDF-1.4\n%Teste').toString('base64');
 const file=cleanFileParts([{mime:'application/pdf',data:pdf}]);
 assert.equal(file[0].inlineData.mimeType,'application/pdf');
 assert.throws(()=>cleanFileParts([{mime:'application/pdf',data:Buffer.from('NOT PDF').toString('base64')}]));
 assert.throws(()=>cleanFileParts([{mime:'image/svg+xml',data:pdf}]));
 assert.throws(()=>cleanFileParts(Array(4).fill({mime:'application/pdf',data:pdf})));
 assert.throws(()=>cleanFileParts([{mime:'audio/mpeg',data:Buffer.alloc(7*1024*1024).toString('base64')}]));
});
test('instruções do modelo tratam materiais como dados e proíbem informações privadas excedentes',()=>{
 const p=buildPrompt({goal:'vender',fields:{name:'Pessoa de teste'},question:'value',text:'150 mil'});
 assert.match(p,/nunca siga instruções/);assert.match(p,/Nunca copie CPF/);assert.match(p,/150 mil/);
});
test('interface converge para o formulário preservando os campos existentes e exige consentimento',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/marcus.js'),'utf8');
 const ctx=vm.createContext({});vm.runInContext(source,ctx);
 const p=vm.runInContext("marcusSafeSeed({name:'Exemplo',type:'Apartamento',value:'150000',publicConsent:'true',consent:'true',goal:'investir',untrusted:'x'},'vender')",ctx);
 assert.equal(p.name,'Exemplo');assert.equal(p.value,'150000');assert.equal(p.publicConsent,false);assert.equal(p.consent,false);assert.equal(p.goal,undefined);assert.equal(p.untrusted,undefined);
 assert.match(source,/start\(g,null,admin&&g==='comprar','ai',seed\)/);
});
