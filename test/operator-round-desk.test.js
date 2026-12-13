'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {seed} = require('../tools/operator-desk-preview.cjs');
const Desk = require('../public/operator-desk-model');
const W = require('../operator-round-desk');
const Reports = require('../operator-report-inbox');
const {hasDestination} = require('../shipping-settlement');
const {item,channel} = require('../tools/national-settlement-fixture.cjs');
const prefix='/channels/national-cre/';
async function fixture(t){
    const f=await seed();
    t.after(()=>f.close());
    const get=async(path,status=200,admin=true)=>{
        const r=await f.request('GET',path,null,admin);
        assert.equal(r.status,status,path+' '+r.body.slice(0,100));
        return r.json();
    };
    return {get,repo:f.repository};
}

test('desk reads require admin, omit financial credentials, stay scoped and keep the badge endpoint lean', async t=>{
    const {get}=await fixture(t);
    for(const path of ['/operator-reports',prefix+'work-summary?overview=1',prefix+'buyer-checkout-preview?itemId=a01&deskVendor=v1']){
        await get(path,401,false);
    }
    const compact=await get(prefix+'work-summary');
    assert.equal(compact.desk,undefined);
    const result=await get(prefix+'work-summary?overview=1');
    assert.deepEqual(compact.counts,result.counts);
    assert.doesNotMatch(JSON.stringify(result),/은행|bankAccount|bankHolder|token|checkoutUrl|가상 정거샵|recipient|백샘|inkData|sourcePhone/i);
    const {desk}=result,idx=Desk.compile(desk);
    assert.equal(desk.phase,'finished');
    assert.equal(idx.amount,6100000);
    assert.equal(idx.sold.length,20);
    assert.equal(idx.passed,1);
    assert.equal(desk.inactiveCount,1);
    assert.equal(idx.buyers.length,12);
    assert.equal(idx.vendors.length,6);
    assert.equal(idx.vendors[0].amount,1480000);
    assert.equal(idx.vendors.reduce((n,v)=>n+v.amount,0),idx.amount);
    assert.equal(idx.buyers.reduce((n,b)=>n+b.amount,0),idx.amount);
    assert.equal(idx.missing.length,3);
    assert.equal(idx.missing.reduce((n,b)=>n+b.missing,0),5);
    assert.equal(Desk.search(idx,'윤가람').buyers.length,2);
    assert.deepEqual(Desk.search(idx,'박 겨울 02').buyers.map(b=>b.name),['박겨울']);
    assert.deepEqual(Desk.search(idx,'010-0000-0102').vendors.map(v=>v.name),['온유게코']);
    assert.equal(Desk.search(idx,'구름숲라임','vendors').vendors.length,1);
    assert.deepEqual(Desk.search(idx,'0202','missing').buyers.map(b=>b.name),['박겨울']);
    assert.deepEqual(Desk.search(idx,'b03').buyers.map(b=>b.name),['이새봄']);
    const past=(await get(prefix+'work-summary?archive=past&overview=1')).desk;
    assert.equal(past.phase,'finished');
    assert.deepEqual(past.vendors.map(v=>v.id),['v2']);
    assert.equal(Desk.compile(past).amount,75000);
    assert.equal(Desk.search(Desk.compile(past),'김하늘').buyers.length,0);
});

test('single checkout lookup anchors the exact lot and never falls back to another vendor or archive',async t=>{
    const {get,repo}=await fixture(t);
    const uri=prefix+'buyer-checkout-preview?deskVendor=v2&itemId=';
    const {deskBuyer:b}=await get(uri+'a14');
    assert.deepEqual(b.rows.map(r=>r.item.id),['a14','a02']);
    assert.equal(b.vendorName,'온유게코');
    assert.equal(b.phone,'01000000202');
    assert.equal(b.rows[0].shipment,null);
    assert.equal((await get(uri+'archive01&archive=past')).deskBuyer.name,'백샘');
    await get(uri+'archive01',409);
    await get(uri+'a02&archive=past',409);
    await get(uri+'a01',409);
    assert.equal((await get(prefix+'buyer-checkout-preview?itemId=a01')).deskBuyer,undefined);
    const shipment=await repo.getRecord('national-cre','shipment','s1');
    await repo.upsertRecord('national-cre','shipment',{...shipment,recipientPhone:'01000000888'});
    await get(prefix+'buyer-checkout-preview?deskVendor=v1&itemId=a01',409);
    const desk=(await get(prefix+'work-summary?overview=1')).desk;
    const a=desk.rows.find(r=>r.id==='a01');
    assert.equal(a.payment,'check_identity');
    assert.equal(a.method,'');
    assert.equal(Desk.buyerLink({channel:channel()},a),'');
    assert.doesNotMatch(JSON.stringify(desk),/01000000888/);
});

test('report inbox links only the verified request, including archived reports; a resolved row is not pending',async t=>{
    const {get,repo}=await fixture(t);
    const {reports,unavailable}=await get('/operator-reports');
    assert.deepEqual(unavailable,[]);
    assert.deepEqual(reports.map(r=>[r.vendorName,r.archiveId,r.amount]),[['바람정원','',174000],['온유게코','past',17500]]);
    assert.doesNotMatch(JSON.stringify(reports),/preview-report|가상은행|0100000|account|itemIds/);
    for(const [i,r] of reports.entries()){
        const url=new URL(Desk.reportLink(r),'https://example.test');
        assert.equal(url.searchParams.get('vendor'),r.vendorId);
        assert.equal(url.searchParams.get('archive')||'',r.archiveId);
        assert.equal(url.searchParams.get('report'),r.ref);
        const target=await get(prefix+'organizer-shipping'+url.search);
        assert.deepEqual(target.reportTarget,{vendorId:r.vendorId,reportId:'preview-report-'+(i+1)});
    }
    const key='creo_organizer_shipping_ledger::national-cre';
    const rows=JSON.parse((await repo.getRowsByKeys([key]))[0].value);
    rows[0].status='confirmed';
    await repo.upsertRows([{key,value:JSON.stringify(rows)}]);
    assert.deepEqual((await get('/operator-reports')).reports,[reports[1]]);
    await repo.upsertRows([{key,value:'{'}]);
    assert.deepEqual(await get('/operator-reports'),{reports:[],unavailable:['national-cre']});
});

test('ambiguous cross-vendor, cross-round, deleted or duplicate reports have no automatic review target',()=>{
    const sale=item('a01'),arc=item('old','v1',{auctionArchiveId:'past'}),other=item('b02','v2');
    const reports=[['s',['a01','old']],['t',['b02']],['u',['gone']],['v',['a01']],['v',['a01']],['w',[]]]
        .map(([id,itemIds])=>({vendorId:'v1',id,itemIds,amount:5000,status:'pending'}));
    const list=Reports.project(channel(),reports,[sale,arc,other],[{id:'past',closedAt:'2026-10-12'}],[{id:'v1',name:'샘플'}]);
    assert.equal(list.length,6);
    for(const r of list){assert.equal(r.scopeIssue,true);assert.equal(Desk.reportLink(r),'');}
});

test('RTB intake matches the entry screen including multiple submissions by one vendor',async t=>{
    const {get,repo}=await fixture(t),base='/channels/rtb-20261215/';
    const saved=await get(base+'entries');
    const overview=async()=>(await get(base+'work-summary?overview=1')).desk;
    const desk=await overview();
    assert.equal(desk.phase,'preparing');
    const entries=saved.groups.flatMap(g=>g.entries);
    for(const k of ['submitted','draft','approved']){
        assert.equal(desk.intake[k],entries.filter(e=>e.status===k).length);
    }
    assert.equal(desk.intake.submitted,6);
    assert.equal(desk.intake.approved,10);
    assert.equal(desk.intake.unlinked,0);
    const idx=Desk.compile(desk);
    assert.equal(idx.prepared,10);
    assert.equal(Desk.search(idx,'','submitted').vendors.length,2);
    assert.deepEqual(Desk.search(idx,'','outstanding').vendors.map(v=>v.id).sort(),['v10','v8','v9']);
    assert.equal(idx.outstanding.find(v=>v.id==='v8').entries.draft,2);
    assert.equal(Desk.compile({...desk,intake:{...desk.intake,expectedVendorIds:undefined}}).outstanding.length,0);
    assert.equal(Desk.search(idx,'바람','submitted').vendors[0].entries.submitted,4);
    const key='vendor_entries_v1::'+saved.groups[0].ownerId;
    await repo.upsertRows([{key,value:'{'}]);
    const broken=await overview();
    assert.equal(broken.intakeUnavailable,true);
    assert.equal(broken.intake,undefined);
    assert.equal(broken.vendors.length,10);
});

test('a regional review counts only the assigned date and directory owner, including missing assignment links',async()=>{
    const {createVendorEntries}=require('../vendor-entries');
    const ownerId='12345678-1234-1234-1234-123456789012', date='2026-12-23';
    const from={channelId:'national-cre',channelVendorId:'v1',broadcastDate:date,status:'submitted'};
    const entries=[{...from,id:'a'},{...from,id:'b',channelVendorId:'unrelated'},
        {...from,id:'c',channelId:'rtb'},{...from,id:'d',broadcastDate:'2026-12-09'},
        {...from,id:'e',status:'approved',itemId:'published'},
        {...from,id:'f',status:'approved',itemId:'missing'},
        {...from,id:'g',status:'changes_requested'},{...from,id:'h',status:'draft'}];
    let reads=0;
    const api=createVendorEntries({async getRowsByKeys(keys){
        reads++;assert.deepEqual(keys,['vendor_entries_v1::'+ownerId]);
        return [{key:keys[0],value:JSON.stringify({schema:1,ownerId,entries,parents:[],media:[],parentHistory:[],requests:[]})}];
    }});
    const round={id:'national-cre-20261223',nationalRound:{parentId:'national-cre',date}};
    const vendors=[{id:'v1',name:'예시 업체',directoryId:ownerId},{id:'v2',directoryId:ownerId},{id:'v3',directoryId:''}];
    assert.equal(await api.reviewCounts(round,vendors,'',new Set()),null);
    const info=await api.reviewCounts(round,vendors,date,new Set(['published']));
    assert.equal(reads,1);
    assert.equal(info.expectedVendorIds,undefined);
    assert.deepEqual(info.byVendor,[{vendorId:'v1',name:'예시 업체',submitted:1,approved:2,unlinked:1,draft:1,changes_requested:1}]);
    assert.equal(info.unlinked,1);
});

test('a round title keeps the show and removes a duplicated date and dangling separator',()=>{
    const {roundName}=require('../public/operator-home-model');
    const label=(name,date='2026-12-15')=>roundName({name,date});
    assert.equal(label('RTB · 12월 15일'),'RTB 첫 방송');
    assert.equal(label('씨랩 · 12월 20일 노말편','2026-12-20'),'씨랩 노멀 특집');
    assert.equal(label('RTB · 12월 15일 · 프리미어'),'RTB · 프리미어');
    assert.equal(label('12월 15일생 기념전'),'12월 15일생 기념전');
    assert.equal(label('12/15 특별전','2026-12-01'),'12/15 특별전');
    assert.equal(label('2026.12.09 부산·울산·경남편','2026-12-09'),'부산·울산·경남편');
    assert.equal(label('RTB · 12월 29일','2026-12-29'),'RTB');
    assert.equal(label('미정',''),'미정');
});

test('round priority respects KST, live, actual scheduled date and unknown schedules',()=>{
    const now=Date.parse('2026-12-14T15:00:00Z');
    const here={channelId:'old',phase:'finished',date:'2026-12-09'};
    const rtb={channelId:'rtb',date:'2026-12-15',phase:'preparing'};
    const clab={channelId:'clab-1217',date:'2026-12-20',phase:'preparing'};
    const rows=[here,clab,rtb,{channelId:'x',date:'',phase:'preparing'},{...here,archiveId:'past',phase:'live'}];
    assert.equal(Desk.recommend(rows,'old',now),rtb);
    assert.equal(Desk.recommend(rows,'old',now+86400000),clab);
    const live={...here,channelId:'live',phase:'live'};
    assert.equal(Desk.recommend([...rows,live],'rtb',now),live);
    assert.equal(Desk.recommend([...rows,{...live,scopeError:'invalid'}],'rtb',now),rtb);
});

test('announced special is read-only, expires in KST and disappears when its channel exists',()=>{
    const {plannedRounds,displayName}=require('../operation-rounds');
    const now=Date.parse('2026-12-23T14:59:59Z');
    const rounds=[{familyId:'national-cre',date:'2026-12-09'}];
    const [plan]=plannedRounds(rounds,now);
    assert.equal(plan.name,'전국 크레 대자랑');
    assert.equal(plan.detail,'업체당 1마리');
    assert.equal(plan.channelId,undefined);
    assert.equal(plannedRounds(rounds,now+1000).length,0);
    rounds.push({familyId:'national-cre',date:plan.date,channelId:'national-cre-20261223'});
    assert.equal(plannedRounds(rounds,now).length,0);
    assert.equal(displayName(channel(),plan.date),'2026.12.23 전국 크레 대자랑');
});

test('dispatch rechecks target quantity after a reversal, preserving manual pending selection and audit data',async t=>{
    const {get,repo}=await fixture(t);
    const path=prefix+'dodosi-dispatch';
    const initial=await get(path);
    assert.ok(initial.excluded.some(e=>e.lot==='A21'&&e.reason.includes('환불')));
    assert.ok(!initial.groups.flatMap(g=>g.items).some(i=>i.id==='a21'));
    const before=initial.groups.find(g=>g.items.some(i=>i.id==='a05'));
    assert.equal(before.quantity,2);
    const original=await repo.getRecord('national-cre','shipment','s5');
    const stored={id:'dodosi-dispatch',revision:3,sender:{name:'가상 팀',phone:'01000000000'},
        checks:[{groupId:before.id,bookingKey:before.bookingKey,status:'confirmed',receiptId:'demo'}]};
    await repo.upsertRecord('national-cre','setting',stored);
    await repo.upsertRecord('national-cre','shipment',{...original,paymentStatus:'cancelled'});
    const result=await get(path);
    const after=result.groups.find(g=>g.items.some(i=>i.id==='a17'));
    assert.equal(after.quantity,1);
    assert.notEqual(after.bookingKey,before.bookingKey);
    assert.ok(result.groups.some(g=>!g.paid));
    assert.equal(result.checks[0].receiptId,'demo');
    assert.deepEqual(result.groups,(await get(path)).groups);
    assert.equal((await repo.getRecord('national-cre','setting',stored.id)).revision,3);
    assert.equal((await repo.getRecord('national-cre','shipment','s5')).paymentStatus,'cancelled');
});

test('a method or carrier alone does not count as an entered destination',()=>{
    assert.equal(hasDestination({method:'pickup',address:'  '}),false);
    assert.equal(hasDestination({method:'delivery',carrier:'도도시'}),false);
    assert.equal(hasDestination({method:'pickup',destinationId:'direct'}),true);
    assert.equal(hasDestination({method:'delivery',pargeRegion:'부산',pargeShop:'가상 정거샵'}),true);
    assert.equal(hasDestination({method:'delivery',address:'가상 정거샵'}),true);
    const idx=Desk.compile({vendors:[{id:'v1',name:'정원'}],rows:['a','b'].map(id=>({id,vendorId:'v1',status:'sold',amount:5,name:'동명이인'}))});
    assert.equal(idx.unknown,2);
    assert.equal(idx.buyers.length,2);
});

test('a resale to the same phone cannot reuse a previous delivery, payment or label',()=>{
    const Adapter=require('../public/channel-adapters');
    const Mobile=require('../public/operator-mobile-model');
    const lot={...item('a01'),status:'sold',buyerSaleId:'new',winnerPhone:'01000000101'};
    const old={id:'s',itemId:lot.id,vendorId:lot.vendorId,recipientPhone:lot.winnerPhone,buyerSaleId:'old',
        paymentStatus:'paid',method:'delivery',address:'지난 수령점',cost:12345};
    const data={items:[lot],shipments:[old],vendors:[{id:lot.vendorId,name:'정원'}],round:{date:'2026-12-09'}};
    const v=W.project({channel:channel(),data,settlement:{vendors:[]}});
    assert.equal(v.rows[0].payment,'check_identity');
    assert.equal(v.rows[0].method,'');
    assert.equal(Desk.buyerLink({},v.rows[0]),'');
    assert.equal(Desk.compile(v).conflicts,1);
    assert.equal(Desk.compile(v).missing.length,0);
    assert.equal(Desk.missingNote('12/9',Desk.compile(v).vendors[0]),'');
    const bundle={...data,channel:channel(),bundleItems:data.items,anchorPhone:lot.winnerPhone};
    assert.throws(()=>W.focus(bundle,lot.id,lot.vendorId,'',()=>''),{status:409});
    assert.equal(Mobile.rowsFor(data,{vendorId:lot.vendorId})[0].conflict,true);
    const printed=()=>Adapter.platformShippingItems(data,channel(),{includeUnsold:true})[0];
    assert.equal(printed()._checkoutShipment,null);
    assert.equal(printed().shipping_type,'');
    data.shipments[0]={...old,buyerSaleId:'new'};
    assert.equal(printed()._checkoutShipment.id,'s');
    assert.equal(Mobile.rowsFor(data,{vendorId:lot.vendorId})[0].shipment.id,'s');
});

test('an obsolete or reversed shipment never overwrites the current label or desktop total',()=>{
    const Print=require('../public/print-shipping-summary');
    const Adapter=require('../public/channel-adapters');
    const lot=item('a01');
    const old={id:'a',itemId:'a01',vendorId:'v1',paymentStatus:'paid',updatedAt:'2026-12-04'};
    const latest={...old,id:'c',paymentStatus:'refunded'};
    const other={...old,id:'d',updatedAt:'2026-12-10',vendorId:'v2'};
    const vendors=[{id:'v1',name:'정원'}];
    for(const shipments of [[old,latest,other],[other,latest,old]]){
        const internal={items:[lot],shipments,vendors};
        const adapted=Adapter.platformShippingItems(internal,channel(),{includeUnsold:true});
        const print=Print.forPrint(adapted);
        assert.equal(print[0].status,'cancelled');
        assert.notEqual(adapted[0].status,'cancelled');
        assert.equal(lot.status,'sold');
        const model=W.project({channel:channel(),data:{...internal,round:{date:'2026-12-09'}},settlement:{vendors:[]}});
        assert.equal(model.inactiveCount,1);
        assert.equal(Desk.compile(model).amount,0);
    }
});
