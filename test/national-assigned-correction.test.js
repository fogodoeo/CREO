'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const fixture=require('./fixtures/grand-panel.cjs');
const path='/api/platform/channels/national-cre/entries';
const ok=r=>{assert.equal(r.status,200,r.body.slice(0,300));return r.json();};
const correction=(lot,changes,extra={})=>({type:'correct-assigned',itemId:lot.id,itemChannelId:lot.channelId,
 entryId:lot.correction.entryId,revisions:lot.correction.revisions,expectedVersion:lot.correction.version,expectedUpdatedAt:lot.updatedAt,requestId:randomUUID(),changes,...extra});

async function regularAccess(fx,phone='01000000002'){
 const {f,root,date}=fx,client=await f.login(phone);
 const {id}=ok(await f.post(client,'register',{name:'가상업체'+phone.slice(-2),region:'서울',phone}));
 const vendor=await f.repository.getRecord(root,'vendor',id);
 await f.repository.upsertRecord(root,'vendor',{...vendor,bankName:'가상은행',bankAccount:'000000',bankHolder:'가상대표'});
 const {token}=ok(await f.post(client,'select',{id}));
 const view=async()=>ok(await f.call(client,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:root})));
 const command=body=>f.call(client,'POST','/api/platform/vendor-bookings',{requestId:randomUUID(),date,...body,token,event:root});
 return {view,command,id,client,token};
}
async function assigned(t,panel=true){
 const fx=await fixture(t);
 const {f,date,op,admin,child}=fx;
 let user;
 const entry={sex:'female',weight:'19',hatchDate:'2026-02-03',note:'첫 비고'};
 if(panel){
  const client=await f.login('01000000001');
  ok(await f.post(client,'claim',{id:fx.id}));ok(await fx.assignment(1));
  user={...await fx.access(client),id:fx.id,client};
  ok(await user.command({type:'save-panels',submit:true,entries:[{entry:{...entry,id:randomUUID()},expectedVersion:0}]}));
 }else{
  user=await regularAccess(fx);
  const r=ok(await user.command({type:'reserve',quantity:1})).reservations[0];
  ok(await user.command({type:'save-entries',id:r.id,submit:true,entries:[{slot:0,expectedVersion:0,entry}]}));
 }
 const submitted=(await user.view()).entryState.entries[0];
 ok(await f.call(op,'POST',path+'/batch',{type:'approve-many',broadcastDate:date,part:'1부',requestId:randomUUID(),
  entries:[{vendorId:user.id,id:submitted.id,expectedVersion:submitted.version}]},admin));
 const current=async()=>(await user.view()).entryState.auctionItems[0],lot=await current();
 assert.ok(lot?.correction,'missing editor for '+JSON.stringify(lot));
 const item=()=>f.repository.getRecord(child,'item',lot.id);
 return {...fx,...user,current,lot,item,submitted};
}
for(const panel of [true,false])test('assigned '+(panel?'panel':'regular')+' can correct before bidding and keep the number across reload',async t=>{
 const {f,lot,command,view,item,current,op,admin,date,id,child}=await assigned(t,panel);
 const file=await item();
 assert.equal(lot.channelId,child);
 assert.equal(lot.correction.note,'첫 비고');
 assert.equal(lot.displayNumber,panel?'E01':'A01');
 const edit=correction(lot,{weight:'16.25',note:'수정 비고',sex:'male',hatchDate:'2026-01-01'});
 ok(await command(edit));f.restart();
 assert.equal(ok(await command(edit)).duplicate,true);
 const updated=await item(),after=await current();
 assert.equal(updated.note,'수정 비고');assert.equal(updated.attributes.entry_traits.sex,'male');
 assert.equal(updated.attributes.entry_traits.weight,'16.25');assert.equal(updated.attributes.entry_traits.hatchDate,'2026-01-01');
 assert.match(updated.attributes.checklist,/gender:M\|weight:16.25/);
 assert.deepEqual(updated.attributes.vendor_entry,file.attributes.vendor_entry);
 assert.equal(after.traits.weight,'16.25');assert.equal(after.correction.version,lot.correction.version+1);
 assert.equal(after.correction.note,'수정 비고');
 for(const k of ['id','name','lotNumber','vendorId','startPrice','status','groupId','teamName'])assert.equal(updated[k],file[k],k);
 assert.equal((await f.repository.listRecords(child,'item')).length,1);
 const saved=(await view()).entryState.entries[0];assert.equal(saved.status,'approved');
 assert.equal(saved.weight,'16.25');assert.equal(saved.approved.note,'수정 비고');assert.equal(saved.submission.note,'수정 비고');
 const queue=ok(await f.call(op,'GET',path+'?broadcastDate='+date,null,admin));
 assert.equal(queue.groups.find(g=>g.vendor.id===id).entries[0].note,'수정 비고');
});
for(const panel of [true,false])test('pre-assignment '+(panel?'panel':'general')+' form follows approval without replaying organizer fields',async t=>{
 const {f,lot,command,view,item,current,child,submitted}=await assigned(t,panel);
 const before=await item(),stamp=new Date(Date.parse(before.updatedAt)+5).toISOString();
 await f.repository.upsertRecord(child,'item',{...before,lotNumber:24,startPrice:800000,note:'운영자 보완',updatedAt:stamp});
 const row={slot:0,replaceSubmitted:true,expectedVersion:submitted.version,
  entry:{id:submitted.id,sex:'female',weight:'18',hatchDate:'2026-02-03',note:'첫 비고',winnerOnlyPhotos:['sire'],photoIds:[]},
  parents:{sire:{name:'부개체',photoId:'',photoId2:''},dam:{name:'',photoId:''},hatchling:{name:'첫 해칭',photoId:''}}};
 const body={type:panel?'save-panels':'save-entries',id:submitted.broadcastReservationId,submit:true,requestId:randomUUID(),entries:[row]};
 const reply=ok(await command(body));assert.equal(reply.duplicate,false);f.restart();assert.equal(ok(await command(body)).duplicate,true);
 const after=await item(),latest=await current();
 assert.equal(after.id,before.id);assert.equal(after.lotNumber,24);assert.equal(after.startPrice,800000);
 assert.equal(after.note,'운영자 보완');assert.equal(after.attributes.entry_traits.weight,'18');
 assert.equal(latest.correction.version,lot.correction.version+1);
 assert.equal(latest.parents.find(p=>p.role==='sire').name,'부개체');
 assert.equal(latest.parents.find(p=>p.role==='hatchling').name,'첫 해칭');
 assert.deepEqual(latest.winnerOnlyPhotos,['sire']);
 assert.equal((await view()).entryState.entries.length,1);
 assert.equal((await f.repository.listRecords(child,'item')).length,1);
 assert.equal((await command({...body,requestId:randomUUID()})).status,409);
});
test('a single save updates lot and family together, preserves privacy and refuses partial or repeated writes',async t=>{
 const {f,command,current,lot,item,child}=await assigned(t,false);
 const old=await item(),body={...correction(lot,{weight:'27.5'}),parentChanges:{
  sire:{name:'달빛',info:'화이트',winnerOnly:true},dam:{name:'새봄'},sibling:{name:'별이'},hatchling:{info:'생후 7일'}
 }};
 const bad=await command({...body,parentChanges:{...body.parentChanges,dam:{photoId:'other-owner'}}});
 assert.ok(bad.status>=400);assert.deepEqual(await item(),old);
 for(const change of [{dam:{photoId2:'x'}},{sibling:{winnerOnly:true}},{sire:{name:'가'.repeat(11)}},{sire:{info:'첫 줄\n둘째 줄'}},{sire:{amount:1}},{unknown:{name:'이름'}}]){
  const rejected=await command({...body,parentChanges:change,requestId:randomUUID()});
  assert.equal(rejected.status,422);assert.deepEqual(await item(),old);
 }
 const [one,two]=await Promise.all([command(body),command(body)]);
 assert.equal([ok(one),ok(two)].filter(x=>x.duplicate).length,1);
 let result=await item();
 assert.equal(result.attributes.entry_traits.weight,'27.5');
 assert.deepEqual(result.attributes.winnerOnlyPhotos,['sire']);
 assert.equal(result.attributes.parents.find(x=>x.role==='sire').morph,'화이트');
 assert.equal((await current()).parents.find(x=>x.role==='dam').name,'새봄');
 assert.equal((await command({...body,parentChanges:{sire:{name:'다른이름'}}})).status,409);
 assert.equal((await command({...body,requestId:randomUUID()})).status,409);
 const renewed=await current();
 ok(await command({...correction(renewed,{}),parentChanges:{sire:{name:'은하'}}}));
 f.restart();result=await item();
 assert.deepEqual(result.attributes.winnerOnlyPhotos,['sire']);
 assert.equal(result.attributes.parents.find(x=>x.role==='sire').name,'은하');
 assert.equal(result.attributes.parents.find(x=>x.role==='sire').morph,'화이트');
 const final=await current();
 await f.repository.upsertRecord(child,'item',{...result,status:'sold'});
 assert.equal((await command({...correction(final,{}),parentChanges:{sire:{name:'덮어쓰기'}}})).status,409);
 assert.equal((await item()).attributes.parents.find(x=>x.role==='sire').name,'은하');
});
test('on-site corrections respect round access, active bids and missing or detached links',async t=>{
 const {f,command,view,child,item}=await assigned(t,false);
 const base=await item(),a={...base.attributes};delete a.vendor_entry;
 const own={...base,id:'on-site-extra',name:'A05',lotNumber:5,attributes:a};
 await f.repository.upsertRecord(child,'item',own);
 const read=async()=>(await view()).entryState.auctionItems.find(x=>x.id===own.id);
 const current=await read();assert.ok(current?.correction);
 const body=correction(current,{note:'추가 정보'});
 for(const patch of [{vendorId:'other'},{status:'sold'},{bidLog:[{amount:100}]},{auctionArchiveId:'past'},{attributes:{...a,broadcastDate:'2026-11-03'}},{attributes:{...a,vendor_entry:base.attributes.vendor_entry}}]){
  await f.repository.upsertRecord(child,'item',{...own,...patch});
  assert.equal((await read())?.correction,undefined);
  assert.ok((await command({...body,requestId:randomUUID()})).status>=400);
 }
 await f.repository.upsertRecord(child,'item',own);
 await f.repository.upsertRecord(child,'broadcast',{id:'state',mode:'live',activeItemId:own.id});
 assert.equal((await read()).correction,undefined);
 assert.equal((await command(body)).status,409);
});
test('concurrent price, order, parents, weight and note changes merge only when disjoint',async t=>{
 const {f,lot,command,item,current,child}=await assigned(t);
 const before=await item();
 const updatedAt=new Date(Date.parse(before.updatedAt)+5).toISOString();
 await f.repository.upsertRecord(child,'item',{...before,startPrice:1500000,lotNumber:17,updatedAt,
  attributes:{...before.attributes,parents:[{role:'sire',name:'수정한 부',media:[]}],parentPhotoOverrides:['sire']}});
 const weight=correction(lot,{weight:'23.8'}),note=correction(lot,{note:'접수 후 수정'});
 const results=await Promise.all([command(weight),command(note),command(weight)]);
 results.forEach(ok);assert.equal(results.filter(r=>r.json().duplicate).length,1);
 const after=await item();assert.equal(after.note,'접수 후 수정');assert.equal(after.attributes.entry_traits.weight,'23.8');
 assert.equal(after.attributes.parents[0].name,'수정한 부');assert.equal(after.startPrice,1500000);assert.equal(after.lotNumber,17);
 assert.equal((await current()).correction.version,lot.correction.version+2);
 const conflict=await command(correction(lot,{sex:'unknown',weight:'17'}));
 assert.equal(conflict.status,409);assert.match(conflict.json().error,/현재 23\.8g.*내 입력 17g/);
 assert.deepEqual(await item(),after);
 assert.equal((await command({...weight,changes:{note:'중복 요청 변경'}})).status,409);
 assert.equal((await command({...correction(lot,{sex:'male'}),revisions:undefined})).status,409);
});
test('vendor edit cannot change auction controls, borrow another shop’s media or use someone else’s allocation',async t=>{
 const fx=await assigned(t),{command,item,lot,child,root}=fx;
 const before=await item();
 for(const changes of [{startPrice:'1'},{name:'A50'},{status:'waiting'},{vendorId:'a'},{lotNumber:'10'},{sex:'x'},{note:'가'.repeat(41)},{weight:'0'},
  {weight:'0.001'},{weight:'1'.repeat(12)},{hatchDate:'2026-02-29'},{hatchDate:'2027-01-01'},{photoId:randomUUID()},{note:[]},{}]){
  const r=await command(correction(lot,changes));assert.ok([400,422].includes(r.status),JSON.stringify(changes)+' '+r.body.slice(0,100));
 }
 const bad=correction(lot,{weight:'80'});
 for(const target of ['some-other-channel',root]){
  const r=await command({...bad,itemChannelId:target});assert.equal(r.status,403);
 }
 const other=await regularAccess(fx,'01000000007');
 assert.equal((await other.command({...bad,itemChannelId:child})).status,403);
 assert.deepEqual(await item(),before);
});
test('do not edit a started, sold, passed, archived, detached or already bid-on lot, even from an open form',async t=>{
 const {f,child,item,command,lot,current}=await assigned(t),base=await item();
 for(const override of [{status:'live'},{status:'sold'},{status:'passed'},{auctionArchiveId:'closed'},{winnerPhone:'01000000000'},{soldPrice:30000},
  {bidLog:[{}]},{bid_log:'[{}]'},{attributes:{...base.attributes,bid_log:'[{"amount":5000}]'}},
  {attributes:{...base.attributes,bid_log:'broken'}},{attributes:{...base.attributes,roundTargetChannelId:'elsewhere'}},
  {attributes:{...base.attributes,vendor_entry:{...base.attributes.vendor_entry,entryId:randomUUID()}}}]){
  await f.repository.upsertRecord(child,'item',{...base,...override});
  assert.equal((await current())?.correction,undefined);
  assert.equal((await command(correction(lot,{weight:'14'}))).status,409);
  assert.equal((await item()).attributes.entry_traits.weight,'19');
 }
 await f.repository.upsertRecord(child,'item',base);
 await f.repository.upsertRecord(child,'broadcast',{id:'state',mode:'live',activeItemId:base.id});
 assert.equal((await current()).correction,undefined);assert.equal((await command(correction(lot,{weight:'14'}))).status,409);
});
test('reference names follow a concurrent price change, but never a conflicting rename',async t=>{
 const {command,item,lot,child,f,current}=await assigned(t);
 const original=await item();
 const change={type:'parent-photos',itemId:lot.id,itemChannelId:child,side:'sire',name:'테스트 부',referenceVersion:lot.correction.references.sire,expectedUpdatedAt:lot.updatedAt};
 await f.repository.upsertRecord(child,'item',{...original,startPrice:270000,updatedAt:new Date(Date.parse(original.updatedAt)+100).toISOString()});
 ok(await command(change));
 assert.equal((await item()).startPrice,270000);assert.equal((await current()).parents[0].name,'테스트 부');
 const conflict=await command({...change,name:'다른 이름'});assert.equal(conflict.status,409);
 assert.match(conflict.json().error,/현재 테스트 부.*내 입력 다른 이름/);
 const lot2=await current();
 assert.equal((await command({...change,side:'dam',name:'모개체',referenceVersion:lot.correction.references.dam})).status,200);
 assert.equal((await current()).parents.find(p=>p.role==='sire').name,'테스트 부');
 assert.ok(lot2.correction);
});
test('a last-instant bid invalidates the entire correction including its receipt',async t=>{
 const {f,child,item,command,lot,view}=await assigned(t),before=await item();
 const swap=f.repository.compareAndSwapRows.bind(f.repository);
 let hit=false;
 f.repository.compareAndSwapRows=async(key,...args)=>{
  if(key.endsWith(before.id)&&!hit){hit=true;await f.repository.upsertRecord(child,'item',{...before,status:'live'});}
  return swap(key,...args);
 };
 const body=correction(lot,{note:'거부해야 함'});
 assert.equal((await command(body)).status,409);assert.ok(hit);
 assert.equal((await item()).status,'live');assert.equal((await item()).note,before.note);
 assert.equal((await view()).entryState.entries[0].version,lot.correction.version);
 f.restart();assert.equal((await command(body)).status,409);
});
async function adminEditor(fx,base){
 const {f,child,date,admin,op}=fx;
 const model=require('../public/workspace-item-draft');
 let failed,request,response;
 const write=async(channel,method,body)=>{
  assert.equal(channel,child);request=body;
  response=await f.call(op,method,'/api/platform/channels/'+channel+'/items/'+base.id,body,admin);
  if(response.status!==200)throw Object.assign(new Error(response.json().error),{status:response.status});
  return response.json();
 };
 const editor=model.create({scope:()=>child,write,onError:e=>{failed=e;}});
 const channel={id:child,nationalRound:{parentId:fx.root,date},vendorSettlement:{enabled:true},features:{vendors:true}};
 const initial=editor.open(base,{channelId:child,channel,round:{date},items:[base]});
 return {save:changes=>editor.save({...initial,...changes}),get failure(){return failed;},get request(){return request;},get response(){return response;}};
}
test('operator can finish pricing and numbering after a vendor saves corrections, without reverting the entry',async t=>{
 const fx=await assigned(t),{command,item,lot,current}=fx;
 const editor=await adminEditor(fx,await item());
 ok(await command(correction(lot,{note:'새 비고',weight:'22'})));
 assert.equal(await editor.save({startPrice:'400000',name:'E15',lotNumber:'3'}),true,editor.failure?.message);
 const result=await item();
 assert.equal(result.note,'새 비고');assert.equal(result.attributes.entry_traits.weight,'22');
 assert.equal(result.name,'E15');assert.equal(result.startPrice,400000);assert.equal(result.lotNumber,3);
 const visible=await current();assert.equal(visible.displayNumber,'E15');
 assert.equal(visible.correction.note,'새 비고');
 ok(await command(correction(lot,{sex:'male'})));
 assert.equal((await item()).startPrice,400000);
});
test('intake deadline stops additions, not a correction of a submitted entry, and a manual pause locks both',async t=>{
 const {f,root,id,assignment,access,adminPost,date}=await fixture(t);
 const client=await f.login('01000000001');
 ok(await f.post(client,'claim',{id}));ok(await assignment(1));
 const {command,view}=await access(client);
 const entry={id:randomUUID(),sex:'female',weight:'19',hatchDate:'2026-02-03'};
 const save=body=>command({type:'save-panels',submit:true,entries:[{entry,expectedVersion:0,...body}]});
 ok(await save({}));
 await f.repository.upsertRecord(root,'setting',{id:'entry-policy',open:false,revision:2});
 const edited={entry:{...entry,weight:'20'},expectedVersion:1,replaceSubmitted:true};
 assert.equal((await save({...edited,replaceSubmitted:false})).status,409);
 ok(await save(edited));assert.equal((await view()).entryState.entries[0].weight,'20');
 ok(await adminPost({type:'session',date,settings:{maxQuantity:null,paused:true,responseHours:24}}));
 assert.equal((await save({...edited,expectedVersion:2})).status,409);
});
test('operator sees overlapping input and cannot replace newer facts, a started auction or the wrong round',async t=>{
 const fx=await assigned(t,false),{command,item,lot,child,f}=fx;
 const before=await item(),editor=await adminEditor(fx,before);
 ok(await command(correction(lot,{weight:'24'})));
 assert.equal(await editor.save({weight:'26',startPrice:'120000'}),false);
 assert.equal(editor.failure.status,409);assert.match(editor.failure.message,/현재 24g.*내 입력 26g/);
 const result=await item();assert.equal(result.startPrice,before.startPrice);
 await f.repository.upsertRecord(child,'item',{...result,status:'live'});
 assert.equal(await editor.save({startPrice:'123000'}),false);
 assert.equal(editor.failure.status,409);
 assert.equal((await item()).status,'live');
});
