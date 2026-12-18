(()=>{
 const root=document.getElementById('publicView'),bar=root.querySelector('.topbar');
 function measure(){if(!root.hidden)root.style.setProperty('--top-reserve',Math.ceil(bar.offsetHeight+24)+'px');}
 if(window.ResizeObserver)new ResizeObserver(measure).observe(bar);
 window.addEventListener('resize',measure);window.addEventListener('hashchange',()=>{requestAnimationFrame(measure);});measure();
})();

// As fotos da capa ficam no banco (pasta photos, dono 'facade'); a escolha da capa fica em config/site.
let facadeState=null,facadeDataLoaded=false;
const FACADE_DEFAULT=document.querySelector('#inicio .hero-media img').getAttribute('src');
const FACADE_ORIGINAL={id:'original',name:'Fachada original',src:FACADE_DEFAULT};
const FACADE_ALTERNATE={id:'fachada-anterior',name:'Fachada anterior',src:'img/fachada-anterior.webp'};
function readFacadeSettings(){const d=facadeState;if(d)return {photos:d.photos.map(p=>({...p})),cover:d.cover};return {photos:[FACADE_ALTERNATE],cover:'original'};}
function setFacadeData(photos,cfg){facadeDataLoaded=Array.isArray(photos);if(!facadeDataLoaded)return;if(cfg&&cfg.saved){const list=(photos||[]).filter(p=>p&&p.id!=='original'&&typeof p.src==='string');facadeState={photos:list,cover:list.some(p=>p.id===cfg.cover)?cfg.cover:'original'};}else facadeState=null;applyFacade();const waiting=document.getElementById('facadeRetry');if(waiting&&!document.getElementById('adminView').hidden){const box=document.getElementById('adminContent');if(box.contains(waiting))renderFacadeSettings(box);}}
function facadeItems(d){return [FACADE_ORIGINAL,...d.photos];}
function facadeCover(d){return facadeItems(d).find(p=>p.id===d.cover)||FACADE_ORIGINAL;}
let facadeSlides=[],facadeIndex=0,facadeTimer=null;
const facadeMedia=document.querySelector('#inicio .hero-media'),facadeNav=document.getElementById('facadeNav'),facadeDots=document.getElementById('facadeDots');
const facadeReduced=window.matchMedia('(prefers-reduced-motion: reduce)');
function selectFacadeSlide(i){if(!facadeSlides.length)return;facadeIndex=(i+facadeSlides.length)%facadeSlides.length;[...facadeMedia.children].forEach((img,j)=>{img.classList.toggle('is-active',j===facadeIndex);img.setAttribute('aria-hidden',String(j!==facadeIndex))});[...facadeDots.children].forEach((b,j)=>{if(j===facadeIndex)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});const dot=facadeDots.children[facadeIndex];if(dot){const a=dot.getBoundingClientRect(),b=facadeDots.getBoundingClientRect();if(a.left<b.left)facadeDots.scrollLeft-=b.left-a.left;else if(a.right>b.right)facadeDots.scrollLeft+=a.right-b.right;}}
function scheduleFacade(){clearInterval(facadeTimer);if(facadeSlides.length>1&&!facadeReduced.matches)facadeTimer=setInterval(()=>{if(!document.hidden&&!document.getElementById('inicio').hidden&&!document.getElementById('publicView').hidden&&!facadeNav.matches(':focus-within'))selectFacadeSlide(facadeIndex+1)},6500);}
function applyFacade(){const d=readFacadeSettings(),cover=facadeCover(d);facadeSlides=[cover,...facadeItems(d).filter(p=>p.id!==cover.id)];facadeMedia.replaceChildren(...facadeSlides.map((p,i)=>{const img=document.createElement('img');img.src=p.src;img.alt='Fachada — '+p.name;img.decoding='async';if(i===0)img.fetchPriority='high';return img}));facadeDots.replaceChildren(...facadeSlides.map((p,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Mostrar foto '+(i+1)+' de '+facadeSlides.length);b.onclick=()=>{selectFacadeSlide(i);scheduleFacade()};return b}));facadeNav.hidden=facadeSlides.length<2;selectFacadeSlide(0);scheduleFacade();}
document.getElementById('facadePrev').onclick=()=>{selectFacadeSlide(facadeIndex-1);scheduleFacade()};document.getElementById('facadeNext').onclick=()=>{selectFacadeSlide(facadeIndex+1);scheduleFacade()};
let facadeTouch=null;facadeMedia.addEventListener('touchstart',e=>{facadeTouch=[e.changedTouches[0].clientX,e.changedTouches[0].clientY]},{passive:true});facadeMedia.addEventListener('touchend',e=>{if(!facadeTouch)return;const dx=e.changedTouches[0].clientX-facadeTouch[0],dy=e.changedTouches[0].clientY-facadeTouch[1];facadeTouch=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)){selectFacadeSlide(facadeIndex+(dx<0?1:-1));scheduleFacade()}},{passive:true});facadeMedia.addEventListener('touchcancel',()=>{facadeTouch=null},{passive:true});
facadeReduced.addEventListener('change',scheduleFacade);
function facadeSaveError(error) {
  const code=String(error?.code||'').replace(/^firestore\//,'');
  if(error?.friendly)return error.message;
  if(code==='permission-denied'||code==='unauthenticated')return 'Firebase recusou a gravação. Entre novamente no ADMIN e tente salvar.';
  if(code==='resource-exhausted')return 'Limite de uso do Firebase atingido. Confira a cota do projeto.';
  if(code==='unavailable'||code==='deadline-exceeded')return 'Firebase indisponível ou conexão interrompida. Tente novamente.';
  if(code==='invalid-argument')return 'O Firebase rejeitou os dados da galeria (invalid-argument).';
  return 'Falha ao salvar a galeria'+(code?' ('+code+')':'')+'. Consulte o console para o diagnóstico.';
}
async function saveFacade(d){
  try {
    const db=await backend();
    await db.saveFacades(d.photos,d.cover);
    facadeState={photos:d.photos.map(p=>({...p})),cover:d.cover};
    applyFacade();toast('Capa e galeria salvas no site.');return true;
  } catch(e) {console.error('Erro ao salvar fachadas:',e);toast(facadeSaveError(e));return false;}
}
function originalDataURL(file) {
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));reader.readAsDataURL(file);});
}
function readFacadeFile(file) {
  return new Promise((resolve,reject)=>{
    if(!supportedPhotoFile(file)||!file.size||file.size>20*1024*1024)return reject(Error('Use uma imagem compatível de até 20 MB.'));
    const url=URL.createObjectURL(file),img=new Image();
    img.onload=async()=>{
      try {
        const max=3840,limit=3600000,longest=Math.max(img.naturalWidth,img.naturalHeight);
        if(!longest)throw Error('Imagem inválida.');
        let src='';
        // Preserva os bytes originais quando já cabem no limite e na resolução da vitrine.
        if(longest<=max&&file.size<=2600000&&['image/jpeg','image/png','image/webp'].includes(file.type))src=await originalDataURL(file);
        if(!src||src.length>limit){
          const ratio=Math.min(1,max/longest),canvas=document.createElement('canvas');
          canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
          canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
          canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
          for(const quality of [.95,.92,.89,.86,.83]){
            src=canvas.toDataURL('image/webp',quality);
            if(src.length<=limit)break;
          }
        }
        if(!/^data:image\/(webp|jpeg|png);base64,/.test(src)||src.length>limit)throw Error('A foto é muito pesada para salvar com alta qualidade. Use uma versão WebP de até 2,6 MB.');
        resolve({id:id(),name:file.name,src});
      }catch(e){reject(e)}finally{URL.revokeObjectURL(url)}
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(photoOpenError(file));};img.src=url;
  });
}
function renderFacadeSettings(box){if(!facadeDataLoaded){box.innerHTML='<section class="panel"><h2>Fachada e capa principal do site</h2><p>Não foi possível confirmar a galeria atual. Recarregue antes de editar, para preservar as fotos salvas.</p><button type="button" class="subtle-btn" id="facadeRetry">Tentar novamente</button></section>';box.querySelector('#facadeRetry').onclick=async e=>{const button=e.currentTarget;button.disabled=true;button.textContent='Carregando galeria…';await loadPublicData();if(box.contains(button)){button.disabled=false;button.textContent='Tentar novamente';}};return;}let draft=readFacadeSettings(),busy=false;box.innerHTML=`<section class="panel facade-admin"><div class="panel-head"><div><h2>Fachada e capa principal do site</h2><p class="check-note">Adicione suas fotos de fachada e escolha qual abre o carrossel da página inicial.</p></div></div><h3>Prévia da capa</h3><img class="facade-current" id="facadePreview" alt="Prévia da capa"><div class="facade-actions"><label class="field"><span>Selecione várias fotos da fachada</span><input id="facadeUpload" class="bulk-photo-input" type="file" accept="image/*" multiple></label></div><p class="check-note" id="facadeCount"></p><p class="bulk-photo-status" id="facadeStatus" role="status" aria-live="polite"></p><div class="admin-gallery" id="facadeGallery"></div><div class="facade-actions"><button type="button" class="dark-action" id="facadeSave">Salvar capa e galeria</button><button type="button" class="subtle-btn" id="facadeReset">Usar capa original</button></div><p class="check-note">Adicione quantas imagens precisar. A capa selecionada abre o carrossel; todas as demais fotos passam automaticamente a cada 6,5 segundos. Fotos de até 4K (3840 px no maior lado), sem ampliar a resolução original; arquivos compatíveis são preservados e os demais otimizados em alta qualidade. Use imagens autorizadas.</p></section>`;const list=box.querySelector('#facadeGallery'),input=box.querySelector('#facadeUpload'),save=box.querySelector('#facadeSave');function draw(){box.querySelector('#facadePreview').src=facadeCover(draft).src;box.querySelector('#facadeCount').textContent=facadeItems(draft).length+' fotos · escolha a capa e salve';list.innerHTML=facadeItems(draft).map(p=>`<div class="admin-gallery-card ${p.id===draft.cover?'is-cover':''}"><img src="${esc(p.src)}" alt="${esc(p.name)}"><div class="photo-caption">${p.id===draft.cover?'Capa atual · ':''}${esc(p.name)}</div><div class="photo-actions">${p.id===draft.cover?'':`<button type="button" class="subtle-btn" data-facade-cover="${esc(p.id)}">Definir como capa</button>`}${p.id==='original'?'':`<button type="button" class="subtle-btn danger" data-facade-remove="${esc(p.id)}">Remover</button>`}</div></div>`).join('');}list.onclick=e=>{const b=e.target.closest('button');if(!b||busy)return;if(b.dataset.facadeCover)draft.cover=b.dataset.facadeCover;if(b.dataset.facadeRemove){draft.photos=draft.photos.filter(p=>p.id!==b.dataset.facadeRemove);if(draft.cover===b.dataset.facadeRemove)draft.cover='original';}draw();};input.onchange=async()=>{if(busy)return;const files=[...input.files];if(!files.length)return;busy=true;input.disabled=save.disabled=true;try{const status=box.querySelector('#facadeStatus');const batch=await preparePhotoBatch(files,readFacadeFile,(i,n)=>{status.textContent='Preparando foto '+i+' de '+n+'…';});draft.photos.push(...batch.accepted);draw();status.textContent=batch.message;}catch(e){toast(e.message||'Falha ao carregar as fotos.');}finally{busy=false;input.disabled=save.disabled=false;input.value='';}};save.onclick=async()=>{if(busy)return;busy=true;save.disabled=true;await saveFacade(draft);busy=false;save.disabled=false};box.querySelector('#facadeReset').onclick=()=>{if(!busy){draft.cover='original';draw();}};draw();}
applyFacade();
