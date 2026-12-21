// Cálculo em centavos; percentuais em pontos-base (100% = 10000).
export const MAX_CENTS=1000000000000, MAX_PAYMENTS=100;
// Regra comercial: 5% de comissão total, dividida igualmente entre imobiliária e corretores.
export const DEFAULT_COMMISSION=Object.freeze({rateBp:500,myBp:5000});
export const COMMISSION_PRESETS=Object.freeze({
 propria:Object.freeze({...DEFAULT_COMMISSION,captorBp:0}),
 captador40:Object.freeze({...DEFAULT_COMMISSION,captorBp:4000}),
 captador60:Object.freeze({...DEFAULT_COMMISSION,captorBp:6000})
});
export function projectionDefaults(saved=null){return saved??DEFAULT_COMMISSION;}
export function applyCommissionPreset(record,key){
 const preset=COMMISSION_PRESETS[key];if(!preset)return {...record};
 return {...record,...preset,fixedGrossCents:null,captorName:preset.captorBp===0?'':record.captorName||''};
}
export function matchingCommissionPreset(record){
 if(record.fixedGrossCents!=null)return null;
 return Object.keys(COMMISSION_PRESETS).find(key=>['rateBp','myBp','captorBp'].every(k=>record[k]===COMMISSION_PRESETS[key][k]))||null;
}
const int=(v,max=MAX_CENTS)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const present=v=>v!==null&&v!==undefined&&v!=='';
export function parseBR(raw,percent=false){
 const t=String(raw??'').trim().replace(/^R\$\s*/i,'').replace(/\s/g,'');
 if(!t)return null;
 let n;
 if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(t))n=Number(t.replace(/\./g,'').replace(',','.'));
 else if(/^\d+(?:[.,]\d{1,2})?$/.test(t))n=Number(t.replace(',','.'));
 else return NaN;
 const cents=Math.round(n*100);
 return int(cents,percent?10000:MAX_CENTS)?cents:NaN;
}
// Os registros existentes armazenam valores decimais canônicos (não centavos).
export function legacyCents(v){
 if(!present(v))return null;const n=Number(v);
 if(!Number.isFinite(n)||n<0)return null;const cents=Math.round(n*100);
 return int(cents)?cents:null;
}
export const brl=c=>c==null?'—':(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const inputDecimal=c=>c==null?'':(c/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const mul=(c,bp)=>Number((BigInt(c)*BigInt(bp)+5000n)/10000n);
export const closedStatus=s=>['Concluído','Arquivado'].includes(s);
export function currentMonth(){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;
}
export function dateValid(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function captureValue(r){
 if(!r||r.goal!=='vender')return {asking:null,full:null,partial:false};
 const asking=legacyCents(r.value),balance=legacyCents(r.balance);
 if(asking==null||asking===0)return {asking:null,full:null,partial:false};
 if(r.financial==='Quitado')return {asking,full:asking,partial:false};
 if(['Ágio / cessão de direitos','Financiado / saldo devedor','Parcelado com construtora'].includes(r.financial)&&balance!=null){
  const full=asking+balance;return {asking,full:int(full)?full:null,partial:!int(full)};
 }
 return {asking,full:null,partial:true};
}
export function emptyFinance(label=''){
 return {schema:1,label:String(label).slice(0,180),stage:'estimativa',proposalCents:null,closedCents:null,rateBp:null,fixedGrossCents:null,myBp:null,captorBp:0,captorName:'',expensesCents:0,contractDate:'',notes:'',payments:[]};
}
export function calculateDeal(lead,record){
 const c=captureValue(lead),f=record||emptyFinance(),contracted=f.stage==='contratada';
 const base=contracted?f.closedCents:(f.proposalCents??c.full);
 const gross=int(f.fixedGrossCents)?f.fixedGrossCents:int(base)&&int(f.rateBp,10000)?mul(base,f.rateBp):null;
 const mine=gross!=null&&int(f.myBp,10000)?mul(gross,f.myBp):null;
 const captor=mine!=null&&int(f.captorBp,10000)?mul(mine,f.captorBp):null;
 const brokerage=mine!=null?gross-mine:null;
 const expense=int(f.expensesCents)?f.expensesCents:0;
 const net=mine!=null&&captor!=null?mine-captor-expense:null;
 const payments=Array.isArray(f.payments)?f.payments.filter(p=>int(p?.amountCents)&&p.amountCents>0&&dateValid(p.date)):[];
 const paid=payments.reduce((a,p)=>a+p.amountCents,0);
 const due=contracted&&net!=null?Math.max(0,net-paid):null;
 return {base,gross,mine,captor,brokerage,expense,net,paid,due,payments,capture:c};
}
export function validateFinance(f,lead){
 if(!f||f.schema!==1||!['estimativa','contratada','cancelada'].includes(f.stage))return 'Situação financeira inválida.';
 for(const k of ['proposalCents','closedCents','fixedGrossCents'])if(f[k]!==null&&!int(f[k]))return 'Revise os valores monetários.';
 for(const k of ['rateBp','myBp'])if(f[k]!==null&&!int(f[k],10000))return 'Os percentuais devem estar entre 0% e 100%.';
 if(!int(f.captorBp,10000)||!int(f.expensesCents))return 'Revise o percentual do captador e as despesas.';
 if(f.fixedGrossCents!==null&&f.rateBp!==null)return 'Informe comissão percentual ou valor fixo, não os dois.';
 if(typeof f.label!=='string'||f.label.length>180||typeof f.captorName!=='string'||f.captorName.length>100||typeof f.notes!=='string'||f.notes.length>1000)return 'Descrição muito longa.';
 if(f.captorBp>0&&!f.captorName.trim())return 'Identifique o captador adicional.';
 if(f.contractDate!==''&&!dateValid(f.contractDate))return 'Data de contrato inválida.';
 if(!Array.isArray(f.payments)||f.payments.length>MAX_PAYMENTS)return 'Histórico de recebimentos inválido ou muito extenso.';
 const ids=new Set();
 for(const p of f.payments){if(typeof p?.id!=='string'||p.id.length>80||ids.has(p.id)||!dateValid(p.date)||!int(p.amountCents)||p.amountCents<=0)return 'Recebimento inválido.';ids.add(p.id);}
 const d=calculateDeal(lead,f);
 if(f.stage==='contratada'){
  if(!int(f.closedCents)||f.closedCents<=0)return 'Informe o valor efetivamente fechado.';
  if(!dateValid(f.contractDate))return 'Informe a data do contrato.';
  if(d.gross===null||d.net===null)return 'Informe a comissão total e o seu percentual.';
 }
 if(f.payments.length&&f.stage!=='contratada')return 'Registre recebimentos somente em negócios contratados. Corrija o histórico antes de mudar a situação.';
 if(f.payments.length&&(d.net===null||d.paid>Math.max(0,d.net)))return 'O valor recebido supera a comissão líquida contratada. Revise os dados.';
 return '';
}
export function rowsFrom(records,financeMap,defaults=null){
 defaults=projectionDefaults(defaults);
 const map=financeMap instanceof Map?financeMap:new Map(Object.entries(financeMap||{}));
 const leads=new Map((records||[]).filter(r=>r&&r.id).map(r=>[r.id,r]));
 for(const [id,f] of map)if(!leads.has(id))leads.set(id,{id,name:f.label||'Cadastro removido',goal:'atendimento',status:'Arquivado',orphan:true});
 return [...leads.values()].map(lead=>{
  let f=map.get(lead.id)||null,automatic=false;
  if(!f&&lead.goal==='vender'&&!closedStatus(lead.status)&&captureValue(lead).full!=null&&!(legacyCents(lead.commission)>0)&&int(defaults?.rateBp,10000)&&int(defaults?.myBp,10000)){
   f={...emptyFinance(lead.name||''),rateBp:defaults.rateBp,myBp:defaults.myBp};automatic=true;
  }
  return {lead,f,automatic,...calculateDeal(lead,f)};
 });
}
export function financeSummary(rows,month=currentMonth()){
 const out={captures:0,asking:0,knownFull:0,knownCount:0,partialCount:0,missingCount:0,historyAsking:0,negotiations:0,proposedTotal:0,proposedCount:0,negotiationReference:0,missingProposal:0,closedVolume:0,contracts:0,estimatedGross:0,estimatedNet:0,estimatedCount:0,estimatedAutoCount:0,unsplitCount:0,contractGross:0,contractNet:0,captorContract:0,brokerContract:0,paid:0,paidMonth:0,due:0,legacyPotential:0,legacyCount:0};
 for(const row of rows){
  const {lead,f,capture:c,net,gross,mine,captor,brokerage,paid,due,payments}=row;
  const active=!closedStatus(lead.status),seller=lead.goal==='vender';
  if(seller&&lead.status!=='Arquivado'&&c.asking!=null)out.historyAsking+=c.asking;
  if(active&&seller){out.captures++;if(c.asking!=null)out.asking+=c.asking;else out.missingCount++;if(c.full!=null){out.knownFull+=c.full;out.knownCount++;}else if(c.partial)out.partialCount++;}
  if(active&&(lead.status==='Em negociação'||(f?.stage==='estimativa'&&int(f.proposalCents)&&f.proposalCents>0))&&f?.stage!=='contratada'&&f?.stage!=='cancelada'){
   out.negotiations++;
   if(int(f?.proposalCents)&&f.proposalCents>0){out.proposedTotal+=f.proposalCents;out.proposedCount++;}
   else{out.missingProposal++;if(seller&&c.full!=null)out.negotiationReference+=c.full;}
  }
  if(active&&f?.stage==='estimativa'){
   if(gross!=null){out.estimatedGross+=gross;out.estimatedCount++;if(row.automatic)out.estimatedAutoCount++;}
   if(net!=null)out.estimatedNet+=net;else if(gross!=null)out.unsplitCount++;
  }
  if(active&&!f&&legacyCents(lead.commission)!=null&&legacyCents(lead.commission)>0){out.legacyPotential+=legacyCents(lead.commission);out.legacyCount++;}
  if(f?.stage==='contratada'){
   out.contracts++;out.closedVolume+=f.closedCents||0;out.contractGross+=gross??0;out.contractNet+=net??0;out.captorContract+=captor??0;out.brokerContract+=brokerage??0;out.paid+=paid;out.due+=due??0;
   out.paidMonth+=payments.filter(p=>p.date.startsWith(month+'-')).reduce((a,p)=>a+p.amountCents,0);
  }
 }
 return out;
}

