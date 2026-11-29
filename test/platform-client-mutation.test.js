'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const client=fs.readFileSync(require.resolve('../public/platform-client.js'),'utf8'),bridge=fs.readFileSync(require.resolve('../public/operator-embed.js'),'utf8');
function fixture(){
 const {document,window}=parseHTML('<html><head></head><body></body></html>'),messages=[],requests=[];
 window.frameElement={id:'operator-frame'};window.parent={location:{pathname:'/main'},postMessage:(data,origin)=>messages.push({data,origin})};
 window.location={origin:'https://test',href:'https://test/organizer-shipping.html?channel=alpha',pathname:'/organizer-shipping.html',search:'?channel=alpha'};
 const scope={window,document,location:window.location,URL,URLSearchParams,MutationObserver:window.MutationObserver,sessionStorage:{getItem:()=> 'session'},fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))};
 vm.createContext(scope);vm.runInContext(client,scope);vm.runInContext(bridge,scope);
 return {window,messages,requests,api:window.CreoPlatform.api,reply(index,ok=true){requests[index].resolve({ok,status:ok?200:409,json:async()=>ok?{ok:true,privateValue:'must-not-be-posted'}:{error:'conflict'}});}};
}

test('successful channel mutations notify the parent only after the response, with no private payload',async()=>{
 const f=fixture();
 for(const method of ['POST','PUT','PATCH','DELETE']){
  const index=f.requests.length,before=f.messages.length,pending=f.api('/channels/alpha/items?archive=old',{method,body:'{}'});
  assert.equal(f.messages.length,before,'Submission itself is not confirmation');f.reply(index);await pending;
  assert.deepEqual(JSON.parse(JSON.stringify(f.messages.at(-1))),{data:{type:'creo:operator-data-changed',channelId:'alpha'},origin:'https://test'});
  assert.equal(f.messages.length,before+1);
 }
});

test('reads, rejected writes and non-channel POSTs do not publish mutation completion',async()=>{
 const f=fixture();
 const read=f.api('channels/alpha/items');f.reply(0);await read;
 const fail=f.api('channels/alpha/items',{method:'PUT',body:'{}'});f.reply(1,false);await assert.rejects(fail,/conflict/);
 const access=f.api('organizer-access',{method:'POST',body:'{}'});f.reply(2);await access;
 assert.deepEqual(f.messages,[]);
});
