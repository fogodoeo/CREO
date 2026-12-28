'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createFixture } = require('../tools/vendor-portal-preview.cjs');
const { normalizeChannel } = require('../platform-core');
const Intake = require('../vendor-intake-window');

const day = '2027-01-05', midnight = Date.parse('2027-01-06T00:00:00+09:00');
const schedule = { shippingDefaults:{ deliverySchedule:{ auctionDate:day } } };
const vendor = {id:'a',name:'테스트 업체',active:true,phone:'01000000001',bankName:'가상은행',bankAccount:'000000',bankHolder:'테스트'};
const ok = response => {assert.equal(response.status,200,response.body);return response.json();};
const event = (id,opts={}) => normalizeChannel({id,name:id,dataAdapter:'platform',status:'active',vendorAccessMode:'invite-only',...opts});
async function fixture(t, channels, start=midnight-1000) {
    let time=start;
    const f=await createFixture({apiOptions:{bookingNow:()=>time,vendorAccessNow:()=>time}});
    t.after(f.close);
    const repo=f.repository,cat=await repo.getCatalog();
    await repo.saveCatalog([...cat.channels,...channels],cat.version);
    for(const channel of channels)await repo.upsertRecord(channel.id,'vendor',vendor);
    const c=await f.login(vendor.phone);
    const call=(m,path,body)=>f.call(c,m,'/api/platform/'+path,body);
    const admin=(m,path,body)=>f.call(f.client(),m,'/api/platform/channels/'+path,body,{'x-creo-admin':f.secret});
    const token=async channelId=>ok(await f.post(c,'select',{channelId,vendorId:vendor.id})).token;
    const work=async()=>ok(await call('GET','vendor-access/work')).rows;
    return {...f,repo,admin,call,c,token,work,time:value=>{time=value;}};
}

test('a saved broadcast date opens only eligible shows, not inferred dates, previews or stopped channels',()=>{
    for(const id of ['clab-20270105','rtb-20270105','jjunine-20270105','special']){
        const c=event(id,schedule);
        assert.equal(Intake.windowFor(c,null,midnight-120*86400000).open,true);
        assert.equal(Intake.windowFor(c,{open:false},midnight-1).open,false);
        assert.equal(Intake.windowFor(c,{open:true},midnight).open,false);
        assert.equal(Intake.windowFor(id,null,midnight-1).open,false);
    }
    for(const c of [event('rtb-20270105'),event('rtb-preview',schedule),event('checkout-test-1',schedule),
        event('national-cre-20270105',{...schedule,nationalRound:{parentId:'national-cre',date:day}}),
        event('archived',{...schedule,status:'archived'}),event('paused',{...schedule,status:'paused'}),
        {...event('bad'),shippingDefaults:{deliverySchedule:{auctionDate:'2027-02-30'}}},
        {...event('disabled',schedule),features:{auction:false}},
        {...event('external',schedule),dataAdapter:'legacy-cdcup'}]){
        assert.equal(Intake.windowFor(c,null,midnight-1).open,false,c.id);
    }
    assert.equal(Intake.accepting({open:true,endsOn:day,closesAt:'2027-01-05T22:00:00+09:00'},midnight-1),false);
});

test('a scheduled invite is usable eight days before air without activation, public enrollment or a settings write',async t=>{
    const id='rtb-20270105',f=await fixture(t,[event(id,{status:'draft',...schedule}),event('rtb-preview',{status:'draft',...schedule})],midnight-9*86400000-1);
    const active=await f.repo.getActiveChannel();
    assert.equal(ok(await f.call('GET','vendor-access/auctions')).auctions.some(x=>x.id===id),false);
    const pending=(await f.work()).find(x=>x.channelId===id);
    assert.equal(pending?.entriesOpen,false);
    assert.equal(pending?.opensOn,'2026-12-28');
    const early=await f.token(id);
    const before=ok(await f.call('GET','vendor-entries?'+new URLSearchParams({token:early,event:id}))).state;
    assert.equal(before.events.find(e=>e.id===id).opensOn,'2026-12-28');
    assert.equal((await f.call('POST','vendor-entries',{token:early,event:id,type:'save',requestId:randomUUID(),expectedVersion:0,
        entry:{id:randomUUID(),sex:'female',weight:'20'}})).status,409);
    f.time(midnight-9*86400000);f.restart();
    const listed=(await f.work()).find(x=>x.channelId===id);
    assert.equal(listed?.entriesOpen,true);
    assert.equal(listed?.opensOn,undefined);
    assert.equal((await f.work()).some(x=>x.channelId==='rtb-preview'),false);
    const outsider=await f.login('01000000002');
    assert.equal((await f.post(outsider,'select',{channelId:id,vendorId:'a'})).status,403);
    const token=await f.token(id),query=new URLSearchParams({token,event:id});
    const payload=ok(await f.call('GET','vendor-entries?'+query)).state;
    assert.equal(payload.events.find(c=>c.id===id).entriesOpen,true);
    assert.equal(payload.entryRules.morphStandard,'rtb-v1');
    const command={token,event:id,type:'submit',requestId:randomUUID(),expectedVersion:0,
        entry:{id:randomUUID(),weight:'20',sex:'female',morphSelection:{version:1,combos:['세이블'],traits:{아잔틱:'het100',초초:''}}}};
    const results=await Promise.all([1,2].map(()=>f.call('POST','vendor-entries',command)));
    assert.equal(results.map(ok).filter(x=>x.duplicate).length,1);
    f.restart();
    assert.equal(ok(await f.call('GET','vendor-entries?'+query)).state.entries.length,1);
    assert.equal(await f.repo.getRecord(id,'setting','entry-policy'),null);
    assert.equal(await f.repo.getActiveChannel(),active);
    ok(await f.admin('PUT',id+'/entry-policy',{open:false,expectedRevision:0}));
    assert.equal((await f.work()).some(x=>x.channelId===id),false);
    assert.notEqual((await f.call('POST','vendor-entries',{...command,requestId:randomUUID()})).status,200);
});

test('saving the RTB date opens the very same portal link, even after setup, but never reopens an explicit close',async t=>{
    const id='rtb',f=await fixture(t,[event(id)],midnight-8*86400000);
    const token=await f.token(id),read=async()=>ok(await f.call('GET','vendor-entries?'+new URLSearchParams({token,event:id}))).state.events[0];
    const policy=async()=>ok(await f.admin('GET',id+'/entry-policy'));
    const setDate=async date=>ok(await f.admin('PUT',id+'/rtb-broadcast-date',{date,expectedVersion:(await f.repo.getCatalog()).version}));
    assert.equal((await read()).entriesOpen,false);
    ok(await f.admin('PUT',id+'/entry-policy',{keepIntake:true,open:false,expectedRevision:0,fulfillment:'organizer'}));
    assert.equal((await read()).entriesOpen,false);
    await setDate(day);
    f.restart();
    assert.equal((await read()).entriesOpen,true);
    assert.equal((await policy()).endsOn,day);
    assert.equal((await policy()).fulfillment,'organizer');
    assert.equal((await policy()).revision,1);
    ok(await f.admin('PUT',id+'/entry-policy',{open:false,expectedRevision:1}));
    await setDate('2027-02-01');
    assert.equal((await read()).entriesOpen,false);
    assert.equal((await f.admin('PUT',id+'/entry-policy',{open:true,expectedRevision:1})).status,409);
    assert.equal((await policy()).revision,2);
    assert.equal((await policy()).open,false);
});

test('scheduled changes stop on the live lot or any bid source, including drafts and old revision clients',async t=>{
    const id='clab-wednesday',f=await fixture(t,[event(id,schedule)]);
    const token=await f.token(id);
    const read=async()=>ok(await f.call('GET','vendor-entries?'+new URLSearchParams({token,event:id}))).state;
    const entry={id:randomUUID(),weight:'21',sex:'male',morph:'노멀'};
    const send=body=>f.call('POST','vendor-entries',{event:id,token,requestId:randomUUID(),...body});
    ok(await send({type:'submit',entry,expectedVersion:0}));
    ok(await f.admin('POST',id+'/entries/review',{vendorId:vendor.id,type:'approve',id:entry.id,expectedVersion:1,lot:'A01',order:1,startPrice:10000,requestId:randomUUID()}));
    const item=(await f.repo.listRecords(id,'item'))[0];
    const setAir=mode=>f.repo.upsertRecord(id,'broadcast',{id:'state',activeItemId:item.id,mode});
    const revise={type:'revise',id:entry.id,expectedVersion:2};
    const update={type:'submit',reviewEdit:true,entry:{...entry,weight:'24'},expectedVersion:2};
    const before=await read();
    assert.equal(before.events[0].endsOn,day);
    assert.equal(before.entries[0].changeLocked,undefined);
    await setAir('live');
    for(const patch of [{},{bidLog:[{}]},{bid_log:'[{}]'},{attributes:{...item.attributes,bidLog:'['}},
        {status:'passed'},{status:'sold',soldPrice:10000},{status:'live'}]){
        await f.repo.upsertRecord(id,'item',{...item,...patch});
        assert.equal((await read()).entries[0].changeLocked,true);
        for(const command of [revise,update])assert.equal((await send(command)).status,409);
        assert.equal((await read()).entries[0].version,2);
        await setAir('standby');
    }
    await f.repo.upsertRecord(id,'item',item);
    const unchanged=await f.repo.getRecord(id,'item',item.id);
    ok(await send(revise));
    await setAir('live');
    assert.equal((await send({...update,type:'save',reviewEdit:false,expectedVersion:3})).status,409);
    await setAir('standby');
    ok(await send({...update,reviewEdit:false,expectedVersion:3}));
    assert.equal((await read()).entries[0].weight,'24');
    assert.deepEqual(await f.repo.getRecord(id,'item',item.id),unchanged);
});

test('C-LAB submissions and edits close at KST midnight, retaining reads and committed retries only',async t=>{
    const id='clab-20270105',f=await fixture(t,[event(id,schedule)]);
    const token=await f.token(id);
    const read=async()=>ok(await f.call('GET','vendor-entries?'+new URLSearchParams({token,event:id}))).state;
    const entry={id:randomUUID(),weight:'21',sex:'male',morph:'노멀'};
    const cmd={event:id,token,type:'submit',entry,requestId:randomUUID(),expectedVersion:0};
    const send=body=>f.call('POST','vendor-entries',body);
    ok(await send(cmd));
    f.time(midnight-1);
    const edit={...cmd,reviewEdit:true,entry:{...entry,weight:'25'},requestId:randomUUID(),expectedVersion:1};
    ok(await send(edit));
    assert.equal((await read()).entries[0].weight,'25');
    f.time(midnight);f.restart();
    assert.equal((await read()).events[0].entriesOpen,false);
    assert.equal((await read()).events[0].ended,true);
    assert.equal((await f.work()).find(r=>r.channelId===id).entriesOpen,false);
    assert.equal(ok(await send(edit)).duplicate,true);
    for(const patch of [{...edit,expectedVersion:2},{...cmd,entry:{...entry,id:randomUUID()}},
        {type:'delete',event:id,token,id:entry.id,expectedVersion:2}]){
        assert.equal((await send({...patch,requestId:randomUUID()})).status,409);
    }
    assert.equal((await read()).entries[0].version,2);
    assert.equal((await f.call('POST','vendor-entries/feedle',{event:id,token})).status,409);
    assert.equal((await f.admin('GET',id+'/entries')).status,200);
});
