'use strict';
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {GoogleAuth}=require('google-auth-library');
const {createHash}=require('node:crypto');
const {GOALS,FIELDS,cleanFields,cleanFileParts,nextQuestion,mergeResult,buildPrompt}=require('./marcus-core.cjs');
initializeApp();
const db=getFirestore(), auth=new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']});
function isAdmin(req){return req.auth?.token?.email==='admin@captacaoimobi.web.app'&&req.auth?.token?.firebase?.sign_in_provider==='password';}
async function quota(req,admin){
 const day=new Date().toISOString().slice(0,10),ip=req.rawRequest?.ip||'unknown';
 const key=createHash('sha256').update(admin?req.auth.uid:ip).digest('hex').slice(0,32);
 const ids=[day+'-global',day+'-'+key];
 const refs=ids.map(id=>db.collection('marcusQuota').doc(id));
 const configured=Number(process.env.MARCUS_DAILY_MAX||80);
 const limits=[Number.isInteger(configured)&&configured>0?Math.min(configured,500):80,admin?60:10];
 await db.runTransaction(async tx=>{
  const snapshots=await Promise.all(refs.map(r=>tx.get(r)));
  for(let i=0;i<refs.length;i++){
   const n=Number(snapshots[i].data()?.count||0);
   if(n>=limits[i])throw new HttpsError('resource-exhausted','Limite diário do assistente atingido.');
   tx.set(refs[i],{count:n+1,day});
  }
 });
}
exports.marcusIntake=onCall({region:'us-central1',timeoutSeconds:90,memory:'512MiB',maxInstances:2,concurrency:2,cors:['https://captacaoimobi.web.app','https://imobiliario-e62c6.web.app']},async req=>{
 const admin=isAdmin(req),available=process.env.MARCUS_ENABLED==='true'&&/^[a-zA-Z0-9._-]+$/.test(process.env.MARCUS_VERTEX_MODEL||'');
 const publicEnabled=process.env.MARCUS_PUBLIC_ENABLED==='true'&&!!req.app;
 if(req.data?.action==='status')return {available:available&&(admin||publicEnabled)};
 if(!available)throw new HttpsError('failed-precondition','O assistente ainda aguarda ativação.');
 if(!admin&&!publicEnabled)throw new HttpsError('permission-denied','Assistente indisponível sem verificação de acesso.');
 const payload=req.data||{};
 if(payload.action!=='extract'||payload.consent!==true)throw new HttpsError('invalid-argument','Confirme a autorização antes do envio.');
 const goal=GOALS.includes(payload.goal)?payload.goal:'';
 const text=typeof payload.text==='string'?payload.text.trim():'';
 if(text.length>3500)throw new HttpsError('invalid-argument','Mensagem muito longa.');
 let files;try{files=cleanFileParts(payload.files||[]);}catch(e){throw new HttpsError('invalid-argument',e.message);}
 if(!text&&!files.length)throw new HttpsError('invalid-argument','Envie uma mensagem ou material.');
 const question=typeof payload.question==='string'&&(Object.hasOwn(FIELDS,payload.question)||payload.question==='goal')?payload.question:'';
 const fields=cleanFields(payload.fields,goal),skipped=(Array.isArray(payload.skipped)?payload.skipped:[]).filter(k=>Object.hasOwn(FIELDS,k));
 await quota(req,admin);
 try{
  const project=await auth.getProjectId(),client=await auth.getClient();
  const model=process.env.MARCUS_VERTEX_MODEL;
  const url='https://aiplatform.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/locations/global/publishers/google/models/'+encodeURIComponent(model)+':generateContent';
  const result=await client.request({url,method:'POST',timeout:65000,data:{
    contents:[{role:'user',parts:[{text:buildPrompt({goal,fields,question,text})},...files]}],
    generationConfig:{responseMimeType:'application/json',temperature:0.1,maxOutputTokens:4096}
  }});
  const value=result.data?.candidates?.[0]?.content?.parts?.filter(p=>typeof p.text==='string').map(p=>p.text).join('');
  if(!value)throw Error('empty-model-result');
  const parsed=JSON.parse(value);
  const merged=mergeResult({goal,fields,skipped},parsed);
  const message=typeof parsed.message==='string'?parsed.message.trim().slice(0,400):'';
  return {...merged,message};
 }catch(e){
  // Não registrar instruções, arquivos, saída do modelo ou dados privados.
  throw new HttpsError('unavailable','Não consegui analisar agora. Mantenha o material e tente de novo ou abra o formulário manual.');
 }
});
