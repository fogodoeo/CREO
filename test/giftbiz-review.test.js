'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createReview,parseCampaign,pathname}=require('../giftbiz-review');
function sample(){
    const roster={part1:[],part2:[],sold:[]};
    const row=(n,code='')=>[n,'이·님',String(n).padStart(4,'0'),code];
    for(let i=1;i<=50;i++)roster.part1.push(row(i));
    for(let i=42;i<=89;i++)roster.part2.push(row(i));
    for(const [letter,n] of [['A',18],['B',21],['E',2]])for(let j=1;j<=n;j++){
        const code=letter+String(j).padStart(2,'0');
        if(code==='A16')continue;
        const i=roster.sold.length%28;
        roster.sold.push(row(i<3?i+1:87+i,code));
    }
    return {key:'K'.repeat(32),channel:'rtb-20261215',roster,
        tokens:{part1:'p1'.repeat(17),part2:'p2'.repeat(17),sold:'ss'.repeat(17)}};
}
function fixture({config=sample(),edit=()=>{},fail=()=>false}={}){
    const seen=[];
    const fetcher=async (url,opts)=>{
        seen.push({url,opts});
        if(fail())throw Error('provider '+url+opts.headers.Authorization);
        const i=Object.values(config.tokens).findIndex(t=>url.endsWith('/'+t));
        let payload={total_cash:914000};
        if(i!==-1){
            const cost=i===2?10000:5000,n=[50,48,40][i];
            payload={template_name:'RTB 1215 '+['1부 시청 당첨','2부 시청 당첨','낙찰 개체당 혜택'][i],
                product:{product_price:cost,product_name:'네이버페이 상품권 '+cost.toLocaleString('ko-KR')+'원권 (교환권)'},
                budget_type:'LIMITED',gift_budget_count:n,gift_sent_count:0,gift_stock_count:n,
                order_template_status:'ALIVE',start_at:'20261216000000',end_at:'20270101000000',
                bm_sender_name:'옹동2 RTB',mc_image_url:'https://example.org/img',mc_text:'provider secret'};
        }
        edit(payload,i);
        return {ok:true,json:async()=>payload};
    };
    const handler=createReview({hasAdminSession:req=>req.admin===true,fetcher,
        env:config?{CREO_GIFTBIZ_RTB_20261215:JSON.stringify(config)}:{},
        sendJson:(res,status,data)=>Object.assign(res,{status,data})});
    const get=async(params={},route=pathname)=>{
        const res={};
        const handled=await handler({method:'GET',headers:{},admin:true,...params},res,new URL(route,'https://example.org'));
        return {handled,...res};
    };
    return {get,seen};
}
test('gift review is session-only, read-only, and scoped to one round',async()=>{
    const {get,seen}=fixture();
    assert.equal((await get({admin:false,headers:{'x-creo-admin':'test'}})).status,401);
    for(const method of ['POST','DELETE','HEAD','PUT'])assert.equal((await get({method})).status,405);
    assert.equal((await get({},pathname+'?token=a')).status,403);
    assert.equal((await get({headers:{'sec-fetch-site':'cross-site'}})).status,403);
    assert.equal((await get({},pathname.replace('1215','1216'))).handled,false);
    assert.equal(seen.length,0);
    assert.equal((await fixture({config:null}).get()).status,503);
});
test('gift review counts repeated winners, hides three holds, exposes no secrets, and merges concurrent reads',async()=>{
    const {get,seen}=fixture();
    const [a,b]=await Promise.all([get(),get()]);
    assert.equal(a.status,200);assert.deepEqual(a,b);
    assert.equal(seen.length,4);
    assert.ok(seen.every(r=>r.opts.method==='GET'&&r.opts.redirect==='error'&&r.url.startsWith('https://gateway-giftbiz.kakao.com/openapi/giftbiz/v1/')&&!r.url.includes('/order')));
    assert.deepEqual(a.data.groups.map(g=>[g.count,g.people,g.sent]),[[50,50,0],[48,48,0],[40,28,0]]);
    assert.equal(a.data.totalPeople,114);assert.equal(a.data.cash,914000);
    assert.equal(a.data.groups.reduce((n,g)=>n+g.price*g.count,0),890000);
    assert.deepEqual(a.data.held.map(h=>h.code),['B223','B383','A16']);
    assert.ok(!a.data.groups[2].rows.some(r=>r.code==='A16'));
    for(const value of [sample().key,...Object.values(sample().tokens),'provider secret','example.org/img'])assert.ok(!JSON.stringify(a).includes(value));
    await get();assert.equal(seen.length,8);
});
test('gift review blocks duplicate references, invalid phones, template reuse, and held or duplicate lots',()=>{
    for(const edit of [
        c=>c.roster.part1[1]=c.roster.part1[0],
        c=>c.roster.part1[0][1]='unmasked',
        c=>c.roster.part2[1][2]='01000000000',
        c=>c.roster.sold[0][3]='A16',
        c=>c.roster.sold[0][3]=c.roster.sold[1][3],
        c=>c.roster.sold.pop(),c=>c.tokens.sold=c.tokens.part2,
        c=>c.channel='other'
    ]){
        const c=sample();edit(c);assert.throws(()=>parseCampaign(JSON.stringify(c)));
    }
});
test('gift review fails closed on provider mismatches and releases failed reads for later refresh',async()=>{
    for(const edit of [d=>d.gift_stock_count=51,d=>d.product.product_price=1,d=>d.template_name='swapped',
        d=>d.mc_image_url='',d=>d.budget_type='UNLIMITED',d=>d.end_at='20280101000000']){
        assert.equal((await fixture({edit:(d,i)=>{if(i===1)edit(d);}}).get()).status,502);
    }
    let unavailable=true;
    const {get}=fixture({fail:()=>unavailable});
    const response=await get();
    assert.equal(response.status,502);assert.ok(!JSON.stringify(response).includes(sample().key));
    unavailable=false;assert.equal((await get()).status,200);
    const expired=await fixture({edit:(d,i)=>{if(i===0)d.order_template_status='CLOSED';}}).get();
    assert.equal(expired.data.groups[0].active,false);
});
