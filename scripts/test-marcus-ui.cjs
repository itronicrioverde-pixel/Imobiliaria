'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const root=path.resolve(__dirname,'..');
const fixture=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/site.css"><link rel="stylesheet" href="/css/marcus.css"></head><body><button id="open">Abrir assistente</button><dialog id="marcusDialog" class="marcus-dialog" aria-labelledby="marcusTitle"></dialog><script>
let isAdmin=true,saved=null,privateCapture=null,preferences={enabled:true,publicEnabled:false};
function backend(){return Promise.resolve({loadMarcusPreferences:async()=>preferences,saveMarcusPreferences:async p=>{preferences=p},loadMarcusDraft:async()=>saved,saveMarcusDraft:async x=>{saved=x},deleteMarcusDraft:async()=>{saved=null},savePreCapture:async x=>{privateCapture=x;return "teste-id"}})}
function extractVoiceFields(){return {}}function start(goal,pending,waiting,method,seed){window.review={goal,seed}}function toast(){}
</script><script src="/js/marcus.js"></script><script>document.querySelector('#open').onclick=()=>openMarcus('vender');const d=document.createElement('dialog');d.className='flow-dialog compact-registration';d.id='inlineFixture';d.innerHTML='<div class="wizard-inner"><h2>Vamos conhecer seu imóvel.</h2><form id="inlineForm"><div class="fields"><label class="field"><span>Cidade</span><input name="city" value="Rio Verde"></label><label class="field"><span>Bairro</span><input name="district" value="Jardim Europa"></label><label class="field"><span>Valor</span><input name="value"></label><label class="field"><span>Nome</span><input name="name"></label></div><div class="wizard-actions"><button type="submit" id="inlineConclude">Concluir cadastro</button></div></form></div>';document.body.append(d);const f=d.querySelector('form');window.inlinePatch=null;f.onsubmit=e=>{e.preventDefault();window.inlineSubmitted=true};mountMarcusInline(f,{active:()=>d.open,current:()=>Object.fromEntries(new FormData(f)),apply:p=>{window.inlinePatch=p;for(const [k,v] of Object.entries(p))if(f.elements[k])f.elements[k].value=v;return true;}});const inlineOpen=document.createElement('button');inlineOpen.id='openInline';inlineOpen.textContent='Abrir formulário';inlineOpen.onclick=()=>d.showModal();document.body.append(inlineOpen)</script></body></html>`;
const material='Tipo: Casa\nCidade: Rio Verde\nBairro: Jardim América\nEmpreendimento: Residencial Teste\nNome do proprietário: Cliente Teste\nWhatsApp do proprietário: (64) 99999-0000\nVínculo: Proprietário\nOcupação: Desocupado\nMobília: Sem mobília\nSituação financeira: Quitado\nValor pedido: 500.000\nMetragem: 360 m²\n3 quartos\n2 banheiros';

// Exercita os leitores reais de PDF e imagem, somente com documentos fictícios gerados aqui.
// Não envia material do usuário nem simula a resposta das bibliotecas.
function syntheticPdf(){
 const lines=['Tipo: Casa','Cidade: Rio Verde','Bairro: Jardim Europa','Metragem: 360 m2','Valor pedido: 324.000'];
 const body='BT /F1 18 Tf 40 780 Td '+lines.map((line,i)=>(i?'0 -30 Td ':'')+'('+line+') Tj').join('\n')+' ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(body)+' >>\nstream\n'+body+'\nendstream'];
 let pdf='%PDF-1.4\n';const offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}
 const xref=Buffer.byteLength(pdf);pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return Buffer.from(pdf);
}
async function testRealIntakeMedia(browser,url){
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 try{
  await page.goto(url);await page.locator('#openInline').click();await page.locator('#intakePasteToggle').click();
  async function analyze(file){
   await page.locator('#intakePasteFiles').setInputFiles(file);
   await page.locator('#intakeInterpret').click();
   await page.waitForFunction(()=>document.querySelector('#intakeInterpret')?.textContent.includes('Interpretar texto ou documento'),null,{timeout:120000});
   const status=await page.locator('#intakePasteStatus').textContent();
   assert(await page.locator('#intakePasteReview').isVisible(),'Leitura real sem sugestões: '+status);
   return status;
  }
  const pdfStatus=await analyze({name:'ficha-ficticia.pdf',mimeType:'application/pdf',buffer:syntheticPdf()});
  assert.match(pdfStatus,/1 páginas verificadas/);
  assert.match(await page.locator('#intakePasteSuggestions').textContent(),/Jardim Europa/);
  assert.match(await page.locator('#intakePasteSuggestions').textContent(),/360/);
  await page.locator('#intakeApply').click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1200;c.height=420;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,420);ctx.fillStyle='#000';ctx.font='48px Arial';['Tipo: Casa','Cidade: Rio Verde','Bairro: Jardim Europa','Metragem: 360 m2'].forEach((line,i)=>ctx.fillText(line,35,70+90*i));return c.toDataURL('image/png').split(',')[1];});
  const photoStatus=await analyze({name:'foto-ficticia.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  assert.match(photoStatus,/campos identificados/);
  assert.match(await page.locator('#intakePasteSuggestions').textContent(),/Jardim Europa/);
  assert.match(await page.locator('#intakePasteSuggestions').textContent(),/360/);
  assert(!(await page.evaluate(()=>window.inlineSubmitted)),'não deve enviar cadastro');
  console.log('OK leitura real de PDF e foto por OCR, com materiais fictícios');
 }finally{await page.close();}
}
(async()=>{
 const server=http.createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fixture);}const p=path.join(root,req.url.split('?')[0]);if(!p.startsWith(root+path.sep))throw Error('invalid');res.setHeader('Content-Type',p.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(await fs.readFile(p));}catch{res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 await testRealIntakeMedia(browser,'http://127.0.0.1:'+server.address().port);
 for(const viewport of [{width:1366,height:768},{width:390,height:844},{width:320,height:640},{width:720,height:500}]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  // Media shim represents text already extracted from a legible PDF. No CDN downloads in UI test.
  await page.route('**/js/marcus-local-media.mjs',route=>route.fulfill({contentType:'text/javascript',body:`export async function readMaterials(files){return files[0].name.includes('falha')?{materials:[],failed:[{name:files[0].name,error:'Documento ilegível',file:files[0]}],warnings:[]}:{materials:[{name:files[0].name,text:${JSON.stringify(material)},pages:8}],warnings:[],failed:[]};}export function textModelReady(){return false}export function releaseLocalMedia(){}`}));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#openInline').click();
  assert(await page.locator('#intakePasteToggle').isVisible());assert(!(await page.locator('#intakePastePanel').isVisible()));
  await page.locator('#intakePasteToggle').click();
  await page.locator('#intakePasteText').fill('Tipo: Casa\nBairro: Jardim América\nCidade: Rio Verde\nValor pedido: 500.000\nSituação financeira: Quitado');
  await page.locator('#intakeInterpret').click();
  await page.locator('#intakePasteReview').waitFor();
  assert.equal(await page.locator('#inlineForm [name=value]').inputValue(),'','interpretar não altera os campos');
  assert(!(await page.locator('[data-field=district]').isChecked()),'preserva bairro já preenchido');
  assert(await page.locator('[data-field=value]').isChecked());
  const edge=await page.evaluate(()=>{const r=document.querySelector('#inlineFixture').getBoundingClientRect(),p=document.querySelector('#intakePastePanel').getBoundingClientRect(),b=document.querySelector('#intakeApply').getBoundingClientRect();return p.left>=r.left&&p.right<=r.right+1&&b.left>=r.left&&b.right<=r.right+1;});assert(edge,'importação não transborda');
  await page.locator('#intakeApply').click();
  assert.equal(await page.locator('#inlineForm [name=value]').inputValue(),'500000');
  assert.equal(await page.locator('#inlineForm [name=district]').inputValue(),'Jardim Europa');
  assert(!(await page.evaluate(()=>window.inlineSubmitted)));
  await page.locator('#intakePasteFiles').setInputFiles({name:'falha.pdf',mimeType:'application/pdf',buffer:Buffer.from('fixture')});
  await page.locator('#intakeInterpret').click();await page.waitForFunction(()=>document.querySelector('#intakePasteStatus').textContent.includes('Documento ilegível'));
  assert(await page.getByRole('button',{name:'Remover falha.pdf'}).isVisible());
  await page.getByRole('button',{name:'Remover falha.pdf'}).click();
  await page.locator('#intakePasteFiles').setInputFiles({name:'contrato.pdf',mimeType:'application/pdf',buffer:Buffer.from('fixture')});
  await page.locator('#intakeInterpret').click();await page.waitForFunction(()=>document.querySelector('#intakePasteStatus').textContent.includes('8 páginas verificadas'));
  assert(await page.locator('#intakePasteReview').isVisible());assert(await page.locator('[data-field=name]').isChecked());
  if(process.env.MARCUS_SCREENSHOTS){await fs.mkdir(process.env.MARCUS_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.MARCUS_SCREENSHOTS,viewport.width+'-inline.png')});}
  await page.locator('#intakeApply').click();
  assert.equal(await page.locator('#inlineForm [name=name]').inputValue(),'Cliente Teste');
  assert(!(await page.evaluate(()=>window.inlineSubmitted)));
  await page.evaluate(()=>document.querySelector('#inlineFixture').close());
  await page.locator('#open').click();
  await page.waitForFunction(()=>document.querySelector('#marcusStatus')?.textContent.includes('Assistente local disponível'),null,{timeout:5000}).catch(async e=>{console.error('STATUS',await page.locator('#marcusStatus').count()?await page.locator('#marcusStatus').textContent():'not open', errors);throw e});
  assert(await page.locator('#marcusSend').isDisabled(),'consentimento obrigatório');
  await page.locator('#marcusConsent').check();
  assert(!(await page.locator('#marcusSheet').isVisible()),'a ficha começa recolhida');
  const chatRatio=await page.evaluate(()=>document.querySelector('#marcusMessages').getBoundingClientRect().height/document.querySelector('.marcus-shell').getBoundingClientRect().height);
  assert(chatRatio>=(viewport.height<=530?.55:.62),'bate-papo ocupa apenas '+Math.round(chatRatio*100)+'% da janela');
  await page.locator('#marcusSettingsToggle').click();
  assert(await page.locator('#marcusEnabled').isVisible(),'ajustes acessíveis');
  const bounds=await page.evaluate(()=>{const dialog=document.querySelector('#marcusDialog').getBoundingClientRect();const tests=[...document.querySelectorAll('.marcus-dialog input[type=checkbox],.marcus-consent span,.marcus-settings span,#marcusInput,#marcusReview')].map(el=>{const r=el.getBoundingClientRect();return {name:el.id||el.textContent,width:r.width,left:r.left,right:r.right}});return {dialog:{left:dialog.left,right:dialog.right},tests,scrollWidth:document.querySelector('.marcus-shell').scrollWidth,clientWidth:document.querySelector('.marcus-shell').clientWidth};});
  assert(bounds.scrollWidth<=bounds.clientWidth+1,JSON.stringify(bounds));
  for(const b of bounds.tests){assert(b.left>=bounds.dialog.left-1&&b.right<=bounds.dialog.right+1,JSON.stringify(b));if(['marcusConsent','marcusEnabled','marcusPublicEnabled'].includes(b.name))assert(b.width<=18,JSON.stringify(b));}
  await page.locator('#marcusSettingsToggle').click();
  assert(!(await page.locator('#marcusEnabled').isVisible()),'ajustes recolhidos');
  await page.locator('#marcusFileInput').setInputFiles({name:'falha.pdf',mimeType:'application/pdf',buffer:Buffer.from('fixture')});
  await page.locator('#marcusSend').click();await page.waitForFunction(()=>document.querySelector('#marcusStatus').textContent.includes('Documento ilegível'));
  assert(await page.getByRole('button',{name:'Remover falha.pdf'}).isVisible());await page.getByRole('button',{name:'Remover falha.pdf'}).click();
  await page.locator('#marcusFileInput').setInputFiles({name:'ficha-teste.pdf',mimeType:'application/pdf',buffer:Buffer.from('fixture')});
  await page.locator('#marcusSend').click();await page.waitForFunction(()=>document.querySelector('#marcusStatus').textContent.includes('Rascunho privado salvo'));
  assert.match(await page.locator('#marcusStatus').textContent(),/8 páginas verificadas/);
  if(process.env.MARCUS_SCREENSHOTS){await fs.mkdir(process.env.MARCUS_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.MARCUS_SCREENSHOTS,viewport.width+'-chat.png')});}
  await page.locator('#marcusSheetToggle').click();
  assert(await page.locator('#marcusSheet').isVisible());
  assert.match(await page.locator('#marcusFields').textContent(),/Jardim América/);
  assert.match(await page.locator('#marcusFields').textContent(),/500\.000,00/);
  assert.equal(await page.locator('#marcusMeter').getAttribute('aria-valuenow'),'100');
  if(process.env.MARCUS_SCREENSHOTS){await fs.mkdir(process.env.MARCUS_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.MARCUS_SCREENSHOTS,viewport.width+'.png')});}
  await page.locator('#marcusSheetToggle').click();
  assert(!(await page.locator('#marcusSheet').isVisible()));
  assert(await page.locator('#marcusMessages').isVisible());
  await page.locator('#marcusReview').click();const review=await page.evaluate(()=>window.review);
  assert.equal(review.goal,'vender');assert.equal(review.seed.value,'500000');assert.equal(review.seed.rooms,'3');assert.equal(review.seed.consent,false);assert.equal(review.seed.publicConsent,false);
  await page.evaluate(()=>{saved=null;window.review=null;});await page.locator('#open').click();
  await page.waitForFunction(()=>document.querySelector('#marcusStatus').textContent.includes('Assistente local disponível'));
  await page.locator('#marcusConsent').check();
  await page.locator('#marcusInput').fill('**Dados do imóvel**\n- Nome do empreendimento: Terreno Fictício\n- Cidade: Rio Verde – GO\n- Bairro: Setor Exemplo\n- Endereço: Rua Teste\n- Quadra/Lote: Parte X\n- Metragem: **2.345,50 m²**\n- Frente: 32,75 m\n- Fundo: 71,25 m\n- Lateral direita: 73,19 m\n- Lateral esquerda: 62,10 m\n- Quantidade de quartos e suítes: Não se aplica\n- Vagas de garagem: Não se aplica\n- Proprietário conforme matrícula: Proprietário Fictício\n- Matrícula: 000.123\n- Zoneamento indicado no croqui: Zona Teste 3');
  await page.locator('#marcusSend').click();await page.waitForFunction(()=>document.querySelector('#marcusStatus').textContent.includes('Rascunho privado salvo'));
  assert.equal(await page.locator('#marcusQuick button').count(),0);
  assert.match(await page.locator('#marcusMessages').textContent(),/Para complementar depois/);
  await page.locator('#marcusSheetToggle').click();
  assert.match(await page.locator('#marcusFields').textContent(),/2\.345,5/);
  assert.match(await page.locator('#marcusFields').textContent(),/000\.123/);
  assert.match(await page.locator('#marcusFields').textContent(),/Proprietário Fictício/);
  await page.locator('#marcusSheetToggle').click();
  const pre=await page.locator('#marcusSavePre').boundingBox();assert(pre&&pre.x>=0&&pre.x+pre.width<=viewport.width);
  await page.locator('#marcusSavePre').click();
  await page.waitForFunction(()=>document.querySelector('#marcusStatus').textContent.includes('Pré-captação salva na lista privada'));
  const captured=await page.evaluate(()=>privateCapture);
  assert.equal(captured.name,'Proprietário Fictício');assert.equal(captured.landArea,'2345.5');assert.equal(captured.phone,undefined);
  assert.equal(captured.status,'Aguardando informações');assert.match(captured.notes,/Matrícula: 000\.123/);assert.match(captured.notes,/Frente \(m\): 32\.75/);
  assert(await page.locator('#marcusSavePre').isDisabled());
  assert.deepEqual(errors,[]);console.log('OK '+viewport.width+'x'+viewport.height+' — chat '+Math.round(chatRatio*100)+'%, layout, consentimento, falha, material, revisão, rascunho');
  await page.close();
 }
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
