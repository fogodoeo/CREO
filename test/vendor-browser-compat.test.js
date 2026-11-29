'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const shell=fs.readFileSync(require.resolve('../public/vendor-portal-shell.js'),'utf8');
const access=fs.readFileSync(require.resolve('../public/vendor-access.js'),'utf8');
function fixture(native){
 const timers=[],requests=[],signalType={...(native?{timeout:native}:{})};
 const context={global:{AbortSignal:signalType,AbortController},AbortSignal:signalType,AbortController,DOMException,Number,TypeError,RangeError,
  setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},
  state:{csrfToken:'isolated-csrf'},fetch:async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({authenticated:true})}}};
 vm.createContext(context);
 // Execute the real compatibility bootstrap, before any portal DOM is required.
 vm.runInContext(shell.slice(shell.indexOf(" 'use strict';"),shell.indexOf(' const sections=')),context);
 vm.runInContext(access.slice(access.indexOf(' async function request('),access.indexOf(' async function run(')),context);
 return {context,timers,requests,call:()=>vm.runInContext("request('kakao',{remember:true})",context)};
}
test('vendor login works when a browser has AbortController but no AbortSignal.timeout',async()=>{
 const f=fixture();assert.deepEqual(await f.call(),{authenticated:true});
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].url,'/api/platform/vendor-access/kakao');
 assert.equal(f.requests[0].options.credentials,'same-origin');
 assert.equal(f.requests[0].options.headers['x-vendor-csrf'],'isolated-csrf');
 assert.equal(f.requests[0].options.signal.aborted,false);
 assert.equal(f.timers[0].ms,20000);f.timers[0].fn();assert.equal(f.requests[0].options.signal.aborted,true);
 assert.equal(f.requests[0].options.signal.reason.name,'TimeoutError');
});
test('a supported native timeout is preserved',async()=>{
 const signal=new AbortController().signal,calls=[];
 const native=ms=>{calls.push(ms);return signal;},f=fixture(native);await f.call();
 assert.equal(f.context.AbortSignal.timeout,native);assert.equal(f.requests[0].options.signal,signal);
 assert.deepEqual(calls,[20000]);assert.equal(f.timers.length,0);
});
test('compatibility timeout rejects invalid delays instead of scheduling uncontrolled timers',()=>{
 const f=fixture();for(const ms of [-1,Infinity,NaN,2147483648])assert.throws(()=>f.context.AbortSignal.timeout(ms),RangeError);
 assert.equal(f.timers.length,0);
});
