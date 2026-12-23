// Teste completo do site num navegador, usando os emuladores do Firebase (npm run test:site).
// Simula: visitante cadastra imóvel -> admin entra com senha, coloca foto e publica ->
// visitante vê o imóvel SEM nome/telefone; oportunidades; fachada; sair do painel.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('../', import.meta.url);
const DIST = new URL('../dist/', import.meta.url);
const OUT = new URL('../test-results/', import.meta.url);
const ADMIN = 'admin@captacaoimobi.web.app';
const SENHA = 'SenhaDeTeste-2026';
const PHOTO = new URL('img/og-capa.jpg', ROOT).pathname;
const PHOTO2 = new URL('img/duo-hall.webp', ROOT).pathname;
const PHOTO3 = new URL('img/duo-fitness.webp', ROOT).pathname;
const extraPhotos=async n=>{const buffer=await readFile(new URL('img/logo-apehouse.png',ROOT));return Array.from({length:n},(_,i)=>({name:'foto-teste-'+i+'.png',mimeType:'image/png',buffer}));};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };

await mkdir(OUT, { recursive: true });
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
  try {
    const body = await readFile(new URL('.' + decodeURIComponent(path), DIST));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(8780, '127.0.0.1');
const BASE = 'http://127.0.0.1:8780/?emulador';

// Usuário admin no emulador de login.
const signUp = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=teste', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: ADMIN, password: SENHA, returnSecureToken: true }),
});
if (!signUp.ok) throw new Error('Não criou o admin no emulador: ' + await signUp.text());

const browser = await chromium.launch();
const errors = [];
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  // O SDK do Firebase vem da mesma versão instalada pelo npm (igual ao gstatic).
  await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/([^/?]+)/, async route => {
    const name = route.request().url().split('/').pop();
    route.fulfill({ body: await readFile(new URL('node_modules/firebase/' + name, ROOT)), contentType: 'text/javascript' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => {console.error('Erro de script:',e);errors.push('Erro de script: ' + e.message);});
  return page;
}
let passo = 0;
const ok = msg => console.log(`  ✓ ${++passo}. ${msg}`);
const shot = (page, name) => page.screenshot({ path: new URL(name + '.png', OUT).pathname, fullPage: false });
const expectToast = async (page, text) => page.locator('#toast', { hasText: text }).waitFor({ timeout: 20000 });

try {
  // 1) Visitante cadastra imóvel para vender.
  const visitor = await newPage({ width: 390, height: 844 });
  await visitor.goto(BASE + '#inicio');
  await visitor.click('#inicio [data-flow="vender"]');
  await visitor.locator('[data-intake-method="manual"]').waitFor({timeout:15000});
  if(await visitor.locator('[data-intake-method="ai"]').isVisible())throw Error('Assistente experimental liberado ao público por padrão.');
  await visitor.locator('[data-intake-method="voice"]').waitFor({timeout:15000});
  await visitor.click('[data-intake-method="manual"]');
  const f = '#wizardForm ';
  // Consulta por CEP é independente de bairro, inclusive para usuários iniciando do zero.
  await visitor.route('https://viacep.com.br/ws/12345678/json/',route=>route.fulfill({json:{cep:'12345-678',logradouro:'Avenida de Teste',bairro:'Bairro Fictício',localidade:'Cidade Fictícia',uf:'GO'}}));
  await visitor.route('https://viacep.com.br/ws/12345000/json/',route=>route.fulfill({json:{cep:'12345-000',logradouro:'',bairro:'',localidade:'Cidade Fictícia',uf:'GO'}}));
  await visitor.route('https://viacep.com.br/ws/00000000/json/',route=>route.fulfill({json:{erro:true}}));
  if(!(await visitor.locator(f+'[name=cep]').isEditable()))throw Error('CEP não está disponível no formulário vazio.');
  await visitor.fill(f+'[name=cep]','12345678');
  await visitor.locator('#addressStatus',{hasText:'preenchido automaticamente'}).waitFor();
  if(await visitor.locator(f+'[name=city]').inputValue()!=='Cidade Fictícia - GO'||await visitor.locator(f+'[name=district]').inputValue()!=='Bairro Fictício'||await visitor.locator(f+'[name=address]').inputValue()!=='Avenida de Teste')throw Error('CEP não completou a localização retornada.');
  await visitor.fill(f+'[name=cep]','12345000');await visitor.locator('#addressStatus',{hasText:'CEP geral'}).waitFor();
  await visitor.fill(f+'[name=address]','Rua manual');
  if(await visitor.locator(f+'[name=cep]').inputValue()!=='12345-000')throw Error('CEP geral apagado ao completar rua.');
  await visitor.fill(f+'[name=cep]','00000000');await visitor.locator('#addressStatus',{hasText:'CEP não encontrado'}).waitFor();
  if(await visitor.locator(f+'[name=address]').inputValue()!=='Rua manual')throw Error('CEP inválido apagou rua manual.');
  await visitor.fill(f+'[name=cep]','75912500');await visitor.locator('#addressStatus',{hasText:'preenchido automaticamente'}).waitFor();
  if(await visitor.locator(f+'[name=city]').inputValue()!=='Rio Verde'||await visitor.locator(f+'[name=district]').inputValue()!=='Jardim Europa'||await visitor.locator(f+'[name=address]').inputValue()!=='Avenida Alfredo Leão de Moraes')throw Error('CEP conhecido de Rio Verde incorreto.');
  if(await visitor.locator(f+'[name=block]').inputValue()||await visitor.locator(f+'[name=lot]').inputValue())throw Error('Quadra ou lote foram presumidos pelo CEP.');
  ok('CEP consulta endereço no cadastro vazio, com alternativa manual e CEP geral');

  await visitor.locator('#intakePasteToggle').click();
  await visitor.locator('#intakePasteText').fill('Tipo: Casa\nCidade: Rio Verde\nBairro: Jardim Europa\nDormitórios: 3\nValor pedido: 500 mil\nSituação financeira: Quitado');
  await visitor.locator('#intakeInterpret').click();
  await visitor.locator('#intakePasteReview').waitFor();
  if(await visitor.locator(f+'[name=type]').inputValue())throw Error('Interpretação alterou a ficha antes da confirmação.');
  await visitor.locator('#intakeApply').click();
  if(await visitor.locator(f+'[name=type]').inputValue()!=='Casa'||await visitor.locator(f+'[name=rooms]').inputValue()!=='3'||await visitor.locator(f+'[name=value]').inputValue()!=='500.000,00')throw Error('Preenchimento inteligente não transferiu dados para a ficha real.');
  if(await visitor.locator(f+'[name=consent]').isChecked()||await visitor.locator(f+'[name=publicConsent]').isChecked())throw Error('Consentimento não pode ser presumido.');
  ok('colagem e interpretação diretamente na ficha pública sem envio ou consentimento automático');
  await visitor.fill(f+'[name=landArea]','360');
  await visitor.fill('#captureM2Rate','900,00');
  if(!(await visitor.locator('#captureM2Total').textContent()).includes('324.000,00'))throw Error('Cálculo por m² incorreto.');
  if(await visitor.locator(f+'[name=value]').inputValue()!=='500.000,00')throw Error('Valor manual substituído sem confirmação.');
  await visitor.locator('#captureM2Apply').click();
  if(await visitor.locator(f+'[name=value]').inputValue()!=='324.000,00')throw Error('Valor por m² não transferido.');
  await visitor.fill(f+'[name=landArea]','400');
  if(!(await visitor.locator('#captureM2Manual').isVisible()))throw Error('Alteração da área não pediu nova confirmação.');
  await visitor.locator('#captureM2Manual').click();
  await visitor.fill(f+'[name=value]','650000');
  await visitor.selectOption(f+'[name=financial]','Ágio / cessão de direitos');
  if(await visitor.locator('#captureM2Apply').isDisabled())throw Error('Calculadora deve permitir aplicar valor pedido de ágio explicitamente.');
  await visitor.selectOption('#captureM2Mode','integral');
  if(!await visitor.locator('#captureM2Apply').isDisabled())throw Error('Não deve presumir saldo devedor ausente.');
  await visitor.fill(f+'[name=balance]','100000');
  await visitor.click('#captureM2Apply');
  if(await visitor.locator(f+'[name=value]').inputValue()!=='260.000,00')throw Error('Valor integral não deduziu saldo corretamente.');
  await visitor.fill(f+'[name=balance]','120000');
  if(!await visitor.locator('#captureM2Manual').isVisible())throw Error('Alteração do saldo precisa nova confirmação.');
  await visitor.selectOption('#captureM2Mode','pedido');
  await visitor.click('#captureM2Apply');
  if(await visitor.locator(f+'[name=value]').inputValue()!=='360.000,00')throw Error('Valor pedido não pode deduzir saldo separado.');
  await visitor.fill(f+'[name=balance]','');
  await visitor.selectOption(f+'[name=financial]','Quitado');
  await visitor.fill(f+'[name=value]','650000');
  ok('cálculo por m², confirmação, valor manual e proteção do ágio');


  await visitor.selectOption(f + '[name=type]', 'Casa');
  await visitor.fill(f + '[name=district]', 'Jardim Europa');
  await visitor.fill(f + '[name=rooms]', '3');
  await visitor.fill(f + '[name=suites]', '1');
  await visitor.fill(f + '[name=bathrooms]', '2');
  await visitor.fill(f + '[name=parking]', '1');
  await visitor.check(f + '[name=permuta][value="Sim"]');
  await visitor.fill(f + '[name=development]', 'Residencial Teste Vitrine');
  await visitor.fill(f + '[name=landArea]', '360');
  await visitor.selectOption(f + '[name=occupancy]', 'Desocupado');
  await visitor.selectOption(f + '[name=furnished]', 'Sem mobília');
  await visitor.selectOption(f + '[name=financial]', 'Quitado');
  await visitor.fill(f + '[name=value]', '650000');
  await visitor.fill(f + '[name=condoFee]', '450');
  await visitor.fill(f + '[name=iptu]', '1200');
  await visitor.fill(f + '[name=name]', 'Fulano Proprietario Teste');
  await visitor.fill(f + '[name=phone]', '(64) 98888-7777');
  await visitor.selectOption(f + '[name=relationship]', 'Proprietário');
  await visitor.check(f + '[name=consent]');
  await visitor.check(f + '[name=publicConsent]');
  await visitor.click('#continueStep');
  await visitor.locator('#wizard', { hasText: 'CADASTRO ENVIADO' }).waitFor({ timeout: 20000 });
  await shot(visitor, '01-visitante-cadastro-enviado');
  ok('visitante enviou o cadastro "Quero vender"');

  // 2) Antes da aprovação, o imóvel não aparece na vitrine.
  await visitor.goto(BASE + '#imoveis');
  await visitor.reload();
  await visitor.waitForTimeout(2500);
  if (await visitor.locator('#allGrid .capture-listing').count()) throw new Error('Imóvel apareceu antes da aprovação.');
  ok('imóvel ainda não aparece no portfólio (aguarda aprovação)');

  // 3) Admin: senha errada é recusada; senha certa entra.
  const admin = await newPage();
  await admin.goto(BASE + '#gestao');
  await admin.locator('#loginView').waitFor();
  if (await admin.locator('#adminView').isVisible()) throw new Error('Painel aberto sem login.');
  await admin.fill('#loginPass', 'errada123');
  await admin.click('#loginForm [type=submit]');
  await admin.locator('#loginError', { hasText: 'incorretos' }).waitFor({ timeout: 15000 });
  ok('senha errada é recusada e o painel não abre');
  await admin.fill('#loginUser', 'admin');
  await admin.fill('#loginPass', SENHA);
  await admin.click('#loginForm [type=submit]');
  await admin.locator('#adminView').waitFor({ state: 'visible', timeout: 20000 });
  await admin.click('[data-view="all"]');
  await admin.locator('#adminContent', { hasText: 'Fulano Proprietario Teste' }).waitFor({ timeout: 20000 });
  await shot(admin, '02-admin-cadastros');
  ok('admin entrou com usuário "admin" e senha e viu o cadastro do cliente');


  // Financeiro privado: projeção padrão, cálculo do repasse, recebimento e persistência.
  await admin.click('#adminNav [data-view="finance"]');
  await admin.locator('.finance-hero').waitFor({timeout:20000});
  if(await admin.inputValue('#fin-default-rate')!=='5,00'||await admin.inputValue('#fin-default-my')!=='50,00')throw Error('Regra padrão inicial incorreta');
  await admin.fill('#fin-default-rate','6');
  await admin.fill('#fin-default-my','40');
  await admin.click('#finance-save-defaults');
  await admin.locator('#finance-list tr',{hasText:'Fulano Proprietario Teste'}).getByText('15.600,00',{exact:false}).waitFor({timeout:20000});
  const finRow=admin.locator('#finance-list tr',{hasText:'Fulano Proprietario Teste'});
  await finRow.locator('[data-finance-id]').click();
  await admin.locator('#financeEditDialog').waitFor();
  await admin.fill('#fin-proposal','1000000');
  await admin.click('[data-fin-preset="propria"]');
  await admin.locator('#fin-breakdown .finance-net',{hasText:'25.000,00'}).waitFor();
  await admin.click('[data-fin-preset="captador40"]');
  await admin.locator('#fin-breakdown .finance-net',{hasText:'15.000,00'}).waitFor();
  if(await admin.locator('[data-fin-preset]').count()!==2)throw Error('Apenas as duas regras confirmadas devem estar disponíveis');
  await admin.selectOption('#fin-stage','contratada');
  await admin.fill('#fin-proposal','500000');
  await admin.fill('#fin-closed','500000');
  await admin.fill('#fin-contract','2026-01-01');
  await admin.fill('#fin-rate','6');
  await admin.fill('#fin-my','40');
  await admin.fill('#fin-captor','25');
  await admin.fill('#fin-captor-name','Captador Teste');
  await admin.fill('#fin-expenses','500');
  await admin.locator('#fin-breakdown .finance-net',{hasText:'8.500,00'}).waitFor();
  await admin.fill('#fin-payment-date','2026-01-15');
  await admin.fill('#fin-payment-amount','3000');
  await admin.click('#fin-add-payment');
  await admin.locator('#fin-payments',{hasText:'3.000,00'}).waitFor();
  await admin.click('#fin-save');
  await admin.locator('#financeEditDialog').waitFor({state:'hidden',timeout:20000});
  await finRow.getByText('8.500,00',{exact:false}).waitFor();
  await admin.locator('.finance-kpi',{hasText:'A receber'}).getByText('5.500,00',{exact:false}).waitFor();
  await admin.click('#finance-refresh');
  await admin.waitForFunction(()=>document.querySelector('#finance-refresh')?.disabled===false);
  await admin.locator('.finance-kpi',{hasText:'A receber'}).getByText('5.500,00',{exact:false}).waitFor();
  for(const width of [320,390,1280]){
    await admin.setViewportSize({width,height:844});
    const bounds=await admin.locator('.finance-grid').first().evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:innerWidth}));
    if(bounds.left< -1||bounds.right>width+1)throw Error('Painel financeiro excede viewport: '+JSON.stringify(bounds));
  }
  await admin.setViewportSize({width:1280,height:900});
  await shot(admin,'02-financeiro-comissoes');
  ok('financeiro: taxas, comissão líquida, captador, recebimento e consulta persistida');


  // Perfil público: editar e salvar, recarregar no outro navegador e reproduzir por link.
  await admin.click('[data-view="about"]');
  await admin.locator('#aboutForm').waitFor();
  await admin.fill('#aboutForm [name=instagram]','https://example.com/perfil');
  await admin.click('#aboutForm [type=submit]');
  await admin.locator('#aboutSaveStatus',{hasText:'Informe um @usuário'}).waitFor();
  await admin.fill('#aboutForm [name=instagram]','@perfil_teste');
  await admin.fill('#aboutForm [name=bio]','Apresentação de teste em Rio Verde.');
  await admin.fill('#aboutVideoTitle','Tour de teste');
  await admin.fill('#aboutVideoUrl','https://www.instagram.com/reel/Dg2RWhmRRGc/');
  await admin.click('#aboutVideoAdd');
  await admin.fill('#aboutVideoTitle','Apresentação de teste');
  await admin.fill('#aboutVideoUrl','https://youtu.be/abcdefghijk');
  await admin.click('#aboutVideoAdd');
  // Atribui uma capa personalizada sem alterar o link nem a ordem dos vídeos.
  const coverChooser=admin.waitForEvent('filechooser');
  await admin.locator('[data-about-cover="1"]').click();
  await (await coverChooser).setFiles(PHOTO);
  await admin.locator('#aboutSaveStatus',{hasText:'Capa pronta'}).waitFor();
  if(!((await admin.locator('.about-admin-thumb').nth(1).getAttribute('src'))||'').startsWith('data:image/jpeg;base64,'))throw Error('Capa personalizada não preparada.');
  await admin.click('#aboutForm [type=submit]');
  await admin.locator('#aboutSaveStatus',{hasText:'salvos no site'}).waitFor({timeout:20000});
  await visitor.goto(BASE+'#sobre-mim');
  await visitor.reload();
  await visitor.locator('#aboutContent',{hasText:'Apresentação de teste em Rio Verde.'}).waitFor({timeout:20000});
  await visitor.locator('.about-video-card',{hasText:'Tour de teste'}).waitFor();
  if(await visitor.locator('.about-instagram').getAttribute('href')!=='https://www.instagram.com/perfil_teste/')throw Error('Instagram incorreto no perfil.');
  if(await visitor.locator('.about-video-card').count()!==2)throw Error('Vídeos não gravados no perfil.');
  if(await visitor.locator('.about-cover-image').first().getAttribute('src')!=='img/about-reel-Dg2RWhmRRGc.jpg')throw Error('Miniatura original não vinculada ao Reel.');
  if(!((await visitor.locator('.about-cover-image').nth(1).getAttribute('src'))||'').startsWith('data:image/jpeg;base64,'))throw Error('Capa personalizada não persistiu no perfil público.');
  await visitor.locator('.about-cover-image').first().evaluate(img=>img.decode());
  await visitor.locator('.about-cover-image').nth(1).evaluate(img=>img.decode());
  if(await visitor.locator('#launches').isVisible())throw Error('Lançamentos aparecem na página Sobre mim.');
  // Bloqueia a rede do iframe sintético, verificando a criação do player sem depender de terceiros.
  await visitor.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({contentType:'text/html',body:'<html><body>Vídeo de teste</body></html>'}));
  await visitor.locator('[data-about-play]').click();
  await visitor.locator('#aboutVideoPlayer iframe').waitFor();
  for(const width of [320,390,1280]){
    await visitor.setViewportSize({width,height:844});
    const bounds=await visitor.locator('#aboutPage').evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
    if(bounds.scroll>bounds.client+1)throw Error('Página Sobre mim transborda: '+JSON.stringify(bounds));
  }
  await visitor.setViewportSize({width:390,height:844});
  await shot(visitor,'02a-sobre-mim');
  await visitor.goto(BASE+'#imoveis');
  await admin.click('[data-view="all"]');
  await admin.click('[data-view="about"]');
  await admin.locator('#aboutForm').waitFor();
  if(await admin.locator('.about-admin-video').count()!==2)throw Error('Perfil não recuperado ao reabrir painel.');
  await admin.locator('[data-about-remove="0"]').click();
  await admin.click('#aboutForm [type=submit]');
  await admin.locator('#aboutSaveStatus',{hasText:'salvos no site'}).waitFor({timeout:20000});
  const profile=await admin.evaluate(async()=>{const db=await backend();return db.loadAboutProfile();});
  if(profile.videos.length!==1||profile.videos[0].title!=='Apresentação de teste'||!profile.videos[0].cover?.startsWith('data:image/jpeg;base64,'))throw Error('Remoção não persistiu.');
  ok('perfil Sobre mim: edição, Instagram, vídeos, persistência e navegação');


  // MARCUS local: extração real sem modelo remoto, rascunho, revisão e desativação.
  await admin.click('#adminMarcus');
  await admin.locator('#marcusStatus',{hasText:'Assistente local disponível'}).waitFor({timeout:20000});
  if(await admin.locator('#marcusSend').isEnabled())throw Error('Assistente aceitou dados sem autorização.');
  if(await admin.locator('#marcusPublicEnabled').isChecked())throw Error('Assistente liberado ao público por padrão.');
  await admin.check('#marcusConsent');
  await admin.fill('#marcusInput','Quero vender apartamento; Empreendimento: Seven Europa; Bairro: Jardim Europa; Cidade: Rio Verde; ágio de 150 mil; saldo devedor: 230 mil; parcelas 46/180');
  await admin.click('#marcusSend');
  await admin.locator('#marcusStatus',{hasText:'Rascunho privado salvo'}).waitFor({timeout:20000});
  if(!(await admin.locator('#marcusFields').textContent()).includes('Seven Europa'))throw Error('Assistente não identificou empreendimento.');
  await admin.click('#marcusReview');
  await admin.locator('#wizardForm').waitFor();
  if(await admin.locator(f+'[name=development]').inputValue()!=='Seven Europa')throw Error('Assistente não transferiu empreendimento.');
  if(await admin.locator(f+'[name=financial]').inputValue()!=='Ágio / cessão de direitos')throw Error('Assistente não transferiu ágio.');
  if(await admin.locator(f+'[name=installmentTotal]').inputValue()!=='180')throw Error('Assistente não transferiu total de parcelas.');
  if(await admin.locator(f+'[name=consent]').isChecked()||await admin.locator(f+'[name=publicConsent]').isChecked())throw Error('Assistente marcou autorização indevidamente.');
  await admin.locator('#wizard [data-close=flow]').click();
  await admin.click('#adminMarcus');
  await admin.locator('#marcusStatus',{hasText:'Assistente local disponível'}).waitFor({timeout:20000});
  await admin.locator('#marcusMessages',{hasText:'Retomei seu rascunho privado'}).waitFor();
  await admin.click('#marcusSettingsToggle');
  await admin.uncheck('#marcusEnabled');
  await admin.locator('#marcusStatus',{hasText:'Assistente desativado'}).waitFor();
  if(await admin.locator('#marcusSend').isEnabled())throw Error('Assistente ativo após desligar.');
  await admin.check('#marcusEnabled');
  await admin.locator('#marcusStatus',{hasText:'Assistente disponível no modo local'}).waitFor();
  await admin.click('#marcusClose');
  ok('assistente local: extração, rascunho privado, revisão manual e controle de desativação');

  // Caixa de entrada: novos cadastros públicos são alertas persistentes até o atendimento.
  await admin.click('[data-view="dashboard"]');
  const count=admin.locator('#receivedCount');
  await admin.locator('#receivedCard.has-pending').waitFor();
  if(await count.innerText()!=='1')throw Error('Primeiro cadastro público não entrou na fila.');
  for(const width of [320,390,1280]){
    await admin.setViewportSize({width,height:844});
    const bounds=await admin.locator('#receivedCard').evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth,scroll:el.scrollWidth,client:el.clientWidth};});
    if(bounds.left< -1||bounds.right>width+1||bounds.scroll>bounds.client+1)throw Error('Cartão de entrada desalinhado: '+JSON.stringify(bounds));
  }
  await admin.setViewportSize({width:1280,height:900});
  await shot(admin,'02b-recebidas-alerta');
  await admin.click('#receivedCard');
  const initialRow=admin.locator('.received-row',{hasText:'Fulano Proprietario Teste'});
  await initialRow.locator('[data-detail]').click();
  await admin.locator('#detailForm').waitFor();
  if(await admin.locator('#detailForm [name=status]').inputValue()!=='Aguardando atendimento')throw Error('Ficha pendente deve abrir em Aguardando atendimento.');
  await admin.locator('#detail [data-close="detail"]').click();
  await initialRow.waitFor();
  const initialId=await initialRow.locator('[data-start-service]').getAttribute('data-start-service');
  await initialRow.locator('[data-start-service]').click();
  await expectToast(admin,'Atendimento iniciado');
  await admin.locator('.received-list').waitFor({state:'hidden'});
  const savedService=await admin.evaluate(async id=>{const db=await backend();const repeat=await db.startLeadService(id);const lead=(await db.loadLeads()).find(r=>r.id===id);return {repeat,status:lead.status,type:lead.type,history:lead.history.filter(h=>h.text==='Atendimento iniciado pelo corretor.').length};},initialId);
  if(savedService.repeat!==false||savedService.status!=='Em atendimento'||savedService.type!=='Casa'||savedService.history!==1)throw Error('Início não persistiu ou duplicou atendimento.');
  ok('abrir ficha não remove o alerta; iniciar atendimento salva etapa sem duplicar histórico');

  await admin.click('[data-view="dashboard"]');
  if(await count.innerText()!=='0'||await admin.locator('#receivedCard.has-pending').count())throw Error('Alerta não apagou ao iniciar atendimento.');
  const manualId=await admin.evaluate(async()=>{const db=await backend();return db.sendLead({name:'Cliente manual teste',phone:'64999991111',goal:'comprar',type:'Casa',consent:true});});
  const onlineId=await visitor.evaluate(async()=>{const db=await backend();return db.sendLead({name:'Cliente online teste',phone:'64999992222',goal:'comprar',type:'Casa',consent:true});});
  await admin.waitForFunction(()=>document.querySelector('#receivedCount')?.textContent==='1',null,{timeout:20000});
  await admin.click('#receivedCard');
  const newRow=admin.locator('.received-row',{hasText:'Cliente online teste'});
  await newRow.waitFor();
  if(await admin.locator('.received-row').count()!==1||await admin.locator('.received-row',{hasText:'Cliente manual teste'}).count())throw Error('Cadastro manual gerou alerta.');
  ok('cadastro feito por outro navegador aparece ao vivo, sem recarregar; cadastro manual não gera alerta');
  await newRow.locator('[data-detail]').click();
  await admin.locator('#detailForm').waitFor();
  if(await admin.locator('#detailForm [name=status]').inputValue()!=='Aguardando atendimento')throw Error('A captação online não abriu na etapa da fila.');
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin,'Alterações salvas');
  await newRow.waitFor();
  await newRow.locator('[data-detail]').click();
  await admin.locator('#detailForm').waitFor();
  if(await admin.locator('#detailForm [name=status]').inputValue()!=='Aguardando atendimento')throw Error('Salvar mantendo a etapa não deve retirar da fila.');
  await admin.selectOption('#detailForm [name=status]','Nova captação');
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin,'Alterações salvas');
  await admin.locator('.received-list').waitFor({state:'hidden'});
  const reviewed=await admin.evaluate(async ids=>{const db=await backend(),all=await db.loadLeads();return ids.map(id=>{const r=all.find(x=>x.id===id);return {id:r?.id,status:r?.status,incomingReviewed:r?.incomingReviewed};});},[manualId,onlineId]);
  if(reviewed[0].status!=='Nova captação'||reviewed[1].status!=='Nova captação'||reviewed[1].incomingReviewed!==true)throw Error('Alterar para Nova captação não persistiu a triagem, ou removeu o cadastro.');
  ok('salvar Nova captação retira da fila e mantém o cadastro na carteira');
  await admin.reload();
  await admin.locator('#adminView').waitFor({state:'visible'});
  await admin.click('[data-view="dashboard"]');
  await admin.waitForFunction(()=>document.querySelector('#receivedCount')?.textContent==='0',null,{timeout:20000});
  if(await admin.locator('#receivedCard.has-pending').count())throw Error('Atendimento reapareceu após recarregar.');
  await admin.click('[data-view="all"]');
  await admin.locator('tr',{hasText:'Cliente online teste'}).getByText('Nova captação',{exact:true}).waitFor();
  await admin.evaluate(async ids=>{const db=await backend();for(const id of ids)await db.deleteLead(id);},[manualId,onlineId]);
  await admin.evaluate(()=>reloadAdminData());
  ok('fila vazia e nova captação aceita continuam corretas após recarregar');

  // Registros antigos continuam classificados no segmento com o novo nome.
  await admin.evaluate(async()=>{
    const db=await backend();
    const legacy=(await db.loadLeads()).find(r=>r.name==='Fulano Proprietario Teste');
    await db.saveLead({...legacy,segment:'Loteamentos'});
    await reloadAdminData();
  });
  await admin.click('[data-view="dashboard"]');
  const landSegment=admin.locator('[data-segment="Lotes e terrenos"]');
  if(await landSegment.locator('strong').innerText()!=='1')throw Error('Cadastro antigo não aparece no novo segmento.');
  await landSegment.click();
  if(await admin.locator('[data-filter="segment"]').inputValue()!=='Lotes e terrenos')throw Error('Filtro do segmento incorreto.');
  await admin.locator('tr',{hasText:'Fulano Proprietario Teste'}).waitFor();
  if(!(await admin.locator('tr',{hasText:'Fulano Proprietario Teste'}).innerText()).includes('Lotes e terrenos'))throw Error('Nome antigo apresentado na listagem.');
  ok('segmento antigo permanece classificado e filtrável como Lotes e terrenos');

  // 4) Admin abre a ficha, coloca foto e publica.
  await admin.click('#adminContent [data-detail]');
  await admin.locator('#detailForm').waitFor();
  const segmentSelect=admin.locator('#detailForm [name=segment]');
  if(await segmentSelect.inputValue()!=='Lotes e terrenos'||await segmentSelect.locator('option',{hasText:'Loteamentos'}).count())throw Error('Opção de segmento incorreta na ficha.');
  await admin.setInputFiles('#detailForm [data-gallery-upload]', [PHOTO,PHOTO2]);
  await admin.locator('#detailForm [data-gallery-count]', { hasText: '2 fotos' }).waitFor({ timeout: 20000 });
  await admin.setInputFiles('#detailForm [data-gallery-upload]', [{name:'invalida.heic',mimeType:'image/heic',buffer:Buffer.from('arquivo inválido')},{name:'foto-valida.webp',mimeType:'image/webp',buffer:await readFile(PHOTO3)}]);
  await admin.locator('#detailForm [data-gallery-count]', { hasText: '3 fotos' }).waitFor({ timeout: 20000 });
  await admin.locator('#detailForm [data-gallery-status]', {hasText:'invalida.heic'}).waitFor();
  await admin.setInputFiles('#detailForm [data-gallery-upload]',await extraPhotos(10));
  await admin.locator('#detailForm [data-gallery-count]',{hasText:'13 fotos'}).waitFor({timeout:30000});
  if(await admin.locator('#detailForm [data-gallery-list] img').count()!==13)throw Error('A ficha limitou as fotos a dez.');
  ok('galeria aceita lote com mais de dez fotos e preserva as válidas quando uma falha');
  const originalListingPhoto=await admin.locator('#detailForm .photo-frame-thumbnail img').first().getAttribute('src');
  await admin.click('#detailForm [data-gadjust="0"]');
  await admin.selectOption('#detailForm [data-frame-fit]','cover');
  await admin.locator('#detailForm [data-frame-y]').fill('10');
  await admin.locator('#detailForm .photo-frame-preview.vertical [data-frame-move="up"]').click();
  if(await admin.locator('#detailForm [data-frame-y]').inputValue()!=='15')throw Error('Seta de posicionamento não moveu a foto.');
  await admin.locator('#detailForm .photo-frame-preview.horizontal [data-frame-move="right"]').click();
  if(await admin.locator('#detailForm [data-frame-x]').inputValue()!=='45')throw Error('Seta horizontal não moveu a foto.');
  await admin.locator('#detailForm .photo-frame-preview.horizontal [data-frame-move="left"]').click();
  await admin.locator('#detailForm [data-frame-zoom]').fill('1.25');
  await admin.click('#detailForm [data-frame-apply]');
  if(await admin.locator('#detailForm .photo-frame-thumbnail img').first().getAttribute('src')!==originalListingPhoto)throw Error('Ajuste modificou o arquivo da foto.');
  await admin.locator('#detailForm details',{hasText:'Localização e tipo'}).locator('summary').click();
  await admin.fill('#detailForm [name=address]','Avenida Teste');
  await admin.fill('#detailForm [name=number]','100');
  await admin.fill('#detailForm [name=cep]','75912-500');
  await admin.waitForFunction(()=>document.querySelector('#detailForm [name=address]').value==='Avenida Alfredo Leão de Moraes');
  await admin.check('#detailForm [name=publicLocationConsent]');
  await admin.locator('#detailForm details',{hasText:'Valores e negociação'}).locator('summary').click();
  await admin.selectOption('#detailForm [name=docs]','Contrato de compra e venda');
  // A edição de uma captação existente também precisa calcular pela metragem cadastrada.
  await admin.fill('#detailForm #detailM2Rate','900,00');
  if(!(await admin.locator('#detailForm #detailM2Total').textContent()).includes('324.000,00'))throw Error('Cálculo por m² do painel não usa a metragem cadastrada.');
  if(await admin.locator('#detailForm [name=value]').inputValue()!=='650.000,00')throw Error('Calculadora do painel substituiu valor antes da confirmação.');
  await admin.click('#detailForm #detailM2Apply');
  if(await admin.locator('#detailForm [name=value]').inputValue()!=='324.000,00')throw Error('Cálculo por m² não aplicado na edição.');
  await admin.fill('#detailForm [name=value]','650000');
  await admin.selectOption('#detailForm [name=financial]','Financiado / saldo devedor');
  if(await admin.locator('#detailForm #detailM2Apply').isDisabled())throw Error('Calculadora não pode estar bloqueada para financiado.');
  await admin.click('#detailForm #detailM2Apply');
  if(await admin.locator('#detailForm [name=value]').inputValue()!=='324.000,00')throw Error('Valor pedido financiado não foi aplicado.');
  await admin.selectOption('#detailForm #detailM2Mode','integral');
  await admin.fill('#detailForm [name=balance]','100000');
  await admin.click('#detailForm #detailM2Apply');
  if(await admin.locator('#detailForm [name=value]').inputValue()!=='224.000,00')throw Error('Valor integral financiado não deduziu saldo.');
  await admin.selectOption('#detailForm [name=financial]','Quitado');
  await admin.fill('#detailForm [name=value]','650000');
  await admin.fill('#detailForm [name=balance]','');
  ok('calculadora por m² também na edição administrativa com opção manual');

  await admin.locator('#detailForm details',{hasText:'Características'}).locator('summary').click();
  await admin.selectOption('#detailForm [name=occupancy]','Desocupado');
  await admin.fill('#detailForm [name=features]','Área de lazer e acabamento de teste');
  await admin.click('#detailForm [data-copy-public-features]');
  if(await admin.locator('#detailForm [name=publicFeatures]').inputValue()!=='Área de lazer e acabamento de teste')throw Error('Diferenciais não foram copiados para revisão.');
  await admin.check('#detailForm [name=listingPublished]');
  await admin.check('#detailForm [name=featured]');
  await admin.fill('#detailForm [name=publicDescription]','CPF: 123.456.789-00');
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin,'Remova CPF');
  await admin.fill('#detailForm [name=publicDescription]','');
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin, 'Alterações salvas');
  const savedSegment=await admin.evaluate(async()=>{ const db=await backend();return (await db.loadLeads()).find(r=>r.name==='Fulano Proprietario Teste').segment; });
  if(savedSegment!=='Lotes e terrenos')throw Error('Novo segmento não foi salvo.');
  ok('admin colocou foto, publicou e destacou em Oportunidades; novo segmento salvo');

  // 5) Visitante (outro navegador) vê o imóvel sem dados pessoais.
  const visitor2 = await newPage({ width: 390, height: 844 });
  await visitor2.goto(BASE + '#imoveis');
  await visitor2.locator('#allGrid .capture-listing').first().waitFor({ timeout: 20000 });
  const projected=await visitor2.evaluate(async()=>{const db=await backend();return (await db.loadPublic()).listings.find(r=>r.development==='Residencial Teste Vitrine');});
  if(!projected||projected.occupancy!=='Desocupado'||projected.docs!=='Contrato de compra e venda'||['name','phone','cpf','notes','attachments','features','creditor','arrears','commission'].some(k=>k in projected))throw Error('Projeção pública incompleta ou inclui campos privados.');
  const refreshExisting=await admin.evaluate(async()=>{const db=await backend();const r=(await db.loadLeads()).find(r=>r.name==='Fulano Proprietario Teste');return db.refreshPublicListingStatus(r.id);});
  if(refreshExisting!==true)throw Error('Atualização de ficha publicada falhou.');
  const card = await visitor2.locator('#allGrid').innerText();
  if(!card.includes('13 fotos'))throw Error('As treze fotos não foram publicadas.');
  const savedPhotos=await admin.evaluate(async()=>{const db=await backend();const lead=(await db.loadLeads()).find(r=>r.name==='Fulano Proprietario Teste');return (await db.getPhotos('listing:'+lead.id,true)).length;});
  if(savedPhotos!==13)throw Error('As 13 fotos não persistiram no banco.');
  if (!card.includes('Jardim Europa')) throw new Error('Card sem o bairro.');
  const pageText = await visitor2.locator('body').innerText();
  for (const secret of ['Fulano', '98888', '7777']) if (pageText.includes(secret)) throw new Error('Dado pessoal apareceu na página: ' + secret);
  await shot(visitor2, '03-visitante-portfolio');
  // Lançamentos: mesmas fotos/colunas, linhas de metadados, título, descrição e ação
  // compartilhadas entre cards lado a lado, incluindo crescimento dinâmico do texto.
  const verifyLaunchRows=async (selector,width)=>{
    const launchCards=visitor2.locator(selector+' > a.launch-card');
    if(await launchCards.count()<2)throw Error('São necessários pelo menos dois lançamentos para comparar.');
    const rows=await launchCards.evaluateAll(els=>els.map(el=>{
      const rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};
      const photo=el.querySelector('.launch-photo'), info=el.querySelector('.launch-info');
      const [meta,title,description,cta]=info.children;
      const style=getComputedStyle(cta);
      return {card:rect(el),photo:rect(photo),meta:rect(meta),title:rect(title),description:rect(description),cta:rect(cta),
        label:cta.innerText,link:el.getAttribute('href'),color:style.color,bg:style.backgroundColor,overflow:cta.scrollWidth-cta.clientWidth};
    }));
    const near=(a,b)=>Math.abs(a-b)<=1;
    for(const r of rows){
      if(r.card.left< -1||r.card.right>width+1||r.cta.left<r.card.left||r.cta.right>r.card.right||r.cta.bottom>r.card.bottom||
        r.title.top<r.meta.bottom-1||r.description.top<r.title.bottom-1||r.cta.top<r.description.bottom-1||
        r.cta.height<44||r.overflow>1||!r.label.includes('Conhecer empreendimento')||!r.link.startsWith('#empreendimento-')||
        r.color!=='rgb(255, 255, 255)'||!['rgb(8, 120, 62)','rgb(6, 103, 54)'].includes(r.bg))
        throw Error('Card de lançamento desconfigurado em '+width+': '+JSON.stringify(r));
      for(const other of rows.filter(x=>near(x.card.top,r.card.top))){
        if(!['card','photo','meta','title','description','cta'].every(k=>near(other[k].top,r[k].top))||
          !near(other.card.bottom,r.card.bottom)||!near(other.cta.bottom,r.cta.bottom))
          throw Error('Linhas dos lançamentos desalinhadas em '+width+': '+JSON.stringify([r,other]));
      }
    }
  };
  for(const [hash,selector] of [['#imoveis','#allGrid .catalog-launch-group .property-development-grid'],['#inicio','#launchGrid']]){
    await visitor2.goto(BASE+hash);
    await visitor2.locator(selector+' > a.launch-card').first().waitFor({state:'visible'});
    for(const width of [320,375,390,430,768,1024,1280,1536]){
      await visitor2.setViewportSize({width,height:900});
      await verifyLaunchRows(selector,width);
    }
    // Alterar somente a cópia de teste, sem escrever no banco, para provar que as
    // linhas se adaptam a metadados, títulos e descrições arbitrariamente longos.
    await visitor2.setViewportSize({width:390,height:844});
    const launch=visitor2.locator(selector+' > a.launch-card').first();
    const original=await launch.evaluate(el=>{
      const fields=[...el.querySelector('.launch-info').children].slice(0,3);
      const old=fields.map(e=>e.textContent);
      fields[0].textContent+=' · Uma incorporadora de nome maior para testar a quebra em múltiplas linhas.';
      fields[1].textContent+=' — Residencial de teste com um título mais extenso';
      fields[2].textContent+=' · Uma descrição significativamente mais longa, sem cortar o conteúdo e sem modificar as fotos dos empreendimentos.';
      return old;
    });
    for(const width of [375,390,1280]){
      await visitor2.setViewportSize({width,height:900});
      await verifyLaunchRows(selector,width);
    }
    await launch.evaluate((el,values)=>values.forEach((v,i)=>el.querySelector('.launch-info').children[i].textContent=v),original);
    await visitor2.setViewportSize({width:390,height:844});
    await verifyLaunchRows(selector,390);
    await visitor2.locator(selector).screenshot({path:new URL('03b-lancamentos-'+hash.slice(1)+'-mobile.png',OUT).pathname});
    await visitor2.setViewportSize({width:1280,height:900});
    await visitor2.locator(selector).screenshot({path:new URL('03c-lancamentos-'+hash.slice(1)+'-desktop.png',OUT).pathname});
    const dest=await launch.getAttribute('href');
    await launch.locator('.launch-open').click();
    await visitor2.waitForURL(url=>url.hash===dest);
    await visitor2.goto(BASE+hash);
  }
  await visitor2.goto(BASE+'#imoveis');
  await visitor2.setViewportSize({width:390,height:844});
  await visitor2.locator('#allGrid .capture-listing').first().waitFor({timeout:20000});
  ok('lançamentos: títulos, textos e botão verde alinhados por linha em oito larguras, inclusive com texto aumentado e navegação do link');

  const framed=await visitor2.locator('#allGrid [data-listing-gallery] img').first().evaluate(img=>({fit:img.style.objectFit,position:img.style.objectPosition,zoom:img.style.transform,src:img.getAttribute('src')}));
  if(framed.fit!=='cover'||framed.position!=='50% 15%'||framed.zoom!=='scale(1.25)'||framed.src!==originalListingPhoto)throw Error('Enquadramento não persistiu no anúncio.');
  ok('ajuste de posição e zoom publicado sem modificar o arquivo');
  await visitor2.click('#allGrid [data-listing-gallery]');
  const img = visitor2.locator('#listingGalleryImage');
  await img.waitFor({ timeout: 20000 });
  if (!(await img.getAttribute('src')).startsWith('data:image/jpeg')) throw new Error('Foto não carregou.');
  if(await img.getAttribute('src')!==originalListingPhoto||await img.evaluate(el=>getComputedStyle(el).objectFit)!=='contain')throw Error('Galeria ampliada não preservou a foto inteira.');
  ok('galeria ampliada mostra a imagem integral, mesmo com capa recortada');
  const facts = await visitor2.locator('#listingGalleryContent').innerText();
  for (const t of ['Residencial Teste Vitrine', '360 m²', 'Sem mobília', 'Condomínio', 'IPTU', 'Localização', 'Avenida Alfredo Leão de Moraes, 100', '75912-500', 'Área de lazer e acabamento de teste','Ocupação','Desocupado','Situação documental','Contrato de compra e venda']) if (!facts.includes(t)) throw new Error('Faltou na vitrine: ' + t);
  for (const secret of ['Fulano','98888','7777']) if(facts.includes(secret))throw Error('Dado privado na ficha pública: '+secret);
  ok('ficha pública mostra endereço autorizado, CEP e diferenciais sem dados pessoais');
  const priceLabels=await visitor2.evaluate(()=>{
    const r={id:'ficticio',type:'Casa',city:'Rio Verde',district:'Bairro teste',value:'633440',financial:'Financiado / saldo devedor'};
    return {price:listingPrice(r),details:publicPropertyDetails(r,true),card:listingCard(r),quitado:listingPrice({...r,financial:'Quitado'}),agio:listingPrice({...r,financial:'Ágio / cessão de direitos'}),missing:listingPrice({...r,value:''})};
  });
  if(!priceLabels.price.includes('633.440,00')||priceLabels.price.includes('proprietário')||!priceLabels.details.includes('Valor anunciado (sem saldo devedor)')||!priceLabels.card.includes('Saldo devedor à parte')||priceLabels.card.includes('ao proprietário')||priceLabels.quitado!==priceLabels.price||!priceLabels.agio.includes('ágio')||priceLabels.missing!=='Valor sob consulta')throw Error('Preço público não ficou limpo ou as condições comerciais não estão claras.');
  ok('preço público de imóvel financiado sem sufixo ao proprietário e com saldo separado');

  const reference=await visitor2.evaluate(()=>publicPropertyDetails({type:'Apartamento',city:'Rio Verde',development:'Seven Europa',district:'Jardim Europa',address:'Endereço particular não autorizado',cep:'00000-000',phone:'Telefone privado',name:'Nome privado',balance:'999999'},true));
  if(!reference.includes('Avenida Alfredo Leão de Moraes')||!reference.includes('75912-500')||!reference.includes('referência')||['Endereço particular não autorizado','00000-000','Telefone privado','Nome privado','999999'].some(x=>reference.includes(x)))throw Error('Referência pública do empreendimento incorreta ou vazamento de campo privado.');
  ok('referência pública do empreendimento não usa endereço ou dados pessoais privados');
  // Confere o enquadramento e largura real em iPhones pequenos e grandes.
  for(const width of [320,375,390,430]){
    await visitor2.setViewportSize({width,height:844});
    const geometry=await visitor2.evaluate(()=>{
      const d=document.querySelector('#listingGalleryDialog'),c=document.querySelector('#listingGalleryContent');
      const box=d.getBoundingClientRect(),im=document.querySelector('#listingGalleryImage'),ib=im.getBoundingClientRect();
      return {left:box.left,right:box.right,viewport:innerWidth,scroll:d.scrollWidth,client:d.clientWidth,content:c.scrollWidth,contentClient:c.clientWidth,imageLeft:ib.left,imageRight:ib.right,fit:getComputedStyle(im).objectFit,grid:getComputedStyle(c.querySelector('.property-detail-grid')).gridTemplateColumns};
    });
    if(geometry.left< -1||geometry.right>width+1||geometry.scroll>geometry.client+1||geometry.content>geometry.contentClient+1||geometry.imageLeft<geometry.left-1||geometry.imageRight>geometry.right+1||geometry.fit!=='contain'||geometry.grid.split(' ').length!==1)throw Error('Ficha desalinhada no iPhone '+width+': '+JSON.stringify(geometry));
  }
  await visitor2.setViewportSize({width:390,height:844});
  ok('ficha e galeria responsivas em larguras de iPhone 320, 375, 390 e 430 px');
  await shot(visitor2, '04-visitante-detalhes');
  ok('visitante vê o imóvel com foto, sem nome e sem telefone do dono');
  await visitor2.keyboard.press('Escape');
  await visitor2.goto(BASE + '#oportunidades');
  await visitor2.locator('#oppGrid .capture-listing').first().waitFor({ timeout: 20000 });
  ok('imóvel destacado aparece em Oportunidades');
  for(const width of [320,375,390,430]){
    await visitor2.setViewportSize({width,height:844});
    const bounds=await visitor2.evaluate(()=>{
      const el=document.querySelector('#oppGrid .capture-listing'),im=el.querySelector('.listing-photo-btn img'),header=document.querySelector('#publicView > .topbar'),cta=el.querySelector('.wa-interest');
      const rect=e=>{const b=e.getBoundingClientRect();return [b.left,b.right];};
      return {viewport:innerWidth,body:document.documentElement.scrollWidth,card:rect(el),header:rect(header),cta:rect(cta),fit:getComputedStyle(im).objectFit,position:im.style.objectPosition};
    });
    if(bounds.body>width+1||[bounds.card,bounds.header,bounds.cta].some(([l,r])=>l< -1||r>width+1)||bounds.position!=='50% 15%')throw Error('Vitrine desalinhada no iPhone '+width+': '+JSON.stringify(bounds));
  }
  await visitor2.setViewportSize({width:390,height:844});
  ok('vitrine, cabeçalho e WhatsApp cabem no iPhone e preservam a posição da foto');


  // 6) Oportunidade cadastrada no painel.
  await admin.click('[data-view="offers"]');
  await admin.locator('#offerForm').waitFor();
  await admin.fill('#offerForm [name=title]', 'Lote de teste no Green Park');
  await admin.fill('#offerForm [name=development]', 'residencial teste vitrine');
  await admin.setInputFiles('#offerForm [data-gallery-upload]', [PHOTO,PHOTO2]);
  await admin.locator('#offerForm [data-gallery-count]', { hasText: '2 fotos' }).waitFor({ timeout: 20000 });
  await admin.setInputFiles('#offerForm [data-gallery-upload]',await extraPhotos(10));
  await admin.locator('#offerForm [data-gallery-count]',{hasText:'12 fotos'}).waitFor({timeout:30000});
  await admin.click('#offerForm [data-gadjust="0"]');
  await admin.selectOption('#offerForm [data-frame-fit]','contain');
  await admin.click('#offerForm [data-frame-apply]');
  await admin.check('#offerForm [name=published]');
  await admin.click('#offerForm [type=submit]');
  await expectToast(admin, 'Oportunidade salva');
  await visitor2.goto(BASE + '#oportunidades');
  await visitor2.reload();
  await visitor2.locator('#oppGrid', { hasText: 'Lote de teste no Green Park' }).waitFor({ timeout: 20000 });
  const offered=visitor2.locator('#oppGrid .launch-card',{hasText:'Lote de teste no Green Park'}).locator('.listing-photo-btn img');
  if(await offered.evaluate(el=>el.style.objectFit)!=='contain')throw Error('Foto inteira não aplicada na oportunidade.');
  if(!(await visitor2.locator('#oppGrid .launch-card',{hasText:'Lote de teste no Green Park'}).innerText()).includes('12 fotos'))throw Error('Oportunidade não publicou as doze fotos.');
  const group=visitor2.locator('#oppGrid [data-development-group="residencialtestevitrine"]');
  if(await group.locator('.launch-card').count()!==2)throw Error('Unidades do mesmo empreendimento não foram agrupadas.');
  ok('oportunidade e captação do mesmo empreendimento aparecem juntas, mesmo com grafia em minúsculas');
  // Regressão: dois cards com conteúdos de tamanhos distintos. O rodapé inteiro, não
  // só o limite inferior, deve ficar alinhado. O ícone e seu texto devem estar centrados.
  const gridSelector='#oppGrid [data-development-group="residencialtestevitrine"] .property-development-grid';
  for(const width of [320,375,390,430,768,1024,1280,1536]){
    await visitor2.setViewportSize({width,height:900});
    const cards=visitor2.locator(gridSelector+' .launch-card');
    const result=async()=>cards.evaluateAll(els=>els.map(el=>{
      const box=x=>{const b=x.getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height,cx:(b.left+b.right)/2,cy:(b.top+b.bottom)/2};};
      const wa=el.querySelector('.property-wa-link'),label=wa.querySelector('.property-wa-label'),icon=wa.querySelector('.wa-icon');
      return {card:box(el),footer:box(el.querySelector('.property-card-actions')),details:box(el.querySelector('.listing-details-btn')),
        button:box(wa),label:box(label),icon:box(icon),text:label.innerText,font:parseFloat(getComputedStyle(label).fontSize),
        link:wa.tagName,href:wa.href,ref:wa.dataset.listingInterest||wa.dataset.offerInterest};
    }));
    const verify=async()=>{
      const [a,b]=await result();
      const near=(x,y)=>Math.abs(x-y)<=1;
      if(!a||!b||!near(a.card.top,b.card.top)||!near(a.card.bottom,b.card.bottom)||
        !near(a.footer.top,b.footer.top)||!near(a.details.top,b.details.top)||!near(a.button.top,b.button.top)||!near(a.button.bottom,b.button.bottom)||
        [a,b].some(x=>x.button.left<x.card.left||x.button.right>x.card.right||x.button.top<x.details.bottom||x.card.left< -1||x.card.right>width+1||
          x.button.height<44||x.button.width<80||x.icon.width<17.5||x.icon.height<17.5||x.label.width<20||
          x.label.left<x.icon.right||x.label.right>x.button.right||x.label.bottom>x.button.bottom||x.label.top<x.button.top||
          !near(x.icon.cy,x.button.cy)||!near(x.label.cy,x.button.cy)||!near((x.icon.left+x.label.right)/2,x.button.cx)||
          x.text!=='Tenho interesse'||x.font<11||x.link!=='A'||!x.href.includes('wa.me/')||!new URL(x.href).searchParams.get('text').includes(x.ref)))
        throw Error('Rodapé/ícone/legenda do WhatsApp desalinhado na vitrine '+width+': '+JSON.stringify([a,b]));
    };
    await verify();
    await cards.first().hover();
    await visitor2.waitForTimeout(300);
    await verify();
  }
  // Testar a abertura real do link, sem contatar uma pessoa nem enviar mensagem:
  // intercepta somente o destino externo, confirma o URL de cada imóvel e fecha a aba.
  await visitor2.context().route('https://wa.me/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<title>WhatsApp simulado</title>Destino de teste, nenhuma mensagem enviada.'}));
  const confirmWA=async(link,mode)=>{
    const href=await link.getAttribute('href');
    const url=new URL(href),msg=url.searchParams.get('text'),ref=(await link.getAttribute('data-listing-interest'))||(await link.getAttribute('data-offer-interest'));
    if(url.hostname!=='wa.me'||url.pathname!=='/5564996414594'||!msg.includes('(ref. '+ref+')')||!msg.includes('Gostaria de saber mais.'))throw Error('Link WhatsApp incorreto: '+href);
    const [popup]=await Promise.all([visitor2.waitForEvent('popup'),mode==='icon'?link.locator('svg').click():mode==='keyboard'?link.press('Enter'):link.click()]);
    await popup.waitForLoadState('domcontentloaded');
    if(popup.url()!==href)throw Error('Clique não abriu o endereço do imóvel: '+popup.url());
    await popup.close();
  };
  await visitor2.setViewportSize({width:390,height:844});
  await confirmWA(group.locator('.capture-listing .property-wa-link'),'icon');
  await confirmWA(group.locator('[data-offer-interest]'),'keyboard');
  await group.locator('.capture-listing .listing-details-btn').click();
  await visitor2.locator('#listingGalleryDialog[open]').waitFor();
  await confirmWA(visitor2.locator('#listingGalleryContent .property-wa-link'),'click');
  await visitor2.keyboard.press('Escape');
  await visitor2.context().unroute('https://wa.me/**');
  // Capturas dos cards (incluindo o bloco inferior) em ambas as larguras de referência.
  await visitor2.locator(gridSelector).screenshot({path:new URL('04b-whatsapp-alinhado-mobile.png',OUT).pathname});
  await visitor2.setViewportSize({width:1280,height:900});
  await visitor2.locator(gridSelector).screenshot({path:new URL('04c-whatsapp-alinhado-desktop.png',OUT).pathname});
  await visitor2.setViewportSize({width:390,height:844});
  ok('Rodapé, ícone centrado e texto do WhatsApp alinhados em oito larguras; clique no ícone, teclado e link da ficha abriram os destinos corretos');
  const groups=await visitor2.evaluate(()=>groupedPropertyCards([{id:'s1',development:'Seven Europa',type:'Apartamento'},{id:'s2',development:'SEVEN EUROPA',type:'Apartamento'},{id:'v',development:'Vivare Habitat',type:'Apartamento'}],[]));
  if((groups.match(/data-development-group="sew?veneuropa"/g)||[]).length!==1||!groups.includes('data-development-group="vivarehabitat"'))throw Error('Agrupamento por empreendimento incorreto.');
  ok('nomes equivalentes ficam juntos e empreendimentos distintos ficam separados');

  // 7) Fachada: nova foto vai para o carrossel de todos.
  await admin.click('[data-view="facades"]');
  await admin.setInputFiles('#facadeUpload', [PHOTO,PHOTO2]);
  await admin.locator('#facadeCount', { hasText: '4 fotos' }).waitFor({ timeout: 20000 });
  await admin.setInputFiles('#facadeUpload',await extraPhotos(8));
  await admin.locator('#facadeCount',{hasText:'12 fotos'}).waitFor({timeout:30000});
  await admin.click('#facadeSave');
  await expectToast(admin, 'Capa e galeria salvas');
  await visitor2.goto(BASE + '#inicio');
  await visitor2.reload();
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 12, null, { timeout: 20000 });
  const facadeBounds=await visitor2.locator('#facadeNav').evaluate(el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right,width:innerWidth};});
  if(facadeBounds.left< -1||facadeBounds.right>facadeBounds.width+1)throw Error('Muitos indicadores desalinhados no celular.');
  ok('fachada publica doze fotos sem desalinhamento no celular');

  // 7b) Imagem real em 4K acima do limite de um documento: upload, capa e leitura pública.
  // JPEG válido de 3840 x 2160, com segmentos COM de tamanho controlado.
  // Os segmentos testam o limite de transporte sem depender da compressão do navegador.
  const jpeg4k = await admin.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3840; canvas.height = 2160;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0,0,3840,2160);
    gradient.addColorStop(0,'#455e75'); gradient.addColorStop(1,'#c49d65');
    ctx.fillStyle = gradient; ctx.fillRect(0,0,3840,2160);
    for(let y=0;y<2160;y+=24) for(let x=0;x<3840;x+=24){
      ctx.fillStyle = (x+y)%48===0?'rgba(255,255,255,.12)':'rgba(0,0,0,.12)';
      ctx.fillRect(x,y,12,12);
    }
    return canvas.toDataURL('image/jpeg',.95);
  });
  const jpeg = Buffer.from(jpeg4k.split(',')[1],'base64');
  if(jpeg[0]!==0xff||jpeg[1]!==0xd8||jpeg.length>2300000)throw Error('JPEG de teste inválido.');
  const segments=[];
  let size=jpeg.length;
  while(size<1600000){
    const count=Math.min(60000,1600000-size-4);
    if(count<=0)break;
    const part=Buffer.alloc(count+4,0x41);
    part[0]=0xff;part[1]=0xfe;part.writeUInt16BE(count+2,2);
    segments.push(part);size+=part.length;
  }
  const fixture=Buffer.concat([jpeg.subarray(0,2),...segments,jpeg.subarray(2)]);
  const large4k='data:image/jpeg;base64,'+fixture.toString('base64');
  if(fixture.length<1200000||fixture.length>2600000)throw Error('Tamanho incorreto do JPEG de teste.');
  await admin.setInputFiles('#facadeUpload', {
    name: 'teste-fachada-4k.jpg', mimeType: 'image/jpeg',
    buffer: Buffer.from(large4k.split(',')[1], 'base64'),
  });
  await admin.locator('#facadeCount', { hasText: '13 fotos' }).waitFor({ timeout: 20000 });
  const largeCard = admin.locator('.admin-gallery-card', { hasText: 'teste-fachada-4k.jpg' });
  await largeCard.locator('[data-facade-cover]').click();
  const saveFacadeAndConfirm = async () => {
    // O toast anterior dura 3,5 s: não confundir confirmação antiga com nova gravação.
    await admin.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 });
    await admin.click('#facadeSave');
    await expectToast(admin, 'Capa e galeria salvas');
    await admin.waitForFunction(() => !document.querySelector('#facadeSave').disabled);
  };
  const previewSrc = await admin.locator('#facadePreview').getAttribute('src');
  if (previewSrc !== large4k) throw Error('A imagem compatível foi alterada na prévia: ' + JSON.stringify({input:large4k.length,preview:previewSrc?.length,type:previewSrc?.slice(0,30)}));
  await saveFacadeAndConfirm();
  await visitor2.reload();
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 13, null, { timeout: 30000 });
  const loaded = await visitor2.locator('#inicio .hero-media img').first().evaluate(async img => {
    await img.decode();
    return {src: img.getAttribute('src'), width:img.naturalWidth,height:img.naturalHeight,alt:img.alt};
  });
  if(loaded.src!==large4k || loaded.width!==3840 || loaded.height!==2160) throw Error('A capa publicada diverge do original: '+JSON.stringify({size:loaded.src?.length,width:loaded.width,height:loaded.height,alt:loaded.alt,expected:large4k.length}));
  ok('fachada 4K acima de 1 MiB em Base64 salva e reconstruída byte a byte para o visitante');
  await admin.reload();
  await admin.locator('#adminView').waitFor({ state: 'visible', timeout: 20000 });
  await admin.click('[data-view="facades"]');
  await admin.locator('#facadeCount', { hasText: '13 fotos' }).waitFor({ timeout: 20000 });
  const restored = admin.locator('.admin-gallery-card', { hasText: 'teste-fachada-4k.jpg' });
  if (!(await restored.getAttribute('class')).includes('is-cover')) throw Error('A capa não persistiu após recarregar.');
  await restored.locator('[data-facade-remove]').click();
  await saveFacadeAndConfirm();
  await visitor2.reload();
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 12, null, { timeout: 20000 });
  ok('capa 4K persistiu após recarga e remoção preservou as outras fotos');

  // 7d) Duplicar imóvel dentro da ficha, sem publicar ou copiar mídias.
  await admin.click('[data-view="all"]');
  await admin.locator('tr',{hasText:'Fulano Proprietario Teste'}).first().locator('[data-detail]').click();
  await admin.locator('#duplicateLead').waitFor({timeout:20000});
  await admin.click('#duplicateLead');
  await expectToast(admin,'Cadastro duplicado como rascunho');
  if(!await admin.evaluate(()=>new Set(records.map(r=>r.id)).size===records.length))throw Error('A escuta em tempo real duplicou um cadastro na memória.');
  if(await admin.locator('#detailForm [name=name]').inputValue()!=='Fulano Proprietario Teste')throw Error('Nome não reaproveitado.');
  if(await admin.locator('#detailForm [name=development]').inputValue()!=='Residencial Teste Vitrine')throw Error('Empreendimento não reaproveitado.');
  if(await admin.locator('#detailForm [name=value]').inputValue()||await admin.locator('#detailForm [name=floor]').inputValue())throw Error('Dados específicos da unidade copiados.');
  if(await admin.locator('#detailForm [name=listingPublished]').isChecked()||await admin.locator('#detailForm [name=featured]').isChecked())throw Error('Cópia publicada automaticamente.');
  if(await admin.locator('#detailForm [data-gallery-list] img').count())throw Error('Fotos da unidade anterior copiadas.');
  await admin.locator('#detailForm [name=floor]').fill('Apto 402');
  await admin.locator('#detailForm [name=value]').fill('480000');
  await admin.locator('#toast').waitFor({state:'hidden',timeout:10000});
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin,'Alterações salvas');
  await admin.locator('tr',{hasText:'Fulano Proprietario Teste'}).nth(1).waitFor({timeout:20000});
  await visitor2.goto(BASE+'#oportunidades');
  await visitor2.reload();
  await visitor2.locator('#oppGrid [data-development-group="residencialtestevitrine"] .launch-card').nth(1).waitFor({timeout:20000});
  if(await visitor2.locator('#oppGrid [data-development-group="residencialtestevitrine"] .launch-card').count()!==2)throw Error('Rascunho duplicado apareceu publicamente.');
  ok('duplicação cria nova ficha privada, preserva proprietário e empreendimento e não copia fotos ou valores');

  // Cadastro por voz: texto de teste, sem microfone real nem dados de clientes.
  await admin.locator('[data-view="preCaptures"]').click();
  await admin.locator('#preCaptureForm [data-voice-text]').fill('Nome: João Teste Voz. Terreno no Hamoa de 450 metros, quer 350 mil de ágio e aceita permuta. Preciso pegar o extrato.');
  await admin.locator('#preCaptureForm [data-voice-analyze]').click();
  if(await admin.locator('#preCaptureForm [name=name]').inputValue())throw Error('Ditado preencheu antes da revisão.');
  await admin.locator('#preCaptureForm [data-voice-apply]').click();
  if(await admin.locator('#preCaptureForm [name=name]').inputValue()!=='João Teste Voz')throw Error('Nome do ditado não aplicado.');
  if(await admin.locator('#preCaptureForm [name=type]').inputValue()!=='Terreno ou lote')throw Error('Tipo do ditado não aplicado.');
  if(await admin.locator('#preCaptureForm [name=financial]').inputValue()!=='Ágio / cessão de direitos')throw Error('Ágio não aplicado.');
  if(await admin.locator('#preCaptureForm [name=landArea]').inputValue()!=='450')throw Error('Metragem não aplicada.');
  if(await admin.locator('#preCaptureForm [name=permuta]').inputValue()!=='Sim')throw Error('Permuta não aplicada.');
  await admin.locator('#preCaptureForm [type=submit]').click();
  await expectToast(admin,'Pré-captação salva.');
  await admin.locator('tr',{hasText:'João Teste Voz'}).locator('[data-edit-pre]').click();
  if(await admin.locator('#preCaptureForm [name=value]').inputValue()!=='350.000,00')throw Error('Valor não persistiu no banco.');
  await admin.locator('#cancelPreCapture').click();
  ok('pré-captação por transcrição revisável salva os campos no Firestore');
  await admin.locator('[data-view="waitingProperty"]').click();
  await admin.locator('#addWaitingBuyer').click();
  await admin.locator('#wizardForm [data-voice-text]').fill('Nome: Maria Teste Voz. Procura apartamento até 550 mil. Financiamento.');
  await admin.locator('#wizardForm [data-voice-analyze]').click();
  await admin.locator('#wizardForm [data-voice-apply]').click();
  if(await admin.locator('#wizardForm [name=name]').inputValue()!=='Maria Teste Voz')throw Error('Compradora não preenchida.');
  if(await admin.locator('#wizardForm [name=value]').inputValue()!=='550.000,00')throw Error('Orçamento não preenchido.');
  if(await admin.locator('#wizardForm [name=payment]').inputValue()!=='Financiamento')throw Error('Pagamento não preenchido.');
  await admin.locator('#wizard [data-close=flow]').click();
  ok('comprador aguardando imóvel aceita sugestões revisadas do ditado');

  // Nova captação do corretor: galeria no formulário, privada sem consentimento público.
  await admin.click('[data-view="all"]');
  await admin.click('#newLead');
  await admin.click('#wizardForm [data-goal="vender"]');
  await admin.selectOption('#wizardForm [name=type]','Casa');
  await admin.fill('#wizardForm [name=district]','Jardim Europa');
  await admin.selectOption('#wizardForm [name=occupancy]','Desocupado');
  await admin.selectOption('#wizardForm [name=furnished]','Sem mobília');
  await admin.selectOption('#wizardForm [name=financial]','Quitado');
  await admin.fill('#wizardForm [name=value]','500000');
  await admin.fill('#wizardForm [name=name]','Imovel lote de fotos teste');
  await admin.fill('#wizardForm [name=phone]','64999996666');
  await admin.selectOption('#wizardForm [name=relationship]','Proprietário');
  await admin.check('#wizardForm [name=consent]');
  await admin.setInputFiles('#wizardForm [data-gallery-upload]',[PHOTO,PHOTO2]);
  await admin.locator('#wizardForm [data-gallery-count]',{hasText:'2 fotos'}).waitFor({timeout:20000});
  await admin.setInputFiles('#wizardForm [data-gallery-upload]',await extraPhotos(10));
  await admin.locator('#wizardForm [data-gallery-count]',{hasText:'12 fotos'}).waitFor({timeout:30000});
  await admin.click('#continueStep');
  await admin.locator('#wizard',{hasText:'CADASTRO ENVIADO'}).waitFor({timeout:20000});
  const privatePhotos=await admin.evaluate(async()=>{const db=await backend();const lead=(await db.loadLeads()).find(r=>r.name==='Imovel lote de fotos teste');return {private:(await db.getPhotos('listing:'+lead.id,false)).length,published:(await db.getPhotos('listing:'+lead.id,true)).length};});
  if(privatePhotos.private!==12||privatePhotos.published!==0)throw Error('Fotos do cadastro privado não persistiram ou foram publicadas.');
  await admin.click('#wizard [data-close="flow"]');
  ok('nova captação manual salva doze fotos juntas sem exposição pública');

  await admin.click('[data-view="materials"]');
  await admin.fill('#matTitle','Teste lote de imagens');
  await admin.setInputFiles('#matFile',[PHOTO,PHOTO2]);
  await admin.click('#saveMaterial');
  await expectToast(admin,'2 materiais salvos');
  if(await admin.locator('#adminContent tr',{hasText:'Teste lote de imagens'}).count()!==2)throw Error('Seleção múltipla de materiais não persistiu.');
  ok('materiais do empreendimento aceitam dois arquivos de uma vez');
  // Showrooms Terra e Brezza: tabela autorizada, estados por cor, consulta e material do book.
  await admin.selectOption('#materialsProject','terracitta');
  await admin.locator('#importTerraOfficial').waitFor();
  await admin.locator('#catalogStockCsv').waitFor();
  const localTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T').slice(0,16);
  await admin.fill('#catalogStockSource','Tabela fictícia do emulador');
  await admin.fill('#catalogStockDate',localTime);
  await admin.fill('#catalogStockCsv','Quadra;Lote;Status;Área;Preço;Condições\nQTESTE;01;Status inválido;360;;');
  await admin.click('#catalogStockCheck');
  await admin.locator('#catalogStockStatus',{hasText:'confira'}).waitFor();
  await admin.fill('#catalogStockCsv','Quadra;Lote;Status;Área;Preço;Condições\nQTESTE;01;Disponível;360;450000;Condição de teste\nQTESTE;02;Vendido;365;;\nQTESTE;03;Em negociação;370;;');
  await admin.click('#catalogStockCheck');
  await admin.locator('#catalogStockStatus',{hasText:'3 registros validados'}).waitFor();
  admin.once('dialog',d=>d.accept());
  await admin.click('#catalogStockSave');
  await expectToast(admin,'Tabela de Terracittà Arbo salva');
  await visitor2.goto(BASE+'#empreendimento-terracitta');
  await visitor2.reload();
  await visitor2.locator('.catalog-unit.catalog-state-disponivel',{hasText:'01'}).waitFor({timeout:20000});
  if(await visitor2.locator('#projectThumbs button').count()!==33)throw Error('Galeria oficial Terra incompleta');
  await visitor2.locator('#projectThumbs button').nth(12).click();
  await visitor2.waitForFunction(()=>document.querySelector('#projectMedia img')?.naturalWidth>0);
  if(await visitor2.locator('#projectPage [data-catalog-film]').count()!==2)throw Error('Vídeos oficiais Terra incompletos');
  await visitor2.locator('#projectPage .catalog-video-player video').waitFor({state:'attached'});
  await visitor2.locator('.catalog-unit.catalog-state-vendido',{hasText:'02'}).waitFor();
  await visitor2.locator('.catalog-unit.catalog-state-negociacao',{hasText:'03'}).waitFor();
  await visitor2.click('.catalog-unit[data-inventory-unit="01"]');
  await visitor2.locator('.catalog-unit-info',{hasText:'450.000,00'}).waitFor();
  await visitor2.click('.catalog-unit[data-inventory-unit="02"]');
  await visitor2.locator('.catalog-unit-info',{hasText:'Vendido'}).waitFor();
  const stockBounds=await visitor2.locator('.catalog-inventory-layout').boundingBox();
  if(!stockBounds||stockBounds.x<0||stockBounds.x+stockBounds.width>391)throw Error('Showroom de lotes extrapola a tela móvel');
  await admin.selectOption('#materialsProject','brezza');
  await admin.locator('#catalogStockCsv').waitFor();
  await admin.locator('#adminContent',{hasText:'Fachada aérea'}).waitFor();
  await admin.locator('#adminContent',{hasText:'R$ 390.990 a R$ 395.990'}).waitFor();
  await visitor2.goto(BASE+'#empreendimento-brezza');
  await visitor2.reload();
  await visitor2.locator('#projectPage h1',{hasText:'Brezza Interlagos'}).waitFor({timeout:20000});
  await visitor2.locator('#projectPage',{hasText:'42,41 m²'}).waitFor();
  await visitor2.locator('#projectPage',{hasText:'Ainda não recebemos a tabela oficial'}).waitFor();
  if((await visitor2.locator('#projectPage').textContent()).includes('R$ 390.990'))throw Error('Preço preliminar do Brezza apareceu na vitrine.');
  await visitor2.locator('#projectPage .catalog-video-player video[src="img/brezza-book-tour.mp4"]').waitFor({state:'attached'});
  if(await visitor2.locator('#projectThumbs button').count()!==15)throw Error('Galeria do book Brezza incompleta');
  if(await visitor2.locator('#projectPage a[href*="josedacruzimoveis"],#projectPage a[href*="confiarimoveis"]').count())throw Error('Link de imobiliária terceira no showroom');
  await visitor2.goto(BASE+'#empreendimento-duo');
  await visitor2.locator('#duoOfficialFilms .catalog-video-player video').waitFor({state:'attached'});
  if(await visitor2.locator('#duoOfficialFilms [data-catalog-film]').count()!==3)throw Error('Vídeos oficiais Duo incompletos');
  if(await visitor2.locator('#srThumbs button').count()<50)throw Error('Galeria oficial Duo incompleta');
  await visitor2.locator('#srFloors [data-sr-floor="7"]').click();
  if(await visitor2.locator('#srUnits button').count()!==11)throw Error('Planta do Duo não apresenta onze finais do 7º pavimento.');
  if(await visitor2.locator('#srUnits .catalog-state-disponivel').count()!==10)throw Error('Não distinguiu as dez unidades liberadas na tabela original.');
  await visitor2.locator('#srUnits [data-sr-unit="706"].catalog-state-confirmar').waitFor();
  await visitor2.locator('#srFloorDesc',{hasText:'Mapa de referência: 05/12/2026'}).waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="701"]').click();
  await visitor2.locator('#srDetails',{hasText:'412.188,91'}).waitFor();
  await visitor2.locator('#srDetails',{hasText:'Preço histórico'}).waitFor();
  if(await visitor2.locator('#srUnits .catalog-state-confirmar').count()!==1)throw Error('Duo atribuiu situação à unidade omitida na tabela.');
  await admin.selectOption('#materialsProject','duo');
  await admin.locator('#duoEditFloor').waitFor();
  await admin.selectOption('#duoEditFloor','7');
  await admin.selectOption('#duoEditUnit','702');
  await admin.selectOption('#duoEditStatus','reservado');
  await admin.click('#duoEditAdd');
  if(!(await admin.locator('#catalogStockCsv').inputValue()).includes('Reservado'))throw Error('Editor da unidade não preencheu situação.');
  await admin.fill('#catalogStockSource','Tabela fictícia de teste, emulador');
  await admin.fill('#catalogStockDate',localTime);
  await admin.fill('#catalogStockCsv','Pavimento;Unidade;Status;Área;Preço;Condições\n7;701;Liberado;34,93;412188,91;Teste\n7;702;Reservado;;;\n7;703;Vendido;;;');
  admin.once('dialog',d=>d.accept());
  await admin.click('#catalogStockSave');
  await expectToast(admin,'Tabela de Duo Haus salva');
  await visitor2.reload();
  await visitor2.locator('#srFloors [data-sr-floor="7"]').click();
  await visitor2.locator('#srUnits [data-sr-unit="701"].catalog-state-disponivel').waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="702"].catalog-state-reservado').waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="703"].catalog-state-vendido').waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="704"].catalog-state-disponivel',{hasText:'ref.'}).waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="706"].catalog-state-confirmar').waitFor();
  await admin.selectOption('#duoEditUnit','704');
  await admin.selectOption('#duoEditStatus','vendido');
  admin.once('dialog',d=>d.accept());
  await admin.click('#duoEditSave');
  await expectToast(admin,'Unidade 704 atualizada.');
  await visitor2.reload();
  await visitor2.locator('#srFloors [data-sr-floor="7"]').click();
  await visitor2.locator('#srUnits [data-sr-unit="704"].catalog-state-vendido').waitFor();
  await visitor2.locator('#srUnits [data-sr-unit="702"].catalog-state-reservado').waitFor();
  ok('Terra Città e Brezza: tabela por quadras, cores de situação, galeria do book, publicação e tela móvel');


  // 8a) Atalho exclusivo do painel e escolha do perfil.
  await admin.click('[data-view="dashboard"]');
  await admin.click('#adminVoice');
  await admin.click('[data-voice-target="seller"]');
  await admin.locator('#preCaptureForm [data-voice-start]').waitFor();
  await admin.setViewportSize({width:390,height:844});
  const floating=await admin.locator('#adminVoiceFloat').boundingBox();
  if(!floating||floating.x<0||floating.y<0||floating.x+floating.width>390||floating.y+floating.height>844)throw Error('Atalho flutuante fora do iPhone.');
  await admin.click('#adminVoiceFloat');
  await admin.click('[data-voice-target="buyer"]');
  await admin.locator('#wizardForm [data-voice-text]').waitFor();
  await admin.click('#wizard [data-close="flow"]');
  await admin.setViewportSize({width:1280,height:900});
  ok('atalho no cabeçalho e no iPhone abre captação por voz de proprietário ou comprador');

  // 8b) Visitante: reconhecimento simulado e alternativa sem microfone real.
  const voiceVisitor=await newPage({width:390,height:844});
  await voiceVisitor.addInitScript(()=>{
    const transcript='Meu nome é Cliente Voz Teste. Casa no Jardim Europa em Rio Verde, 3 quartos, uma suíte, 2 banheiros, uma vaga, 360 metros. Quitada, desocupada, sem mobília. Valor 680 mil. Aceita permuta. Sou o proprietário. Telefone 64988887776.';
    class TestSpeech {
      start(){this.onresult?.({results:[[{transcript}]]});}
      stop(){this.onend?.();}
      abort(){}
    }
    Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:TestSpeech});
  });
  await voiceVisitor.goto(BASE+'#inicio');
  if(await voiceVisitor.locator('#adminVoice').isVisible()||await voiceVisitor.locator('#adminVoiceFloat').isVisible())throw Error('Atalho administrativo público.');
  await voiceVisitor.click('#inicio [data-flow="vender"]');
  const choice=voiceVisitor.locator('[data-intake-method="voice"]');
  await choice.waitFor();
  await voiceVisitor.click('[data-intake-method="voice"]');
  await voiceVisitor.locator('#wizardForm [data-voice-text]').waitFor();
  const voiceForm=voiceVisitor.locator('#wizardForm');
  voiceVisitor.once('dialog',d=>d.accept());
  await voiceForm.locator('[data-voice-start]').click();
  if(!(await voiceForm.locator('[data-voice-text]').inputValue()).includes('Cliente Voz Teste'))throw Error('Reconhecimento simulado não transcreveu.');
  await voiceForm.locator('[data-voice-stop]').click();
  await voiceForm.locator('[data-voice-analyze]').click();
  if(await voiceForm.locator('[name=name]').inputValue())throw Error('Dados aplicados sem confirmação.');
  await voiceForm.locator('[data-voice-apply]').click();
  const expected={name:'Cliente Voz Teste',type:'Casa',district:'Jardim Europa',rooms:'3',suites:'1',bathrooms:'2',parking:'1',landArea:'360',financial:'Quitado',value:'680.000,00',phone:'64988887776',occupancy:'Desocupado',furnished:'Sem mobília',relationship:'Proprietário'};
  for(const [k,v] of Object.entries(expected)){const got=await voiceForm.locator('[name='+k+']').inputValue();if(got!==v)throw Error('Campo de voz '+k+': '+got+' != '+v);}
  if(!await voiceForm.locator('[name=permuta][value="Sim"]').isChecked())throw Error('Permuta de voz não aplicada.');
  await voiceForm.locator('[name=consent]').check();
  await voiceForm.locator('[name=publicConsent]').check();
  await voiceVisitor.click('#continueStep');
  await voiceVisitor.locator('#wizard',{hasText:'CADASTRO ENVIADO'}).waitFor({timeout:20000});
  await admin.click('[data-view="received"]');
  await admin.locator('#adminContent',{hasText:'Cliente Voz Teste'}).waitFor({timeout:20000});
  const voiceResult=await admin.evaluate(async()=>{const db=await backend();const r=(await db.loadLeads()).find(x=>x.name==='Cliente Voz Teste');return {source:r?.receivedFromSite,status:r?.status,published:r?.listingPublished,phone:r?.phone};});
  if(!voiceResult.source||voiceResult.status!=='Aguardando atendimento'||voiceResult.published||!voiceResult.phone)throw Error('Captação por voz não ficou privada e pendente.');
  await voiceVisitor.goto(BASE+'#imoveis');
  if((await voiceVisitor.locator('#allGrid').innerText()).includes('Cliente Voz Teste'))throw Error('Identificação privada publicada.');
  const fallback=await newPage({width:320,height:844});
  await fallback.addInitScript(()=>{Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:undefined});Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,value:undefined});});
  await fallback.goto(BASE+'#inicio');
  await fallback.click('#inicio [data-flow="vender"]');
  await fallback.click('[data-intake-method="voice"]');
  if(!await fallback.locator('[data-voice-start]').isDisabled())throw Error('Microfone indisponível deveria estar desativado.');
  await fallback.locator('[data-voice-text]').fill('Nome: Cliente Sem Microfone. Terreno no Jardim Europa.');
  await fallback.locator('[data-voice-analyze]').click();
  await fallback.locator('[data-voice-apply]').click();
  if(await fallback.locator('#wizardForm [name=name]').inputValue()!=='Cliente Sem Microfone')throw Error('Alternativa textual falhou.');
  ok('voz pública com reconhecimento simulado, revisão, permuta, registro pendente privado e alternativa textual sem microfone');

  // 8c) Características com ícones e texto legível em todas as larguras.
  await visitor2.goto(BASE+'#oportunidades');
  await visitor2.locator('#oppGrid .capture-listing .property-fact').first().waitFor({timeout:20000});
  for(const width of [320,375,390,430,768,1024,1280,1536]){
    await visitor2.setViewportSize({width,height:900});
    const icons=await visitor2.locator('#oppGrid .capture-listing').first().evaluate(el=>{
      const card=el.getBoundingClientRect();
      return [...el.querySelectorAll('.property-fact')].map(f=>{const b=f.getBoundingClientRect(),icon=f.querySelector('svg').getBoundingClientRect(),text=f.querySelector('span').getBoundingClientRect();return {key:f.dataset.fact,left:b.left,right:b.right,cardLeft:card.left,cardRight:card.right,icon:icon.width,text:text.width,center:Math.abs((icon.top+icon.bottom-text.top-text.bottom)/2)};});
    });
    if(icons.length<6||icons.some(x=>x.left<x.cardLeft-1||x.right>x.cardRight+1||x.icon<14||x.text<=0||x.center>1.5))throw Error('Ícones de características desalinhados em '+width+': '+JSON.stringify(icons));
  }
  ok('ícones de quartos, suítes, banheiros, vagas, metragem e permuta alinhados em oito larguras');

  // 8) Sair do painel.
  await admin.click('#logoutBtn');
  await expectToast(admin, 'Você saiu');
  await admin.locator('#publicView').waitFor({ state: 'visible' });
  await admin.goto(BASE + '#gestao');
  await admin.locator('#loginView').waitFor({ state: 'visible', timeout: 15000 });
  ok('depois de sair, o painel pede login de novo');

  if (errors.length) throw new Error('Erros de script no navegador:\n' + errors.join('\n'));
  console.log(`\nTeste do site: ${passo} passos OK.`);
} finally {
  await browser.close();
  server.close();
}


