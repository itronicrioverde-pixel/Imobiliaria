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
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };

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
  page.on('pageerror', e => errors.push('Erro de script: ' + e.message));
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
  const f = '#wizardForm ';
  await visitor.selectOption(f + '[name=type]', 'Casa');
  // Catálogo geográfico: um prédio tem endereço, um loteamento tem várias ruas.
  await visitor.fill(f + '[name=development]', 'Seven Europa');
  await visitor.locator('#developmentList button', { hasText: 'Seven Europa' }).first().click();
  for (const [field, expected] of [['district','Jardim Europa'],['address','Avenida Alfredo Leão de Moraes'],['cep','75912-500']]) {
    const actual = await visitor.locator(f+'[name='+field+']').inputValue();
    if(actual!==expected)throw Error('Seven Europa: '+field+' = '+actual+'; esperado '+expected);
  }
  ok('Seven Europa preenche bairro, rua e CEP documentados');
  await visitor.fill(f + '[name=development]', 'Green Park');
  await visitor.locator('#developmentList button', { hasText: 'Green Park' }).first().click();
  if(await visitor.locator(f+'[name=district]').inputValue()!=='Residencial Green Park')throw Error('Green Park não preencheu bairro.');
  if(await visitor.locator(f+'[name=cep]').inputValue()||await visitor.locator(f+'[name=address]').inputValue())throw Error('O loteamento manteve rua/CEP do empreendimento anterior.');
  ok('Green Park preenche bairro sem inventar uma rua ou reaproveitar CEP de outro imóvel');
  await visitor.fill(f + '[name=development]', '');
  await visitor.fill(f + '[name=builder]', '');
  await visitor.fill(f + '[name=district]', 'Jardim Europa');
  await visitor.fill(f + '[name=rooms]', '3');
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

  // 4) Admin abre a ficha, coloca foto e publica.
  await admin.click('#adminContent [data-detail]');
  await admin.locator('#detailForm').waitFor();
  await admin.setInputFiles('#detailForm [data-gallery-upload]', PHOTO);
  await admin.locator('#detailForm [data-gallery-count]', { hasText: '1 / 10' }).waitFor({ timeout: 20000 });
  await admin.check('#detailForm [name=listingPublished]');
  await admin.check('#detailForm [name=featured]');
  await admin.click('#detailForm [type=submit]');
  await expectToast(admin, 'Alterações salvas');
  ok('admin colocou foto, publicou e destacou em Oportunidades');

  // 5) Visitante (outro navegador) vê o imóvel sem dados pessoais.
  const visitor2 = await newPage({ width: 390, height: 844 });
  await visitor2.goto(BASE + '#imoveis');
  await visitor2.locator('#allGrid .capture-listing').first().waitFor({ timeout: 20000 });
  const card = await visitor2.locator('#allGrid').innerText();
  if (!card.includes('Jardim Europa')) throw new Error('Card sem o bairro.');
  const pageText = await visitor2.locator('body').innerText();
  for (const secret of ['Fulano', '98888', '7777']) if (pageText.includes(secret)) throw new Error('Dado pessoal apareceu na página: ' + secret);
  await shot(visitor2, '03-visitante-portfolio');
  await visitor2.click('#allGrid [data-listing-gallery]');
  const img = visitor2.locator('#listingGalleryImage');
  await img.waitFor({ timeout: 20000 });
  if (!(await img.getAttribute('src')).startsWith('data:image/jpeg')) throw new Error('Foto não carregou.');
  const facts = await visitor2.locator('#listingGalleryContent').innerText();
  for (const t of ['Residencial Teste Vitrine', '360 m²', 'Sem mobília', 'Condomínio R$', 'IPTU R$']) if (!facts.includes(t)) throw new Error('Faltou na vitrine: ' + t);
  await shot(visitor2, '04-visitante-detalhes');
  ok('visitante vê o imóvel com foto, sem nome e sem telefone do dono');
  await visitor2.keyboard.press('Escape');
  await visitor2.goto(BASE + '#oportunidades');
  await visitor2.locator('#oppGrid .capture-listing').first().waitFor({ timeout: 20000 });
  ok('imóvel destacado aparece em Oportunidades');

  // 6) Oportunidade cadastrada no painel.
  await admin.click('[data-view="offers"]');
  await admin.locator('#offerForm').waitFor();
  await admin.fill('#offerForm [name=title]', 'Lote de teste no Green Park');
  await admin.setInputFiles('#offerForm [data-gallery-upload]', PHOTO);
  await admin.locator('#offerForm [data-gallery-count]', { hasText: '1 / 10' }).waitFor({ timeout: 20000 });
  await admin.check('#offerForm [name=published]');
  await admin.click('#offerForm [type=submit]');
  await expectToast(admin, 'Oportunidade salva');
  await visitor2.goto(BASE + '#oportunidades');
  await visitor2.reload();
  await visitor2.locator('#oppGrid', { hasText: 'Lote de teste no Green Park' }).waitFor({ timeout: 20000 });
  ok('oportunidade criada no painel aparece para o visitante');

  // 7) Fachada: nova foto vai para o carrossel de todos.
  await admin.click('[data-view="facades"]');
  await admin.setInputFiles('#facadeUpload', PHOTO);
  await admin.locator('#facadeCount', { hasText: '3 / 10' }).waitFor({ timeout: 20000 });
  await admin.click('#facadeSave');
  await expectToast(admin, 'Capa e galeria salvas');
  await visitor2.goto(BASE + '#inicio');
  await visitor2.reload();
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 3, null, { timeout: 20000 });
  ok('foto nova da fachada aparece no carrossel para o visitante');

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
  await admin.locator('#facadeCount', { hasText: '4 / 10' }).waitFor({ timeout: 20000 });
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
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 4, null, { timeout: 30000 });
  const loaded = await visitor2.locator('#inicio .hero-media img').first().evaluate(async img => {
    await img.decode();
    return {src: img.getAttribute('src'), width:img.naturalWidth,height:img.naturalHeight,alt:img.alt};
  });
  if(loaded.src!==large4k || loaded.width!==3840 || loaded.height!==2160) throw Error('A capa publicada diverge do original: '+JSON.stringify({size:loaded.src?.length,width:loaded.width,height:loaded.height,alt:loaded.alt,expected:large4k.length}));
  ok('fachada 4K acima de 1 MiB em Base64 salva e reconstruída byte a byte para o visitante');
  await admin.reload();
  await admin.locator('#adminView').waitFor({ state: 'visible', timeout: 20000 });
  await admin.click('[data-view="facades"]');
  await admin.locator('#facadeCount', { hasText: '4 / 10' }).waitFor({ timeout: 20000 });
  const restored = admin.locator('.admin-gallery-card', { hasText: 'teste-fachada-4k.jpg' });
  if (!(await restored.getAttribute('class')).includes('is-cover')) throw Error('A capa não persistiu após recarregar.');
  await restored.locator('[data-facade-remove]').click();
  await saveFacadeAndConfirm();
  await visitor2.reload();
  await visitor2.waitForFunction(() => document.querySelectorAll('#facadeDots button').length === 3, null, { timeout: 20000 });
  ok('capa 4K persistiu após recarga e remoção preservou as outras fotos');

  // 7c) O ADMIN mantém o catálogo; visitantes recebem os dados públicos em outro navegador.
  await admin.click('[data-view="geography"]');
  await admin.locator('#geoForm').waitFor({timeout:20000});
  await admin.fill('#geoSearch','Seven Europa');
  await admin.locator('#geoResults [data-geo-edit]').first().click();
  if(await admin.locator('#geoForm [name=district]').inputValue()!=='Jardim Europa')throw Error('Base geográfica não encontrou Seven Europa.');
  await admin.click('#geoNew');
  await admin.fill('#geoForm [name=name]','Edificio Catalogo Teste');
  await admin.fill('#geoForm [name=district]','Jardim Europa');
  await admin.fill('#geoForm [name=address]','Avenida Alfredo Leão de Moraes');
  await admin.fill('#geoForm [name=cep]','75912-500');
  await admin.fill('#geoForm [name=source]','https://example.com/teste');
  await admin.selectOption('#geoForm [name=status]','confirmed');
  await admin.locator('#toast').waitFor({state:'hidden',timeout:10000});
  await admin.click('#geoForm [type=submit]');
  await expectToast(admin,'Cadastro geográfico salvo');
  await admin.locator('#geoDelete').waitFor({timeout:20000});
  const geoVisitor=await newPage();
  await geoVisitor.goto(BASE+'#inicio');
  await geoVisitor.waitForFunction(()=>geoLoaded===true,null,{timeout:20000});
  await geoVisitor.click('#inicio [data-flow="vender"]');
  await geoVisitor.selectOption(f+'[name=type]','Apartamento');
  await geoVisitor.fill(f+'[name=development]','Edificio Catalogo Teste');
  await geoVisitor.locator('#developmentList button',{hasText:'Edificio Catalogo Teste'}).first().click();
  for(const [field,expected] of [['district','Jardim Europa'],['address','Avenida Alfredo Leão de Moraes'],['cep','75912-500']]){
    if(await geoVisitor.locator(f+'[name='+field+']').inputValue()!==expected)throw Error('Catálogo online não preencheu '+field);
  }
  ok('ADMIN cadastra empreendimento e outro navegador recebe bairro, rua e CEP');
  await admin.reload();
  await admin.locator('#adminView').waitFor({state:'visible',timeout:20000});
  await admin.click('[data-view="geography"]');
  await admin.locator('#geoForm').waitFor({timeout:20000});
  await admin.fill('#geoSearch','Edificio Catalogo Teste');
  await admin.locator('#geoResults [data-geo-edit]').first().click();
  await admin.selectOption('#geoForm [name=status]','pending');
  await admin.click('#geoForm [type=submit]');
  await expectToast(admin,'Cadastro geográfico salvo');
  await admin.locator('#geoDelete').waitFor({timeout:20000});
  await geoVisitor.reload();
  await geoVisitor.waitForFunction(()=>geoLoaded===true,null,{timeout:20000});
  await geoVisitor.goto(BASE+'#inicio');
  await geoVisitor.click('#inicio [data-flow="vender"]');
  await geoVisitor.selectOption(f+'[name=type]','Apartamento');
  await geoVisitor.fill(f+'[name=development]','Edificio Catalogo Teste');
  await geoVisitor.locator('#developmentList button',{hasText:'Edificio Catalogo Teste'}).first().click();
  for(const field of ['district','address','cep'])if(await geoVisitor.locator(f+'[name='+field+']').inputValue())throw Error('Registro pendente preencheu '+field);
  ok('marcar endereço pendente bloqueia preenchimento automático');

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
