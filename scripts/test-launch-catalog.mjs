import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TERRA_MEDIA,safeTerraMedia,parseInventory,inventorySnapshot,isFresh,publicInventory,inventoryCSV} from '../js/launch-catalog.mjs';
const lotHeader='Quadra;Lote;Status;Área;Preço;Condições',aptHeader='Pavimento;Unidade;Status;Área;Preço;Condições';
const csv=lotHeader+'\nQ1;01;Disponível;360;450.000,50;"Entrada; condições a confirmar"\nQ1;02;Vendido;;;\nQ2;03;;;;';
const date='2026-12-20T20:00:00-03:00',now=Date.parse(date)+1000;
test('catálogo oficial contém 33 imagens e dois vídeos únicos, com URL exata',()=>{
 assert.equal(TERRA_MEDIA.filter(m=>m.kind==='image').length,33);
 assert.equal(TERRA_MEDIA.filter(m=>m.kind==='link').length,2);
 assert.equal(new Set(TERRA_MEDIA.map(m=>m.data||m.url)).size,35);
 assert.ok(TERRA_MEDIA.every(m=>safeTerraMedia(m.data||m.url,m.kind)));
 assert.ok(!safeTerraMedia('https://terracittaarbo.com.br.invalid/hero.mp4?v=2','link'));
});
test('lotes, unidades, preço brasileiro, texto e status sem inventar disponibilidade',()=>{
 const rows=parseInventory(csv,'lot');
 assert.deepEqual(rows[0],{group:'Q1',unit:'01',status:'disponivel',area:360,price:450000.5,terms:'Entrada; condições a confirmar'});
 assert.equal(rows[1].status,'vendido');assert.equal(rows[2].status,'confirmar');assert.equal(rows[2].price,null);
 assert.equal(parseInventory(aptHeader+'\n7;701;Em negociação;42,41;;','apartment')[0].status,'negociacao');
 assert.equal(parseInventory(aptHeader+'\n7;701;Reservado;42,41;;','apartment')[0].status,'reservado');
 assert.equal(parseInventory(aptHeader+'\n7;702;Liberado;42,41;;','apartment')[0].status,'disponivel');
});
test('não permite duplicidade, preço inválido, status inventado, cabeçalho errado ou data futura',()=>{
 for(const s of [csv+'\nQ1;01;Vendido;;;',lotHeader+'\nQ1;1;Inexistente;;;',lotHeader+'\nQ1;1;Disponível;xyz;;',aptHeader+'\n7;701;Disponível;;;'])assert.throws(()=>parseInventory(s,'lot'));
 assert.throws(()=>inventorySnapshot(csv,'lot','Incorporadora','2026-12-21T20:00:00-03:00',now));
});
test('estoque vencido oculta preço e condições, mas preserva último status de referência',()=>{
 const snap=inventorySnapshot(csv,'lot','Tabela teste',date,now);
 assert.equal(isFresh(snap,now),true);assert.equal(publicInventory(snap,now)[0].price,450000.5);
 assert.equal(isFresh(snap,now+7200000),false);
 assert.deepEqual(publicInventory(snap,now+7200000).map(r=>[r.status,r.price,r.terms]),[['disponivel',null,''],['vendido',null,''],['confirmar',null,'']]);
 assert.deepEqual(parseInventory(inventoryCSV(snap,'lot'),'lot'),snap.units);
 assert.deepEqual(publicInventory(null,now),[]);
});
