'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createVendorEntries}=require('../vendor-entries');

function fixture(){
    const rows=new Map(),channels=['clab-1220','national-cre','rtb'].map(id=>({id,name:id,status:'active',dataAdapter:'platform'}));
    const key=(channel,type,id)=>'creo_v2::'+channel+'::'+type+'::'+id;
    const repository={
        async getRowsByKeys(keys){return keys.map(k=>rows.get(k)).filter(Boolean)},
        async upsertRows(records){for(const row of records)rows.set(row.key,row)},
        async getRecord(channel,type,id){const row=rows.get(key(channel,type,id));return row?JSON.parse(row.value):null},
        async listRecords(channel,type){return [...rows].filter(([k])=>k.startsWith(key(channel,type,''))).map(([,row])=>JSON.parse(row.value))}
    };
    const put=(channel,type,id,value)=>{const k=key(channel,type,id);rows.set(k,{key:k,value:JSON.stringify(value)})};
    for(const channel of channels)put(channel.id,'setting','entry-policy',{open:true});
    function contexts(prefix){
        const profile={id:randomUUID(),members:channels.map((c,i)=>({channelId:c.id,vendorId:prefix+i}))};
        return channels.map((channel,i)=>({profile,channel,catalog:{channels},vendor:{id:profile.members[i].vendorId,name:'동일 상호',
            active:true,phone:'01000000001',bankName:'은행',bankAccount:'000',bankHolder:'가상 업체'}}));
    }
    const [clab,national,rtb]=contexts('a'),[other,otherNational]=contexts('b');
    const restart=()=>createVendorEntries(repository,{now:()=>Date.parse('2026-12-18T01:00:00Z')});
    const service=restart();
    async function upload(context,label){
        const id=randomUUID();
        await service.addMedia(context,{id,url:'/assets/'+label+'.webp',thumbnailUrl:'/assets/'+label+'-thumb.webp',size:200,thumbnailSize:50});
        return id;
    }
    async function ageUploads(){
        for(let i=0;i<13;i++)await upload(clab,'unattached-'+i);
    }
    const assign=(id,attrs={})=>put(national.channel.id,'item',id,{id,name:'A01',status:'waiting',vendorId:national.vendor.id,
        updatedAt:'2026-12-18T00:00:00Z',attributes:{broadcastDate:'2026-12-20',...attrs}});
    const item=id=>repository.getRecord(national.channel.id,'item',id);
    async function change(id,patch){
        return {itemId:id,side:'sire',expectedUpdatedAt:(await item(id)).updatedAt,requestId:randomUUID(),...patch};
    }
    return {service,restart,repository,clab,national,rtb,other,otherNational,upload,ageUploads,assign,item,change};
}
const entry=patch=>({id:randomUUID(),morph:'세이블',sex:'female',weight:'20',hatchDate:'2026-08-11',...patch});
const submit=fields=>({type:'submit',requestId:randomUUID(),entry:entry(fields)});
const nationalRow=(panel,parents)=>({broadcast:{id:panel?'panel:2026-12-20':'reservation',slot:0,panel,today:'2026-12-18',date:'2026-12-20'},
    input:{...submit({}),parents}});
const rtbSelection={version:1,combos:['세이블'],traits:{아잔틱:'het100',초초:''}};
const photos=p=>[p.photoId,p.photoId2].filter(Boolean);

test('a profile can reuse C-LAB parents on national and RTB, but a similarly named vendor cannot read or submit them',async()=>{
    const f=fixture(),sire={name:'부',morph:'아잔틱',photoId:await f.upload(f.clab,'s1'),photoId2:await f.upload(f.clab,'s2')};
    const dam={name:'모',morph:'세이블',photoId:await f.upload(f.clab,'d1')};
    await f.service.command(f.clab,submit({referenceDetails:{sire,dam}}));
    await f.ageUploads();
    const service=f.restart(),state=await service.read(f.national);
    const [father,mother]=state.parents;
    assert.deepEqual(photos(father),photos(sire));assert.deepEqual(photos(mother),photos(dam));
    for(const id of [...photos(sire),...photos(dam)])assert.ok(state.media.some(m=>m.id===id));
    const selected={sire:{name:sire.name,photoId:sire.photoId,photoId2:sire.photoId2},dam:{name:dam.name,photoId:dam.photoId}};
    await service.saveMany(f.national,[nationalRow(false,selected)],randomUUID());
    const target=submit({sireId:father.id,damId:mother.id,morphSelection:rtbSelection});
    const result=await service.command(f.rtb,target);
    assert.equal(result.state.parents.length,2);
    for(const row of result.state.entries){
        assert.deepEqual(row.submission.parents.flatMap(p=>p.media.map(m=>m.url)),['/assets/s1.webp','/assets/s2.webp','/assets/d1.webp']);
    }
    const other=await service.read(f.other);
    assert.deepEqual(other.parents,[]);assert.deepEqual(other.media,[]);
    await assert.rejects(service.read({...f.clab,vendor:f.other.vendor}),e=>e.status===403);
    await assert.rejects(service.command(f.other,submit({sireId:father.id})),e=>e.status===422);
    await assert.rejects(service.saveMany(f.otherNational,[nationalRow(false,selected)],randomUUID()),e=>e.status===422);
});

for(const panel of [false,true])test((panel?'panel':'national')+' parent edits cannot replace another entry’s selected parent',async()=>{
    const f=fixture(),first=await f.upload(f.national,'original'),second=await f.upload(f.national,'new');
    const row=nationalRow(panel,{sire:{name:'원래 부',photoId:first}});
    await f.service.saveMany(f.national,[row],randomUUID());
    const [father]=(await f.service.read(f.clab)).parents;
    const linked=submit({sireId:father.id});
    await f.service.command(f.clab,linked);
    const edited={...row,input:{...row.input,replaceSubmitted:true,expectedVersion:1,parents:{sire:{name:'다른 부',photoId:second}}}};
    await f.service.saveMany(f.national,[edited],randomUUID());
    const service=f.restart(),state=await service.read(f.rtb);
    assert.deepEqual(state.parents.find(p=>p.id===father.id),father);
    const updated=state.entries.find(e=>e.id===row.input.entry.id);
    assert.notEqual(updated.sireId,father.id);
    assert.equal(state.parents.find(p=>p.id===updated.sireId).photoId,second);
    const copy=await service.command(f.rtb,submit({sireId:father.id,morphSelection:rtbSelection}));
    assert.equal(copy.state.entries.find(e=>e.channelId==='rtb').submission.parents[0].media[0].url,'/assets/original.webp');
});

test('assigned photo edits keep detached, owner-only reusable parents across retries and restart; privacy and deletion do not create parents',async()=>{
    const f=fixture(),a=await f.upload(f.national,'a'),b=await f.upload(f.national,'b'),d=await f.upload(f.national,'d');
    f.assign('one',{winnerOnlyPhotos:['sire']});f.assign('two');
    const pair={name:'두 장',photoId:a,photoId2:b},request=await f.change('one',pair);
    const update=body=>f.service.updateItemParents(f.national,body);
    const results=await Promise.all([update(request),update(request)]);
    assert.deepEqual(results.map(v=>v.duplicate),[false,true]);
    assert.equal((await f.restart().updateItemParents(f.national,request)).duplicate,true);
    await assert.rejects(update({...request,requestId:randomUUID()}),e=>e.status===409);
    await update(await f.change('two',pair));
    await update(await f.change('one',{side:'dam',name:'모',photoId:d}));
    await f.ageUploads();
    const service=f.restart(),state=await service.read(f.clab);
    assert.equal(state.parents.length,2);
    const father=state.parents.find(p=>p.sex==='male'),mother=state.parents.find(p=>p.sex==='female');
    assert.deepEqual(photos(father),[a,b]);assert.deepEqual(photos(mother),[d]);
    assert.ok([a,b,d].every(id=>state.media.some(m=>m.id===id)));
    assert.deepEqual((await service.read(f.other)).parents,[]);
    const saved=await f.item('one');
    assert.deepEqual(saved.attributes.winnerOnlyPhotos,['sire']);
    const [publicItem]=await service.hydrateItems(f.national.channel.id,[saved],{broadcast:true});
    assert.deepEqual(publicItem.attributes.parents.find(p=>p.role==='sire').media,[]);
    await update(await f.change('one',{winnerOnly:false}));
    await update(await f.change('one',{photoId2:''}));
    await update(await f.change('one',{photoId:''}));
    assert.deepEqual((await f.restart().read(f.rtb)).parents,state.parents);
    await update(await f.change('two',{name:'새 이름'}));
    const after=await f.restart().read(f.clab);
    assert.equal(after.parents.length,3);
    assert.deepEqual(photos(after.parents.find(p=>p.name==='새 이름')),[a,b]);
    assert.deepEqual(after.parents.find(p=>p.id===father.id),father);
});

test('assigned changes do not adopt third-party photos or create partial parents on a failed write',async()=>{
    const f=fixture(),id=await f.upload(f.national,'owned'),foreign=await f.upload(f.other,'foreign');
    f.assign('one',{parents:[{role:'sire',name:'기존',media:[{url:'/assets/foreign.webp'}]}]});
    const update=body=>f.service.updateItemParents(f.national,body);
    await update(await f.change('one',{name:'타인 등록'}));
    await update(await f.change('one',{side:'sibling',photoId:id}));
    await assert.rejects(update(await f.change('one',{photoId:foreign})),e=>e.status===422);
    const before=await f.item('one'),request=await f.change('one',{name:'업체 등록',photoId:id});
    const persist=f.repository.upsertRows;
    f.repository.upsertRows=async rows=>{assert.equal(rows.length,2);throw Error('storage failure')};
    await assert.rejects(update(request),/storage failure/);
    f.repository.upsertRows=persist;
    assert.deepEqual(await f.item('one'),before);
    assert.deepEqual((await f.restart().read(f.clab)).parents,[]);
    await update(request);
    const state=await f.restart().read(f.clab);
    assert.equal(state.parents.length,1);
    assert.deepEqual(photos(state.parents[0]),[id]);
});

test('adding an owned second photo to an imported sire makes only that image reusable and leaves the assigned override detached',async()=>{
    const f=fixture(),first=await f.upload(f.national,'mine'),next=await f.upload(f.national,'replacement');
    f.assign('imported',{parents:[{role:'sire',name:'혼합',media:[{url:'/assets/external.webp'}]}]});
    const update=async patch=>f.service.updateItemParents(f.national,await f.change('imported',patch));
    await update({photoId2:first});
    const [saved]=(await f.restart().read(f.clab)).parents;
    assert.deepEqual(photos(saved),[first]);
    await f.service.command(f.clab,submit({sireId:saved.id}));
    await update({photoId2:next});
    const state=await f.restart().read(f.rtb);
    assert.deepEqual(state.parents.map(photos),[[first],[next]]);
    assert.equal(state.entries[0].submission.parents[0].media[0].url,'/assets/mine.webp');
    const item=await f.item('imported');
    assert.deepEqual(item.attributes.parents[0].media.map(m=>m.url),['/assets/external.webp','/assets/replacement.webp']);
    assert.deepEqual(item.attributes.parentPhotoOverrides,['sire']);
    await update({photoId2:''});
    assert.deepEqual((await f.restart().read(f.clab)).parents,state.parents);
});
