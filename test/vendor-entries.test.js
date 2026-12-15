'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createVendorEntries}=require('../vendor-entries');

function fixture(){
    const rows=new Map();
    const repository={rows,async getRowsByKeys(keys){return keys.map(key=>rows.get(key)).filter(Boolean).map(row=>({...row}))},async upsertRows(values){for(const row of values)rows.set(row.key,{...row})},async getRecord(channel,type,id){const row=rows.get(`creo_v2::${channel}::${type}::${id}`);return row?JSON.parse(row.value):null},async listRecords(channel,type){return [...rows].filter(([key])=>key.startsWith(`creo_v2::${channel}::${type}::`)).map(([,row])=>JSON.parse(row.value))}};
    const channel={id:'alpha',name:'가상 경매',status:'active'},vendor={id:'v1',name:'가상 업체',phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'가상 예금주'};
    const context={channel,vendor,profile:{id:randomUUID(),members:[{channelId:'alpha',vendorId:'v1'},{channelId:'beta',vendorId:'v2'}]},catalog:{channels:[channel,{id:'beta',name:'다음 경매',status:'active'}]}};
    rows.set('creo_v2::alpha::setting::entry-policy',{key:'creo_v2::alpha::setting::entry-policy',value:JSON.stringify({open:true})});
    rows.set('creo_v2::beta::setting::entry-policy',{key:'creo_v2::beta::setting::entry-policy',value:JSON.stringify({open:true})});
    return {repository,context,service:createVendorEntries(repository)};
}
const draft=()=>({id:randomUUID(),morph:'릴리화이트',sex:'female',weight:'28',photoIds:[]});
const command=(type,fields={})=>({type,requestId:randomUUID(),...fields});

test('new note validation returns 400 without durable changes, including imports and Unicode limits',async()=>{
 const {repository,context,service}=fixture();
 for(const type of ['save','submit','import'])for(const note of ['가'.repeat(41),'🦎'.repeat(41),'일\n이\n삼\n사']){
  const before=JSON.stringify([...repository.rows]);
  await assert.rejects(service.command(context,command(type,{entry:{...draft(),sourceId:randomUUID(),note}})),error=>error.status===400&&/40자/.test(error.message));
  assert.equal(JSON.stringify([...repository.rows]),before);
 }
 const entry={...draft(),note:'🦎'.repeat(38)+'\n끝'};
 const saved=await service.command(context,command('submit',{entry}));assert.equal(saved.state.entries[0].note,entry.note);
 await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
 const item=(await repository.listRecords('alpha','item'))[0];assert.equal(item.note,entry.note);assert.doesNotMatch(item.attributes.checklist,/note|memo/);
});
test('legacy long notes survive another-field edit and approval; new note changes must satisfy the limit',async()=>{
 const {repository,context,service}=fixture(),entry=draft();await service.command(context,command('save',{entry}));
 const key='vendor_entries_v1::'+context.profile.id,row=repository.rows.get(key),data=JSON.parse(row.value),old='기존 비고\n'.repeat(120);
 data.entries[0].note=old;row.value=JSON.stringify(data);
 let saved=await service.command(context,command('save',{entry:{...entry,note:old,weight:'29'},expectedVersion:1}));assert.equal(saved.state.entries[0].note,old);
 saved=await service.command(context,command('submit',{entry:{...entry,weight:'30'},expectedVersion:2}));assert.equal(saved.state.entries[0].note,old);assert.equal(saved.state.entries[0].submission.note,old);
 await service.command(context,command('approve',{id:entry.id,expectedVersion:3,lot:'A01',order:1}),{operator:true});assert.equal((await repository.listRecords('alpha','item'))[0].note,old);
 const before=JSON.stringify([...repository.rows]);await assert.rejects(service.command(context,command('submit',{entry:{...entry,note:old+'변경'},expectedVersion:4,reviewEdit:true})),error=>error.status===400);assert.equal(JSON.stringify([...repository.rows]),before);
 saved=await service.command(context,command('submit',{entry:{...entry,note:'수정\n완료'},expectedVersion:4,reviewEdit:true}));assert.equal(saved.state.entries[0].note,'수정\n완료');
});

const creBuildingId='ad351904-606b-4119-985b-6ef1614f20e5';
function rtbFixture(id,ownerId){
 const f=fixture(),{context:c,repository:r}=f;
 Object.assign(c.channel,{id,dataAdapter:'platform'});
 c.profile.id=ownerId;
 c.profile.members[0].channelId=id;
 const key='creo_v2::'+id+'::setting::entry-policy';
 r.rows.set(key,{key,value:JSON.stringify({open:true})});
 return f;
}
const rtbDraft=()=>({...draft(),morphSelection:{version:1,traits:{아잔틱:'het100',초초:''},combos:[]},hatchDate:'2026-01-10'});

test('RTB panel intake uses the shared CreBuilding identity for live, dated and preview programs',async()=>{
 for(const id of ['rtb','rtb-20261215','rtb-preview']){
  const {context,service,repository}=rtbFixture(id,creBuildingId);
  context.vendor.name='기존 상호 변경';
  const [rtb,other]=(await service.read(context)).events;
  assert.equal(rtb.registrationKind,'event');
  assert.equal(Object.hasOwn(other,'registrationKind'),false);
  const entry={...rtbDraft(),auctionKind:'event'},save=command('save',{entry});
  const responses=await Promise.all([service.command(context,save),service.command(context,save)]);
  assert.deepEqual(responses.map(r=>r.duplicate),[false,true]);
  const reopened=createVendorEntries(repository);
  const submit=await reopened.command(context,command('submit',{entry,expectedVersion:1}));
  assert.equal(submit.state.entries.length,1);
  assert.equal(submit.state.entries[0].submission.auctionKind,'event');
  const before=JSON.stringify([...repository.rows]);
  for(const type of ['save','submit','import']){
   for(const kind of [undefined,'regular',...(type==='import'?['event']:[])]){
    const regular={...rtbDraft(),auctionKind:kind,sourceId:randomUUID()};
    await assert.rejects(reopened.command(context,command(type,{entry:regular,registrationKind:'regular'})),
     e=>e.status===403&&/패널개체만/.test(e.message));
   }
  }
  assert.equal(JSON.stringify([...repository.rows]),before);
  const beta={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
  const otherSave=await reopened.command(beta,command('save',{entry:draft()}));
  assert.equal(otherSave.state.entries.find(row=>row.id===otherSave.result).auctionKind,'regular');
 }
});

test('other RTB vendors cannot self-select a panel exemption by name, request fields, save, submit or import',async()=>{
 const {context,service,repository}=rtbFixture('rtb-20261215',randomUUID());
 context.vendor.name='크레빌딩';
 const page=await service.read(context);
 assert.equal(page.events[0].entriesOpen,true);
 assert.equal(page.events[0].registrationKind,'regular');
 const before=JSON.stringify([...repository.rows]);
 for(const type of ['save','submit','import']){
  const entry={...rtbDraft(),sourceId:randomUUID(),auctionKind:'event',vendorId:creBuildingId};
  await assert.rejects(service.command(context,command(type,{entry,registrationKind:'event',ownerId:creBuildingId})),
   e=>e.status===403&&/패널개체/.test(e.message));
 }
 assert.equal(JSON.stringify([...repository.rows]),before);
 for(const type of ['save','submit','import']){
  const saved=await service.command(context,command(type,{entry:{...rtbDraft(),sourceId:randomUUID()}}));
  assert.equal(saved.state.entries.at(-1).auctionKind,'regular');
 }
 const beta={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
 const saved=await service.command(beta,command('save',{entry:{...draft(),auctionKind:'event'}}));
 assert.equal(saved.state.entries.at(-1).auctionKind,'event');
 assert.equal(saved.state.events[0].registrationKind,'regular');
});

test('legacy RTB panels keep their classification and cannot be resubmitted through a recovery draft',async()=>{
 const {context,service,repository}=rtbFixture('rtb',randomUUID()),entry=rtbDraft();
 const saved=await service.command(context,command('save',{entry}));
 const key='vendor_entries_v1::'+context.profile.id,row=repository.rows.get(key),data=JSON.parse(row.value);
 data.entries[0].auctionKind='event';row.value=JSON.stringify(data);
 const before=row.value,restarted=createVendorEntries(repository);
 for(const type of ['save','submit','revise']){
  await assert.rejects(restarted.command(context,command(type,{id:entry.id,entry:{...entry,auctionKind:'regular'},expectedVersion:1})),{status:403});
 }
 assert.equal(repository.rows.get(key).value,before);
 assert.equal((await restarted.read(context)).entries[0].auctionKind,'event');
 const del=await restarted.command(context,command('delete',{id:saved.result,expectedVersion:1}));
 assert.equal(del.state.entries.length,0);
});

test('panel-only RTB vendors cannot repurpose a regular draft or change a previous regular submission',async()=>{
 const {context,service,repository}=rtbFixture('rtb-20261215',creBuildingId);
 const entry={...rtbDraft(),auctionKind:'event'};
 await service.command(context,command('submit',{entry}));
 const key='vendor_entries_v1::'+creBuildingId,row=repository.rows.get(key),data=JSON.parse(row.value);
 // A regular submission from before the change must stay regular, even with a relabelled request.
 delete data.entries[0].auctionKind;
 data.entries[0].submission.auctionKind='regular';
 row.value=JSON.stringify(data);
 const before=row.value,restarted=createVendorEntries(repository);
 for(const type of ['save','submit','revise','withdraw']){
  await assert.rejects(restarted.command(context,command(type,{id:entry.id,entry,expectedVersion:1,reviewEdit:type==='submit'})),
   e=>e.status===403&&/패널개체만/.test(e.message));
 }
 assert.equal(repository.rows.get(key).value,before);
 const page=await restarted.read(context);
 assert.equal(page.entries[0].status,'submitted');
 assert.equal(page.entries[0].submission.auctionKind,'regular');
 const second={...rtbDraft(),auctionKind:'event'};
 const accepted=await restarted.command(context,command('submit',{entry:second}));
 assert.equal(accepted.state.entries.at(-1).submission.auctionKind,'event');
});

test('non-national vendor panel registration preserves exemption through draft, submit, review and restart',async()=>{
 const {repository,context,service}=fixture(),entry={...draft(),auctionKind:'event'};
 await service.command(context,command('save',{entry}));
 await service.command(context,command('submit',{entry:{...entry,auctionKind:'regular'},expectedVersion:1}));
 assert.equal((await service.read(context)).entries[0].submission.auctionKind,'event');
 await service.command(context,command('approve',{id:entry.id,expectedVersion:2,lot:'A01',order:1}),{operator:true});
 const restarted=createVendorEntries(repository),approved=(await restarted.read(context)).entries[0];assert.equal(approved.auctionKind,'event');
 assert.equal((await repository.listRecords('alpha','item'))[0].attributes.auctionKind,'event');
 await restarted.command(context,command('submit',{entry:{...approved,weight:'31',auctionKind:'regular'},expectedVersion:3,reviewEdit:true}));
 await restarted.command(context,command('approve',{id:entry.id,expectedVersion:4,lot:'A01',order:1}),{operator:true});
 assert.equal((await repository.listRecords('alpha','item'))[0].attributes.auctionKind,'event');
 const regular=draft();await restarted.command(context,command('save',{entry:regular}));
 await restarted.command(context,command('submit',{entry:{...regular,auctionKind:'event'},expectedVersion:1}));
 assert.equal((await restarted.read(context)).entries.find(e=>e.id===regular.id).auctionKind,'regular');
});

test('operator renumber keeps entry and auction identity aligned, preserves facts, and replays across restart',async()=>{
    const {repository,context,service}=fixture(),entry=draft();
    await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'1부 A01',order:1,startPrice:10000000}),{operator:true});
    const before=(await service.read(context)).entries[0],old=(await repository.listRecords('alpha','item'))[0];
    const request=command('renumber',{id:entry.id,expectedVersion:2,expectedUpdatedAt:old.updatedAt,lot:'2부 B14',order:29,startPrice:10000000});
    await assert.rejects(service.command(context,request),e=>e.status===403);
    const results=await Promise.all([service.command(context,request,{operator:true}),service.command(context,request,{operator:true})]);
    assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
    const restarted=createVendorEntries(repository);
    assert.equal((await restarted.command(context,request,{operator:true})).duplicate,true);
    const after=(await restarted.read(context)).entries[0],item=(await repository.listRecords('alpha','item'))[0];
    assert.equal(after.lot,'B14');assert.equal(after.version,3);assert.deepEqual(after.approved,before.approved);
    assert.deepEqual(item,{...old,name:'B14',lotNumber:29,attributes:{...old.attributes,displayNumber:'B14'},updatedAt:item.updatedAt});
    assert.ok(item.updatedAt>old.updatedAt);assert.deepEqual(await repository.listRecords('beta','item'),[]);
    await assert.rejects(restarted.command(context,{...request,requestId:randomUUID()},{operator:true}));
});

test('renumber rejects stale, duplicate, foreign and progressed items and fails without partial writes',async()=>{
    const {repository,context,service}=fixture(),entries=[draft(),draft()];
    for(const [i,entry] of entries.entries()){
        await service.command(context,command('submit',{entry}));
        await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'1부 A0'+(i+1),order:i+1}),{operator:true});
    }
    const items=await repository.listRecords('alpha','item'),old=items[0],key='creo_v2::alpha::item::'+old.id;
    const request=()=>command('renumber',{id:entries[0].id,expectedVersion:2,expectedUpdatedAt:old.updatedAt,lot:'2부 B14',order:29,startPrice:10000000});
    for(const patch of [{lot:'1부 A02'},{order:2},{expectedUpdatedAt:'stale'},{startPrice:-1}]){
        const before=[...repository.rows];await assert.rejects(service.command(context,{...request(),...patch},{operator:true}));assert.deepEqual([...repository.rows],before);
    }
    for(const patch of [{status:'live'},{status:'sold',soldPrice:10000},{attributes:{...old.attributes,bid_log:[{amount:10000}]}},{vendorId:'foreign'}]){
        repository.rows.set(key,{key,value:JSON.stringify({...old,...patch})});const before=[...repository.rows];
        await assert.rejects(service.command(context,request(),{operator:true}));assert.deepEqual([...repository.rows],before);
    }
    repository.rows.set(key,{key,value:JSON.stringify(old)});
    await assert.rejects(service.command({...context,channel:{...context.channel,status:'archived'}},request(),{operator:true}));
    const write=repository.upsertRows,before=[...repository.rows];repository.upsertRows=async()=>{throw Error('disk failure')};
    await assert.rejects(service.command(context,request(),{operator:true}),/disk failure/);assert.deepEqual([...repository.rows],before);
    repository.upsertRows=write;await service.command(context,request(),{operator:true});
    assert.equal((await repository.listRecords('alpha','item')).length,2);
});

test('vendor deletion hides unapproved entries, preserves parents/media and reserves their numbers across restart',async()=>{
    const {repository,context,service}=fixture(),parentId=randomUUID(),mediaId=randomUUID();
    await service.addMedia(context,{id:mediaId,url:'/assets/parent.webp',thumbnailUrl:'/assets/parent-small.webp',size:1000,thumbnailSize:100});
    await service.command(context,command('parent',{parent:{id:parentId,name:'공용 부모',sex:'male',photoId:mediaId}}));
    for(const status of ['draft','submitted','changes_requested']){
        const entry={...draft(),sireId:parentId,photoIds:[mediaId]};
        await service.command(context,command(status==='draft'?'save':'submit',{entry}));
        if(status==='changes_requested')await service.command(context,command('request-changes',{id:entry.id,expectedVersion:1,reason:'정보 확인'}),{operator:true});
        const saved=(await service.read(context)).entries.find(e=>e.id===entry.id);
        const request=command('delete',{id:entry.id,expectedVersion:saved.version});
        const results=await Promise.all([service.command(context,request),createVendorEntries(repository).command(context,request)]);
        assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
        assert.equal((await createVendorEntries(repository).command(context,request)).duplicate,true);
        assert.equal((await service.read(context)).entries.length,0);
        assert.equal((await service.summary(context)).entryCount,0);
        const raw=JSON.parse(repository.rows.get('vendor_entries_v1::'+context.profile.id).value);
        const deleted=raw.entries.find(e=>e.id===entry.id);
        assert.equal(deleted.status,'deleted');assert.ok(deleted.deletedAt);assert.equal(deleted.version,saved.version+1);
        assert.equal(raw.parents.length,1);assert.equal(raw.media.length,1);
        await assert.rejects(service.command(context,command('save',{entry,expectedVersion:deleted.version})),/변경/);
    }
    const next=await service.command(context,command('save',{entry:draft()}));
    assert.equal(next.state.entries[0].code,'출품 04');assert.deepEqual(await repository.listRecords('alpha','item'),[]);
});

test('deletion protects approved entries including pending revisions and orphaned auction links',async()=>{
    const {repository,context,service}=fixture(),entry=draft();
    await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    const itemKey='creo_v2::alpha::item::entry-'+entry.id,item=JSON.parse(repository.rows.get(itemKey).value);
    for(const status of ['waiting','live','sold']){
        repository.rows.set(itemKey,{key:itemKey,value:JSON.stringify({...item,status})});
        const before=JSON.stringify([...repository.rows]);
        await assert.rejects(service.command(context,command('delete',{id:entry.id,expectedVersion:2})),/편성/);
        assert.equal(JSON.stringify([...repository.rows]),before);
    }
    await service.command(context,command('revise',{id:entry.id,expectedVersion:2}));
    await assert.rejects(service.command(context,command('delete',{id:entry.id,expectedVersion:3})),/편성/);
    const rawKey='vendor_entries_v1::'+context.profile.id,raw=JSON.parse(repository.rows.get(rawKey).value);
    delete raw.entries[0].itemId;delete raw.entries[0].approved;
    repository.rows.set(rawKey,{key:rawKey,value:JSON.stringify(raw)});
    await assert.rejects(service.command(context,command('delete',{id:entry.id,expectedVersion:3})),/경매에 반영/);
});

test('delete ownership, stale versions and lifecycle checks fail without writes; closed intake still permits withdrawal',async()=>{
    const {repository,context,service}=fixture(),entry=draft();await service.command(context,command('save',{entry}));
    const before=JSON.stringify([...repository.rows]),request=command('delete',{id:entry.id,expectedVersion:1});
    const otherAuction={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
    const foreignOwner={...context,profile:{id:randomUUID(),members:context.profile.members}};
    for(const other of [otherAuction,foreignOwner])await assert.rejects(service.command(other,request),e=>e.status===404);
    await assert.rejects(service.command(context,{...request,expectedVersion:0}),/변경/);
    await assert.rejects(service.command(context,request,{operator:true}),e=>e.status===403);
    for(const status of ['paused','archived'])await assert.rejects(service.command({...context,channel:{...context.channel,status}},request),/마감/);
    assert.equal(JSON.stringify([...repository.rows]),before);
    repository.rows.set('creo_v2::alpha::setting::entry-policy',{key:'creo_v2::alpha::setting::entry-policy',value:JSON.stringify({open:false})});
    await service.command(context,request);assert.equal((await service.read(context)).entries.length,0);
});

test('delete write failure preserves entry and can retry once after service restart',async()=>{
    const {repository,context,service}=fixture(),entry=draft();await service.command(context,command('submit',{entry}));
    const before=JSON.stringify([...repository.rows]),write=repository.upsertRows,request=command('delete',{id:entry.id,expectedVersion:1});
    repository.upsertRows=async()=>{throw Error('delete storage failed')};
    await assert.rejects(service.command(context,request),/storage failed/);assert.equal(JSON.stringify([...repository.rows]),before);
    repository.upsertRows=write;
    await createVendorEntries(repository).command(context,request);
    assert.equal((await createVendorEntries(repository).command(context,request)).duplicate,true);
    await assert.rejects(service.command(context,{...request,id:randomUUID()}),/같은 요청/);
});

test('deleted Feedle source can be reimported with a new identity but an old save cannot resurrect it',async()=>{
    const {context,service}=fixture(),entry={...draft(),sourceId:randomUUID()};
    await service.command(context,command('import',{entry}));
    await service.command(context,command('delete',{id:entry.id,expectedVersion:1}));
    await assert.rejects(service.command(context,command('import',{entry})),/사용한 출품/);
    const next={...entry,id:randomUUID()},result=await service.command(context,command('import',{entry:next}));
    assert.equal(result.result,next.id);assert.equal(result.state.entries.length,1);assert.equal(result.state.entries[0].entryNumber,2);
    await assert.rejects(service.command(context,command('submit',{entry,expectedVersion:2})),/변경/);
});

test('registration summary counts saved entries only in the selected vendor and auction, including after restart',async()=>{
    const {repository,context,service}=fixture();
    const before=JSON.stringify([...repository.rows]);
    assert.deepEqual(await service.summary({...context,profile:null}),{entriesOpen:true,entryCount:0});
    assert.equal(JSON.stringify([...repository.rows]),before,'summary must not enroll or write');
    assert.deepEqual(await service.summary(context),{entriesOpen:true,entryCount:0});
    const saved=command('save',{entry:draft()});
    await service.command(context,saved);await service.command(context,saved);
    assert.deepEqual(await createVendorEntries(repository).summary(context),{entriesOpen:true,entryCount:1});
    const other={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
    assert.deepEqual(await service.summary(other),{entriesOpen:true,entryCount:0});
    await assert.rejects(service.summary({...context,vendor:{id:'unauthorized'}}),error=>error.status===403);
    assert.deepEqual(await service.summary({...context,channel:{...context.channel,status:'archived'}}),{entriesOpen:false,entryCount:1});
    repository.rows.set('creo_v2::alpha::setting::entry-policy',{key:'creo_v2::alpha::setting::entry-policy',value:JSON.stringify({open:false})});
    assert.deepEqual(await service.summary(context),{entriesOpen:false,entryCount:1});
});

test('registration summary fails on unreadable records rather than reporting a false zero',async()=>{
    const {repository,context,service}=fixture();
    const key='vendor_entries_v1::'+context.profile.id;
    repository.rows.set(key,{key,value:'{broken'});
    await assert.rejects(service.summary(context),error=>error.status===503);
});

test('minimal entry submits without a morph and approval preserves notes and hatch date',async()=>{
    const {repository,context,service}=fixture();
    const entry={id:randomUUID(),sex:'female',weight:'23.5',hatchDate:'2026-03-01',note:'꼬리 재생 흔적 확인',photoIds:[]};
    const submitted=await service.command(context,command('submit',{entry}));
    assert.equal(submitted.state.entries[0].submission.note,entry.note);
    const approve=command('approve',{id:entry.id,expectedVersion:1,lot:'C01',order:1,startPrice:10000});
    await service.command(context,approve,{operator:true});
    await createVendorEntries(repository).command(context,approve,{operator:true});
    const items=await repository.listRecords(context.channel.id,'item');
    assert.equal(items.length,1);assert.equal(items[0].note,entry.note);
    assert.equal(items[0].attributes.entry_traits.hatchDate,entry.hatchDate);
    assert.equal(items[0].name,'C01');assert.equal(items[0].status,'waiting');
});

test('Feedle morph stays separate from editable notes and retry keeps the original draft',async()=>{
    const {repository,context,service}=fixture();
    const entry={...draft(),sourceId:randomUUID(),note:'건강하게 자라는 개체'};
    const request=command('import',{entry});
    const result=await service.command(context,request);
    assert.equal(result.state.entries[0].note,'건강하게 자라는 개체');
    assert.equal(result.state.entries[0].morph,'릴리화이트');
    const again=await createVendorEntries(repository).command(context,request);
    assert.equal(again.state.entries.length,1);assert.equal(again.state.entries[0].note,result.state.entries[0].note);
    const edit={...again.state.entries[0],note:'업체가 확인 후 수정한 비고'};
    const saved=await service.command(context,command('save',{entry:edit,expectedVersion:1}));
    assert.equal(saved.state.entries[0].note,edit.note);
    assert.equal(saved.state.entries[0].morph,'릴리화이트');
});

test('Feedle import atomically creates a draft, reuses corrected parents and deduplicates simultaneous imports',async()=>{
    const {repository,context,service}=fixture(),sourceId=randomUUID(),parentSource=randomUUID();
    const make=()=>command('import',{entry:{...draft(),sourceId},parents:{sire:{id:randomUUID(),sourceId:parentSource,name:'공개 부',sex:'male'}}});
    const results=await Promise.all([service.command(context,make()),service.command(context,make())]);
    assert.equal(results[0].result,results[1].result);assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
    let state=await service.read(context);assert.equal(state.entries.length,1);assert.equal(state.entries[0].status,'draft');assert.equal(state.parents.length,1);
    assert.deepEqual(await repository.listRecords('alpha','item'),[]);
    const parent=state.parents[0];await service.command(context,command('parent',{parent:{...parent,name:'업체가 수정한 부'},expectedVersion:parent.version}));
    const other={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
    await service.command(other,command('import',{entry:{...draft(),sourceId},parents:{sire:{id:randomUUID(),sourceId:parentSource.toUpperCase(),name:'오래된 공개 부',sex:'male'}}}));
    state=await service.read(other);assert.equal(state.parents.length,1);assert.equal(state.parents[0].name,'업체가 수정한 부');
    assert.equal(state.entries.find(e=>e.channelId==='beta').sireId,parent.id);
    assert.equal(state.entries.find(e=>e.channelId==='beta').entryNumber,1);
});

test('invalid or failed Feedle imports never leave half a parent or draft behind',async()=>{
    const {repository,context,service}=fixture();
    const body=command('import',{entry:{...draft(),sourceId:randomUUID()},parents:{sire:{id:randomUUID(),sourceId:randomUUID(),name:'부'},dam:{id:'wrong',sourceId:randomUUID(),name:'모'}}});
    const before=JSON.stringify([...repository.rows]);await assert.rejects(service.command(context,body),error=>error.status===422);assert.equal(JSON.stringify([...repository.rows]),before);
    body.parents.dam.id=randomUUID();body.parents.dam.photoId=randomUUID();
    await assert.rejects(service.command(context,body),/사진/);assert.equal(JSON.stringify([...repository.rows]),before);
    body.parents.dam.photoId='';
    const write=repository.upsertRows;repository.upsertRows=async()=>{throw Error('failed import write')};
    await assert.rejects(service.command(context,body),/failed import/);repository.upsertRows=write;
    assert.equal(JSON.stringify([...repository.rows]),before);
    const saved=await createVendorEntries(repository).command(context,body);assert.equal(saved.state.parents.length,2);assert.equal(saved.state.entries.length,1);
});

test('entry saves and submissions remain separate from auction items until one atomic operator approval',async()=>{
    const {repository,context,service}=fixture(),entry=draft();
    const save=command('save',{entry,expectedVersion:0});
    const saved=await Promise.all([service.command(context,save),service.command(context,save)]);
    assert.deepEqual(saved.map(row=>row.duplicate).sort(),[false,true]);
    assert.equal(saved[0].state.entries[0].code,'출품 01');assert.deepEqual(await repository.listRecords('alpha','item'),[]);
    const submitted=await service.command(context,command('submit',{entry,expectedVersion:1}));
    assert.equal(submitted.state.entries[0].status,'submitted');assert.deepEqual(await repository.listRecords('alpha','item'),[]);
    const approval=command('approve',{id:entry.id,expectedVersion:2,lot:'A01',order:3,startPrice:30000});
    await assert.rejects(service.command(context,approval),error=>error.status===403);
    const results=await Promise.all([service.command(context,approval,{operator:true}),service.command(context,approval,{operator:true})]);
    assert.deepEqual(results.map(row=>row.duplicate).sort(),[false,true]);
    const items=await repository.listRecords('alpha','item');assert.equal(items.length,1);assert.equal(items[0].name,'A01');assert.equal(items[0].lotNumber,3);assert.equal(items[0].status,'waiting');
    assert.equal(results[0].state.entries[0].itemId,items[0].id);
});

test('parent profiles are reused across member auctions, update checkout images, and preserve prior versions',async()=>{
    const {repository,context,service}=fixture(),parentId=randomUUID(),mediaId=randomUUID();
    await service.addMedia(context,{id:mediaId,url:'/assets/sire.webp',thumbnailUrl:'/assets/sire-small.webp',size:2000,thumbnailSize:100});
    const parent={id:parentId,name:'부 이름',code:'M01',morph:'화이트월',sex:'male',photoId:mediaId};
    await service.command(context,command('parent',{parent}));
    const entry={...draft(),sireId:parentId};await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    const items=await repository.listRecords('alpha','item'),before=JSON.stringify(items);
    const other={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
    const nextMedia=randomUUID();await service.addMedia(other,{id:nextMedia,url:'/assets/new.webp',thumbnailUrl:'/assets/new-small.webp',size:2000,thumbnailSize:100});
    await service.command(other,command('parent',{parent:{...parent,name:'바뀐 부모 이름',photoId:nextMedia},expectedVersion:1}));
    const restarted=createVendorEntries(repository),hydrated=await restarted.hydrateItems('alpha',items);
    assert.equal(hydrated[0].attributes.parents[0].name,'바뀐 부모 이름');assert.equal(hydrated[0].attributes.parents[0].media[0].url,'/assets/new.webp');
    assert.equal(JSON.stringify(await repository.listRecords('alpha','item')),before,'parent correction never rewrites a sale');
    const state=JSON.parse(repository.rows.get('vendor_entries_v1::'+context.profile.id).value);assert.equal(state.parentHistory.length,1);assert.equal(state.parentHistory[0].name,'부 이름');
    assert.equal((await restarted.read(other)).parents.length,1);
});

test('ownership, stale versions, duplicate requests with changed bodies, and closed intake fail without writes',async()=>{
    const {repository,context,service}=fixture(),entry=draft(),save=command('save',{entry});await service.command(context,save);
    const before=JSON.stringify([...repository.rows]);
    await assert.rejects(service.command(context,{...save,entry:{...entry,morph:'Changed'}}),/같은 요청/);
    await assert.rejects(service.command(context,command('save',{entry,expectedVersion:0})),/변경/);
    const wrong={...context,vendor:{...context.vendor,id:'other'}};
    await assert.rejects(service.read(wrong),error=>error.status===403);
    const otherAuction={...context,channel:context.catalog.channels[1],vendor:{...context.vendor,id:'v2'}};
    await assert.rejects(service.command(otherAuction,command('save',{entry,expectedVersion:1})),error=>error.status===403);
    assert.equal(JSON.stringify([...repository.rows]),before);
    context.channel.status='archived';await assert.rejects(service.command(context,command('submit',{entry,expectedVersion:1})),/마감/);
    assert.equal(JSON.stringify([...repository.rows]),before);
});

test('approval rejects duplicate order and live or sold items, while retaining an approved snapshot for revisions',async()=>{
    const {repository,context,service}=fixture(),entry=draft();await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    await service.command(context,command('revise',{id:entry.id,expectedVersion:2}));
    const submitted=await service.command(context,command('submit',{entry:{...entry,morph:'변경안'},expectedVersion:3}));
    assert.equal(submitted.state.entries[0].approved.morph,'릴리화이트');
    const item=(await repository.listRecords('alpha','item'))[0],key=`creo_v2::alpha::item::${item.id}`;
    for(const status of ['live','sold']){
        repository.rows.set(key,{key,value:JSON.stringify({...item,status})});
        const before=JSON.stringify([...repository.rows]);
        await assert.rejects(service.command(context,command('approve',{id:entry.id,expectedVersion:4,lot:'A01',order:1}),{operator:true}),/입찰/);
        assert.equal(JSON.stringify([...repository.rows]),before);
    }
    repository.rows.set(key,{key,value:JSON.stringify({...item,vendorId:'different-vendor'})});
    await assert.rejects(service.command(context,command('approve',{id:entry.id,expectedVersion:4,lot:'A01',order:1}),{operator:true}),/업체 또는 연결 정보/);
    repository.rows.set(key,{key,value:JSON.stringify(item)});
    const other=draft();await service.command(context,command('submit',{entry:other}));
    await assert.rejects(service.command(context,command('approve',{id:other.id,expectedVersion:1,lot:'B01',order:1}),{operator:true}),/사용 중/);
});

test('failed atomic approval can retry after restart without a ghost item or duplicate approval',async()=>{
    const {repository,context,service}=fixture(),entry=draft();await service.command(context,command('submit',{entry}));
    const approval=command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),write=repository.upsertRows;
    const before=JSON.stringify([...repository.rows]);repository.upsertRows=async()=>{throw Error('storage failed')};
    await assert.rejects(service.command(context,approval,{operator:true}),/storage failed/);assert.equal(JSON.stringify([...repository.rows]),before);
    repository.upsertRows=write;await createVendorEntries(repository).command(context,approval,{operator:true});
    assert.equal((await repository.listRecords('alpha','item')).length,1);assert.equal((await service.read(context)).entries[0].status,'approved');
});

test('missing profile details allow drafts but block submit, and corrupt storage fails closed',async()=>{
    const {repository,context,service}=fixture(),entry=draft();context.vendor.bankAccount='';
    await service.command(context,command('save',{entry}));
    await assert.rejects(service.command(context,command('submit',{entry,expectedVersion:1})),error=>error.status===422);
    const key='vendor_entries_v1::'+context.profile.id;repository.rows.set(key,{key,value:'{broken'});
    await assert.rejects(service.read(context),error=>error.status===503);
    await assert.rejects(service.command(context,command('save',{entry,expectedVersion:1})),error=>error.status===503);
});

test('parent-library read failures keep the approved snapshot available without blocking checkout',async()=>{
    const {repository,context,service}=fixture(),parentId=randomUUID(),entry={...draft(),sireId:parentId};
    await service.command(context,command('parent',{parent:{id:parentId,name:'승인 당시 부모',sex:'male'}}));
    await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    const items=await repository.listRecords('alpha','item');
    const key='vendor_entries_v1::'+context.profile.id,stored=JSON.parse(repository.rows.get(key).value);stored.parents=[];
    repository.rows.set(key,{key,value:JSON.stringify(stored)});
    assert.equal((await service.hydrateItems('alpha',items))[0].parentInfoState,'snapshot','a broken parent reference must not block checkout');
    repository.getRowsByKeys=async()=>{throw Error('temporarily unavailable')};
    const result=await service.hydrateItems('alpha',items);
    assert.equal(result[0].parentInfoState,'snapshot');assert.equal(result[0].attributes.parents[0].name,'승인 당시 부모');
});

test('approval inherits the vendor team and keeps an explicit team selection across a revised entry',async()=>{
    const {repository,context,service}=fixture(),entry=draft();
    context.channel.groups=[{id:'a',name:'비송팀'},{id:'b',name:'디어렙팀'}];context.vendor.groupId='a';
    await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    let item=(await repository.listRecords('alpha','item'))[0];assert.equal(item.groupId,'a');assert.equal(item.teamName,'비송팀');
    await service.command(context,command('revise',{id:entry.id,expectedVersion:2}));
    await service.command(context,command('submit',{entry,expectedVersion:3}));
    const approval=command('approve',{id:entry.id,expectedVersion:4,lot:'B01',order:1,groupId:'b'});
    await assert.rejects(service.command(context,{...approval,groupId:'foreign-team'},{operator:true}),/등록된 팀/);
    const saved=JSON.stringify(await repository.listRecords('alpha','item'));
    assert.equal((await service.read(context)).entries[0].status,'submitted');assert.equal(saved,JSON.stringify([item]));
    await service.command(context,approval,{operator:true});item=(await repository.listRecords('alpha','item'))[0];assert.equal(item.groupId,'b');assert.equal(item.teamName,'디어렙팀');
    await assert.rejects(service.command(context,{...approval,groupId:'a'},{operator:true}),/같은 요청/);
});


test('optional sibling and hatchling lineage slots support unknown sex and hydrate alongside sire and dam',async()=>{
    const {repository,context,service}=fixture();
    const sireId=randomUUID(),damId=randomUUID(),siblingId=randomUUID(),hatchlingId=randomUUID();
    await service.command(context,command('parent',{parent:{id:sireId,name:'부 개체',morph:'화이트월',sex:'male'}}));
    await service.command(context,command('parent',{parent:{id:damId,name:'모 개체',morph:'릴리화이트',sex:'female'}}));
    await service.command(context,command('parent',{parent:{id:siblingId,name:'동배 개체',morph:'트라이컬러',sex:'unknown'}}));
    await service.command(context,command('parent',{parent:{id:hatchlingId,name:'해츨링 개체',morph:'세이블',sex:'unknown'}}));
    await assert.rejects(service.command(context,command('submit',{entry:{...draft(),sireId:damId}})),/부·모 정보를 다시 선택해 주세요/);
    await assert.rejects(service.command(context,command('submit',{entry:{...draft(),damId:sireId}})),/부·모 정보를 다시 선택해 주세요/);
    const entry={...draft(),sireId,damId,siblingId,hatchlingId};
    await service.command(context,command('submit',{entry}));
    await service.command(context,command('approve',{id:entry.id,expectedVersion:1,lot:'A01',order:1}),{operator:true});
    const hydrated=(await service.hydrateItems('alpha',await repository.listRecords('alpha','item')))[0];
    assert.deepEqual(hydrated.attributes.parents.map(p=>[p.role,p.name]),[['sire','부 개체'],['dam','모 개체'],['sibling','동배 개체'],['hatchling','해츨링 개체']]);
});
