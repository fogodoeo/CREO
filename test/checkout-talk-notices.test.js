'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fixture, item, day } = require('../tools/national-settlement-fixture.cjs');
const { CheckoutNotificationService, AligoNotificationProvider } = require('../checkout-notifications');
const { talkKeys } = require('../approved-alimtalk');

const EVENT='national-cre', ROUND='date:'+day;
const START=Date.parse(day+'T00:00:00+09:00'), MINUTE=60_000, DAY=1440*MINUTE;
const note='수령 일정을 확인하고 싶습니다';
const ok=response=>{assert.equal(response.status,200,response.body.slice(0,240));return response.json()};
const post=(id,text=note)=>({id,text,action:'send',requestId:randomUUID()});
const action=(id,through)=>({id,action:'seen',through});
const button = request => new URL(JSON.parse(request.get('button_1')).button[0].linkMo);
const buttonCode = request => button(request).pathname.slice(3);

async function setup(t) {
    let time=START+20*60*MINUTE;
    const now=()=>time;
    const f=await fixture({apiOptions:{talkNow:now}});
    t.after(f.close);
    const {repository:db}=f;
    const seller=ok(await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId:'v1'}));
    const call=(role,code)=>async body=>f.request('POST','/'+role+'/talk',{code,event:EVENT,round:ROUND,...body},false);
    const b=call('buyer-shipping',f.code), v=call('vendor-checkout',seller.code);
    const id=ok(await v({action:'list'})).rooms[0].id;
    const outgoing=[];
    const success=()=>({ok:true,status:200,json:async()=>({code:0,info:{mid:outgoing.length,fcnt:0,scnt:1}})});
    const provider=new AligoNotificationProvider({
        userId:'local',apiKey:'fixture',senderKey:'profile',from:'01000000001',testMode:false,
        fetchImpl:async (url,options)=>{
            assert.match(url,/\/alimtalk\/send\/$/);
            outgoing.push(new URLSearchParams(options.body)); return success();
        }
    });
    const worker=(options={})=>new CheckoutNotificationService({
        repository:db, provider, now, logger:{warn(){}},
        resolveTalk:(channel,record)=>f.api.resolveTalkNotice(channel,record), ...options
    });
    const flush=()=>worker().flushChannel(EVENT,20,{allowedTemplates:talkKeys});
    const rows=async()=> (await db.listRecords(EVENT,'notification')).filter(r=>talkKeys.includes(r.templateKey));
    const open=(role,n)=>f.api.talkNoticeDestination(role,buttonCode(outgoing[n]));
    return {b,v,id,f,db,now,rows,flush,provider,outgoing,worker,open,success,
        tick:ms=>time+=ms,set:ms=>time=ms,codes:()=>outgoing.map(p=>p.get('tpl_code'))};
}

test('first buyer question, one reminder per unread run and a separate vendor reply timer use the three approved templates',async t=>{
    const {b,v,id,f,db,tick,flush,rows,outgoing,codes,open}=await setup(t);
    const vendor=await db.getRecord(EVENT,'vendor','v1');
    await db.upsertRecord(EVENT,'vendor',{...vendor,inquiryPhone:'01000000005',inquiryPhoneMode:'separate'});
    const question={...post(id),recipientPhone:'01000000009',vendorId:'v2',variables:{접속코드:'fake'}};
    const answers=await Promise.all([b(question),b(question)]);
    for (const result of answers) assert.equal(ok(result).messages.length,1);
    assert.equal((await rows()).length,2);
    assert.doesNotMatch(JSON.stringify(await rows()),/수령 일정을|0100000000|접속코드|photo/);
    assert.deepEqual(codes(),[]);
    await flush();
    assert.deepEqual(codes(),['UQ_0839']);
    tick(MINUTE);ok(await b(post(id)));
    tick(29*MINUTE-1);await flush();assert.equal(outgoing.length,1);
    f.restart();
    tick(1);await flush();await flush();
    assert.deepEqual(codes(),['UQ_0839','UQ_0841']);
    tick(MINUTE);ok(await b(post(id)));tick(31*MINUTE);await flush();
    assert.equal(outgoing.length,2,'no repeats while unread');
    ok(await v(action(id,3)));
    ok(await v(post(id)));await flush();assert.equal(outgoing.length,2);
    tick(30*MINUTE);await flush();
    assert.deepEqual(codes(),['UQ_0839','UQ_0841','UQ_0842']);
    for (const [i,request] of outgoing.entries()) {
        const buyer=i===2,role=buyer?'buyer':'vendor';
        assert.equal(request.get('receiver_1'),buyer?'01000000003':'01000000001');
        assert.equal(request.get('failover'),'Y');
        assert.match(request.get('message_1'),/10월 14일 낙찰 건 \(A01 외 1마리\)/);
        assert.doesNotMatch(request.toString(),/fake/);
        assert.doesNotMatch(request.get('message_1')+request.get('button_1')+request.get('fmessage_1'),/#\{|수령 일정을|0100000000/);
        assert.match(request.get('fmessage_1'),/^\[옹동2\]/);
        assert.ok(Buffer.byteLength(request.get('fmessage_1'))>90);
        assert.equal(button(request).origin,'https://creok.onrender.com');
        assert.match(button(request).pathname,buyer?/^\/d\/tc_[-\w]{20}$/:/^\/w\/tc_[-\w]{20}$/);
        const link=new URL(await open(role,i),'https://creok.onrender.com');
        assert.equal(link.hash,'#chat');
        assert.equal(link.searchParams.get('thread'),id);
        assert.equal(link.searchParams.get('round'),ROUND);
        if (!buyer) assert.equal(link.searchParams.get('event'),EVENT);
        assert.equal(await open(buyer?'vendor':'buyer',i),'');
        const endpoint=buyer?'/buyer-shipping':'/vendor-checkout';
        const loaded=ok(await f.request('GET',endpoint+link.search,null,false));
        assert.equal(loaded.round.key,ROUND);
    }
    assert.ok((await rows()).every(r=>r.status==='sent'&&r.attempts===1&&!r.recipientPhone));
    const stats=ok(await f.request('GET','/channels/national-cre/notifications'));
    assert.equal(stats.notifications.filter(r=>talkKeys.includes(r.templateKey)&&r.recipientPhoneLast4==='0001').length,2);
    ok(await b(action(id,4)));ok(await b(post(id)));await flush();
    assert.equal(outgoing.length,3);
    tick(30*MINUTE);await flush();
    assert.deepEqual(codes(),['UQ_0839','UQ_0841','UQ_0842','UQ_0841']);
});

test('seen before dispatch skips both jobs; partial and stale receipts never warn early',async t=>{
    const {b,v,id,tick,flush,rows,codes}=await setup(t);
    ok(await b(post(id)));ok(await v(action(id,1)));
    assert.equal((await rows()).filter(n=>n.status==='skipped').length,2,'read receipt clears the admin queue without waiting for the timer');
    await flush();tick(30*MINUTE);await flush();
    assert.deepEqual(codes(),[]);
    assert.ok((await rows()).every(n=>n.status==='skipped'&&!n.attempts));
    ok(await b(post(id)));tick(25*MINUTE);ok(await b(post(id)));
    ok(await v(action(id,2)));ok(await v(action(id,1)));
    tick(5*MINUTE);await flush();assert.deepEqual(codes(),[]);
    tick(25*MINUTE);await flush();assert.deepEqual(codes(),['UQ_0841']);
    ok(await v(post(id)));tick(30*MINUTE);ok(await b(action(id,4)));await flush();
    assert.deepEqual(codes(),['UQ_0841']);
});

test('vendor opens a room, no automatic immediate message on either side, no duplicate after restart',async t=>{
    const {b,v,id,tick,flush,codes,f}=await setup(t);
    ok(await v(post(id)));ok(await b(post(id)));await flush();assert.deepEqual(codes(),[]);
    tick(30*MINUTE);await flush();
    assert.deepEqual(codes().sort(),['UQ_0841','UQ_0842']);
    f.restart();tick(60*MINUTE);await flush();assert.equal(codes().length,2);
});

test('concurrent workers send only once, a receipt racing with a claim always wins before dispatch',async t=>{
    const {b,v,id,tick,flush,codes,f,worker}=await setup(t);
    ok(await b(post(id)));
    await Promise.all([flush(),flush()]);assert.deepEqual(codes(),['UQ_0839']);
    tick(30*MINUTE);
    await worker({resolveTalk:async (channel,r)=>{
        const plan=await f.api.resolveTalkNotice(channel,r);
        ok(await v(action(id,1)));return plan;
    }}).flushChannel(EVENT);
    await flush();assert.deepEqual(codes(),['UQ_0839']);
});

test('the room and both tasks commit together even when a write fails',async t=>{
    const {b,v,id,db,f,rows,flush,codes,tick}=await setup(t);
    const commit=db.compareAndSwapRows.bind(db);
    db.compareAndSwapRows=async (key,value,items,guards)=>{
        if (key.startsWith('creo_talk_v1::')) {
            assert.equal(items.filter(row=>row.key.includes('::notification::')).length,2);
            throw Error('fixture write failed');
        }
        return commit(key,value,items,guards);
    };
    const msg=post(id);
    assert.notEqual((await b(msg)).status,200);
    assert.equal((await rows()).length,0);
    assert.equal(ok(await v({action:'read',id})).messages.length,0);
    db.compareAndSwapRows=commit;
    ok(await b(msg));f.restart();ok(await b(msg));await flush();
    assert.deepEqual(codes(),['UQ_0839']);tick(30*MINUTE);await flush();assert.equal(codes().length,2);
});

test('stale sale, changed vendor phone, changed buyer, and cancelled sales suppress delivery and invalidate buttons',async t=>{
    for (const change of ['phone','buyer','sale','cancel']) await t.test(change,async t=>{
        const {b,id,db,tick,flush,codes,open,rows}=await setup(t);
        ok(await b(post(id)));await flush();
        assert.ok(await open('vendor',0));
        if (change==='phone') {
            const old=await db.getRecord(EVENT,'vendor','v1');
            await db.upsertRecord(EVENT,'vendor',{...old,phone:'01000000006'});
        } else {
            const patch={buyer:{winnerPhone:'01000000006'},sale:{buyerSaleId:randomUUID()},cancel:{status:'unsold'}}[change];
            await db.upsertRecord(EVENT,'item',item('a01','v1',patch));
        }
        tick(30*MINUTE);await flush();
        assert.deepEqual(codes(),['UQ_0839']);
        assert.equal((await rows()).find(r=>r.templateKey==='vendor_inquiry_unread').status,'skipped');
        assert.equal(await open('vendor',0),'');
    });
});

test('revoking a buyer link before or during delivery cannot issue a new link or dispatch the stale job',async t=>{
    for(const race of [false,true])await t.test(race?'during claim':'before resolution',async t=>{
        const {v,id,tick,f,flush,codes,rows,worker}=await setup(t);
        ok(await v(post(id)));tick(30*MINUTE);
        const revoke=async()=>ok(await f.request('POST','/channels/national-cre/buyer-link-access',
            {itemId:'a01',action:'revoke',expectedRevision:0,requestId:randomUUID()}));
        if(!race)await revoke();
        else await worker({resolveTalk:async(channel,r)=>{
            const plan=await f.api.resolveTalkNotice(channel,r);assert.ok(plan?.delivery);
            await revoke();return plan;
        }}).flushChannel(EVENT);
        await flush();assert.deepEqual(codes(),[]);
        assert.equal((await rows())[0].status,'skipped');
        const state=ok(await f.request('GET','/channels/national-cre/buyer-link-access?itemId=a01'));
        assert.equal(state.status,'revoked');
    });
});

test('Aligo timeout or missing acknowledgements never retry, including after a worker restart',async t=>{
    const {b,id,tick,flush,provider,rows,f}=await setup(t);
    let count=0;
    provider.fetch=async()=>{count++;throw Error('private-populated-url-01000000001')};
    ok(await b(post(id)));await flush();
    tick(5*MINUTE);f.restart();await flush();await flush();
    const first=(await rows()).find(r=>r.templateKey==='vendor_inquiry_created');
    assert.equal(count,1);assert.equal(first.status,'delivery_unknown');
    assert.doesNotMatch(first.lastError,/010000|private/);
});

test('a provider acceptance followed by a write fault never causes a second send',async t=>{
    const {b,id,tick,flush,rows,codes,db,f}=await setup(t);
    const write=db.upsertRecord.bind(db);
    db.upsertRecord=async(c,type,value)=>{
        if(type==='notification'&&value.status==='sent')throw Error('write failed');
        return write(c,type,value);
    };
    ok(await b(post(id)));await flush();
    db.upsertRecord=write;
    tick(3*MINUTE);f.restart();await flush();
    assert.equal((await rows()).find(r=>r.templateKey==='vendor_inquiry_created').status,'delivery_unknown');
    assert.deepEqual(codes(),['UQ_0839']);
});

test('a crash after claiming the chat job is ambiguous, while definite rejections stop after three attempts',async t=>{
    const {b,id,tick,flush,provider,rows,db,f}=await setup(t);
    ok(await b(post(id)));
    const first=(await rows()).find(n=>n.templateKey==='vendor_inquiry_created');
    await db.upsertRecord(EVENT,'notification',{...first,status:'sending',attempts:1,nextAttemptAt:new Date(START+20*60*MINUTE+120000).toISOString()});
    let count=0;
    provider.fetch=async()=>{count++;return {ok:true,status:200,json:async()=>({code:-10,message:'rejected'})}};
    f.restart();tick(3*MINUTE);await flush();assert.equal(count,0);
    assert.equal((await rows()).find(r=>r.id===first.id).status,'delivery_unknown');
    tick(27*MINUTE);await flush();
    for(let i=0;i<6;i++){tick(2*MINUTE);await flush()}
    assert.equal(count,3);
    const reminder=(await rows()).find(r=>r.templateKey==='vendor_inquiry_unread');
    assert.equal(reminder.status,'failed');assert.equal(reminder.attempts,3);
});

test('dry run, late startup and lifecycle gates preserve chat and do not fire both messages together',async t=>{
    const {b,id,db,set,tick,flush,rows,codes,provider,worker,open,f}=await setup(t);
    provider.testMode=true;
    ok(await b(post(id)));await flush();assert.equal(codes().length,0);
    const first=(await rows()).find(n=>n.templateKey==='vendor_inquiry_created');
    assert.ok(first);
    provider.testMode=false;
    tick(31*MINUTE);await flush();assert.deepEqual(codes(),['UQ_0841']);
    assert.ok(await open('vendor',0));
    const tokenRows=()=>db.scanRowsByPrefix('creo_inquiry_button_v1::',{limit:100});
    assert.equal((await tokenRows()).rows.length,1);
    set(START+7*DAY);await flush();assert.equal(await open('vendor',0),'');
    assert.notEqual((await b(post(id))).status,200);
    set(START+30*DAY+1);await f.api.cleanupTalk();
    assert.equal((await tokenRows()).rows.length,0);
    assert.deepEqual(codes(),['UQ_0841']);
});

test('the first inquiry can be flushed immediately by ID without scanning other sales or racing a repeat',async t=>{
    const {b,id,rows,worker,db,codes,flush}=await setup(t);
    ok(await b(post(id)));
    const [first,other]=(await rows()).sort((l,r)=>l.templateKey.localeCompare(r.templateKey));
    const service=worker();
    const list=db.listRecords.bind(db);
    db.listRecords=(channel,type,...args)=>{
        if(type==='notification')throw Error('first contact should not scan channel notifications');
        return list(channel,type,...args);
    };
    const turn=()=>new Promise(resolve=>setImmediate(resolve));
    service.wakeFirstInquiry(EVENT,other.id);await turn();assert.deepEqual(codes(),[]);
    service.wakeFirstInquiry(EVENT,first.id);
    service.wakeFirstInquiry(EVENT,first.id);
    await turn();await turn();db.listRecords=list;
    assert.deepEqual(codes(),['UQ_0839']);await flush();
    assert.deepEqual(codes(),['UQ_0839']);
});

test('a shared seller opens the correct event, not the home channel, even if the event has been archived',async t=>{
    const {f,db,flush,codes,open,b,tick,rows}=await setup(t);
    const directory=require('../vendor-directory').createVendorDirectory(db);
    const original=await db.getRecord(EVENT,'vendor','v1');
    await db.upsertRecord('creyon','vendor',{...original,id:'v-home'});
    const profile=await directory.enroll('creyon','v-home');
    await directory.attachExisting(profile.id,EVENT,'v1',{expectedRevision:profile.revision,expectedTargetProfileId:''});
    const target=ok(await b({action:'list'})).rooms.find(r=>r.items.includes('a01'));
    ok(await b(post(target.id)));
    const catalog=await db.getCatalog();
    await db.saveCatalog(catalog.channels.map(c=>c.id===EVENT?{...c,status:'archived'}:c));
    await flush();assert.deepEqual(codes(),['UQ_0839']);
    const url=new URL(await open('vendor',0),'https://creok.onrender.com');
    assert.equal(url.searchParams.get('thread'),target.id);
    assert.equal(url.searchParams.get('event'),EVENT);
    const page=ok(await f.request('GET','/vendor-checkout'+url.search,null,false));
    assert.equal(page.channel.id,EVENT);assert.equal(page.round.key,ROUND);
    assert.equal(page.vendor.id,'v1');
    const vendors=await directory.find(EVENT,'v1');
    await directory.update(EVENT,{...vendors,phone:'01000000009'},vendors.directoryRevision);
    tick(30*MINUTE);await flush();
    assert.deepEqual(codes(),['UQ_0839']);
    assert.equal((await rows()).find(r=>r.templateKey==='vendor_inquiry_unread').status,'skipped');
    assert.equal(await open('vendor',0),'');
});

test('an older saved conversation never backfills, and a subsequent human message starts only a fresh timer',async t=>{
    const {db,f,now,b,v,id,rows,tick,flush,codes}=await setup(t);
    const legacy=require('../checkout-talk').createTalk({repository:db,secret:f.secret,now,lock:(_,cb)=>cb(),
        phoneOf:i=>i.winnerPhone,dateOf:i=>i.attributes.broadcastDate,
        phoneHash:value=>require('node:crypto').createHash('sha256').update(value).digest('base64url')});
    const get=async()=>({channel:{id:EVENT,status:'active'},round:{key:ROUND},vendorKey:'v1',
        vendors:await db.listRecords(EVENT,'vendor'),items:await db.listRecords(EVENT,'item')});
    await legacy.handle('vendor',{...post(id),event:EVENT,round:ROUND},get);
    tick(60*MINUTE);f.restart();await flush();
    assert.equal((await rows()).length,0);
    assert.equal(ok(await b({action:'read',id})).messages.length,1);
    ok(await v(post(id)));await flush();assert.equal((await rows()).length,1);
    tick(30*MINUTE-1);await flush();assert.deepEqual(codes(),[]);
    tick(1);await flush();assert.deepEqual(codes(),['UQ_0842']);
});

test('a race with read acknowledgement does not overwrite an in-flight claim, nor lose the receipt',async t=>{
    const {id,b,v,db,rows,tick,codes,flush}=await setup(t);
    ok(await b(post(id)));
    const commit=db.compareAndSwapRows.bind(db);
    let raced=false;
    db.compareAndSwapRows=async(key,value,changes,guards)=>{
        if (!raced&&key.startsWith('creo_talk_v1::')&&guards?.length) {
            raced=true;
            const claimed=(await rows()).find(n=>n.templateKey==='vendor_inquiry_created');
            await db.upsertRecord(EVENT,'notification',{...claimed,status:'sending',attempts:1});
        }
        return commit(key,value,changes,guards);
    };
    ok(await v(action(id,1)));assert.equal(raced,true);
    assert.equal((await rows()).find(n=>n.templateKey==='vendor_inquiry_created').status,'sending');
    assert.equal(ok(await b({action:'read',id})).room.readUntil,1);
    tick(31*MINUTE);await flush();assert.deepEqual(codes(),[]);
});

test('a paused worker cannot send; missing profile cannot fall back to an unreviewed direct SMS',async t=>{
    const {b,id,provider,rows,worker,flush,codes,v,tick}=await setup(t);
    ok(await b(post(id)));
    const w=worker();await w.stopAndDrain();
    assert.equal((await w.flushChannel(EVENT)).skipped,true);
    provider.senderKey='';await flush();
    assert.equal((await rows()).find(n=>n.templateKey==='vendor_inquiry_created').status,'configuration_pending');
    ok(await v(action(id,1)));provider.senderKey='profile';tick(45*MINUTE);await flush();
    assert.deepEqual(codes(),[]);assert.ok((await rows()).every(r=>r.status==='skipped'));
});

test('the last minutes of a room cannot queue a reminder outside its seven-day period',async t=>{
    const {b,id,set,rows,flush,codes,open}=await setup(t);
    set(START+7*DAY-10*MINUTE);ok(await b(post(id)));await flush();
    assert.equal((await rows()).length,1);assert.deepEqual(codes(),['UQ_0839']);
    set(START+7*DAY);await flush();assert.equal(await open('vendor',0),'');
});

test('a nominal success without an Aligo receipt remains uncertain and keeps the reviewed fallback intact',async t=>{
    const {b,id,tick,provider,rows,flush}=await setup(t);
    let count=0;
    provider.fetch=async()=>{count++;return {ok:true,status:200,json:async()=>({code:0,info:{}})}};
    ok(await b(post(id)));await flush();tick(MINUTE);await flush();
    assert.equal(count,1);
    assert.equal((await rows()).find(n=>n.templateKey==='vendor_inquiry_created').status,'delivery_unknown');
    await assert.rejects(provider.send({templateKey:'vendor_inquiry_created',recipientPhone:'01000000001',
        variables:{업체명:'테스트업체',개체번호:'A01',방송일:'10월 14일',업체접속코드:'dummy'},
        failureSmsFallback:true,fallbackText:'다른 메시지'}),/대체문자/);
    assert.equal(count,1);
});
