'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=fs.readFileSync(require.resolve('../public/organizer-shipping.js'),'utf8');
const html=fs.readFileSync(require.resolve('../public/organizer-shipping.html'),'utf8');
const flush=()=>new Promise(setImmediate);
function data(count=200){
 const vendors=Array.from({length:20},(_,i)=>({vendorId:'v'+i,vendorName:'가상업체 '+i,vendorBankHolder:'가상 예금주',itemCount:10,totalAmount:100000,receivedAmount:0,remainingAmount:100000,history:[],shippingFeeItems:[],missingDestinationItems:[]}));
 const auctionItems=Array.from({length:count},(_,i)=>({id:'i'+i,code:'A'+String(i+1).padStart(3,'0'),vendorId:'v'+i%20,vendorName:'가상업체 '+i%20,buyerName:'가상 낙찰자 '+i,amount:10000,paymentStatus:'paid',method:'delivery',destination:'가상 거점',shippingFee:1000}));
 auctionItems.forEach(item=>vendors.find(v=>v.vendorId===item.vendorId).shippingFeeItems.push({id:item.id,name:item.code,carrier:'도도시',destination:item.destination,amount:item.shippingFee}));
 return {scope:'round',channel:{id:'alpha',name:'가상 경매'},round:{channelId:'alpha',archiveId:'',date:'2026-11-23',name:'가상 경매'},bank:{bankName:'가상은행',bankAccount:'000-000',bankHolder:'가상',notificationPhone:'01000000000',updatedAt:'bank-1'},vendors,auctionItems,carriers:[{carrier:'도도시',totalAmount:count*1000,vendorAmounts:Object.fromEntries(vendors.map(v=>[v.vendorId,v.shippingFeeItems.length*1000]))}]};
}
function screen(js=source){
 const {document,window}=parseHTML(html),calls=[],timers=[];let active=null;
 Object.defineProperty(document,'activeElement',{get:()=>active});document.hidden=false;
 for(const element of document.querySelectorAll('input,button,select,textarea,summary')){element.focus=()=>active=element;element.blur=()=>active=null;}
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{get(){return this.querySelector('option[selected]')?.value||this.querySelector('option')?.value||'';},set(value){for(const option of this.querySelectorAll('option'))option.toggleAttribute('selected',option.value===value);}});
 const dialog=document.getElementById('receipt-dialog');dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;
 const context=vm.createContext({document,URLSearchParams,structuredClone,CustomEvent:window.CustomEvent,crypto:{randomUUID:()=> 'fixture-request'},location:{search:'?channel=alpha',pathname:'/organizer-shipping.html',hash:''},dispatchEvent(){},CreoPlatform:{escapeHtml:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),api:(path,options)=>new Promise((resolve,reject)=>calls.push({path,options,resolve,reject}))},CreoDeliverySchedule:{html:()=>'<p class="fixture-schedule">예상 일정</p>'},setInterval:(fn,ms)=>timers.push({fn,ms})});
 context.window=context;vm.runInContext(js,context);
 const run=code=>vm.runInContext(code,context),$=id=>document.getElementById(id);
 return {document,window,calls,timers,run,$,async ready(view=data()){calls[0].resolve(view);await flush();},async reply(index,view){calls[index].resolve(view);await flush();}};
}

test('a waived vendor is settled, including unresolved shipping, and never shows the deposit form',async()=>{
 const f=screen(),view=data(1);
 view.vendors=view.vendors.slice(0,1);
 Object.assign(view.vendors[0],{waivedAt:'2026-11-25T04:00:00Z',waiverClosed:true,receivedAmount:0,
  remainingAmount:0,waivedAmount:100000,missingDestinationItems:[{code:'A01',name:'가상'}],
  history:[{status:'closed_by_waiver',amount:100000,reportedAt:'2026-11-24T04:00:00Z'}]});
 view.waiverAction={revision:'sample',action:'reopen',amount:100000,count:1,reportCount:1};
 await f.ready(view);
 assert.equal(f.$('waiver-total').textContent,'정산 면제 100,000원');
 assert.equal(f.$('received').textContent,'0원');
 assert.match(f.$('vendor-stage').textContent,/완료 · 1개 업체/);
 assert.match(f.$('waiver-info').textContent,/기존 신고 1건/);
 const button=f.$('vendors').firstElementChild;
 assert.match(button.getAttribute('aria-label'),/정산 완료 · 면제 잔액 0원/);
 button.onclick();
 assert.equal(f.$('receipt-form').hidden,true);
 assert.match(f.$('waiver-detail').textContent,/업체 신고 100,000원/);
 assert.equal(f.calls.length,1);
 f.run('clearAccess()');
 assert.equal(f.$('waiver-detail').textContent,'');
 assert.equal(f.$('waiver-controls').hidden,true);
});
test('initial settlement builds neither hidden auction details nor collapsed carrier fee rows; opening views is read-only',async()=>{
 const f=screen();await f.ready();
 assert.equal(f.$('vendors').children.length,20);assert.equal(f.$('auction-items').children.length,0);assert.equal(f.$('carriers').children.length,0);
 f.$('show-auction').onclick();assert.equal(f.$('auction-items').querySelectorAll('.organizer-auction-item').length,200);assert.equal(f.$('auction-total').textContent,'2,000,000원');
 const item=f.$('auction-items').firstElementChild;f.$('show-shipping').onclick();f.$('show-auction').onclick();assert.equal(f.$('auction-items').firstElementChild,item,'Returning to an unchanged view preserves DOM');
 f.$('show-shipping').onclick();const details=f.$('carriers').closest('details');details.open=true;details.ontoggle();assert.equal(f.$('carriers').querySelectorAll('.settlement-fee-item').length,200);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.cache,'no-store');
});

test('unchanged 15-second responses preserve rows, filters and focus despite object key order and transport timestamps',async()=>{
 const f=screen(),view=data();await f.ready(view);assert.equal(f.timers[0].ms,15000);
 const row=f.$('vendors').firstElementChild;f.$('vendor-search').value='가상';f.$('vendor-search').oninput();const searched=f.$('vendors').firstElementChild;
 for(let i=0;i<4;i++){
  const loading=f.timers[0].fn();const next=JSON.parse(JSON.stringify(view));next.generatedAt='new-'+i;next.bank=Object.fromEntries(Object.entries(next.bank).reverse());next.vendors.reverse();
  f.calls[i+1].resolve(next);await loading;assert.equal(f.$('vendors').firstElementChild,searched);assert.equal(f.$('vendor-search').value,'가상');
 }
 assert.equal(f.calls.length,5,'Fresh financial reads still happen four times per minute');assert.ok(row!==searched);
 f.$('vendor-search').focus();f.$('vendor-search').selectionStart=1;const before=f.calls.length,refresh=f.timers[0].fn();assert.equal(f.calls.length,before+1);f.calls.at(-1).resolve(view);await refresh;
 assert.equal(f.document.activeElement,f.$('vendor-search'));assert.equal(f.$('vendor-search').selectionStart,1);assert.equal(f.$('vendors').firstElementChild,searched);
});

test('focused search and status filters never stop financial polling or lose focus and selection on changed totals',async()=>{
 const f=screen(),view=data();await f.ready(view);const filter=f.$('vendor-stage');filter.value='all';filter.onchange();filter.focus();
 for(let i=0;i<4;i++){const pending=f.timers[0].fn();const next=structuredClone(view);next.vendors[0].remainingAmount=90000-i*10000;f.calls[i+1].resolve(next);await pending;assert.equal(f.document.activeElement,filter);assert.equal(filter.value,'all');}
 assert.equal(f.calls.length,5);assert.equal(f.$('total').textContent,'1,960,000원');
});

test('changed results render only the selected tab and update hidden totals when opened',async()=>{
 const f=screen(),view=data();await f.ready(view);f.$('show-auction').onclick();const auction=f.$('auction-items').firstElementChild,vendor=f.$('vendors').firstElementChild;
 const next=structuredClone(view);next.vendors[0].receivedAmount=50000;next.vendors[0].remainingAmount=50000;
 const pending=f.timers[0].fn();f.calls[1].resolve(next);await pending;
 assert.equal(f.$('vendors').firstElementChild,vendor);assert.equal(f.$('auction-items').firstElementChild,auction);
 f.$('show-shipping').onclick();assert.notEqual(f.$('vendors').firstElementChild,vendor);assert.equal(f.$('total').textContent,'1,950,000원');
 f.$('show-auction').onclick();f.$('auction-vendor').value='v1';f.$('auction-vendor').onchange();f.$('auction-search').value='A';f.$('auction-search').oninput();
 const changed=structuredClone(next);changed.auctionItems.find(i=>i.vendorId==='v1').amount=30000;const update=f.run('load()');f.calls[2].resolve(changed);await update;
 assert.equal(f.$('auction-vendor').value,'v1');assert.equal(f.$('auction-search').value,'A');assert.equal(f.$('auction-total').textContent,'120,000원');
});

test('hidden pages do not poll; visibility resumes immediately and concurrent resumes share one read',async()=>{
 const f=screen();await f.ready();f.document.hidden=true;await f.timers[0].fn();assert.equal(f.calls.length,1);
 f.document.hidden=false;f.document.dispatchEvent(new f.window.Event('visibilitychange'));f.document.dispatchEvent(new f.window.Event('visibilitychange'));await f.timers[0].fn();assert.equal(f.calls.length,2);
 await f.reply(1,data());const next=f.timers[0].fn();assert.equal(f.calls.length,3);f.calls[2].resolve(data());await next;
});

test('editing begun while a background read is pending preserves bank draft, receipt amount and selected unassigned round',async()=>{
 for(const kind of ['bank','receipt','unassigned']){
  const f=screen(),view=data();await f.ready(view);const row=f.$('vendors').firstElementChild,pending=f.timers[0].fn();
  if(kind==='bank'){f.$('edit-bank').onclick();f.$('bankAccount').value='draft';f.$('bank-form').oninput();}
  if(kind==='receipt'){f.run('openReceipt(state.vendors[0])');f.$('receipt-amount').value='12,345';f.$('receipt-memo').value='미저장 메모';}
  if(kind==='unassigned'){f.$('unassigned-receipts').setAttribute('open','');f.$('unassigned-list').innerHTML='<select id="draft-scope"><option value="보관 회차" selected>보관 회차</option></select>';}
  const changed=structuredClone(view);changed.vendors[0].remainingAmount=0;f.calls[1].resolve(changed);await pending;
  assert.equal(f.$('vendors').firstElementChild,row);assert.equal(f.run('state.vendors[0].remainingAmount'),100000);
  if(kind==='bank')assert.equal(f.$('bankAccount').value,'draft');
  if(kind==='receipt'){assert.equal(f.$('receipt-amount').value,'12,345');assert.equal(f.$('receipt-memo').value,'미저장 메모');}
  if(kind==='unassigned')assert.equal(f.$('draft-scope').value,'보관 회차');
 }
});

test('save always fetches current state and closes account edit mode even if returned business data is unchanged',async()=>{
 const f=screen(),view=data();await f.ready(view);f.$('edit-bank').onclick();f.$('bank-form').oninput();
 const saving=f.$('bank-form').onsubmit({preventDefault(){}});assert.equal(f.calls[1].options.method,'PUT');f.calls[1].resolve({ok:true});await flush();
 assert.equal(f.calls.length,3);assert.equal(f.calls[2].options.cache,'no-store');f.calls[2].resolve(view);await saving;
 assert.equal(f.$('bank-form').hidden,true);assert.equal(f.$('bank-saved').hidden,false);assert.equal(f.run('dirty'),false);assert.match(f.$('message').textContent,/계좌 저장 완료/);
});
