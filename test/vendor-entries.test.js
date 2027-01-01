'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createVendorEntries}=require('../vendor-entries');

function fixture(panel=false){
    const rows=new Map();
    const repository={rows,async getRowsByKeys(keys){return keys.map(key=>rows.get(key)).filter(Boolean).map(row=>({...row}))},async upsertRows(values){for(const row of values)rows.set(row.key,{...row})},async getRecord(channel,type,id){const row=rows.get(`creo_v2::${channel}::${type}::${id}`);return row?JSON.parse(row.value):null},async listRecords(channel,type){return [...rows].filter(([key])=>key.startsWith(`creo_v2::${channel}::${type}::`)).map(([,row])=>JSON.parse(row.value))}};
    const channel={id:'alpha',name:'가상 경매',status:'active'},vendor={id:'v1',name:'가상 업체',phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'가상 예금주'};
    const context={channel,vendor,profile:{id:randomUUID(),members:[{channelId:'alpha',vendorId:'v1'},{channelId:'beta',vendorId:'v2'}]},catalog:{channels:[channel,{id:'beta',name:'다음 경매',status:'active'}]}};
    rows.set('creo_v2::alpha::setting::entry-policy',{key:'creo_v2::alpha::setting::entry-policy',value:JSON.stringify({open:true,...(panel?{panelVendorIds:[vendor.id]}:{})})});
    rows.set('creo_v2::beta::setting::entry-policy',{key:'creo_v2::beta::setting::entry-policy',value:JSON.stringify({open:true})});
    return {repository,context,service:createVendorEntries(repository)};
}
const draft=()=>({id:randomUUID(),morph:'릴리화이트',sex:'female',weight:'28',photoIds:[]});
const command=(type,fields={})=>({type,requestId:randomUUID(),...fields});
async function upload(f,label){
 const id=randomUUID();
 await f.service.addMedia(f.context,{id,url:'/assets/'+label+'.webp',thumbnailUrl:'/assets/'+label+'-thumb.webp',size:100,thumbnailSize:20});
 return id;
}

test('a rescheduled event rejects stale drafts but still replays a committed request',async()=>{
 const {repository,context}=fixture(),date='2027-01-05';
 const service=createVendorEntries(repository,{now:()=>Date.parse('2027-01-02T10:00:00+09:00')});
 Object.assign(context.channel,{dataAdapter:'platform',shippingDefaults:{deliverySchedule:{auctionDate:date}}});
 const input=command('save',{entry:draft(),expectedAuctionDate:date});
 await service.command(context,input);
 const snapshot=JSON.stringify([...repository.rows]);
 context.channel.shippingDefaults.deliverySchedule.auctionDate='2027-01-06';
 assert.equal((await service.command(context,input)).duplicate,true);
 await assert.rejects(service.command(context,{...input,requestId:randomUUID()}),e=>e.status===409&&/방송 일정/.test(e.message));
 await assert.rejects(service.command(context,{...input,expectedAuctionDate:'2027-01-06'}),/같은 요청/);
 assert.equal(JSON.stringify([...repository.rows]),snapshot);
});
test('only one new entry photo is allowed while legacy sets survive resubmission and can shrink',async()=>{
 const f=fixture(),{repository,context,service}=f;
 const one=await upload(f,'one'),two=await upload(f,'two'),three=await upload(f,'three'),four=await upload(f,'four');
 const entry={...draft(),photoIds:[one,two],sourceId:randomUUID()};
 const row=()=>repository.rows.get('vendor_entries_v1::'+context.profile.id),before=row().value;
 for(const type of ['save','submit','import']){
  await assert.rejects(service.command(context,command(type,{entry})),e=>e.status===422&&/1장/.test(e.message));
  assert.equal(row().value,before);
 }
 await service.command(context,command('save',{entry:{...entry,photoIds:[one]}}));
 const legacy=JSON.parse(row().value);
 legacy.entries[0].photoIds=[one,two,three];
 row().value=JSON.stringify(legacy);
 const restarted=createVendorEntries(repository);
 const omitted={...entry,note:'과거 출품'};delete omitted.photoIds;
 const saved=await restarted.command(context,command('save',{entry:omitted,expectedVersion:1}));
 assert.deepEqual(saved.state.entries[0].photoIds,[one,two,three]);
 await assert.rejects(restarted.command(context,command('save',{entry:{...entry,photoIds:[one,four]},expectedVersion:2})),e=>e.status===422);
 const submitted=await restarted.command(context,command('submit',{entry,expectedVersion:2}));
 assert.deepEqual(submitted.state.entries[0].submission.photoIds,[one,two]);
 const replaced=await restarted.command(context,command('submit',{entry:{...entry,photoIds:[four]},expectedVersion:3,reviewEdit:true}));
 assert.deepEqual(replaced.state.entries[0].submission.photoIds,[four]);
});

test('two sire photos stay together across review, approval, private broadcasts, restarts and buyer hydration',async()=>{
 const f=fixture(),{repository,context,service}=f;
 const one=await upload(f,'one'),two=await upload(f,'two'),child=await upload(f,'child');
 const sire={name:'부',morph:'',photoId:one,photoId2:two};
 const entry={...draft(),photoIds:[child],referenceDetails:{sire},winnerOnlyPhotos:['sire']};
 const row=()=>repository.rows.get('vendor_entries_v1::'+context.profile.id),before=row().value;
 for(const patch of [
  ...['dam','sibling','hatchling'].map(role=>({referenceDetails:{[role]:sire}})),
  {referenceDetails:{sire:{...sire,photoId3:child}}},{referenceDetails:{sire:{...sire,photoId2:randomUUID()}}},
  {referenceDetails:{sire:{...sire,photoId2:one}}},{photoIds:[two]}
 ]){
  await assert.rejects(service.command(context,command('submit',{entry:{...entry,...patch}})),e=>e.status===422);
  assert.equal(row().value,before);
 }
 const send=command('submit',{entry});
 const first=(await service.command(context,send)).state.entries[0];
 assert.equal((await service.command(context,send)).duplicate,true);
 const expected=['/assets/one.webp','/assets/two.webp'];
 const urls=facts=>facts.parents.find(p=>p.role==='sire').media.map(m=>m.url);
 assert.deepEqual(urls(first.submission),expected);
 await service.command(context,command('approve',{id:entry.id,lot:'A01',order:1,expectedVersion:1}),{operator:true});
 const [item]=await repository.listRecords('alpha','item');
 assert.deepEqual(urls(item.attributes),expected);
 for(let n=0;n<13;n++)await upload(f,'extra-'+n);
 const restarted=createVendorEntries(repository);
 assert.ok((await restarted.read(context)).media.some(m=>m.id===two));
 const [onAir]=await restarted.hydrateItems('alpha',[item],{broadcast:true});
 assert.deepEqual(urls(onAir.attributes),[]);
 const [buyer]=await restarted.hydrateItems('alpha',[item]);
 assert.deepEqual(urls(buyer.attributes),expected);
 const [record]=await restarted.hydrateCollectionRecords([{item:{parents:[{role:'sire'}]},parentSource:{ownerId:context.profile.id,refs:[{role:'sire',id:first.sireId}]}}]);
 assert.deepEqual(urls(record),expected);
 const changed={...first,referenceDetails:{sire:{name:'새 이름',morph:'',photoId:''}}};
 const edited=await restarted.command(context,command('submit',{entry:changed,expectedVersion:2,reviewEdit:true}));
 assert.deepEqual(urls(edited.state.entries[0].submission),[expected[1]]);
 assert.deepEqual(urls(edited.state.entries[0].approved),expected);
});

test('parent library preserves the second sire photo on legacy edits and promotes it when the first is removed',async()=>{
 const f=fixture(),{context,service}=f;
 const one=await upload(f,'one'),two=await upload(f,'two');
 const parent={id:randomUUID(),name:'부',sex:'male',photoId:one,photoId2:two};
 await assert.rejects(service.command(context,command('parent',{parent:{...parent,sex:'female'}})),e=>e.status===422);
 await service.command(context,command('parent',{parent}));
 const old={...parent,name:'새 이름'};delete old.photoId2;
 const saved=await service.command(context,command('parent',{parent:old,expectedVersion:1}));
 assert.equal(saved.state.parents[0].photoId2,two);
 const removed=await service.command(context,command('parent',{parent:{...old,photoId:''},expectedVersion:2}));
 assert.equal(removed.state.parents[0].photoId,two);
 assert.equal(removed.state.parents[0].photoId2,undefined);
});

test('an imported sire pair survives a structured RTB submission while the entry itself allows one photo',async()=>{
 const f=fixture(),{context,repository,service}=f;
 context.channel.id=context.profile.members[0].channelId='rtb-test';
 const key='creo_v2::rtb-test::setting::entry-policy';
 repository.rows.set(key,{key,value:JSON.stringify({open:true,morphStandard:require('../public/entry-morph-template').STANDARD})});
 const one=await upload(f,'one'),two=await upload(f,'two'),child=await upload(f,'child');
 const sire={name:'부',id:randomUUID(),sourceId:randomUUID(),photoId:one,photoId2:two};
 const entry={...draft(),sourceId:randomUUID(),photoIds:[child],hatchDate:'2026-02-01',morphSelection:{version:1,combos:['세이블'],traits:{아잔틱:'het100',초초:''}}};
 const saved=(await service.command(context,command('import',{entry,parents:{sire}}))).state.entries[0];
 assert.equal(saved.sireId,sire.id);
 await assert.rejects(service.command(context,command('submit',{entry:{...saved,photoIds:[child,one]},expectedVersion:1})),e=>e.status===422);
 const submitted=(await service.command(context,command('submit',{entry:saved,expectedVersion:1}))).state.entries[0].submission;
 assert.deepEqual(submitted.photoIds,[child]);
 assert.deepEqual(submitted.parents[0].media.map(m=>m.url),['/assets/one.webp','/assets/two.webp']);
});

test('national and panel bulk submissions enforce slot limits atomically and keep the remaining sire image on resubmit',async()=>{
 for(const panel of [false,true]){
  const f=fixture(),{context,repository,service}=f;
  context.channel.id=context.profile.members[0].channelId='national-cre';
  const key='creo_v2::national-cre::setting::entry-policy';
  repository.rows.set(key,{key,value:JSON.stringify({open:true})});
  const one=await upload(f,'one'),two=await upload(f,'two'),child=await upload(f,'child');
  const row=slot=>({
   broadcast:{id:panel?'panel:2026-12-20':'reservation',slot,panel,today:'2026-12-18',date:'2026-12-20'},
   input:{type:'submit',entry:{...draft(),hatchDate:'2026-08-11',photoIds:[child],winnerOnlyPhotos:['sire']},
    parents:{sire:{name:'부',photoId:one,photoId2:two}}}
  });
  const rows=[row(0),row(1)],owner=()=>repository.rows.get('vendor_entries_v1::'+context.profile.id).value,before=owner();
  for(const invalid of [
   {entry:{...rows[1].input.entry,photoIds:[child,two]}},
   {parents:{sire:{photoId:one,photoId2:two,photoId3:child}}},
   {parents:{dam:{photoId:one,photoId2:two}}}
  ]){
   await assert.rejects(service.saveMany(context,[rows[0],{...rows[1],input:{...rows[1].input,...invalid}}],randomUUID()),e=>e.status===422);
   assert.equal(owner(),before);
  }
  const requestId=randomUUID();
  await service.saveMany(context,rows,requestId);
  const restart=createVendorEntries(repository);
  assert.equal((await restart.saveMany(context,rows,requestId)).duplicate,true);
  const edited=rows.map((r,i)=>({...r,input:{...r.input,replaceSubmitted:true,expectedVersion:1,parents:{sire:i?{photoId2:''}:{photoId:''}}}}));
  const competing=await Promise.allSettled([restart.saveMany(context,edited,randomUUID()),service.saveMany(context,edited,randomUUID())]);
  assert.deepEqual(competing.map(r=>r.status==='fulfilled'?'saved':r.reason.status).sort(),[409,'saved']);
  const entries=(await restart.read(context)).entries;
  for(const [i,r] of rows.entries()){
   const submission=entries.find(e=>e.id===r.input.entry.id).submission;
   assert.deepEqual(submission.parents[0].media.map(m=>m.url),[i?'/assets/one.webp':'/assets/two.webp']);
   assert.deepEqual(submission.winnerOnlyPhotos,['sire']);
   assert.equal(submission.auctionKind,panel?'event':'regular');
  }
 }
});

test('parent photo restrictions follow each entry through approval, retries and legacy edits without mutating shared photos',async()=>{
 const {repository,context,service}=fixture(),photoId=randomUUID();
 await service.addMedia(context,{id:photoId,url:'/assets/private.webp',thumbnailUrl:'/assets/thumb.webp',size:100,thumbnailSize:20});
 const entry={...draft(),winnerOnlyPhotos:['sire'],referenceDetails:{sire:{photoId,name:'부',morph:''}}};
 for(const patch of [{winnerOnlyPhotos:['unknown']},{winnerOnlyPhotos:'sire'},{photoIds:[photoId]}]){
  await assert.rejects(service.command(context,command('submit',{entry:{...entry,...patch}})),e=>e.status===422);
 }
 const send=command('submit',{entry});
 const first=await service.command(context,send);
 assert.equal((await service.command(context,send)).duplicate,true);
 const old={...first.state.entries[0]};delete old.winnerOnlyPhotos;
 const next=await service.command(context,command('submit',{entry:old,reviewEdit:true,expectedVersion:1}));
 assert.deepEqual(next.state.entries[0].submission.winnerOnlyPhotos,['sire']);
 await service.command(context,command('approve',{id:entry.id,lot:'A01',order:1,expectedVersion:2}),{operator:true});
 const [item]=await repository.listRecords('alpha','item');
 const restarted=createVendorEntries(repository);
 const [onAir]=await restarted.hydrateItems('alpha',[item],{broadcast:true});
 assert.deepEqual(onAir.attributes.parents[0].media,[]);
 const [buyer]=await restarted.hydrateItems('alpha',[item]);
 assert.equal(buyer.attributes.parents[0].media[0].url,'/assets/private.webp');
 const second={...draft(),sireId:old.sireId,winnerOnlyPhotos:[]};
 const other=await restarted.command(context,command('submit',{entry:second}));
 assert.deepEqual(other.state.entries.find(e=>e.id===second.id).submission.winnerOnlyPhotos,[]);
});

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

test('non-national vendor panel registration preserves exemption through draft, submit, review and restart',async()=>{
 const {repository,context,service}=fixture(true),entry={...draft(),auctionKind:'event'};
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
