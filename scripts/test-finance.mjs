import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBR,captureValue,emptyFinance,calculateDeal,validateFinance,rowsFrom,financeSummary,dateValid,projectionDefaults,applyCommissionPreset,matchingCommissionPreset} from '../js/finance-core.mjs';
const casa={id:'casa',goal:'vender',financial:'Quitado',value:'500000',status:'Em negociação',name:'Teste'};
const contract={...emptyFinance('Teste'),stage:'contratada',proposalCents:50000000,closedCents:50000000,rateBp:600,myBp:4000,captorBp:2500,captorName:'Captador Teste',expensesCents:50000,contractDate:'2026-12-01',payments:[{id:'r1',date:'2026-12-15',amountCents:300000}]};
test('comissão total → minha participação → captador descontado da minha parte',()=>{
 const d=calculateDeal(casa,contract);
 assert.deepEqual([d.gross,d.mine,d.brokerage,d.captor,d.net,d.paid,d.due],[3000000,1200000,1800000,300000,850000,300000,550000]);
 assert.equal(validateFinance(contract,casa),'');
});
test('ágio com saldo é VGV conhecido; sem saldo é valor parcial; orçamento comprador não entra',()=>{
 assert.deepEqual(captureValue({...casa,financial:'Ágio / cessão de direitos',value:'150000',balance:'350000'}),{asking:15000000,full:50000000,partial:false});
 assert.deepEqual(captureValue({...casa,financial:'Ágio / cessão de direitos',value:'150000',balance:''}),{asking:15000000,full:null,partial:true});
 assert.equal(captureValue({...casa,goal:'comprar'}).full,null);
});
test('projeção usa padrão sem sobrescrever contratos ou comissão antiga',()=>{
 const legacy={...casa,id:'legacy',commission:'10000'};
 const active={...casa,id:'auto'};
 const buyer={...casa,id:'buyer',goal:'comprar'};
 const map=new Map([['casa',contract]]);
 const rows=rowsFrom([casa,legacy,active,buyer],map,{rateBp:600,myBp:4000});
 const r=financeSummary(rows,'2026-12');
 assert.equal(r.estimatedGross,3000000);assert.equal(r.estimatedNet,1200000);assert.equal(r.estimatedAutoCount,1);
 assert.equal(r.legacyPotential,1000000);assert.equal(r.closedVolume,50000000);
 assert.equal(r.paidMonth,300000);assert.equal(r.due,550000);
 assert.equal(rows.find(x=>x.lead.id==='buyer').f,null);
});
test('concluído no CRM sem contrato não vira venda; proposta sem valor não vira oferta',()=>{
 const rows=rowsFrom([casa,{...casa,id:'other',status:'Concluído'},{...casa,id:'buyer',goal:'comprar',value:'750000'}],new Map());
 const s=financeSummary(rows,'2026-12');assert.equal(s.closedVolume,0);assert.equal(s.proposedTotal,0);assert.equal(s.negotiationReference,50000000);assert.equal(s.asking,50000000);assert.equal(s.missingProposal,2);
});
test('repasses inválidos, dupla base, recebimentos indevidos e pagamentos excessivos são recusados',()=>{
 for(const f of [{...contract,myBp:11000},{...contract,captorName:''},{...contract,fixedGrossCents:1000},{...contract,stage:'estimativa'},{...contract,payments:[{id:'r1',date:'2026-12-15',amountCents:900000}]},{...contract,closedCents:null}])assert.notEqual(validateFinance(f,casa),'');
});
test('moeda brasileira e percentuais são tratados em centavos e pontos-base',()=>{
 assert.equal(parseBR('R$ 1.234.567,89'),123456789);assert.equal(parseBR('6,50',true),650);assert.equal(parseBR('40',true),4000);
 assert.equal(parseBR(''),null);assert.ok(Number.isNaN(parseBR('100,01',true)));assert.ok(Number.isNaN(parseBR('-1')));
 assert.equal(dateValid('2026-02-30'),false);
});
test('pagamentos em meses diferentes e cancelamentos, sem contar duas vezes',()=>{
 const f={...contract,payments:[{id:'a',date:'2026-11-30',amountCents:100000},{id:'b',date:'2026-12-01',amountCents:200000}]};
 const cancelled={...emptyFinance(),stage:'cancelada',rateBp:600,myBp:4000};
 const rows=rowsFrom([casa,{...casa,id:'cancel'}],new Map([['casa',f],['cancel',cancelled]]));
 assert.equal(financeSummary(rows,'2026-12').paidMonth,200000);assert.equal(financeSummary(rows,'2026-11').paidMonth,100000);assert.equal(financeSummary(rows,'2026-12').paid,300000);assert.equal(financeSummary(rows,'2026-12').estimatedGross,0);
});
test('contrato permanece no financeiro mesmo quando cadastro original é removido',()=>{
 const rows=rowsFrom([],new Map([['orphan',contract]]));assert.equal(rows[0].lead.orphan,true);assert.equal(financeSummary(rows,'2026-12').paid,300000);
});


test('regra padrão de captação própria: 5% com 2,5% para cada parte',()=>{
 const record=applyCommissionPreset({...emptyFinance(),proposalCents:100000000},'propria');
 const d=calculateDeal(casa,record);
 assert.deepEqual([d.gross,d.brokerage,d.captor,d.net],[5000000,2500000,0,2500000]);
 assert.equal(matchingCommissionPreset(record),'propria');
 const automatic=rowsFrom([casa],new Map())[0];
 assert.equal(automatic.automatic,true);assert.equal(automatic.net,1250000);
 assert.equal(rowsFrom([casa],new Map(),{rateBp:null,myBp:null})[0].f,null);
 assert.deepEqual(projectionDefaults(null),{rateBp:500,myBp:5000});
});
test('captação de terceiros: simulação de R$ 50 mil de comissão com ambas as divisões',()=>{
 const initial={...emptyFinance(),proposalCents:100000000,captorName:'Captador'};
 const main=applyCommissionPreset(initial,'captador40');
 assert.deepEqual([calculateDeal(casa,main).gross,calculateDeal(casa,main).brokerage,calculateDeal(casa,main).captor,calculateDeal(casa,main).net],[5000000,2500000,1000000,1500000]);
 assert.equal(matchingCommissionPreset(main),'captador40');
 assert.equal(validateFinance(main,casa),'');
 const alternate=applyCommissionPreset(initial,'captador60');
 const d=calculateDeal(casa,alternate);
 assert.deepEqual([d.gross,d.brokerage,d.captor,d.net],[5000000,2500000,1500000,1000000]);
 assert.equal(matchingCommissionPreset(alternate),'captador60');
 assert.equal(matchingCommissionPreset({...alternate,rateBp:450}),null);
 assert.equal(applyCommissionPreset(alternate,'propria').captorName,'');
});
