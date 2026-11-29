'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const OperationChannel=require('../public/operation-channel'),ChannelRuntime=require('../public/channel-runtime');
const html=fs.readFileSync(require.resolve('../public/shipping.html'),'utf8');
const source=html.slice(html.indexOf('        async function loadShippingItems()'),html.indexOf('        let shippingRefreshRevision'));
function page(operation,api){
    const context=vm.createContext({shippingOperation:operation,CreoPlatform:{api},SHIPPING_CHANNEL_ID:'synthetic',registeredShippingVendors:[]});
    vm.runInContext(source,context);return context;
}

test('current and archived shipping reuse their round workspace, retaining unsold and inactive vendor settings',async t=>{
    const previous=global.CreoPlatform;t.after(()=>{global.CreoPlatform=previous;});
    const channel={id:'synthetic',dataAdapter:'platform'},calls=[];
    const vendors=[{id:'v1',name:'판매 업체',shippingFeeMode:'shared'},{id:'v2',name:'출품 전 업체',active:true},{id:'v3',name:'이전 업체',active:false,bankAccount:'synthetic-only'}];
    const workspace={vendors,shipments:[],items:[{id:'now',vendorId:'v1',status:'sold',soldPrice:100000},{id:'old',vendorId:'v3',status:'sold',soldPrice:200000,auctionArchiveId:'round-old'}],archivedItems:[]};
    const before=structuredClone(workspace);
    global.CreoPlatform={api:async path=>{calls.push(path);return structuredClone(workspace);}};
    const adapters=require('../public/channel-adapters');
    for(const [archiveId,expectedId] of [['','now'],['round-old','old']]){
        const operation=OperationChannel.create({channelId:'synthetic',archiveId,runtime:ChannelRuntime,client:{api:async()=>({channel})},adapters});
        const f=page(operation,async()=>{throw Error('Duplicate full workspace request');});
        const rows=await f.loadShippingItems();assert.deepEqual(rows.map(row=>row.id),[expectedId]);
        assert.deepEqual(f.registeredShippingVendors,vendors);assert.equal(f.registeredShippingVendors,operation.context.workspace.vendors);
        const repeated=await f.loadShippingItems();assert.deepEqual(repeated,rows);
    }
    assert.deepEqual(calls,['channels/synthetic/workspace?scope=round','channels/synthetic/workspace?scope=round','channels/synthetic/workspace?scope=round&archive=round-old','channels/synthetic/workspace?scope=round&archive=round-old']);
    assert.deepEqual(workspace,before);
});

test('legacy or unsupported workspace context preserves the full vendor fallback and read failures retain previous vendors',async()=>{
    for(const operation of [
        {channel:{dataAdapter:'legacy-cdcup'},context:{workspace:{vendors:[{id:'not-platform-settings'}]}}},
        {channel:{dataAdapter:'platform'},context:{workspace:{items:[]}}}
    ]){
        const rows=[{row:7}],vendors=[{id:'registered',name:'기존 등록 업체'}],calls=[];let failed=false;
        operation.loadShippingItems=async()=>{if(failed)throw Error('Read unavailable');return rows;};
        const f=page(operation,async path=>{calls.push(path);return {vendors};});
        assert.equal(await f.loadShippingItems(),rows);assert.equal(f.registeredShippingVendors,vendors);
        assert.deepEqual(calls,['channels/synthetic/workspace?includeArchived=1']);
        failed=true;await assert.rejects(f.loadShippingItems(),/Read unavailable/);assert.equal(f.registeredShippingVendors,vendors);assert.equal(calls.length,1);
    }
});
