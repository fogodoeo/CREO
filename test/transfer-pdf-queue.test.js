'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createPdfQueue}=require('../transfer-pdf-queue');

function fixture(options={}) {
    const workers=[];
    function spawn() {
        const w=new EventEmitter();
        Object.assign(w,{
            posted:[],ref(){},unref(){},postMessage(msg){w.posted.push(msg);},
            async terminate(){w.stopped=true;},
            reply(i,extra={}){w.emit('message',{id:w.posted[i].id,ok:true,bytes:Buffer.from('%PDF synthetic'),...extra});}
        });
        workers.push(w);
        return w;
    }
    return {run:createPdfQueue({capacity:2,spawn,...options}),workers};
}
test('one PDF worker coalesces in-flight duplicates, preserves FIFO and rejects excess work without retaining output',async()=>{
    const {run,workers}=fixture();
    const input={name:'private'};
    const a=run('render',input),b=run('render',{name:'private'}),c=run('validate',input);
    input.name='mutated after enqueue';
    const w=workers[0];
    assert.equal(workers.length,1);
    assert.equal(w.posted.length,1);
    await assert.rejects(run('render',{name:'third'}),{status:503});
    w.reply(0);
    assert.equal((await a).toString(),'%PDF synthetic');
    assert.deepEqual(await a,await b);
    assert.equal(w.posted[1].operation,'validate');
    assert.equal(w.posted[1].input.name,'private');
    w.reply(1,{ok:false,validation:'유효하지 않은 필드'});
    await assert.rejects(c,{status:422,message:'유효하지 않은 필드'});
    const again=run('render',{name:'private'});
    assert.equal(w.posted.length,3);
    w.reply(2);
    assert.equal((await again).length,14);
});
test('a worker crash, a late reply or invalid bytes cannot leak another request or poison a later run',async()=>{
    const {run,workers}=fixture();
    const a=run('render',{a:1}),b=run('render',{b:1});
    const failure=assert.rejects(a,e=>e.status===503&&!e.message.includes('private'));
    workers[0].emit('error',Error('private details'));
    await failure;
    assert.ok(workers[0].stopped);
    assert.equal(workers.length,2);
    workers[0].reply(0,{bytes:Buffer.from('wrong')});
    workers[0].emit('exit',1);
    workers[1].reply(0);
    assert.equal((await b).toString(),'%PDF synthetic');
    const bad=run('render',{a:1});
    workers[1].reply(1,{bytes:new Uint8Array()});
    await assert.rejects(bad,{status:503});
    const good=run('validate',{});
    workers[2].reply(0);
    await good;
});
test('the deadline includes queue wait, failed spawns recover, idle workers are released',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    let now=0;
    const {run,workers}=fixture({clock:()=>now,deadlineMs:50,idleMs:100});
    const a=assert.rejects(run('validate',{n:1}),{status:503});
    const b=assert.rejects(run('render',{n:2}),{status:503});
    now=50;
    t.mock.timers.tick(50);
    await Promise.all([a,b]);
    assert.equal(workers.length,1);
    assert.equal(workers[0].stopped,true);
    const accepted=run('validate',{n:2});
    workers[1].reply(0);
    await accepted;
    t.mock.timers.tick(100);
    assert.equal(workers[1].stopped,true);
    const failing=createPdfQueue({spawn:()=>{throw Error('internal');}});
    await assert.rejects(failing('render',{}),{status:503});
});
