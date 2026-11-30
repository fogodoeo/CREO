'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Layout=require('../public/broadcast-p4-layout');
const expected={brand:{x:50,y:32,width:26,fontScale:1},region:{x:50,y:48,width:28,fontScale:1},guests:{x:50,y:6,width:90,fontScale:1}};
const plain=value=>JSON.parse(JSON.stringify(value));

test('P4 starts with three independent placements and keeps guests at the top',()=>{
    assert.deepEqual(Layout.defaults,expected);assert.deepEqual(Layout.normalize(),expected);assert.deepEqual(Layout.fromState({}),expected);
    assert.equal(Layout.normalize().guests.y,6);assert.equal(Layout.normalize().guests.width,90);
    assert.ok(Object.isFrozen(Layout));assert.ok(Object.isFrozen(Layout.defaults));
    for(const id of Object.keys(expected))assert.ok(Object.isFrozen(Layout.defaults[id]));
});

test('editing one P4 layer leaves the other two at their own positions and sizes',()=>{
    for(const id of Object.keys(expected)){
        const edited={x:16.25,y:72.5,width:43.75,fontScale:1.6};
        const result=Layout.normalize({[id]:edited});
        for(const other of Object.keys(expected))assert.deepEqual(result[other],other===id?edited:expected[other]);
        const saved=Layout.fromState({page4Placements:result});assert.deepEqual(saved,result);
        const next=Layout.normalize({...saved,[id]:{...saved[id],x:0,y:100}});assert.equal(next[id].x,0);assert.equal(next[id].y,100);
        for(const other of Object.keys(expected).filter(key=>key!==id))assert.deepEqual(next[other],result[other]);
    }
});

test('P4 preserves valid fractional and zero values, clamps each field to its own range',()=>{
    const result=Layout.normalize({brand:{x:-10,y:120,width:1,fontScale:.1},region:{x:1000,y:-1,width:120,fontScale:20},guests:{x:'12.5',y:'0',width:'99.75',fontScale:'1.25'}});
    assert.deepEqual(result,{brand:{x:0,y:100,width:4,fontScale:.5},region:{x:100,y:0,width:100,fontScale:2},guests:{x:12.5,y:0,width:99.75,fontScale:1.25}});
    assert.deepEqual(Layout.normalize({brand:{x:0,y:0,width:4,fontScale:.5}}).brand,{x:0,y:0,width:4,fontScale:.5});
});

test('partial, null and non-finite values fall back per layer without admitting unknown data',()=>{
    for(const input of [undefined,null,[],42,'invalid'])assert.deepEqual(Layout.normalize(input),expected);
    for(const value of [null,'',undefined,NaN,Infinity,-Infinity,'not-a-number']){
        const result=Layout.normalize({brand:{x:value,y:value,width:value,fontScale:value},region:null,guests:[]});assert.deepEqual(result,expected);
    }
    const input=JSON.parse('{"brand":{"x":25,"z":99,"color":"red","__proto__":{"polluted":true}},"logo":{"x":88},"__proto__":{"polluted":true}}');
    const result=Layout.normalize(input);assert.deepEqual(Object.keys(result),['brand','region','guests']);assert.deepEqual(Object.keys(result.brand),['x','y','width','fontScale']);assert.equal(result.brand.x,25);assert.equal({}.polluted,undefined);
});

test('normalizing is pure, outputs are fresh and mutating one result cannot alter defaults or another layer',()=>{
    const input=structuredClone(expected);for(const layer of Object.values(input))Object.freeze(layer);Object.freeze(input);
    const first=Layout.normalize(input),second=Layout.normalize(input);first.brand.x=1;first.guests.width=5;
    assert.deepEqual(input,expected);assert.deepEqual(second,expected);assert.deepEqual(Layout.normalize(),expected);
    for(const id of Object.keys(expected)){assert.notEqual(first[id],input[id]);assert.notEqual(first[id],second[id]);}
    assert.notEqual(first.brand,first.region);assert.notEqual(first.region,first.guests);
});

test('explicit independent placements take precedence over legacy center values, including partial maps',()=>{
    const legacy={page4CenterX:5,page4CenterY:10,page4CenterWidth:80,page4FontScale:2};
    assert.deepEqual(Layout.fromState({...legacy,page4Placements:{}}),expected);
    assert.deepEqual(Layout.fromState({...legacy,page4Placements:{brand:{x:0},guests:{y:9}}}),{brand:{...expected.brand,x:0},region:expected.region,guests:{...expected.guests,y:9}});
    const full={brand:{x:20,y:30,width:40,fontScale:.8},region:{x:70,y:55,width:25,fontScale:1.2},guests:{x:50,y:6,width:95,fontScale:1.1}};
    assert.deepEqual(Layout.fromState({...legacy,page4Placements:full}),full);
});

test('legacy center settings migrate brand and region with +/-8 offsets while guests retain the top strip',()=>{
    const state={page4CenterX:60,page4CenterY:42,page4CenterWidth:30,page4FontScale:1.4},before=structuredClone(state);
    assert.deepEqual(Layout.fromState(state),{brand:{x:60,y:34,width:30,fontScale:1.4},region:{x:60,y:50,width:30,fontScale:1.4},guests:expected.guests});assert.deepEqual(state,before);
    assert.deepEqual(Layout.fromState({page4CenterX:0}),{brand:{x:0,y:34,width:24,fontScale:1},region:{x:0,y:50,width:24,fontScale:1},guests:expected.guests});
    for(const invalid of [null,[],false])assert.deepEqual(Layout.fromState({...state,page4Placements:invalid}),Layout.fromState(state));
    assert.deepEqual(Layout.fromState({page4CenterY:0}).brand.y,0);assert.deepEqual(Layout.fromState({page4CenterY:0}).region.y,8);
    assert.deepEqual(Layout.fromState({page4CenterY:100}).brand.y,92);assert.deepEqual(Layout.fromState({page4CenterY:100}).region.y,100);
    assert.deepEqual(Layout.fromState({page4CenterY:null,page4CenterWidth:'',page4FontScale:NaN}),{brand:{x:50,y:34,width:24,fontScale:1},region:{x:50,y:50,width:24,fontScale:1},guests:expected.guests});
});

test('browser UMD and server normalization share the same transforms without DOM, network or storage',()=>{
    const context={};vm.runInNewContext(fs.readFileSync(require.resolve('../public/broadcast-p4-layout'),'utf8'),context);
    const browser=context.CreoP4Layout;assert.ok(browser);
    const state={page4Placements:{brand:{x:-2,y:11,width:50,fontScale:1.25},region:{x:105,y:20,width:9,fontScale:.2},guests:{x:50,y:6,width:80,fontScale:1.1}}};
    assert.deepEqual(plain(browser.fromState(state)),Layout.fromState(state));assert.deepEqual(plain(browser.normalize()),expected);
    assert.deepEqual(Object.keys(context),['CreoP4Layout']);
});
