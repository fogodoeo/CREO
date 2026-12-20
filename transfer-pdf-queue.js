'use strict';
const {Worker}=require('node:worker_threads');
const {createHash}=require('node:crypto');

const unavailable = () => Object.assign(new Error('신고서 처리에 시간이 걸리고 있어요. 잠시 후 다시 시도해 주세요.'),{status:503});

// A single lazy worker shares font assets, leaves the auction event loop free,
// and bounds CPU/memory even if many people finish checkout at the same time.
// Coalesce only identical, already-authorized inputs while they are in flight.
// No names, signatures, rendered files or identifiers are retained as a cache.
function createPdfQueue({
    spawn=()=>new Worker(require.resolve('./transfer-pdf'),{env:{}}),
    capacity=24, deadlineMs=15000, idleMs=60000, clock=Date.now
}={}) {
    let worker=null,active=null,sequence=0,timer,idle;
    const waiting=[],pending=new Map();
    function stop() {
        clearTimeout(idle);
        const old=worker;
        worker=null;
        if (old) old.terminate().catch(()=>{});
    }
    function complete(error,value) {
        clearTimeout(timer);
        const job=active;
        active=null;
        pending.delete(job.key);
        if (error) job.reject(error);
        else job.resolve(value);
        pump();
    }
    function failWorker(w) {
        if (worker!==w) return;
        stop();
        if (active) complete(unavailable());
    }
    function connect() {
        const w=spawn();
        w.on('message',msg=>{
            if (w!==worker || !active || msg?.id!==active.id) return;
            if (!msg.ok) return complete(msg.validation?
                Object.assign(new Error(msg.validation),{status:422}):unavailable());
            if (active.operation==='validate') return complete();
            if (!(msg.bytes instanceof Uint8Array) || msg.bytes.length<5) return failWorker(w);
            complete(null,Buffer.from(msg.bytes.buffer,msg.bytes.byteOffset,msg.bytes.byteLength));
        });
        w.once('error',()=>failWorker(w));
        w.once('exit',()=>failWorker(w));
        w.once('messageerror',()=>failWorker(w));
        return w;
    }
    function pump() {
        if (active) return;
        clearTimeout(idle);
        if (!waiting.length) {
            if (worker) {
                worker.unref();
                idle=setTimeout(stop,idleMs);
                idle.unref();
            }
            return;
        }
        active=waiting.shift();
        const remaining=active.until-clock();
        if (remaining<=0) return complete(unavailable());
        try {
            worker ||= connect();
            const w=worker;
            w.ref();
            const {id,operation,input}=active;
            timer=setTimeout(()=>failWorker(w),remaining);
            w.postMessage({id,operation,input});
        } catch {
            stop();
            complete(unavailable());
        }
    }
    return async function run(operation,input) {
        const key=createHash('sha256').update(operation).update(JSON.stringify(input)).digest('base64url');
        if (pending.has(key)) return pending.get(key);
        if (pending.size>=capacity) throw unavailable();
        const snapshot=structuredClone(input);
        const job={id:++sequence,operation,key,input:snapshot,until:clock()+deadlineMs};
        const promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));
        pending.set(key,promise);
        waiting.push(job);
        pump();
        return promise;
    };
}
module.exports={createPdfQueue};
