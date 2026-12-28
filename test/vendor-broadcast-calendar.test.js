'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom'),Tasks=require('../public/vendor-task-state');
const source=fs.readFileSync(require.resolve('../public/vendor-broadcast.js'),'utf8');
const html=fs.readFileSync(require.resolve('../public/vendor-broadcast.html'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function payload(){
 const regions=['서울·인천','경기','전라·충청','대구·경북','부산·울산·경남'];
 return {mode:'regional-cycle-v1',now:'2026-10-20T00:00:00Z',vendor:{name:'가상 업체',region:regions[2]},dates:['2026-10-14','2026-10-19','2026-10-21','2026-10-26','2026-10-28'].map((date,i)=>({date,regionName:regions[i],startsAt:date+'T11:00:00Z',maxQuantityAvailable:i===2?4:0})),reservations:[],entryState:{entries:[],parents:[],media:[],events:[{id:'national-cre',entriesOpen:true}]}};
}
async function fixture(initial=payload(),savedRecovery={},picker){
  const {document,window:dom}=parseHTML(html);let data=initial,recovery=savedRecovery;const requests=[];
  const sheet=document.querySelector('#sheet');sheet.showModal=()=>{sheet.open=true};sheet.close=()=>{sheet.open=false;sheet.dispatchEvent(new dom.Event('close'))};
  const Store={token:'isolated',read:async()=>{},getState:()=>data.entryState,recovery:{read:()=>recovery,save:async value=>{recovery=structuredClone(value)}},pageUrl:()=>'/vendor-checkout.html'};
 const window={EntryPreviewStore:Store,EntryNotePolicy:require('../public/entry-note-policy'),CreoParentPicker:picker,CreoEntryReview:{confirmEntries:async()=>true,confirmPanel:async()=>true},CreoVendorShell:{mount(){}},addEventListener(){}};
  const storage=new Map();
  vm.runInNewContext(source,{document,window,location:{search:'',pathname:'/vendor-broadcast.html'},URLSearchParams,structuredClone,setTimeout:()=>0,crypto:require('node:crypto'),sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},CreoVendorTasks:Tasks,AbortSignal,fetch:async(_url,options)=>{if(options.method==='POST')requests.push(JSON.parse(options.body));return {ok:true,json:async()=>structuredClone(data)}}});
 await tick();assert.equal(document.querySelector('#load-error').textContent,'');
  return {document,review:window.CreoEntryReview,$:s=>document.querySelector(s),event:type=>new dom.Event(type,{bubbles:true,cancelable:true}),set:next=>data=next,requests,recovery:()=>recovery};
}
test('five-date calendar disables empty month navigation and preserves the five region labels',async()=>{
 const f=await fixture();
 assert.equal(f.$('[data-month="-1"]').disabled,true);assert.equal(f.$('[data-month="1"]').disabled,true);
 assert.deepEqual([...f.document.querySelectorAll('.day[data-date]')].map(b=>b.dataset.date),payload().dates.map(d=>d.date));
 assert.equal(f.document.querySelectorAll('.registration-task').length,1);
 f.$('[data-month="1"]').click();assert.equal(f.$('.calendar-head h2').textContent,'2026년 10월');
});

test('cross-region panel assignment is visible separately, with a one-entry limit and no ordinary registration prompt',async()=>{
 const data=payload();data.vendor.id='vendor';const date=data.dates[3];date.panelAssigned=true;date.panelLimit=1;
 data.entryState.entries=[{id:'panel-1',entryNumber:1,channelId:'national-cre',channelVendorId:'vendor',broadcastDate:date.date,auctionKind:'event',status:'draft',version:1}];
 const f=await fixture(data),button=f.$('[data-panel-date="2026-10-26"]');assert.ok(button);
 assert.match(button.closest('article').textContent,/패널 참여 · 1 \/ 1마리/);
 assert.doesNotMatch(button.closest('article').textContent,/접수 일정 확인|출품할 개체 4마리/);
 button.click();await tick();assert.equal(f.document.querySelectorAll('.bulk-row').length,1);assert.equal(f.$('[data-action="panel-add"]'),null);
 f.$('[data-action="panel-back"]').click();await tick();assert.equal(f.$('#sheet').open,false);assert.equal(f.requests.length,0);
 assert.ok(f.$('[data-start-registration="true"]'));
});
test('guest calendar at and after midnight does not offer closed panel registration',async()=>{
 const data=payload();data.vendor.id='vendor';const d=data.dates[3];d.panelAssigned=true;d.panelLimit=1;
 data.now='2026-10-26T14:59:59.999Z';
 const open=await fixture(data);
 assert.ok(open.$('[data-panel-date="2026-10-26"]'));
 assert.ok(open.$('[data-date="2026-10-26"] .calendar-attention'));
 d.paused=true;
 const paused=await fixture(data);
 assert.equal(paused.$('[data-panel-date="2026-10-26"]'),null);
 assert.match(paused.$('.my-broadcasts').textContent,/접수 마감/);
 d.paused=false;data.now='2026-10-26T15:00:00.000Z';
 const past=await fixture(data);
 assert.equal(past.$('[data-panel-date="2026-10-26"]'),null);
 assert.equal(past.$('[data-date="2026-10-26"] .calendar-attention'),null);
});
function submitted(){const data=payload(),date=data.dates[2],entries=Array.from({length:4},(_,i)=>({id:'entry-'+i,version:1,status:'submitted',sex:'unknown',weight:'3',hatchDate:'2026-09-01'}));data.reservations=[{id:'reservation',date:date.date,status:'confirmed',session:date,completed:4,entryLimit:4,entryIds:entries.map(e=>e.id),entries}];data.entryState.entries=entries;return data;}

function savedParentLibrary(data){
 const ownerId='vendor-profile';
 Object.assign(data.entryState,{ownerId,parents:[
  {id:'dad',sex:'male',vendorId:ownerId,name:'은하',photoId:'a',photoId2:'b'},
  {id:'mom',sex:'female',vendorId:ownerId,name:'별',photoId:'c'},
  {id:'other',sex:'male',vendorId:'other-profile',name:'다른 업체',photoId:'d'}
 ],media:['a','b','c'].map(id=>({id,url:'/'+id}))});
 const calls=[];
 return {calls,open(options){calls.push(options);return options.parents.some(p=>p.sex===(options.role==='sire'?'male':'female'))}};
}
test('blank parent slots offer only the profile library, keep privacy and recover both selected sire photos',async()=>{
 const data=submitted(),picker=savedParentLibrary(data);
 Object.assign(data.entryState.entries[0],{status:'draft',winnerOnlyPhotos:['sire']});
 const f=await fixture(data,{},picker);f.$('.vendor-round-card [data-date]').click();await tick();
 const scope='[data-bulk-row="0"] ',sire=scope+'[data-bulk-photo="sire"]';
 const name=f.$('[name="sire-name-0"]');name.value='임시';name.dispatchEvent(f.event('input'));
 const event=f.event('click');f.$(sire).dispatchEvent(event);
 assert.equal(event.defaultPrevented,true);assert.equal(picker.calls.length,1);
 const menu=picker.calls[0];
 assert.equal(menu.role,'sire');assert.deepEqual(menu.parents.map(p=>p.id),['dad','mom']);
 assert.equal(menu.media.length,3);assert.equal(menu.trigger,f.$(sire));
 await menu.onPick(menu.parents[0]);
 const row=f.recovery().nationalDrafts['entry-0'];
 assert.deepEqual({...row.parents.sire},{selectedParentId:'dad',selectedParentVersion:0,name:'은하',photoId:'a',photoId2:'b'});
 assert.deepEqual([...row.winnerOnlyPhotos],['sire']);
 assert.equal(f.$(scope+'.entry-photo-count').textContent,'2 / 2');
 f.$(sire+'[data-photo-index="1"]').click();f.$(scope+'[data-bulk-photo="sibling"]').click();
 f.$(scope+'[data-side="sire"][data-photo-index="1"]').click();await tick();
 f.$(scope+'[data-photo-kind="sire"] .entry-photo-trigger input').click();
 assert.equal(picker.calls.length,1,'replacing, adding a second photo or editing sibling uses the native file picker');
 assert.equal(f.requests.length,0);
 const reload=await fixture(data,f.recovery(),picker);reload.$('.vendor-round-card [data-date]').click();await tick();
 assert.equal(reload.$('[name="sire-name-0"]').value,'은하');
 assert.equal(reload.$(scope+'.entry-photo-count').textContent,'1 / 2');
});
test('panel dam reuses a photo, native upload bypasses the library and closed forms ignore stale actions',async()=>{
 const data=payload(),picker=savedParentLibrary(data),date=data.dates[3];data.vendor.id='vendor';date.panelAssigned=true;date.panelLimit=1;
 data.entryState.entries=[{id:'panel-1',entryNumber:1,channelId:'national-cre',channelVendorId:'vendor',broadcastDate:date.date,auctionKind:'event',status:'draft',version:1}];
 const f=await fixture(data,{},picker);
 f.$('[data-panel-date="2026-10-26"]').click();await tick();
 const dam=f.$('[data-bulk-photo="dam"]');let nativeClicks=0;
 dam.addEventListener('click',()=>nativeClicks++);dam.click();
 picker.calls[0].onUpload();assert.equal(nativeClicks,2);assert.equal(picker.calls.length,1);
 dam.click();const menu=picker.calls[1];assert.equal(menu.role,'dam');
 await menu.onPick(menu.parents[1]);
 assert.deepEqual({...f.recovery().nationalDrafts['panel-1'].parents.dam},{selectedParentId:'mom',selectedParentVersion:0,name:'별',photoId:'c'});
 f.$('[data-bulk-photo="dam"]').click();assert.equal(picker.calls.length,2);
 f.$('[data-bulk-photo="sire"]').click();const stale=picker.calls[2];
 f.$('#sheet').close();await stale.onPick(stale.parents[0]);stale.onUpload();
 assert.equal(f.recovery().nationalDrafts['panel-1'].parents.sire.photoId,'');assert.equal(f.requests.length,0);
});
test('assigned lot uses the selected parent name and IDs without changing the broadcast toggle',async()=>{
 const data=submitted(),picker=savedParentLibrary(data);
 data.entryState.auctionItems=data.entryState.entries.map((entry,i)=>({id:'lot-'+i,date:data.dates[2].date,displayNumber:'A0'+i,updatedAt:'v1',canEdit:i===0,
  parents:[],parentPhotoIds:{},winnerOnlyPhotos:['sire']}));
 const f=await fixture(data,{},picker);f.$('.vendor-round-card [data-date]').click();await tick();
 const name=f.$('[data-auction-name="sire"]');name.value='임시';name.dispatchEvent(f.event('input'));
 f.$('[data-auction-parent="sire"]').click();const menu=picker.calls[0];
 await menu.onPick(menu.parents[0]);
 assert.equal(f.requests.length,1);
 const body=f.requests[0];assert.equal(body.type,'parent-photos');assert.equal(body.side,'sire');
 assert.equal(body.name,'은하');assert.equal(body.photoId,'a');assert.equal(body.photoId2,'b');
 assert.equal(body.itemId,'lot-0');assert.equal(body.expectedUpdatedAt,'v1');assert.equal(body.winnerOnly,undefined);
 assert.equal(f.$('[aria-label="A01"] [data-parent-picker]'),null);
});
test('no library for the current role leaves the original file input click uncancelled',async()=>{
 const data=submitted(),picker=savedParentLibrary(data);
 data.entryState.entries[0].status='draft';data.entryState.parents.splice(1,1);
 const f=await fixture(data,{},picker);f.$('.vendor-round-card [data-date]').click();await tick();
 const event=f.event('click');f.$('[data-bulk-photo="dam"]').dispatchEvent(event);
 assert.equal(picker.calls.length,1);assert.equal(event.defaultPrevented,false);
});

test('bulk keeps both sire photos and legacy lot photos through remove, undo, reload and save',async()=>{
 const data=submitted(),entry=data.entryState.entries[0];
 data.entryState.parents=[{id:'dad',name:'은하',photoId:'a',photoId2:'b'}];
 data.entryState.media=['a','b','old1','old2'].map(id=>({id,url:'/'+id}));
 Object.assign(entry,{status:'draft',sireId:'dad',winnerOnlyPhotos:['sire'],photoIds:['old1','old2']});
 const f=await fixture(data),open=async page=>{page.$('.vendor-round-card [data-date]').click();await tick();};
 await open(f);
 const scope='[data-bulk-row="0"] ',sire=scope+'[data-photo-kind="sire"] ',animal=scope+'[data-photo-kind="animal"] ';
 const saved=()=>f.recovery().nationalDrafts[entry.id];
 assert.equal(f.$(sire+'.entry-photo-count').textContent,'2 / 2');
 assert.equal(f.$(sire+'.entry-photo-trigger input'),null);
 assert.equal(f.document.querySelectorAll(sire+'.entry-photo-replace input').length,2);
 assert.equal(f.$(animal+'input[type="file"]'),null);
 for(const index of [0,1]){
  f.$(sire+'button[data-photo-index="'+index+'"]').click();await tick();
  assert.equal(saved().parents.sire.photoId,index?'a':'b');
  assert.equal(saved().parents.sire.photoId2,'');
  assert.equal(f.$(sire+'.entry-photo-count').textContent,'1 / 2');
  assert.ok(f.$(sire+'.entry-photo-thumb-add'));
  f.$(sire+'.photo-undo').click();await tick();
  assert.equal(saved().parents.sire.photoId,'a');assert.equal(saved().parents.sire.photoId2,'b');
 }
 f.$(animal+'button[data-photo-index="1"]').click();await tick();
 assert.deepEqual([...saved().photoIds],['old1']);
 assert.equal(f.$(animal+'.entry-photo-add small').textContent,'1 / 1');
 f.$(animal+'.photo-undo').click();await tick();
 const reload=await fixture(data,f.recovery());await open(reload);
 assert.equal(reload.$(sire+'.entry-photo-count').textContent,'2 / 2');
 reload.$('[data-action="bulk-save"]').click();await tick();
 const row=reload.requests[0].entries[0];
 assert.deepEqual(row.parents.sire,{name:'은하',photoId:'a',photoId2:'b'});
 assert.deepEqual(row.entry.photoIds,['old1','old2']);
 assert.deepEqual(row.entry.winnerOnlyPhotos,['sire']);
});

test('panel editor uses the same single lot selector and two sire slots, and can remove only the second',async()=>{
 const data=payload(),date=data.dates[3];data.vendor.id='vendor';date.panelAssigned=true;date.panelLimit=1;
 data.entryState.parents=[{id:'dad',name:'은하',photoId:'a',photoId2:'b'}];
 data.entryState.media=['a','b'].map(id=>({id,url:'/'+id}));
 data.entryState.entries=[{id:'panel-1',entryNumber:1,channelId:'national-cre',channelVendorId:'vendor',broadcastDate:date.date,auctionKind:'event',status:'draft',version:1,sireId:'dad'}];
 const f=await fixture(data);
 f.$('[data-panel-date="2026-10-26"]').click();await tick();
 assert.equal(f.$('[data-photo-kind="animal"] .entry-photo-add small').textContent,'0 / 1');
 assert.equal(f.$('[data-bulk-photo="animal"]').hasAttribute('multiple'),false);
 assert.equal(f.$('[data-photo-kind="sire"] .entry-photo-count').textContent,'2 / 2');
 f.$('[data-side="sire"][data-photo-index="1"]').click();await tick();
 f.$('[data-action="bulk-save"]').click();await tick();
 assert.equal(f.requests[0].type,'save-panels');
 assert.deepEqual(f.requests[0].entries[0].parents.sire,{name:'은하',photoId:'a',photoId2:''});
});

test('assigned items restrict editing to open lots and restore both sire IDs after deleting the first',async()=>{
 const data=submitted();
 data.entryState.auctionItems=data.entryState.entries.map((entry,i)=>({id:'lot-'+i,date:data.dates[2].date,displayNumber:'A0'+i,updatedAt:'v1',canEdit:i===0,
  parents:[{role:'sire',name:'은하',media:[{url:'/a'},{url:'/b'}]}],parentPhotoIds:{sire:'a',sire2:'b'},winnerOnlyPhotos:['sire']}));
 const f=await fixture(data);f.$('.vendor-round-card [data-date]').click();await tick();
 const sire='[aria-label="A00"] [data-photo-kind="sire"] ';
 assert.equal(f.$(sire+'.entry-photo-count').textContent,'2 / 2');
 assert.equal(f.$('[aria-label="A01"] [data-photo-kind="sire"] input[type="file"]'),null);
 assert.equal(f.$('[aria-label="A01"] [data-photo-kind="sire"] button'),null);
 const item=data.entryState.auctionItems[0];item.parents[0].media.shift();item.parentPhotoIds={sire:'b'};item.updatedAt='v2';
 f.$(sire+'button[data-photo-index="0"]').click();await tick();
 assert.equal(f.requests[0].photoId,'');assert.equal(f.requests[0].photoId2,undefined);
 assert.equal(f.$(sire+'.entry-photo-count').textContent,'1 / 2');
 f.$(sire+'.photo-undo').click();await tick();
 assert.equal(f.requests[1].photoId,'a');assert.equal(f.requests[1].photoId2,'b');
 assert.equal(f.requests[1].expectedUpdatedAt,'v2');assert.equal(f.requests[1].winnerOnly,undefined);
});

test('national bulk note input counts emoji and rejects new overflow before any submission',async()=>{
 const data=submitted();data.reservations[0].entries[0].status='draft';const f=await fixture(data);
 f.$('.vendor-round-card [data-date]').click();await tick();const input=f.$('[name="note-0"]');input.value='🦎'.repeat(41);input.dispatchEvent(f.event('input'));
 assert.equal(input.hasAttribute('maxlength'),false);assert.equal(input.getAttribute('aria-invalid'),'true');assert.match(f.$('#note-count-0').textContent,/41\/40자/);
 f.$('[data-action="bulk-save"]').click();await tick();assert.equal(f.requests.length,0);assert.match(f.$('#step-error').textContent,/40자/);assert.equal(input.closest('details').open,true);
 input.value='정상\n비고';input.dispatchEvent(f.event('input'));assert.equal(f.$('#step-error').textContent,'');f.$('[data-action="bulk-save"]').click();await tick();assert.equal(f.requests.length,1);assert.equal(f.requests[0].entries[0].entry.note,'정상\n비고');
});

test('participation hold preserves submitted records but exposes no edit, photo, pickup or submit action',async()=>{
 const data=submitted();data.dates[2].participationBlocked=true;data.dates[2].paused=true;data.dates[2].panelLimit=0;data.reservations[0].participationBlocked=true;
 const f=await fixture(data);assert.match(f.$('.vendor-round-card').textContent,/참여 보류/);assert.equal(f.$('.parent-task'),null);assert.equal(f.$('[data-start-registration]'),null);
 f.$('.vendor-round-card [data-date]').click();await tick();assert.match(f.$('#sheet-body').textContent,/등록 자료는 보관/);assert.equal(f.document.querySelectorAll('.bulk-row').length,4);assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),true);
 for(const selector of ['[data-action="bulk-reopen"]','[data-bulk-photo]','[data-action="pickup"]','[data-action="panel-add"]','#bulk-entry-form button[type="submit"]'])assert.equal(f.$(selector),null,selector);assert.equal(f.requests.length,0);
});

test('current exclusion never relabels historical participation as a future hold',async()=>{
 const data=submitted();data.now='2026-10-22T00:00:00Z';data.dates[2].participationBlocked=true;data.dates[2].paused=true;data.dates[2].panelLimit=0;
 const f=await fixture(data);assert.match(f.$('.vendor-round-card .round-status').textContent,/방송 종료/);assert.equal(f.$('.vendor-round-card [data-date]').textContent,'출품 내역 보기');assert.doesNotMatch(f.$('.vendor-round-card').textContent,/참여 보류|등록 이어/);
 f.$('.vendor-round-card [data-date]').click();assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),true);assert.equal(f.$('[data-action="bulk-reopen"]'),null);assert.doesNotMatch(f.$('#sheet-body').textContent,/현재 참여가 보류/);assert.equal(f.requests.length,0);
});

test('removed panel assignment keeps existing panel readable without add, delete or editing',async()=>{
 const data=submitted();data.vendor.id='vendor';data.dates[2].panelLimit=0;data.entryState.entries.push({id:'old-panel',entryNumber:1,channelId:'national-cre',channelVendorId:'vendor',broadcastDate:data.dates[2].date,auctionKind:'event',status:'draft',version:1,weight:'12'});
 const f=await fixture(data);assert.match(f.$('[data-panel-date]').textContent,/기존 자료 보기/);f.$('[data-panel-date]').click();await tick();assert.match(f.$('#sheet-body').textContent,/참여가 보류/);assert.equal(f.$('[name="weight-0"]').value,'12');assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),true);
 assert.equal(f.$('[data-action="panel-add"]'),null);assert.equal(f.$('[data-action="panel-delete"]'),null);assert.equal(f.$('[data-bulk-photo]'),null);assert.equal(f.requests.length,0);
});

test('canceling the panel warning never creates a draft or switches the current registration',async()=>{
 const data=submitted();Object.assign(data.dates[2],{panelAssigned:true,panelLimit:1});const f=await fixture(data);let warnings=0;
 f.review.confirmPanel=async()=>{warnings++;return false};
 f.$('[data-panel-date]').click();await tick();
 assert.equal(warnings,1);assert.equal(f.requests.length,0);assert.equal(f.$('.bulk-row'),null);
});
test('all five photo groups start open, and returning from P2 keeps the national edit unsubmitted',async()=>{
 const data=submitted();data.dates[2].previewChannelId='national-cre-20261021';
 const f=await fixture(data);
 f.$('.vendor-round-card [data-date]').click();f.$('[data-action="bulk-reopen"]').click();await tick();
 assert.ok(f.$('.bulk-details').hasAttribute('open'));
 assert.equal(f.document.querySelectorAll('[data-bulk-row="0"] [data-bulk-photo]').length,5);
 const photos=[...f.document.querySelectorAll('[data-bulk-row="0"] .entry-photo-row')];
 assert.deepEqual(photos.map(row=>row.querySelector('.entry-photo-slot input').dataset.bulkPhoto),['animal','sire','dam','sibling','hatchling']);
 assert.deepEqual(photos.map(row=>row.querySelector('.entry-photo-fields input')?.name),[undefined,'sire-name-0','dam-name-0','sibling-name-0','hatchling-name-0']);
 assert.equal(f.document.querySelectorAll('[data-bulk-row="0"] [data-photo-access]:checked').length,2);
 f.$('[data-photo-access="dam"]').removeAttribute('checked');
 for(const input of f.document.querySelectorAll('input,select'))input.checkValidity=()=>true;
 let preview;f.review.confirmEntries=async value=>{preview=value;return false};
 f.$('#bulk-entry-form').dispatchEvent(f.event('submit'));await tick();await tick();
 assert.equal(f.requests.length,0);assert.equal(preview.channelId,data.dates[2].previewChannelId);
 assert.equal(preview.entries.length,1);assert.equal(preview.entries[0].winnerOnlyPhotos.join(','),'dam');
});
test('panel editor shows a separate count and preserves stable rows and the normal four-entry route',async()=>{
 const data=submitted();data.vendor.id='vendor';Object.assign(data.dates[2],{panelAssigned:true,panelLimit:2});
 const panels=[2,1].map(i=>({id:'panel-'+i,entryNumber:i,channelId:'national-cre',channelVendorId:'vendor',broadcastDate:data.dates[2].date,auctionKind:'event',status:'draft',version:1,sex:'unknown',weight:String(i+10),hatchDate:'2025-01-01'}));data.entryState.entries.push(...panels);
 const f=await fixture(data);f.$('[data-panel-date]').click();await tick();
 assert.match(f.$('.entry-progress').textContent,/패널 개체/);assert.equal(f.document.querySelectorAll('.bulk-row').length,2);
 assert.equal(f.$('[name="weight-0"]').value,'11');assert.equal(f.$('[name="weight-1"]').value,'12');
 assert.match(f.$('#bulk-entry-form').textContent,/개체등록비 1만 원 면제/);
 assert.equal(f.$('[data-action="pickup"]'),null);
 f.$('[data-action="panel-back"]').click();await tick();assert.equal(f.document.querySelectorAll('.bulk-row').length,4);assert.equal(f.requests.length,0);
 const css=fs.readFileSync(require.resolve('../public/vendor-broadcast.css'),'utf8');assert.match(css,/\[data-action="panel-delete"\][^{]*\{[^}]*grid-column:1\/-1/);
});
test('opening and closing a submitted edit sends no withdrawal or save and keeps a path to the completed entries',async()=>{
 const f=await fixture(submitted());assert.match(f.$('.vendor-round-card').textContent,/접수 완료/);assert.match(f.$('.vendor-round-card').textContent,/보기·수정/);
 f.$('.vendor-round-card [data-date]').click();f.$('[data-action="bulk-reopen"]').click();await tick();
 assert.equal(f.requests.length,0);assert.match(f.$('.bulk-row-state').textContent,/기존 접수 유지/);
 await f.$('#close').onclick();assert.equal(f.requests.length,0);assert.equal(f.$('#sheet').open,false);
 await f.$('#refresh').onclick();assert.match(f.$('.round-status').textContent,/접수 완료/);
});
test('a recovered submitted edit stays local and cancel restores accepted fields without a server mutation',async()=>{
 const data=submitted(),saved={nationalDrafts:{'entry-0':{...data.reservations[0].entries[0],weight:'8',note:'',parents:{sire:{},dam:{}}}}};
 const f=await fixture(data,saved);f.$('.vendor-round-card [data-date]').click();
 assert.equal(f.$('[name="weight-0"]').value,'8');assert.match(f.$('.bulk-row-state').textContent,/기존 접수 유지/);
 f.$('[data-action="bulk-cancel-edit"]').click();await tick();
 assert.equal(f.$('[name="weight-0"]').value,'3');assert.equal(f.recovery().nationalDrafts['entry-0'],undefined);assert.equal(f.requests.length,0);
});
test('personal entry cards precede collapsed calendar and delivery details and preserve historical access',async()=>{
 const f=await fixture(submitted());assert.ok(f.$('#calendar-content').firstElementChild.classList.contains('my-broadcasts'));
 assert.equal(!!f.$('#all-broadcast-dates').open,false);assert.equal(!!f.$('#vendor-delivery').open,false);assert.ok(f.$('.parent-task'));
 const past=submitted();past.now='2026-10-22T00:00:00Z';f.set(past);await f.$('#refresh').onclick();assert.match(f.$('.my-broadcasts').textContent,/지난 출품 내역/);assert.match(f.$('.my-broadcasts').textContent,/출품 내역 보기/);
 assert.doesNotMatch(f.$('.my-broadcasts').textContent,/수정|미등록|등록 이어|등록 시작/);assert.equal(f.$('.parent-task'),null);
 f.$('.vendor-round-card [data-date]').click();assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),true);assert.equal(f.$('[data-action="bulk-reopen"]'),null);assert.equal(f.$('[data-bulk-photo="sire"]'),null);assert.equal(f.$('[data-action="pickup"]'),null);assert.equal(f.requests.length,0);
});
test('the parent shortcut opens editable fields without withdrawing and today stays current after broadcast start',async()=>{
 const data=submitted();data.now='2026-10-21T14:00:00Z';assert.equal(Tasks.vendorBroadcasts(data)[0].past,false);
 const f=await fixture(data);f.$('.parent-task').click();assert.equal(f.$('[data-bulk-row="0"] details').open,true);
 assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),false);assert.ok(f.$('[data-bulk-photo="sire"]'));assert.equal(f.requests.length,0);
});
test('the assigned inventory wins over the old partly submitted worksheet',async()=>{
 const data=submitted(),entry=data.reservations[0].entries[0];
 Object.assign(entry,{status:'approved',itemId:'lot-1'});
 data.entryState.auctionItems=[{id:'lot-1',channelId:'national-cre',date:data.reservations[0].date,auctionKind:'regular',displayNumber:'A01',status:'waiting',traits:{weight:'3'},canEdit:true,correction:{entryId:entry.id,version:2,note:'<script>문구</script>'}}];
 const f=await fixture(data);f.$('.vendor-round-card [data-date]').click();await tick();
 assert.ok(f.$('[data-action="correct-assigned"]'));assert.equal(f.$('[data-bulk-row="0"]'),null);
 assert.equal(f.$('.auction-correction script'),null);assert.match(f.$('.auction-correction .lot-name').textContent,/문구/);
 assert.equal(f.document.querySelectorAll('.auction-photo-row').length,1);
 assert.equal(f.$('[data-action="bulk-reopen"]'),null);assert.equal(f.$('#bulk-entry-form'),null);
 assert.equal(f.requests.length,0);assert.equal(data.reservations[0].entries.length,4);
});
test('large assigned inventory sorts codes, searches parents and matches digits only on the code',async()=>{
 const data=submitted(),date=data.reservations[0].date;
 const list=Array.from({length:43},(_,i)=>({id:'lot-'+i,channelId:'national-cre',date,auctionKind:'regular',displayNumber:'A'+String(i+1).padStart(2,'0'),status:'waiting',traits:{weight:'43',morph:i===3?'릴리 화이트':'노멀'},parents:[{role:'sire',name:i===29?'큰 별':'달'}],canEdit:true,correction:{version:1,note:'43'}}));
 data.entryState.auctionItems=[...list.reverse(),{...list[0],id:'panel',auctionKind:'event',displayNumber:'E01'}];
 const f=await fixture(data);f.$('.vendor-round-card [data-date]').click();await tick();
 const search=f.$('[data-lot-query]'),visible=()=>[...f.document.querySelectorAll('.auction-photo-row')].filter(row=>!row.hidden).map(row=>row.getAttribute('aria-label'));
 assert.equal(visible().length,43);assert.deepEqual([visible()[0],visible().at(-1)],['A01','A43']);
 assert.equal(f.document.querySelectorAll('.lot-line').length,43);
 for(const [q,expected] of [['43',['A43']],['a 04',['A04']],['큰별',['A30']],['릴리화이트',['A04']],['A44',[]]]){
  search.value=q;search.dispatchEvent(f.event('input'));assert.deepEqual(visible(),expected);
 }
 assert.match(f.$('.lot-find [role=status]').textContent,/없어요/);
 f.$('[data-reset-search]').click();assert.equal(visible().length,43);assert.equal(search.value,'');assert.equal(f.requests.length,0);
});
test('after new intake closes, a submitted entry is editable until a manual pause',async()=>{
 const data=submitted();data.entryState.events[0]={id:'national-cre',entriesOpen:false,status:'active'};
 const f=await fixture(data);f.$('.vendor-round-card [data-date]').click();f.$('[data-action="bulk-reopen"]').click();await tick();
 assert.equal(f.$('[name="weight-0"]').hasAttribute('readonly'),false);
 data.reservations[0].session.paused=true;
 const paused=await fixture(data);paused.$('.vendor-round-card [data-date]').click();
 assert.equal(paused.$('[data-action="bulk-reopen"]'),null);
});
test('unsaved submitted edits survive closing locally and only the explicit save sends an atomic replacement',async()=>{
 const f=await fixture(submitted());f.$('.vendor-round-card [data-date]').click();f.$('[data-action="bulk-reopen"]').click();await tick();
 const weight=f.$('[name="weight-0"]');weight.value='8';weight.dispatchEvent(f.event('input'));await f.$('#close').onclick();
 assert.equal(f.requests.length,0);assert.equal(f.recovery().nationalDrafts['entry-0'].weight,'8');
 f.$('.vendor-round-card [data-date]').click();assert.equal(f.$('[name="weight-0"]').value,'8');
 for(const input of f.document.querySelectorAll('input,select'))input.checkValidity=()=>true;
 f.$('#bulk-entry-form').dispatchEvent(f.event('submit'));await tick();await tick();
 assert.equal(f.$('#step-error').textContent,'');assert.equal(f.requests.length,1);assert.equal(f.requests[0].type,'save-entries');assert.equal(f.requests[0].submit,true);
 assert.equal(f.requests[0].entries.length,1);assert.equal(f.requests[0].entries[0].replaceSubmitted,true);assert.equal(f.requests[0].entries[0].entry.weight,'8');
});
test('existing later records remain reachable and refreshing a removed month returns to the first cycle',async()=>{
 const f=await fixture(),next=payload();
 next.dates.push({date:'2026-12-07',regionName:'서울·인천',startsAt:'2026-12-07T11:00:00Z',maxQuantityAvailable:0});
 f.set(next);await f.$('#refresh').onclick();
 assert.equal(f.$('[data-month="1"]').disabled,false);f.$('[data-month="1"]').click();
 assert.equal(f.$('.calendar-head h2').textContent,'2026년 12월');assert.ok(f.$('.day[data-date="2026-12-07"]'));
 assert.equal(f.$('[data-month="1"]').disabled,true);assert.equal(f.$('[data-month="-1"]').disabled,false);
 f.$('[data-month="-1"]').click();assert.equal(f.$('.calendar-head h2').textContent,'2026년 10월');
 f.$('[data-month="1"]').click();f.set(payload());await f.$('#refresh').onclick();
 assert.equal(f.$('.calendar-head h2').textContent,'2026년 10월');assert.equal(f.$('[data-month="1"]').disabled,true);
});

test('typing a saved parent replaces both previous slots and retains the broadcast switch for that role',async()=>{
 const data=submitted(),picker=savedParentLibrary(data);
 data.entryState.parents.push({id:'new',vendorId:'vendor-profile',sex:'male',name:'리치',morph:'릴리',version:4,photoId:'c'});
 Object.assign(data.entryState.entries[0],{status:'draft',sireId:'dad',winnerOnlyPhotos:['sire']});
 const bindings=[];
 picker.bindName=o=>bindings.push(o);
 const f=await fixture(data,{},picker);f.$('.vendor-round-card [data-date]').click();await tick();
 const name=bindings.find(b=>b.input.name==='sire-name-0');
 assert.equal(name.isCurrent(),true);assert.equal(name.source().ownerId,'vendor-profile');
 assert.equal(bindings.some(b=>b.role==='hatchling'||b.role==='sibling'),false);
 await name.onPick(name.source().parents.find(p=>p.id==='new'));
 const draft=f.recovery().nationalDrafts['entry-0'];
 assert.equal(draft.parents.sire.photoId2,'');
 assert.equal(draft.parents.sire.selectedParentId,'new');assert.equal(draft.parents.sire.selectedParentVersion,4);
 assert.deepEqual([...draft.winnerOnlyPhotos],['sire']);
 assert.equal(f.$('[name="sire-name-0"]').value,'리치');assert.equal(f.$('.entry-parent-info').textContent,'릴리');
 assert.equal(f.$('.photo-access p'),null);assert.equal(f.requests.length,0);
 assert.ok(!name.isCurrent());
});

test('entry editor keeps transport and separate panel creation on the round list only',async()=>{
 const data=submitted();
 Object.assign(data.dates[2],{panelAssigned:true,panelLimit:1});
 const f=await fixture(data);
 assert.ok(f.$('[data-panel-date]'));
 f.$('.vendor-round-card [data-date]').click();await tick();
 const clean=()=>{
  const sheet=f.$('#sheet-body');
  assert.doesNotMatch(sheet.textContent,/출품 배송|도도시 도착지|수거 상태|수거 완료|수거 전으로|패널 개체 등록/);
  assert.equal(sheet.querySelector('[data-panel-date],[data-action="panel-add"]'),null);
 };
 clean();
 f.$('[data-action="bulk-reopen"]').click();await tick();
 clean();
});
