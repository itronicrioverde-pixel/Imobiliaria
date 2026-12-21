import {brl,inputDecimal,parseBR,legacyCents,captureValue,emptyFinance,calculateDeal,validateFinance,rowsFrom,financeSummary,currentMonth,closedStatus,dateValid,MAX_PAYMENTS,projectionDefaults,applyCommissionPreset,matchingCommissionPreset} from './finance-core.mjs';

let ctx=null,cache=null,defaults=null,loading=false,error='',generation=0,month=currentMonth(),filter='all',search='';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const active=()=>ctx?.isAdmin()&&ctx.isActive()&&ctx.container.isConnected;
const money=c=>brl(c);
const presetOptions=[
 ['propria','Captação própria','50% imobiliária · 50% vendedor'],
 ['captador40','Terceiros — captador 40%','50% imobiliária · 20% captador · 30% vendedor'],
 ['captador60','Terceiros — captador 60%','50% imobiliária · 30% captador · 20% vendedor']
];
const presetCards=()=>'<div class="finance-presets" role="group" aria-label="Regra de comissão">'+presetOptions.map(([key,label,detail])=>'<button type="button" class="finance-preset" data-fin-preset="'+key+'" aria-pressed="false"><b>'+esc(label)+'</b><small>'+esc(detail)+'</small></button>').join('')+'</div>';

const recordLabel=r=>[r.name,r.development||r.type,r.district||r.city].filter(Boolean).join(' · ');
const statusLabel=r=>r.f?.stage==='cancelada'?'Cancelada':r.f?.stage==='contratada'?(r.paid>0?(r.due===0?'Recebida':'Recebida parcialmente'):'Contratada'):r.f?'Estimativa':'Não calculada';
const isOpen=r=>!closedStatus(r.lead.status)&&r.f?.stage!=='cancelada';
function getRows(){return rowsFrom(ctx?.getRecords()||[],cache||new Map(),defaults);}
function tile(label,value,sub='',cls=''){
 return '<article class="finance-kpi '+esc(cls)+'"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</article>';
}
export function clearFinance(){generation++;cache=null;defaults=null;loading=false;error='';ctx=null;month=currentMonth();filter='all';search='';const d=document.querySelector('#financeEditDialog');if(d?.open)d.close();d?.remove();}
export function mountFinance(options){
 if(!options.isAdmin()||!options.isActive())return;
 ctx=options;render();
 if(cache===null&&!loading&&!error)refresh();
}
async function refresh(){
 if(!active()||loading)return;const token=++generation;loading=true;error='';render();
 try{const db=await ctx.backend();const [data,rates]=await Promise.all([db.loadCommercialFinance(),db.loadFinanceDefaults()]);if(token!==generation||!ctx?.isAdmin())return;cache=new Map(data.map(x=>[x.id,x]));defaults=rates||null;}
 catch(e){if(token===generation){error='Não consegui consultar os registros financeiros. Confira a conexão e tente novamente.';console.error('Financeiro:',e);}}
 finally{if(token===generation){loading=false;render();}}
}
function render(){
 if(!active())return;
 const root=ctx.container;
 if(!cache){root.innerHTML='<section class="panel finance-panel"><div class="panel-head"><h2>Financeiro comercial</h2></div><p class="check-note" role="status">'+esc(error||'Carregando seus dados privados…')+'</p>'+(error?'<button class="subtle-btn" id="finance-refresh">Tentar novamente</button>':'')+'</section>';root.querySelector('#finance-refresh')?.addEventListener('click',refresh);return;}
 const pres=ctx.getPreCaptures?.()||[],preTotal=pres.reduce((sum,r)=>sum+(legacyCents(r.value)||0),0);
 const activeRates=projectionDefaults(defaults);
 const summary=financeSummary(getRows(),month),target=2000000,progress=Math.min(100,Math.max(0,Math.round(summary.paidMonth/target*100))),monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 root.innerHTML=`
 <section class="finance-hero panel"><div class="finance-head"><div><h2>Financeiro comercial</h2><p>Carteira, negócios, comissões e repasses. Somente você no administrador.</p></div><div class="finance-top-actions"><button class="subtle-btn" id="finance-export" type="button">Exportar CSV</button><button class="subtle-btn" id="finance-backup" type="button">Backup financeiro</button><button class="subtle-btn" id="finance-refresh" ${loading?'disabled':''}>${loading?'Atualizando…':'Atualizar dados'}</button></div></div>
 ${error?'<p class="finance-warning" role="status">'+esc(error)+' Os valores exibidos são os da última consulta bem-sucedida.</p>':''}
 <div class="finance-meta"><div><span>Meta mensal de comissão recebida</span><strong>${money(summary.paidMonth)} <small>de ${money(target)}</small></strong><p>${summary.paidMonth>=target?'Meta alcançada':'Faltam '+money(target-summary.paidMonth)} · ${esc(monthLabel)}</p><div class="finance-meter" role="progressbar" aria-label="Comissão recebida no mês" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><i style="width:${progress}%"></i></div></div><label>Competência dos recebimentos<input id="finance-month" type="month" value="${esc(month)}"></label></div></section>
 <section class="finance-group"><h3>Captações e negociações</h3><div class="finance-grid">
 ${tile('Valor total captado (informado)',money(summary.asking),summary.captures+' imóveis ativos · inclui valores de ágio quando informado','accent')}
 ${tile('VGV conhecido da carteira',money(summary.knownFull),summary.knownCount+' imóveis com valor integral apurável')}
 ${tile('Propostas em negociação',money(summary.proposedTotal),summary.proposedCount+' propostas registradas · '+summary.missingProposal+' sem valor de proposta','attention')}
 ${tile('Valor efetivamente fechado',money(summary.closedVolume),summary.contracts+' contratos expressamente registrados','positive')}
 ${tile('Carteira em negociação sem proposta',money(summary.negotiationReference),'Valor integral conhecido; não é valor de proposta')}
 ${tile('Histórico captado (informado)',money(summary.historyAsking),'Inclui captações concluídas; exclui arquivadas')}
 ${tile('Pré-captações (indicativo)',money(preTotal),pres.length+' registros ainda não convertidos · fora da carteira ativa')}
 </div><p class="finance-note">${summary.partialCount} imóvel(is) com valor parcial/situação financeira a confirmar; ${summary.missingCount} sem valor. Não somamos orçamentos de compradores como imóveis captados. VGV de ágio com saldo conhecido = ágio + saldo, sem presumir correções futuras.</p></section>
 <section class="finance-group"><h3>Comissões e repasses</h3><section class="panel finance-defaults"><div class="finance-head"><div><h3>Taxas padrão para projeção</h3><p>Regra inicial: 5% do imóvel, 50% da comissão para a imobiliária e 50% para os corretores. As projeções sem cálculo individual presumem captação própria, sem repasse ou despesas; confirme a origem em cada negócio. Não cria contratos.</p></div></div><form id="finance-default-form" class="finance-fields">${decField('fin-default-rate','Comissão total da imobiliária (%)',activeRates.rateBp)}${decField('fin-default-my','Parcela dos corretores sobre a comissão (%)',activeRates.myBp)}<button class="subtle-btn" type="submit" id="finance-save-defaults">Salvar taxas padrão</button><button class="subtle-btn" type="button" id="finance-clear-defaults">Desativar padrão</button><p class="finance-note" id="finance-default-status" role="status"></p></form></section><div class="finance-grid">
 ${tile('Comissão bruta possível',money(summary.estimatedGross),summary.estimatedCount+' estimativas · '+summary.estimatedAutoCount+' pelo padrão sem captador')}
 ${tile('Minha comissão líquida possível',money(summary.estimatedNet),summary.unsplitCount+' estimativas sem divisão completa','attention')}
 ${tile('Comissão bruta contratada',money(summary.contractGross),'Comissão total de contratos')}
 ${tile('Minha comissão líquida contratada',money(summary.contractNet),'Após captador e despesas informadas')}
 ${tile('Recebido por mim',money(summary.paid),'Recebimentos lançados, todas as datas','positive')}
 ${tile('A receber',money(summary.due),'Líquido contratado menos recebido','attention')}
 ${tile('Repasse da imobiliária',money(summary.brokerContract),'Parcela remanescente da comissão bruta contratada')}
 ${tile('Repasse aos captadores',money(summary.captorContract),'Descontado da sua parte contratada')}
 </div>${summary.legacyCount?'<p class="finance-note">Comissão potencial antiga: '+esc(money(summary.legacyPotential))+' em '+summary.legacyCount+' cadastros. Não foi somada às novas estimativas porque sua base de divisão não está especificada.</p>':''}
 <p class="finance-note">Os valores líquidos descontam apenas os repasses e despesas que você informou; não representam apuração fiscal. Uma mesma venda deve ser registrada uma única vez, no cadastro principal do negócio.</p></section>
 <section class="panel finance-transactions"><div class="finance-head"><div><h3>Negócios e cálculo individual</h3><p>Defina valor de negociação, comissão, sua participação, captador e recebimentos.</p></div></div>
 <div class="finance-filters"><label>Buscar<input id="finance-search" type="search" placeholder="Cliente, imóvel ou empreendimento" value="${esc(search)}"></label><label>Situação<select id="finance-filter"><option value="all">Todos os cadastros</option><option value="negotiation">Em negociação</option><option value="estimated">Estimativas calculadas</option><option value="contracted">Contratadas</option><option value="pending">Sem cálculo</option><option value="cancelled">Canceladas</option></select></label></div><div id="finance-list"></div></section>`;
 root.querySelector('#finance-refresh').onclick=refresh;root.querySelector('#finance-export').onclick=()=>exportFinance('csv');root.querySelector('#finance-backup').onclick=()=>exportFinance('json');
 const saveDefaults=async(clear=false)=>{
  if(!ctx?.isAdmin())return;const rate=clear?null:parseBR(root.querySelector('#fin-default-rate').value,true),my=clear?null:parseBR(root.querySelector('#fin-default-my').value,true),status=root.querySelector('#finance-default-status');
  if(!clear&&(!Number.isSafeInteger(rate)||!Number.isSafeInteger(my))){status.textContent='Informe os dois percentuais válidos, entre 0 e 100.';return;}
  const save=root.querySelector('#finance-save-defaults'),disable=root.querySelector('#finance-clear-defaults');save.disabled=disable.disabled=true;status.textContent='Salvando…';
  try{const db=await ctx.backend();await db.saveFinanceDefaults({rateBp:rate,myBp:my});if(!ctx?.isAdmin())return;defaults={rateBp:rate,myBp:my};ctx.notify(clear?'Taxas padrão desativadas.':'Taxas padrão salvas.');render();}
  catch(e){status.textContent='Não consegui salvar as taxas. Tente novamente.';console.error(e);}
  finally{save.disabled=disable.disabled=false;}
 };
 root.querySelector('#finance-default-form').onsubmit=e=>{e.preventDefault();saveDefaults();};
 root.querySelector('#finance-clear-defaults').onclick=()=>saveDefaults(true);
 root.querySelector('#finance-month').onchange=e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){month=e.target.value;render();}};
 const fs=root.querySelector('#finance-filter');fs.value=filter;fs.onchange=()=>{filter=fs.value;renderList();};
 root.querySelector('#finance-search').oninput=e=>{search=e.target.value;renderList();};
 renderList();
}
function exportFinance(type){
 if(!active()||!cache)return;
 const rows=getRows();
 let body,name,mime;
 if(type==='json'){
  body=JSON.stringify({schema:1,exportedAt:new Date().toISOString(),defaults,finance:[...cache.values()]},null,2);
  name='backup-financeiro-imob.json';mime='application/json';
 }else{
  const fields=['Cadastro','Empreendimento','Situação CRM','Situação financeira','Captado informado','Valor integral conhecido','Proposta','Fechado','Comissão bruta','Parcela imobiliária','Minha parte bruta','Captador','Outras despesas','Minha comissão líquida','Recebido','A receber'];
  const cell=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
  const dec=n=>n==null?'':new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}).format(n/100);
  const records=rows.filter(r=>r.f||r.lead.goal==='vender').map(r=>[r.lead.name,r.lead.development||r.lead.type,r.lead.status,r.automatic?'Estimativa padrão (sem captador)':statusLabel(r),dec(r.capture.asking),dec(r.capture.full),dec(r.f?.proposalCents),dec(r.f?.stage==='contratada'?r.f.closedCents:null),dec(r.gross),dec(r.brokerage),dec(r.mine),dec(r.captor),dec(r.f?r.expense:null),dec(r.net),dec(r.f?r.paid:null),dec(r.due)]);
  body='\ufeff'+fields.map(cell).join(';')+'\r\n'+records.map(r=>r.map(cell).join(';')).join('\r\n');
  name='financeiro-imob.csv';mime='text/csv;charset=utf-8';
 }
 const url=URL.createObjectURL(new Blob([body],{type:mime}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderList(){
 if(!active())return;
 const list=ctx.container.querySelector('#finance-list');if(!list)return;
 const needle=search.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const contains=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(needle);
 const rows=getRows().filter(r=>{
  if(needle&&!contains(recordLabel(r.lead)))return false;
  if(filter==='negotiation')return isOpen(r)&&r.f?.stage!=='contratada'&&(r.lead.status==='Em negociação'||r.f?.proposalCents>0);
  if(filter==='estimated')return r.f?.stage==='estimativa';
  if(filter==='contracted')return r.f?.stage==='contratada';
  if(filter==='cancelled')return r.f?.stage==='cancelada';
  if(filter==='pending')return !r.f&&!closedStatus(r.lead.status);
  return !!r.f||!closedStatus(r.lead.status);
 }).sort((a,b)=>Number(b.f?.stage==='contratada')-Number(a.f?.stage==='contratada')||Number(b.lead.status==='Em negociação')-Number(a.lead.status==='Em negociação')||recordLabel(a.lead).localeCompare(recordLabel(b.lead),'pt-BR'));
 if(!rows.length){list.innerHTML='<div class="empty">Nenhum negócio neste filtro.</div>';return;}
 list.innerHTML='<div class="table-wrap"><table class="finance-table lead-table"><thead><tr><th>Cadastro / negócio</th><th>Valor captado</th><th>Proposta / fechado</th><th>Comissão bruta</th><th>Repasse captador</th><th>Minha líquida</th><th>Recebido</th><th></th></tr></thead><tbody>'+rows.map(r=>{
 const capture=r.capture.asking;
 return '<tr><td><b>'+esc(r.lead.name||'Sem nome')+'</b><small>'+esc([r.lead.development||r.lead.type,r.lead.district||r.lead.city].filter(Boolean).join(' · '))+'</small><span class="finance-tag">'+esc((r.automatic?'Estimativa padrão (sem captador)':statusLabel(r))+' · '+(r.lead.orphan?'Cadastro removido':r.lead.status||''))+'</span></td><td data-label="Captado">'+esc(money(capture))+'</td><td data-label="Proposta / fechado">'+esc(money(r.f?.stage==='contratada'?r.f.closedCents:r.f?.proposalCents))+'</td><td data-label="Bruta">'+esc(money(r.f?r.gross:null))+'</td><td data-label="Captador">'+esc(money(r.f?r.captor:null))+'</td><td data-label="Minha líquida">'+esc(money(r.f?r.net:null))+'</td><td data-label="Recebido">'+esc(money(r.f?r.paid:null))+'</td><td><button class="subtle-btn finance-edit" type="button" data-finance-id="'+esc(r.lead.id)+'">'+(r.f&&!r.automatic?'Editar':'Calcular')+'</button></td></tr>';
 }).join('')+'</tbody></table></div>';
 list.querySelectorAll('[data-finance-id]').forEach(b=>b.onclick=()=>openEditor(b.dataset.financeId));
}
const decField=(id,label,value,help='',required=false)=>'<label class="finance-field"><span>'+esc(label)+'</span><input type="text" inputmode="decimal" autocomplete="off" id="'+id+'" value="'+esc(inputDecimal(value))+'" placeholder="0,00" '+(required?'required':'')+'>'+(help?'<small>'+esc(help)+'</small>':'')+'</label>';
const dateField=(id,label,value)=>'<label class="finance-field"><span>'+esc(label)+'</span><input id="'+id+'" type="date" value="'+esc(value||'')+'"></label>';
function openEditor(id){
 if(!active())return;
 const row=getRows().find(r=>r.lead.id===id);if(!row)return;
 const lead=row.lead,blank=emptyFinance(recordLabel(lead)),base=row.f||(legacyCents(lead.commission)>0?blank:{...blank,...projectionDefaults(defaults)}),f=Object.fromEntries(Object.keys(blank).map(k=>[k,base[k]===undefined?blank[k]:base[k]]));f.label=recordLabel(lead).slice(0,180);
 f.payments=(base.payments||[]).map(p=>({...p}));let busy=false;
 let dialog=document.querySelector('#financeEditDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='financeEditDialog';dialog.className='finance-dialog';document.body.append(dialog);}
 dialog.innerHTML=`<div class="finance-dialog-head"><div><small>Financeiro privado</small><h2>Comissão do negócio</h2><p>${esc(recordLabel(lead))}</p></div><button type="button" class="close-round" id="fin-close" aria-label="Fechar">×</button></div>
 <form id="finance-form"><div class="finance-dialog-body">
 <h3>Negociação</h3><div class="finance-fields"><label class="finance-field"><span>Situação</span><select id="fin-stage"><option value="estimativa">Estimativa</option><option value="contratada">Contratada</option><option value="cancelada">Cancelada</option></select></label>${decField('fin-proposal','Valor da proposta (R$)',f.proposalCents,'Informe apenas uma proposta real.')}${decField('fin-closed','Valor fechado (R$)',f.closedCents,'Obrigatório ao contratar.')}${dateField('fin-contract','Data do contrato',f.contractDate)}</div>
 <p class="finance-note">Valor integral da captação: ${esc(money(captureValue(lead).full))}. Se estiver faltando, informe o valor da proposta. Não usamos orçamento de comprador como preço automaticamente.</p>
 ${!row.f&&legacyCents(lead.commission)>0?'<p class="finance-warning">Comissão potencial antiga informada: '+esc(money(legacyCents(lead.commission)))+'. Confirme se era valor bruto ou sua parte antes de preencher.</p>':''}
 <h3>Cálculo da comissão</h3><p class="finance-note">Escolha a divisão da comissão total de 5%. O percentual de 40% ou 60% do captador incide na metade dos corretores. Você pode ajustar cada negócio.</p>${presetCards()}<p class="finance-note" id="fin-preset-status" aria-live="polite"></p><div class="finance-fields"><label class="finance-field"><span>Forma da comissão total</span><select id="fin-mode"><option value="rate">Percentual sobre o negócio</option><option value="fixed">Valor fixo em reais</option></select></label>${decField('fin-rate','Comissão total da imobiliária (%)',f.rateBp)}${decField('fin-fixed','Comissão total fixa (R$)',f.fixedGrossCents)}${decField('fin-my','Parcela dos corretores (%)',f.myBp,'Percentual da comissão total destinado ao vendedor e ao captador.')}${decField('fin-captor','Captador (% da parcela dos corretores)',f.captorBp,'O restante pertence a você. Zero se a captação for própria.')}<label class="finance-field"><span>Nome do captador adicional</span><input id="fin-captor-name" maxlength="100" value="${esc(f.captorName)}"></label>${decField('fin-expenses','Outros descontos/despesas (R$)',f.expensesCents,'Opcional; zero se não houver.')}</div>
 <div class="finance-breakdown" id="fin-breakdown" aria-live="polite"></div>
 <h3>Recebimentos da minha comissão</h3><p class="finance-note">Registre cada pagamento efetivamente recebido. Isso alimenta o saldo a receber e a meta mensal.</p><div id="fin-payments"></div>
 <div class="finance-fields">${dateField('fin-payment-date','Data do recebimento','')}${decField('fin-payment-amount','Valor recebido (R$)',null)}<button class="subtle-btn" id="fin-add-payment" type="button">+ Adicionar recebimento</button></div>
 <label class="finance-field"><span>Observações internas</span><textarea id="fin-notes" rows="2" maxlength="1000">${esc(f.notes)}</textarea></label><p id="fin-error" class="finance-warning" role="status" hidden></p>
 </div><div class="finance-dialog-actions"><button type="button" class="subtle-btn" id="fin-cancel">Cancelar</button><button type="submit" class="dark-action" id="fin-save">Salvar cálculo</button></div></form>`;
 const get=k=>dialog.querySelector('#'+k),err=get('fin-error');
 get('fin-stage').value=f.stage;get('fin-mode').value=f.fixedGrossCents!=null?'fixed':'rate';
 const showError=s=>{err.hidden=!s;err.textContent=s||'';};
 const close=()=>{if(!busy)dialog.close();};
 get('fin-close').onclick=close;get('fin-cancel').onclick=close;dialog.oncancel=e=>{if(busy)e.preventDefault();};
 function read(){
  const number=(k,pct=false)=>parseBR(get(k).value,pct);
  const mode=get('fin-mode').value;
  return {...f,stage:get('fin-stage').value,proposalCents:number('fin-proposal'),closedCents:number('fin-closed'),rateBp:mode==='rate'?number('fin-rate',true):null,fixedGrossCents:mode==='fixed'?number('fin-fixed'):null,myBp:number('fin-my',true),captorBp:number('fin-captor',true)??0,captorName:get('fin-captor-name').value.trim(),expensesCents:number('fin-expenses')??0,contractDate:get('fin-contract').value,notes:get('fin-notes').value.trim()};
 }
 function preview(){
  const mode=get('fin-mode').value;get('fin-rate').closest('label').hidden=mode!=='rate';get('fin-fixed').closest('label').hidden=mode!=='fixed';
  const draft=read(),d=calculateDeal(lead,draft),preset=matchingCommissionPreset(draft);
  dialog.querySelectorAll('[data-fin-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.finPreset===preset)));
  const selected=presetOptions.find(([key])=>key===preset);
  get('fin-preset-status').textContent=selected?'Regra aplicada: '+selected[1]+'.':'Divisão personalizada.';

  const vals=[['Base de cálculo',d.base],['Comissão bruta da imobiliária',d.gross],['Parcela da imobiliária',d.brokerage],['Parcela dos corretores antes do repasse',d.mine],['Repasse do captador',d.captor],['Outros descontos/despesas',d.expense],['Minha comissão líquida',d.net],['Recebido',d.paid],['A receber',d.due]];
  get('fin-breakdown').innerHTML=vals.map(([l,v])=>'<div '+(l==='Minha comissão líquida'?'class="finance-net"':'')+'><span>'+esc(l)+'</span><strong>'+esc(money(Number.isFinite(v)?v:null))+'</strong></div>').join('');
 }
 function renderPayments(){
  get('fin-payments').innerHTML=f.payments.length?'<div class="finance-payments">'+f.payments.map((p,i)=>'<div><span>'+esc(p.date.split('-').reverse().join('/'))+'</span><b>'+esc(money(p.amountCents))+'</b><button type="button" class="subtle-btn" data-fin-remove-payment="'+i+'">Remover</button></div>').join('')+'</div>':'<p class="finance-note">Nenhum recebimento registrado.</p>';
  dialog.querySelectorAll('[data-fin-remove-payment]').forEach(b=>b.onclick=()=>{if(busy)return;if(confirm('Remover este recebimento do cálculo? A alteração só será gravada ao salvar.')){f.payments.splice(Number(b.dataset.finRemovePayment),1);renderPayments();preview();}});
  preview();
 }
 get('fin-add-payment').onclick=()=>{
  if(busy)return;const d=get('fin-payment-date').value,a=parseBR(get('fin-payment-amount').value);
  if(!dateValid(d)||!Number.isSafeInteger(a)||a<=0){showError('Informe uma data válida e um valor de recebimento positivo.');return;}
  if(f.payments.length>=MAX_PAYMENTS){showError('Limite de recebimentos para este cadastro atingido.');return;}
  if(get('fin-stage').value!=='contratada'){showError('Marque o negócio como contratado para registrar recebimentos.');return;}
  const draft={...read(),payments:[...f.payments,{id:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2),date:d,amountCents:a}]};
  const issue=validateFinance(draft,lead);if(issue){showError(issue);return;}
  f.payments=draft.payments;get('fin-payment-date').value='';get('fin-payment-amount').value='';showError('');renderPayments();
 };
 dialog.querySelectorAll('[data-fin-preset]').forEach(b=>b.onclick=()=>{
  if(busy)return;
  const preset=applyCommissionPreset(read(),b.dataset.finPreset);
  get('fin-mode').value='rate';get('fin-rate').value=inputDecimal(preset.rateBp);get('fin-my').value=inputDecimal(preset.myBp);get('fin-captor').value=inputDecimal(preset.captorBp);get('fin-fixed').value='';get('fin-captor-name').value=preset.captorName;
  showError('');preview();
 });
 get('finance-form').addEventListener('input',()=>{showError('');preview();});
 get('finance-form').onsubmit=async e=>{
  e.preventDefault();if(busy||!ctx?.isAdmin())return;
  if(get('fin-payment-date').value||get('fin-payment-amount').value){showError('Existe um recebimento ainda não adicionado. Clique em Adicionar recebimento ou limpe os dois campos.');return;}
  const draft=read(),issue=validateFinance(draft,lead);if(issue){showError(issue);return;}
  busy=true;get('fin-save').disabled=true;get('fin-save').textContent='Salvando…';
  try{const db=await ctx.backend();const revision=await db.saveCommercialFinance(id,draft,Number(base.revision||0));if(!ctx?.isAdmin()||!cache)return;cache.set(id,{...draft,id,revision});dialog.close();ctx.notify('Cálculo financeiro salvo.');render();}
  catch(e){console.error(e);showError(e?.message?.startsWith('Outro dispositivo')?e.message:'Não consegui salvar. Seus dados continuam aqui; tente novamente.');}
  finally{busy=false;get('fin-save').disabled=false;get('fin-save').textContent='Salvar cálculo';}
 };
 renderPayments();dialog.showModal();
}

