'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
const context=vm.createContext({esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')});
context.CreoBroadcastIdentity=require('../public/broadcast-identity');
vm.runInContext(source.slice(source.indexOf('function bidSortValue('),source.indexOf('function pageTwoProgress(')),context);
const rows=item=>context.pageTwoBidRows(item),render=(item,state={})=>context.pageTwoBidders(item,state);
test('only the highest two distinct bidders are shown, without changing bid history',()=>{
    const item={bidLog:[{name:'민수',bidder_key:'a',amount:10},{name:'지수',bidder_key:'b',amount:15},{name:'민수',bidder_key:'a',amount:20},{name:'서준',bidder_key:'c',amount:18}]};
    const before=JSON.stringify(item);
    assert.deepEqual(Array.from(rows(item),row=>[row.key,row.amount]),[['a',20],['c',18]]);
    const html=render(item);assert.equal((html.match(/class="live-bid-row/g)||[]).length,2);
    assert.ok(!html.includes('지수'));assert.equal(JSON.stringify(item),before);
});
test('empty state shows one waiting message; one bidder has no empty second row',()=>{
    for(const item of [{},{bidLog:[]}]){
        const html=render(item);assert.equal((html.match(/class="live-bid-row/g)||[]).length,1);
        assert.equal((html.match(/입찰 대기/g)||[]).length,1);assert.ok(!html.includes('—'));
    }
    const single=render({bidLog:[{name:'민수',amount:12}]});
    assert.equal((single.match(/class="live-bid-row/g)||[]).length,1);assert.ok(!single.includes('입찰 대기'));assert.ok(!single.includes('data-rank="2"'));
    assert.ok(!render({bidLog:[]}).includes('민수'));
    assert.equal(render({bidLog:[{name:'민수',amount:12}]},{page2BiddersOn:false}),'');
});
test('rank changes, equal bids, quiz answers and opacity retain their behavior',()=>{
    const item={bidLog:[{name:'가',amount:10,timestamp:'2026-09-17T10:00:00Z'},{name:'나',amount:10,timestamp:'2026-09-17T10:01:00Z'}]};
    assert.equal(rows(item)[0].name,'나');
    item.bidLog.push({name:'가',amount:11});assert.equal(rows(item)[0].name,'가');
    assert.ok(render({bidLog:[{name:'정답자',amount:1,isQuiz:true}]},{page2BiddersOpacity:0}).includes('정답!'));
    assert.ok(render(item,{page2BiddersOpacity:0}).includes('--bidders-opacity:0'));
});
test('bidder names are escaped in content and titles',()=>{
    const html=render({bidLog:[{name:'<img src=x onerror="alert(1)">',amount:5}]});
    assert.ok(!html.includes('<img'));assert.ok(html.includes('&quot;'));assert.ok(html.includes('5만'));
});

test('P2 displays slash separators and repeated whitespace as one space',()=>{
    const {parseHTML}=require('linkedom');
    for(const name of ['민수/경기','민수//경기','민수///경기',' / 민수 / /  경기 / ','민수／／경기','민수\t/\n 경기','민수   경기']){
        const item={bidLog:[{name,bidder_key:'same-bidder',amount:12}]},before=JSON.stringify(item);
        const row=rows(item)[0],node=parseHTML(render(item)).document.querySelector('.live-bid-name');
        assert.equal(row.name,'민수 경기',name);
        assert.equal(node.textContent,'민수 경기');
        assert.equal(node.getAttribute('title'),'민수 경기');
        assert.equal(node.style.getPropertyValue('--bid-name-units'),'5');
        assert.equal(row.key,'same-bidder');
        assert.equal(JSON.stringify(item),before);
    }
});

test('display cleanup preserves bidder identity and highest-bid ordering',()=>{
    const item={bidLog:[{name:'민수/경기',amount:10},{name:'민수 경기',amount:20},{name:'민수/경기',amount:30}]};
    assert.deepEqual(Array.from(rows(item),row=>[row.key,row.name,row.amount]),[
        ['민수/경기','민수 경기',30],['민수 경기','민수 경기',20]
    ]);
});

test('multiple slash-separated name parts remain visible and separator-only names have a fallback',()=>{
    assert.equal(rows({bidLog:[{name:'크레집사 / 민수 /// 경기 / 수원',amount:5}]})[0].name,'크레집사 민수 경기 수원');
    assert.equal(rows({bidLog:[{name:' / ／ / ',bidder_key:'member',amount:5}]})[0].name,'입찰자');
});

test('P2 uses the same private-safe name for the text and title without displaying an internal key',()=>{
    const {parseHTML}=require('linkedom');
    const item={bidLog:[
        {name:'구미 / / [가상게코] 예시 // 010둘둘0',region:'구미시',bidder_key:'u1',amount:15},
        {name:'010둘둘0',bidder_key:'u2',amount:23},
        {name:'',bidder_key:'u3',amount:31}
    ]};
    const check=()=>Array.from(parseHTML(render(item)).document.querySelectorAll('.live-bid-name'),
        node=>[node.textContent,node.getAttribute('title')]);
    assert.deepEqual(check(),[['입찰자','입찰자'],['입찰자','입찰자']]);
    item.bidLog[0].amount=40;
    assert.deepEqual(check()[0],['[가상게코] 예시 구미','[가상게코] 예시 구미']);
    assert.doesNotMatch(render(item),/010둘둘0/);
});
