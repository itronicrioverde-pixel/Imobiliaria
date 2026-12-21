'use strict';

const ABOUT_DEFAULT_BIO='Minha história profissional começou no empreendedorismo. Durante dez anos à frente da iTronic Rio Verde, construí relacionamentos com base na confiança, na transparência e no atendimento próximo. Hoje, além de continuar atuando com eletrônicos no digital, também integro a ApêHouse Imobi, ajudando pessoas a encontrar imóveis e oportunidades em Rio Verde e região.\n\nAcredito que cada negociação começa por entender o que realmente importa para você. Meu compromisso é ouvir, orientar e conduzir cada etapa com responsabilidade.';
let aboutProfile={bio:ABOUT_DEFAULT_BIO,instagram:'',videos:[]},aboutVersion=0;
const ABOUT_VIDEO_MAX=20;
// Capas pequenas e otimizadas mantêm até 20 vídeos abaixo do limite do documento Firestore.
const ABOUT_COVER_MAX=40000;
const ABOUT_FALLBACK_COVER='img/rogerio-rodape.webp';
const ABOUT_REEL_COVERS=Object.freeze({
  'https://www.instagram.com/reel/Dg2RWhmRRGc/':'img/about-reel-Dg2RWhmRRGc.jpg'
});
function aboutCoverData(raw){
  return typeof raw==='string'&&raw.length<=ABOUT_COVER_MAX&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(raw)?raw:'';
}
function aboutCover(v){
  return aboutCoverData(v?.cover)||ABOUT_REEL_COVERS[v?.url]||ABOUT_FALLBACK_COVER;
}
function aboutCoverImage(v,admin=false){
  const src=aboutCover(v);
  return `<img class="${admin?'about-admin-thumb':'about-cover-image'}" src="${esc(src)}" alt="" loading="lazy" decoding="async">`;
}
function aboutCoverFallback(root){
  root.querySelectorAll('.about-cover-image,.about-admin-thumb').forEach(img=>{
    img.addEventListener('error',()=>{if(img.getAttribute('src')!==ABOUT_FALLBACK_COVER)img.src=ABOUT_FALLBACK_COVER;else img.hidden=true;});
  });
}
async function aboutEncodeCover(file){
  if(!file||!file.type.startsWith('image/')||file.size>15*1024*1024)throw Error('Escolha uma imagem de até 15 MB.');
  const src=URL.createObjectURL(file);
  try{
    const im=new Image();im.src=src;await im.decode();
    if(!im.naturalWidth||!im.naturalHeight)throw Error('Imagem inválida.');
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    for(let edge=720;edge>=180;edge=Math.floor(edge*.8)){
      const factor=Math.min(1,edge/Math.max(im.naturalWidth,im.naturalHeight));
      c.width=Math.max(1,Math.round(im.naturalWidth*factor));c.height=Math.max(1,Math.round(im.naturalHeight*factor));
      ctx.fillStyle='#f5f7f6';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
      for(const quality of [.86,.74,.62,.50]){
        const data=c.toDataURL('image/jpeg',quality);
        if(aboutCoverData(data))return data;
      }
    }
    throw Error('Não foi possível otimizar a capa.');
  }finally{URL.revokeObjectURL(src);}
}

function aboutInstagram(raw){
  const value=String(raw||'').trim();
  if(!value)return '';
  const handle=value.startsWith('@')?value.slice(1):value;
  if(/^[a-zA-Z0-9._]{1,30}$/.test(handle))return 'https://www.instagram.com/'+handle+'/';
  try{
    const u=new URL(value),parts=u.pathname.split('/').filter(Boolean);
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['instagram.com','www.instagram.com'].includes(u.hostname)&&parts.length===1&&/^[a-zA-Z0-9._]{1,30}$/.test(parts[0]))return 'https://www.instagram.com/'+parts[0]+'/';
  }catch{}
  return null;
}
function aboutVideoLink(raw){
  const value=String(raw||'').trim();
  try{
    const u=new URL(value),parts=u.pathname.split('/').filter(Boolean);
    if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
    if(['instagram.com','www.instagram.com'].includes(u.hostname)){
      if(parts.length===2&&['reel','p','tv'].includes(parts[0])&&/^[a-zA-Z0-9_-]{1,80}$/.test(parts[1]))return {kind:'instagram',url:'https://www.instagram.com/'+parts[0]+'/'+parts[1]+'/'};
      return null;
    }
    return parseVideoLink(value);
  }catch{return null;}
}
function normalizeAboutProfile(raw){
  const instagram=aboutInstagram(raw?.instagram)||'';
  const bio=typeof raw?.bio==='string'&&raw.bio.trim()?raw.bio.trim().slice(0,2500):ABOUT_DEFAULT_BIO;
  const videos=(Array.isArray(raw?.videos)?raw.videos:[]).slice(0,ABOUT_VIDEO_MAX).flatMap(v=>{
    const parsed=aboutVideoLink(v?.url);
    if(!parsed||typeof v?.title!=='string'||!v.title.trim())return [];
    const cover=aboutCoverData(v.cover);
    return [{title:v.title.trim().slice(0,100),...parsed,...(cover?{cover}:{})}];
  });
  return {bio,instagram,videos};
}
const aboutIcon=kind=>kind==='instagram'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".8" fill="currentColor"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z" fill="currentColor" stroke="none"/></svg>';
const aboutPlatform=kind=>({instagram:'Instagram',youtube:'YouTube',vimeo:'Vimeo',remote:'Vídeo'}[kind]||'Vídeo');
function stopAboutVideo(){const player=document.getElementById('aboutVideoPlayer');if(player){player.replaceChildren();player.hidden=true;}}
function renderAboutPublic(){
  const box=document.getElementById('aboutContent');if(!box)return;
  const p=aboutProfile;
  box.innerHTML=`<article class="about-intro"><div class="about-portrait"><img src="img/rogerio-rodape.webp" alt="Rogério Cabral" loading="lazy"></div><div class="about-bio"><small class="about-eyebrow">SOBRE MIM</small><h1 id="aboutTitle">Rogério Cabral</h1><p class="about-role">Corretor associado à ApêHouse Imobi · CRECI 47.898</p><div class="about-story">${p.bio.split(/\n\s*\n/).map(v=>'<p>'+esc(v)+'</p>').join('')}</div><div class="about-contact"><a class="about-action about-wa" href="${esc(whatsappUrl('Olá, Rogério! Conheci seu trabalho pelo site e gostaria de conversar.'))}" target="_blank" rel="noopener noreferrer">Conversar pelo WhatsApp</a>${p.instagram?`<a class="about-action about-instagram" href="${esc(p.instagram)}" target="_blank" rel="noopener noreferrer">${aboutIcon('instagram')} Meu Instagram</a>`:''}</div></div></article><section class="about-media" aria-labelledby="aboutMediaTitle"><div class="about-media-head"><h2 id="aboutMediaTitle">Meus vídeos</h2>${p.instagram?`<a class="about-follow" href="${esc(p.instagram)}" target="_blank" rel="noopener noreferrer">${aboutIcon('instagram')} Acompanhe no Instagram</a>`:''}</div><p>Conheça meu trabalho, visite empreendimentos comigo e acompanhe o mercado imobiliário de Rio Verde.</p>${p.videos.length?`<div id="aboutVideoPlayer" class="about-video-player" hidden></div><div class="about-video-grid">${p.videos.map((v,i)=>`<article class="about-video-card ${v.kind==='instagram'?'about-reel-card':''}">${v.kind==='instagram'?`<a class="about-video-cover" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Assistir ${esc(v.title)} no Instagram">${aboutCoverImage(v)}<span class="about-cover-cta">${aboutIcon('instagram')} Assistir no Instagram</span></a>`:`<button class="about-video-cover" type="button" data-about-play="${i}" aria-label="Assistir ${esc(v.title)}">${aboutCoverImage(v)}<span class="about-cover-cta">${aboutIcon(v.kind)} Assistir vídeo</span></button>`}<div class="about-video-caption"><small>${aboutPlatform(v.kind)}</small><h3>${esc(v.title)}</h3></div></article>`).join('')}</div>`:'<div class="about-empty">Em breve, novos vídeos por aqui.</div>'}</section>`;
  aboutCoverFallback(box);
  box.querySelectorAll('[data-about-play]').forEach(button=>button.onclick=()=>playAboutVideo(p.videos[Number(button.dataset.aboutPlay)]));
}
function playAboutVideo(item){
  const parsed=aboutVideoLink(item?.url),player=document.getElementById('aboutVideoPlayer');
  if(!parsed||!player||parsed.kind==='instagram')return;
  player.replaceChildren();
  const media=document.createElement(parsed.kind==='remote'?'video':'iframe');
  media.src=parsed.url;
  if(parsed.kind==='remote'){media.controls=true;media.playsInline=true;media.preload='metadata';media.onerror=()=>{player.textContent='Não foi possível reproduzir este vídeo.';};}
  else{media.title=item.title;media.allow='fullscreen; picture-in-picture; encrypted-media';media.allowFullscreen=true;media.referrerPolicy='strict-origin-when-cross-origin';}
  player.append(media);player.hidden=false;player.scrollIntoView({block:'nearest',behavior:'smooth'});
}
async function loadAboutPublic(){
  const revision=aboutVersion;
  try{const db=await backend(),raw=await db.loadAboutProfile();if(revision!==aboutVersion)return;aboutProfile=normalizeAboutProfile(raw);if(location.hash==='#sobre-mim')renderAboutPublic();}
  catch(e){console.error('Não foi possível carregar Sobre mim:',e);}
}
async function renderAboutAdmin(box){
  const loading=document.createElement('div');loading.className='empty';loading.textContent='Carregando seu perfil…';box.replaceChildren(loading);
  let profile,db;
  try{db=await backend();profile=normalizeAboutProfile(await db.loadAboutProfile());}
  catch(e){if(box.contains(loading)){loading.textContent='Não foi possível carregar seu perfil. ';const retry=document.createElement('button');retry.type='button';retry.className='subtle-btn';retry.textContent='Tentar novamente';retry.onclick=()=>renderAboutAdmin(box);loading.append(retry);}return;}
  if(!isAdmin||view!=='about'||!box.contains(loading))return;
  let videos=profile.videos.map(v=>({...v})),savingAbout=false,coverBusy=false,coverTarget=-1;
  box.innerHTML=`<section class="panel about-admin-panel"><div class="panel-head"><h2>Meu perfil público</h2><a class="subtle-btn" href="#sobre-mim" target="_blank" rel="noopener noreferrer">Ver página pública</a></div><form id="aboutForm"><label class="field"><span>Minha apresentação</span><textarea name="bio" rows="7" maxlength="2500" required>${esc(profile.bio)}</textarea></label><label class="field"><span>Meu Instagram</span><input name="instagram" maxlength="180" placeholder="@seuusuario ou link do perfil" value="${esc(profile.instagram)}"></label><h2>Meus vídeos</h2><p class="check-note">Cole links do YouTube (inclusive vídeos não listados), Vimeo, Reels do Instagram ou MP4 hospedado online. Depois de adicionar o link, escolha a capa do vídeo. Se não houver, a foto do perfil será usada como capa padrão.</p><div class="about-admin-add"><label class="field"><span>Título do vídeo</span><input id="aboutVideoTitle" maxlength="100" placeholder="Ex.: Conhecendo o Zoe Habitat"></label><label class="field"><span>Link do vídeo</span><input id="aboutVideoUrl" type="url" maxlength="1500" placeholder="https://..." inputmode="url"></label><button type="button" id="aboutVideoAdd" class="subtle-btn">Adicionar vídeo</button></div><input id="aboutVideoCoverFile" type="file" accept="image/*" hidden><div id="aboutAdminVideos"></div><p id="aboutSaveStatus" role="status" class="check-note" aria-live="polite"></p><button type="submit" class="dark-action">Salvar perfil e vídeos</button></form></section>`;
  const form=box.querySelector('#aboutForm'),list=box.querySelector('#aboutAdminVideos'),status=box.querySelector('#aboutSaveStatus'),title=box.querySelector('#aboutVideoTitle'),url=box.querySelector('#aboutVideoUrl'),add=box.querySelector('#aboutVideoAdd'),coverFile=box.querySelector('#aboutVideoCoverFile');
  function draw(){
    list.innerHTML=videos.map((v,i)=>`<div class="about-admin-video">${aboutCoverImage(v,true)}<div><b>${esc(v.title)}</b><small>${aboutPlatform(v.kind)} · ${v.cover?'Capa personalizada':ABOUT_REEL_COVERS[v.url]?'Capa original':'Capa do perfil'}</small></div><button type="button" class="subtle-btn" data-about-cover="${i}">${v.cover||ABOUT_REEL_COVERS[v.url]?'Trocar capa':'Adicionar capa'}</button>${v.cover?`<button type="button" class="subtle-btn" data-about-cover-reset="${i}">Restaurar capa</button>`:''}<button type="button" class="subtle-btn" data-about-move="${i}" data-dir="-1" aria-label="Subir ${esc(v.title)}" ${i===0?'disabled':''}>↑</button><button type="button" class="subtle-btn" data-about-move="${i}" data-dir="1" aria-label="Descer ${esc(v.title)}" ${i===videos.length-1?'disabled':''}>↓</button><button type="button" class="subtle-btn" data-about-edit="${i}">Editar</button><button type="button" class="subtle-btn danger" data-about-remove="${i}">Remover</button></div>`).join('')||'<p class="check-note">Nenhum vídeo cadastrado.</p>';
    aboutCoverFallback(list);
  }
  function stageVideo(){
    const parsed=aboutVideoLink(url.value),name=title.value.trim();
    if(!name||!parsed){status.textContent='Informe um título e um link HTTPS válido de vídeo.';return false;}
    if(videos.length>=ABOUT_VIDEO_MAX){status.textContent='Limite de '+ABOUT_VIDEO_MAX+' vídeos.';return false;}
    videos.push({title:name,...parsed});title.value='';url.value='';status.textContent='Vídeo adicionado. Salve para aparecer no site.';draw();return true;
  }
  add.onclick=()=>{if(!savingAbout&&!coverBusy)stageVideo();};
  coverFile.onchange=async()=>{
    const file=coverFile.files?.[0],target=videos[coverTarget];coverFile.value='';coverTarget=-1;
    if(!file||!target||savingAbout||coverBusy)return;
    coverBusy=true;status.textContent='Preparando a capa…';
    try{
      const cover=await aboutEncodeCover(file);
      if(videos.includes(target)){target.cover=cover;draw();status.textContent='Capa pronta. Salve o perfil para publicar.';}
    }catch(err){status.textContent=err.message||'Não foi possível carregar a capa. Escolha outra imagem.';}
    finally{coverBusy=false;}
  };
  list.onclick=e=>{
    const b=e.target.closest('button');if(!b||savingAbout||coverBusy)return;
    if(b.dataset.aboutCover!==undefined){coverTarget=Number(b.dataset.aboutCover);coverFile.click();return;}
    else if(b.dataset.aboutCoverReset!==undefined)delete videos[Number(b.dataset.aboutCoverReset)].cover;
    else if(b.dataset.aboutRemove!==undefined)videos.splice(Number(b.dataset.aboutRemove),1);
    else if(b.dataset.aboutMove!==undefined){const i=Number(b.dataset.aboutMove),j=i+Number(b.dataset.dir);if(j>=0&&j<videos.length)[videos[i],videos[j]]=[videos[j],videos[i]];}
    else if(b.dataset.aboutEdit!==undefined){const i=Number(b.dataset.aboutEdit),newTitle=prompt('Título do vídeo',videos[i].title);if(!newTitle?.trim())return;const newUrl=prompt('Link do vídeo',videos[i].url);if(newUrl===null)return;const parsed=aboutVideoLink(newUrl);if(!parsed){status.textContent='Link de vídeo inválido.';return;}const cover=parsed.url===videos[i].url?aboutCoverData(videos[i].cover):'';videos[i]={title:newTitle.trim().slice(0,100),...parsed,...(cover?{cover}:{})};}
    draw();status.textContent='Alterações ainda não publicadas. Salve o perfil.';
  };
  form.onsubmit=async e=>{
    e.preventDefault();if(savingAbout||!isAdmin)return;if(coverBusy){status.textContent='Aguarde a preparação da capa.';return;}
    const instagram=aboutInstagram(form.elements.instagram.value);
    if(instagram===null){status.textContent='Informe um @usuário ou link válido do Instagram.';return;}
    if((title.value.trim()||url.value.trim())&&!stageVideo())return;
    const next=normalizeAboutProfile({bio:form.elements.bio.value,instagram,videos});
    savingAbout=true;const controls=[...form.querySelectorAll('input,textarea,button')],disabled=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
    status.textContent='Salvando no banco…';
    try{await db.saveAboutProfile(next);aboutVersion++;aboutProfile=next;status.textContent='Perfil e vídeos salvos no site.';toast('Perfil e vídeos salvos.');}
    catch(err){console.error('Falha ao salvar perfil:',err);status.textContent='Não foi possível salvar. Suas alterações continuam aqui; tente novamente.';}
    finally{savingAbout=false;controls.forEach((el,i)=>el.disabled=disabled[i]);}
  };
  draw();
}
