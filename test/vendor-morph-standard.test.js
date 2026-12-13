'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const Morph=require('../public/entry-morph-template');
const {createVendorEntries}=require('../vendor-entries');
const {publicItem}=require('../platform-core');
const Contract=require('../public/auction-contract');
const Notes=require('../public/broadcast-item-notes');
function fixture(standard=true){
 const rows=new Map();let failWrite=false;
 const repository={rows,async getRowsByKeys(keys){return keys.map(key=>rows.get(key)).filter(Boolean).map(row=>({...row}));},async upsertRows(values){if(failWrite){failWrite=false;throw Error('write failed');}for(const row of values)rows.set(row.key,{...row});},async getRecord(channel,type,id){const row=rows.get(`creo_v2::${channel}::${type}::${id}`);return row?JSON.parse(row.value):null;},async listRecords(channel,type){return [...rows].filter(([key])=>key.startsWith(`creo_v2::${channel}::${type}::`)).map(([,row])=>JSON.parse(row.value));}};
 const channel={id:'rtb-test',name:'RTB test',status:'active'},vendor={id:'v1',name:'가상 업체',phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'가상 예금주'};
 const context={channel,vendor,profile:{id:randomUUID(),members:[{channelId:channel.id,vendorId:vendor.id}]},catalog:{channels:[channel]}};
 const key=`creo_v2::${channel.id}::setting::entry-policy`;rows.set(key,{key,value:JSON.stringify({open:true,...(standard?{morphStandard:Morph.STANDARD}:{})})});
 return {repository,context,service:createVendorEntries(repository),failNextWrite(){failWrite=true;}};
}
const selection=()=>({version:1,combos:['세이블'],traits:{아잔틱:'het100',초초:'het66'}});
const entry=()=>({id:randomUUID(),morph:'헷100아잔틱',morphSelection:selection(),sex:'female',weight:'028.00',hatchDate:'2026-01-10',note:'먹이 반응 좋음',photoIds:[]});
const command=(type,fields={})=>({type,requestId:randomUUID(),...fields});

test('vendor spelling variants suggest the same locus and state without promoting possible het',()=>{
 for(const raw of ['아잔틱 헷100','100헷 아잔틱','100% 헷 아잔틱','아잔틱 100%헷','아잔틱 het100'])assert.equal(Morph.format(Morph.suggest(raw)),'헷100 아잔틱');
 for(const n of [50,66])for(const raw of [`초초 헷${n}`,`${n}% 헷 초초`,`초초 ${n}% 가능 헷`])assert.equal(Morph.format(Morph.suggest(raw)),`헷${n} 초초`);
 for(const raw of ['100헷','아잔틱 80헷','아잔틱 / 아잔틱 100헷','아잔틱 초초 100헷','아잔틱 100% 가능 헷','슈퍼세이블','아잔틱 100%'])assert.equal(Morph.suggest(raw),null,raw);
});
test('standard catalog rejects unknown states, arbitrary morphs and extra writable fields',()=>{
 for(const patch of [{version:2},{combos:['내 모프']},{combos:['세이블','세이블']},{traits:{아잔틱:'het80',초초:''}},{traits:{아잔틱:'',초초:'',extra:'het100'}},{extra:'100헷'}])assert.equal(Morph.selection({...selection(),...patch}),null);
 assert.equal(Morph.submissionError({morphSelection:{version:1,combos:[],traits:{아잔틱:'',초초:''}}}),'');
});
test('submission canonicalizes strings on the server and reaches real public P2 note data',async()=>{
 const f=fixture(),e=entry();await f.service.command(f.context,command('submit',{entry:e}));
 let saved=(await f.service.read(f.context)).entries[0];
 assert.equal(saved.morph,'헷100 아잔틱 헷66 초초 세이블');assert.equal(saved.weight,'28');assert.deepEqual(saved.morphSelection,selection());assert.equal(saved.submission.morph,saved.morph);
 await f.service.command(f.context,command('approve',{id:e.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
 const item=publicItem((await f.repository.listRecords('rtb-test','item'))[0]),checklist=Contract.parseChecklist(item.attributes.checklist);
 assert.equal(checklist.morph,saved.morph);assert.equal(checklist.birth,'26.01.10');assert.equal(checklist.weight,'28');assert.equal(Notes.itemText(item,checklist),saved.morph+'\n먹이 반응 좋음');
 assert.equal(item.attributes.entry_traits,undefined);assert.doesNotMatch(JSON.stringify(item),/morphSelection/);
 saved=(await createVendorEntries(f.repository).read(f.context)).entries[0];assert.deepEqual(saved.approved.morphSelection,selection());
});
test('legacy structured drafts and submissions show RTB order on read, confirmation and approval without rewriting history',async()=>{
 const f=fixture(),e=entry(),old='릴리 / 카푸치노 / 헷100 아잔틱 / 헷66 초초',current='헷100 아잔틱 헷66 초초 릴리 카푸치노';
 e.morphSelection.combos=['카푸치노','릴리화이트'];
 assert.equal(Morph.broadcastCopy(e).morph,current);
 const draft=await f.service.command(f.context,command('save',{entry:e}));
 assert.equal(draft.state.entries[0].morph,current);
 const key='vendor_entries_v1::'+f.context.profile.id;
 function restoreLegacyText(){
  const state=JSON.parse(f.repository.rows.get(key).value),row=state.entries[0];
  row.morph=old;if(row.submission)row.submission.morph=old;if(row.approved)row.approved.morph=old;
  const value=JSON.stringify(state);f.repository.rows.set(key,{key,value});return value;
 }
 const storedDraft=restoreLegacyText(),restarted=createVendorEntries(f.repository);
 const loaded=(await restarted.read(f.context)).entries[0];assert.equal(loaded.morph,current);assert.equal(f.repository.rows.get(key).value,storedDraft);
 await restarted.command(f.context,command('submit',{entry:loaded,expectedVersion:1}));
 const storedSubmission=restoreLegacyText();
 assert.equal((await restarted.read(f.context)).entries[0].submission.morph,current);assert.equal(f.repository.rows.get(key).value,storedSubmission);
 await restarted.command(f.context,command('approve',{id:e.id,expectedVersion:2,lot:'A01',order:1}),{operator:true});
 const approved=(await f.repository.listRecords('rtb-test','item'))[0];
 assert.equal(approved.category,current);assert.equal(approved.attributes.entry_traits.morph,current);
 assert.equal(Contract.parseChecklist(approved.attributes.checklist).morph,current);
 const storedApproved=restoreLegacyText();
 assert.equal((await restarted.read(f.context)).entries[0].approved.morph,current);assert.equal(f.repository.rows.get(key).value,storedApproved);
});
test('previously approved live P2 text is projected only for tagged RTB items with known labels',()=>{
 const old='릴리 / 카푸치노 / 헷100 아잔틱 / 헷66 초초',current='헷100 아잔틱 헷66 초초 릴리 카푸치노';
 for(const [standard,raw,expected] of [[Morph.STANDARD,old,current],[Morph.STANDARD,'릴리 / 기록 보류','릴리 / 기록 보류'],[Morph.STANDARD,'',''],[undefined,old,old]]){
  const item={status:'live',category:raw,attributes:{morph_standard:standard,checklist:`gender:F|morph:${raw}|weight:28|quiz_answer_b64:private`}};
  const before=structuredClone(item),projected=publicItem(item),fields=Contract.parseChecklist(projected.attributes.checklist);
  assert.deepEqual(item,before);assert.equal(projected.category,expected);assert.equal(fields.morph,expected);
  assert.equal(fields.weight,'28');assert.equal(fields.quiz_answer_b64,undefined);assert.equal(Notes.itemText(projected,fields),expected);
  assert.deepEqual(publicItem(projected),projected);
 }
});
test('RTB rejects bypassed, contradictory or unconfirmed submissions without changing durable data',async()=>{
 const f=fixture();assert.equal((await f.service.read(f.context)).entryRules.morphStandard,Morph.STANDARD);
 for(const patch of [{morphSelection:null},{morphSelection:{...selection(),traits:{아잔틱:'het80',초초:''}}},{note:'100헷 아잔틱'},{note:'초초 50%헷'},{note:'아잔\n틱 100헷'}]){
  const before=JSON.stringify([...f.repository.rows]);await assert.rejects(f.service.command(f.context,command('submit',{entry:{...entry(),...patch}})),e=>e.status===422);assert.equal(JSON.stringify([...f.repository.rows]),before);
 }
});
test('server wraps a thirty-character RTB note into the same three ten-character lines',async()=>{
 const f=fixture(),e={...entry(),note:'가'.repeat(30)};await f.service.command(f.context,command('submit',{entry:e}));const saved=(await f.service.read(f.context)).entries[0];assert.equal(saved.note,Array(3).fill('가'.repeat(10)).join('\n'));assert.equal(saved.submission.note,saved.note);
});
test('legacy drafts remain verbatim until reviewed; unconfigured channels keep their existing contract',async()=>{
 for(const standard of [false,true]){
  const f=fixture(standard),e={...entry(),morphSelection:null,morph:'아잔틱 헷100',weight:'28'};
  await f.service.command(f.context,command('save',{entry:e}));assert.equal((await f.service.read(f.context)).entries[0].morph,e.morph);
  const request=command('submit',{entry:e,expectedVersion:1});
  if(standard)await assert.rejects(f.service.command(f.context,request),e=>e.status===422);else await f.service.command(f.context,request);
 }
});
test('duplicate and concurrent submissions commit once; retries survive a restart',async()=>{
 const f=fixture(),e=entry(),request=command('submit',{entry:e});
 const results=await Promise.all([f.service.command(f.context,request),f.service.command(f.context,request)]);assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
 const restarted=createVendorEntries(f.repository);assert.equal((await restarted.command(f.context,request)).duplicate,true);assert.equal((await restarted.read(f.context)).entries.length,1);
 await assert.rejects(restarted.command(f.context,command('save',{entry:e,expectedVersion:0})),e=>e.status===409);
});
test('failed writes leave no partial selection or snapshot and a retry preserves identities',async()=>{
 const f=fixture(),e=entry(),request=command('submit',{entry:e}),before=JSON.stringify([...f.repository.rows]);f.failNextWrite();
 await assert.rejects(f.service.command(f.context,request),/write failed/);assert.equal(JSON.stringify([...f.repository.rows]),before);
 await f.service.command(f.context,request);const saved=(await f.service.read(f.context)).entries[0];assert.equal(saved.id,e.id);assert.equal(saved.version,1);assert.deepEqual(saved.submission.morphSelection,selection());
});
test('review edits do not change approved broadcast facts before approval and unknown sex stays visible',async()=>{
 const f=fixture(),e={...entry(),sex:'unknown'};await f.service.command(f.context,command('submit',{entry:e}));await f.service.command(f.context,command('approve',{id:e.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
 const before=(await f.repository.listRecords('rtb-test','item'))[0];assert.equal(Contract.parseChecklist(publicItem(before).attributes.checklist).gender,'U');
 const saved=(await f.service.read(f.context)).entries[0];await f.service.command(f.context,command('submit',{entry:{...saved,morphSelection:{...selection(),traits:{아잔틱:'visual',초초:'het50'}}},expectedVersion:2,reviewEdit:true}));
 assert.deepEqual((await f.repository.listRecords('rtb-test','item'))[0],before);
});

test('sibling photos and captions follow the same public projection as parents without leaking private references',()=>{
 const Summary=require('../public/broadcast-summary');
 for(const [url,visible] of [['/api/photo/signed',true],['https://example.com/sibling.webp',true],['/__entry_photo__/private',false],['javascript:alert(1)',false],['',false]]){
  const source={attributes:{parents:[{role:'sibling',name:'동배 예시',morph:'private morph',media:[{url}]}],vendor_entry:{ownerId:'private'}}};
  const item=publicItem(source);assert.equal(item.attributes.photo_sibling,visible?url:'');assert.equal(item.attributes.photo_sibling_name,'동배 예시');assert.doesNotMatch(JSON.stringify(item),/private morph|ownerId|__entry_photo__/);
  assert.equal(Summary.parentPhotos(item).length,visible?1:0);if(visible)assert.equal(Summary.parentPhotos(item)[0].name,'동배 예시');assert.deepEqual(publicItem(item),item);
 }
 assert.equal(publicItem({attributes:{photo_sibling:'/legacy.webp'}}).attributes.photo_sibling,'/legacy.webp');
});

test('RTB can put morph text in the note only, from draft through approval and P2, including reload',async()=>{
 const f=fixture(),morphSelection={version:1,combos:[],traits:{아잔틱:'',초초:''},omitted:true};
 const e={...entry(),morphSelection,morph:'',note:'릴리화이트\n헷100 아잔틱\n첫 산란 전'};
 assert.equal(Morph.broadcastCopy(e).morph,'');
 assert.equal(Morph.selection({...selection(),omitted:true}),null);
 assert.equal(Morph.selection({...morphSelection,omitted:'yes'}),null);
 await f.service.command(f.context,command('save',{entry:e}));
 const restarted=createVendorEntries(f.repository),draft=(await restarted.read(f.context)).entries[0];
 assert.equal(draft.morph,'');assert.deepEqual(draft.morphSelection,morphSelection);
 const req=command('submit',{expectedVersion:draft.version,entry:draft});
 await restarted.command(f.context,req);
 assert.equal((await restarted.command(f.context,req)).duplicate,true);
 await restarted.command(f.context,command('approve',{id:e.id,expectedVersion:2,lot:'A01',order:1}),{operator:true});
 const item=publicItem((await f.repository.listRecords('rtb-test','item'))[0]);
 assert.equal(item.category,'');assert.equal(item.note,e.note);
 assert.equal(Notes.itemText(item,Contract.parseChecklist(item.attributes.checklist)),e.note);
 assert.equal((await createVendorEntries(f.repository).read(f.context)).entries[0].approved.morph,'');
});

test('normal selection and three-line notes survive submit, approval and P2 projection without flattening',async()=>{
 const f=fixture(),e={...entry(),morphSelection:{version:1,combos:[],traits:{아잔틱:'',초초:''}},note:'먹이 반응 좋음\n탈피 직후 촬영\n추가 특징 확인'};
 const before=JSON.stringify([...f.repository.rows]);await assert.rejects(f.service.command(f.context,command('submit',{entry:{...e,note:'가'.repeat(31)}})),error=>error.status===422);assert.equal(JSON.stringify([...f.repository.rows]),before);
 await f.service.command(f.context,command('submit',{entry:e}));await f.service.command(f.context,command('approve',{id:e.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
 const item=publicItem((await f.repository.listRecords('rtb-test','item'))[0]);assert.equal(item.category,'노말');assert.equal(item.note,e.note);assert.equal(Notes.itemText(item,Contract.parseChecklist(item.attributes.checklist)),'노말\n'+e.note);
 assert.equal(publicItem({note:e.note}).note,'먹이 반응 좋음 탈피 직후 촬영 추가 특징 확인','legacy contract remains unchanged');
});

test('hatchling reference follows parents in public P2 data and private references remain hidden',()=>{
 const Summary=require('../public/broadcast-summary');
 const item=publicItem({attributes:{parents:['sire','dam','sibling','hatchling'].map(role=>({role,name:role,media:[{url:'/'+role+'.webp'}]}))}});
 assert.deepEqual(Summary.parentPhotos(item).map(p=>p.label),['부','모','동배','해츨링']);assert.equal(item.attributes.photo_hatchling,'/hatchling.webp');assert.equal(item.attributes.photo_hatchling_name,'hatchling');
 assert.equal(publicItem({attributes:{parents:[{role:'hatchling',media:[{url:'/__entry_photo__/private'}]}]}}).attributes.photo_hatchling,'');
});

test('reference names and morphs save atomically with entry and survive retries and restart',async()=>{
 const f=fixture(),e={...entry(),referenceDetails:{sire:{name:'부 이름',morph:'화이트월 라인'},dam:{name:'',morph:'모프만 있는 모개체'}}};
 const request=command('submit',{entry:e}),before=JSON.stringify([...f.repository.rows]);f.failNextWrite();
 await assert.rejects(f.service.command(f.context,request),/write failed/);assert.equal(JSON.stringify([...f.repository.rows]),before);
 const results=await Promise.all([f.service.command(f.context,request),f.service.command(f.context,request)]);assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
 const restart=createVendorEntries(f.repository);assert.equal((await restart.command(f.context,request)).duplicate,true);
 const state=await restart.read(f.context),saved=state.entries[0];assert.equal(state.parents.length,2);assert.equal(saved.submission.parents[0].name,'부 이름');assert.equal(saved.submission.parents[1].morph,'모프만 있는 모개체');assert.deepEqual(saved.submission.parents[0].media,[]);assert.equal(saved.referenceDetails,undefined);
 await assert.rejects(restart.command(f.context,command('save',{entry:e,expectedVersion:0})),e=>e.status===409);
});

test('editing one reference copies its facts and never changes shared or approved parents',async()=>{
 const f=fixture(),id=randomUUID(),p={id,name:'원래 이름',morph:'원래 모프',code:'PARENT-1',sex:'male',photoId:''};
 await f.service.command(f.context,command('parent',{parent:p,expectedVersion:0}));
 const e={...entry(),sireId:id};await f.service.command(f.context,command('submit',{entry:e}));await f.service.command(f.context,command('approve',{id:e.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
 const second={...entry(),sireId:id};await f.service.command(f.context,command('save',{entry:second}));
 const before=(await f.repository.listRecords('rtb-test','item'))[0],saved=(await f.service.read(f.context)).entries.find(row=>row.id===e.id);
 await f.service.command(f.context,command('submit',{entry:{...saved,referenceDetails:{sire:{name:'수정 이름',morph:'수정 모프'}}},expectedVersion:2,reviewEdit:true}));
 const state=await f.service.read(f.context),changed=state.entries.find(row=>row.id===e.id);
 assert.notEqual(changed.sireId,id);assert.equal(changed.approved.sireId,id);assert.equal(changed.submission.parents[0].morph,'수정 모프');assert.equal(state.parents.find(row=>row.id===id).morph,'원래 모프');assert.equal(state.entries.find(row=>row.id===second.id).sireId,id);assert.deepEqual((await f.repository.listRecords('rtb-test','item'))[0],before);
 await f.service.command(f.context,command('approve',{id:e.id,expectedVersion:changed.version,lot:'A01',order:1}),{operator:true});
 assert.equal(publicItem((await f.repository.listRecords('rtb-test','item'))[0]).attributes.photo_sire_morph,'수정 모프');
});

test('all four caption roles accept ten Korean characters, reject eleven and preserve an existing longer name',async()=>{
 const f=fixture(),name='가나다라마바사아자차',roles=['sire','dam','sibling','hatchling'];
 const e={...entry(),referenceDetails:Object.fromEntries(roles.map(role=>[role,{name,morph:''}]))};
 const invalid=error=>error.status===422 && /10자/.test(error.message);
 for(const role of roles){
  await assert.rejects(f.service.command(f.context,command('save',{entry:{...e,referenceDetails:{...e.referenceDetails,[role]:{name:name+'카',morph:''}}}})),invalid);
 }
 await assert.rejects(f.service.command(f.context,command('parent',{parent:{id:randomUUID(),sex:'male',name:name+'카'}})),invalid);
 assert.equal((await f.service.read(f.context)).parents.length,0);
 await f.service.command(f.context,command('save',{entry:e}));
 const row=[...f.repository.rows.values()].find(r=>r.key.startsWith('vendor_entries_v1::')),state=JSON.parse(row.value);
 assert.deepEqual(state.parents.map(p=>p.name),roles.map(()=>name));
 const old=name+'카타파하';state.parents.find(p=>p.id===state.entries[0].siblingId).name=old;
 row.value=JSON.stringify(state);
 const restarted=createVendorEntries(f.repository),draft=(await restarted.read(f.context)).entries[0];
 const save=n=>restarted.command(f.context,command('save',{entry:{...draft,referenceDetails:{sibling:{name:n,morph:'다른 정보'}}},expectedVersion:draft.version}));
 await assert.rejects(save(old+'추가'),invalid);await save(old);
 const saved=await restarted.read(f.context);
 assert.equal(saved.parents.find(p=>p.id===saved.entries[0].siblingId).name,old);
});

test('reference metadata rejects unknown roles, excess text and foreign parent IDs without partial writes',async()=>{
 const f=fixture();for(const patch of [
  {referenceDetails:{other:{name:'name',morph:''}}},
  {referenceDetails:{sire:{name:'가'.repeat(41),morph:''}}},
  {referenceDetails:{sire:{name:'name',morph:'가'.repeat(61)}}},
  {referenceDetails:{sire:{name:'name',morph:'a\nb'}}},
  {referenceDetails:{sire:{name:'name',morph:'',photoId:'override'}}},
  {sireId:randomUUID(),referenceDetails:{sire:{name:'name',morph:''}}}
 ]){const before=JSON.stringify([...f.repository.rows]);await assert.rejects(f.service.command(f.context,command('save',{entry:{...entry(),...patch}})),error=>error.status===422);assert.equal(JSON.stringify([...f.repository.rows]),before);}
});

test('reference morphs reach public P2 and private checkout without leaking owner records',()=>{
 const Summary=require('../public/broadcast-summary'),{checkoutItem}=require('../checkout-item-data');
 const raw={attributes:{morph_standard:'rtb-v1',parents:[{role:'sire',name:'부 이름',morph:'색감 참고',id:'private-id',media:[{url:'/parent.webp'}]},{role:'dam',morph:'모프만 입력',media:[]}],vendor_entry:{ownerId:'private-owner'}}};
 const projected=publicItem(raw);assert.equal(Summary.parentPhotos(projected)[0].morph,'색감 참고');assert.deepEqual(publicItem(projected),projected);assert.doesNotMatch(JSON.stringify(projected),/private-id|private-owner/);
 const checkout=checkoutItem(raw);assert.equal(checkout.parents[0].morph,'색감 참고');assert.equal(checkout.parents[1].morph,'모프만 입력');
});
