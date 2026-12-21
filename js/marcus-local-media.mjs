import {MIME,MAX_BYTES,MAX_FILES} from './marcus-local-core.mjs';

let modelWorker=null,requests=new Map(),counter=0,ready=false;
export function releaseLocalModel(){
 modelWorker?.terminate();modelWorker=null;ready=false;
 for(const p of requests.values()){clearTimeout(p.timer);p.reject(Error('Processamento interrompido.'));}
 requests.clear();
}
function getWorker(){
 if(modelWorker)return modelWorker;
 modelWorker=new Worker(new URL('./marcus-model-worker.mjs',import.meta.url),{type:'module'});
 modelWorker.onmessage=({data})=>{
  const item=requests.get(data?.id);if(!item)return;
  if(data.type==='progress'){item.progress(data.message);return;}
  clearTimeout(item.timer);requests.delete(data.id);
  if(data.type==='result')item.resolve(data.value);else item.reject(Error(data.message||'Modelo local indisponível.'));
 };
 modelWorker.onerror=()=>releaseLocalModel();
 return modelWorker;
}
function workerCall(action,payload={},progress=()=>{},transfer=[]){
 return new Promise((resolve,reject)=>{
  try{const worker=getWorker(),id=++counter;
   const timer=setTimeout(()=>{releaseLocalModel();reject(Error('Tempo de processamento excedido.'));},240000);
   requests.set(id,{resolve,reject,timer,progress});
   worker.postMessage({id,action,...payload},transfer);
  }catch(e){reject(e);}
 });
}
export function textModelReady(){return ready;}
export async function initTextModel(progress){
 const r=await workerCall('initText',{},progress);ready=r?.ready===true;return ready;
}
export async function runTextModel(prompt,progress){if(!ready)return null;return workerCall('extract',{prompt},progress);}
let ocrWorker=null;
function loadScript(url){
 return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=url;s.crossOrigin='anonymous';s.onload=resolve;s.onerror=()=>reject(Error('Biblioteca de leitura indisponível.'));document.head.append(s);});
}
async function getOCR(progress){
 if(!ocrWorker){
  if(!globalThis.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js');
  ocrWorker=await globalThis.Tesseract.createWorker('por',1,{
   workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',
   corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0',
   logger:p=>{if(typeof p.progress==='number')progress('Leitura de imagem: '+Math.round(p.progress*100)+'%');}
  });
 }
 return ocrWorker;
}
async function readImage(blob,progress){
 const worker=await getOCR(progress);
 const result=await worker.recognize(blob);
 const text=String(result?.data?.text||'').trim();
 if(text.length<3)throw Error('Não encontrei texto legível. Tente uma foto mais nítida ou digite.');
 return text;
}
export async function releaseLocalMedia(){
 releaseLocalModel();if(ocrWorker){try{await ocrWorker.terminate();}catch{}ocrWorker=null;}
}
let pdfjs=null;
async function readPdf(blob,progress){
 if(!pdfjs){pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.mjs';}
 const bytes=new Uint8Array(await blob.arrayBuffer());
 const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,useSystemFonts:true,enableXfa:false}).promise;
 const pageLimit=Math.min(5,doc.numPages);let texts=[];
 try{
  for(let i=1;i<=pageLimit;i++){
   progress('Lendo página '+i+' de '+pageLimit+'…');
   const page=await doc.getPage(i),tc=await page.getTextContent();
   let text=tc.items.map(x=>typeof x.str==='string'?x.str+(x.hasEOL?'\n':' '):'').join('').trim();
   if(text.length<25){
    const raw=page.getViewport({scale:1}),scale=Math.min(2,2200/Math.max(raw.width,raw.height)),viewport=page.getViewport({scale});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvasContext:canvas.getContext('2d'),canvas,viewport}).promise;
    const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!image)throw Error('Não consegui renderizar a página.');
    text=await readImage(image,progress);
    canvas.width=1;canvas.height=1;
   }
   texts.push(text);page.cleanup();
  }
  return {text:texts.join('\n'),warning:doc.numPages>pageLimit?'PDF: analisei as 5 primeiras páginas. Envie as demais separadamente.':''};
 }finally{await doc.destroy();}
}
async function readAudio(blob,progress){
 const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
 if(!Audio||!globalThis.OfflineAudioContext)throw Error('Este navegador não consegue ler o áudio.');
 const ctx=new Audio();
 try{
  const buf=await ctx.decodeAudioData(await blob.arrayBuffer());
  if(buf.duration>120)throw Error('Use áudios de até 2 minutos por arquivo.');
  const off=new OfflineAudioContext(1,Math.ceil(buf.duration*16000),16000),source=off.createBufferSource();
  source.buffer=buf;source.connect(off.destination);source.start();
  const rendered=await off.startRendering(),samples=new Float32Array(rendered.getChannelData(0));
  const text=await workerCall('audio',{samples:samples.buffer},progress,[samples.buffer]);
  if(!text)throw Error('Não consegui transcrever o áudio. Digite o conteúdo ou tente outro arquivo.');
  return text;
 }finally{await ctx.close();}
}
export async function readMaterials(files,progress=()=>{}){
 if(!Array.isArray(files)||files.length>MAX_FILES)throw Error('Envie até três arquivos por mensagem.');
 let total=0;const parts=[],warnings=[],failed=[];
 for(const f of files){
  const mime=String(f.type||'').split(';')[0].toLowerCase();total+=f.size;
  if(!MIME.has(mime)||!f.size||total>MAX_BYTES)throw Error('Arquivo inválido ou limite de 6 MB excedido.');
  progress('Lendo '+f.name+' localmente…');
  try{
   if(mime==='application/pdf'){const r=await readPdf(f,progress);parts.push(r.text);if(r.warning)warnings.push(r.warning);}
   else if(mime.startsWith('image/'))parts.push(await readImage(f,progress));
   else if(mime.startsWith('audio/'))parts.push(await readAudio(f,progress));
  }catch(e){failed.push({name:f.name,error:e.message||'Não foi possível ler este arquivo.',file:f});}
 }
 return {text:parts.filter(Boolean).join('\n\n'),warnings,failed};
}
