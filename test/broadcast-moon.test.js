'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const {parseHTML} = require('linkedom');
const Moon = require('../public/broadcast-moon');
const Throne = require('../public/broadcast-throne');
const Preview = require('../public/broadcast-atelier-preview');
const sample = {page:2, channel:{id:'clab-20270107',name:'씨랩',shippingDefaults:{deliverySchedule:{auctionDate:'2027-01-07'}}},
  state:{mode:'live'},item:{id:'A',name:'A01',vendorName:'달빛게코',soldPrice:350000},
  bids:[{name:'별빛 <img onerror="bad()">',amount:35}],traits:[{text:'암컷'}],terms:['시작가 5만원','입찰단위 1만원'],
  parents:[{label:'부',name:'별이',url:'/parent.webp'}],now:0,soldEnabled:true,
  buyerLeaders:{amount:[{name:'하늘',total:150000}],count:[{name:'하늘',count:1}]},
  progress:{current:8,total:40,completed:7}};
function markup(m) {
  const {document}=parseHTML('<html><body>'+Throne.render(m)+'</body></html>');
  Moon.decorate(document.body,m);
  return document.body;
}
function setup() {
  const {document,window}=parseHTML('<html><body><main id="stage"></main></body></html>');
  const stage=document.getElementById('stage'),calls=[],warnings=[];
  const motion=new window.EventTarget();
  window.matchMedia=()=>motion;
  const proto=window.HTMLElement.prototype,original=proto.animate;
  proto.animate=function(keyframes,options){
    const a={el:this,keyframes,options,cancelled:false,cancel(){this.cancelled=true;this.oncancel?.();}};
    calls.push(a);return a;
  };
  const ctx=vm.createContext({document,window:{CreoBroadcastMoon:Moon},stage,console:{warn:m=>warnings.push(m)}});
  const html=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
  vm.runInContext(html.slice(html.indexOf('const renderSources='),html.indexOf('const contributionCounters=')),ctx);
  const show=m=>ctx.reconcileStage(Throne.render(m),undefined,m);
  return {stage,show,calls,window,motion,warnings,ctx,dispose(){Moon.sync(stage,null);if(original)proto.animate=original;else delete proto.animate;}};
}

test('moon is limited to the one C-LAB date and its isolated sample',()=>{
  for(const id of ['clab-1210','clab-20270108','clab-202701070','atelier-preview','']) {
    const m={...sample,channel:{id}},body=markup(m);
    assert.equal(body.querySelector('.clab-moon,.cm-turn'),null);
    assert.equal(body.querySelectorAll('.th-bid-box').length,4);
  }
  const before=JSON.stringify(sample),body=markup(sample),first=body.innerHTML;
  Moon.decorate(body,sample);
  assert.equal(body.innerHTML,first);
  assert.equal(JSON.stringify(sample),before);
  assert.equal(body.querySelector('.cm-sample,img[onerror]'),null);
  assert.equal(body.querySelector('.th-bid-name').textContent,sample.bids[0].name);
  assert.equal(body.querySelector('.th-bid-name').title,sample.bids[0].name);
  assert.equal(body.querySelector('.th-parent img').getAttribute('src'),'/parent.webp');
  assert.equal(body.querySelectorAll('.th-bid-box').length,4);
  assert.equal(body.querySelectorAll('.cm-turn[aria-hidden="true"] img[alt=""]').length,5);
  assert.equal(body.querySelector('.cm-track').style.getPropertyValue('--cm-caught'),'17.5%');
  assert.equal(body.querySelector('.cm-track').hasAttribute('aria-hidden'),false);
});
test('the real host and date render dynamically with no injected placeholders',()=>{
  const m={...sample,page:1,state:{hostName1:'달빛',hostRole1:'진행',hostName2:'별이',hostName3:'해님'}};
  const p=markup(m);
  assert.equal(p.querySelector('.th-program time').textContent,'1월 7일 목요일');
  assert.equal(p.querySelector('.cm-wordmark').alt,'씨랩');
  assert.equal(p.querySelectorAll('.cm-trio .cm-host-pin').length,3);
  assert.equal(p.querySelector('.th-host strong').textContent,'달빛');
  const off=markup({...m,progress:null,state:{...m.state,page1HostsOn:false}});
  assert.equal(off.querySelector('.th-host,.th-progress,.cm-host-pin'),null);
  assert.equal(off.querySelector('strong').textContent,'새해 첫 입찰');
});
test('standby, hidden toggles, empty leaders and quiz do not expose previous data',()=>{
  const empty=markup({...sample,item:null,progress:null});
  assert.equal(empty.querySelector('.th-identity,.th-bids,.th-parent,.th-progress'),null);
  assert.equal(empty.querySelector('.th-waiting h1').textContent,'첫 경매 준비 중');
  assert.ok(empty.querySelector('.cm-thread .cm-star'));
  const off=markup({...sample,state:{page2InfoOn:false,page2ParentsOn:false,page2BiddersOn:false,page2ProgressOn:false}});
  assert.equal(off.querySelector('.th-slot,.cm-turn'),null);
  const none=markup({...sample,page:3,buyerLeaders:{}});
  assert.equal(none.querySelectorAll('.cm-board-wait').length,1);
  assert.equal(none.querySelector('.th-buyer-entry'),null);
  assert.equal(markup({...sample,page:3,state:{page3On:false}}).querySelector('.cm-peek,.th-slot'),null);
  const quiz=markup({...sample,page:3,state:{quizOn:true,quizQuestion:'어떤 과일?'}});
  assert.ok(quiz.querySelector('.cm-board-host'));
  assert.equal(quiz.querySelector('.th-quiz h2').textContent,'어떤 과일?');
  assert.equal(quiz.querySelector('.th-buyer-card'),null);
});
test('initial snapshot, same amount, refunds and cross-lot updates cannot replay awards',()=>{
  const normal=Moon.snapshot(sample),sold={...normal,mode:'sold'};
  assert.deepEqual(Moon.changes(null,sold),[]);
  assert.deepEqual(Moon.changes(normal,normal),[]);
  assert.deepEqual(Moon.changes(normal,{...normal,value:34}),[]);
  assert.deepEqual(Moon.changes(normal,{...normal,value:37}),['live']);
  assert.deepEqual(Moon.changes(normal,{...normal,lot:'B',value:50}),['lot']);
  assert.deepEqual(Moon.changes(normal,sold),['sold']);
  assert.deepEqual(Moon.changes(sold,sold),[]);
  assert.deepEqual(Moon.changes(sold,normal),['lot']);
  assert.deepEqual(Moon.changes(normal,{...sold,lot:'B'}),[]);
  assert.deepEqual(Moon.changes(normal,{...normal,mode:'standby',lot:undefined}),['wait']);
  const p3={...normal,page:3};
  assert.deepEqual(Moon.changes(p3,{...p3,countLeader:'달빛'}),['count']);
  assert.deepEqual(Moon.changes(p3,{...p3,count:2,amount:160000}),['amount','count']);
  assert.deepEqual(Moon.changes(p3,{...p3,count:0,amount:0}),[]);
  assert.equal(Moon.snapshot({...sample,bids:[{isQuiz:true,amount:90}]}).value,0);
});
test('new bid animates only its own pin, retaining parent, info, and the item slot',t=>{
  const f=setup();t.after(()=>f.dispose());
  f.show(sample);
  const parent=f.stage.querySelector('.th-parent'),info=f.stage.querySelector('.th-info');
  const previous=f.calls.length;
  assert.ok(previous);
  f.show(sample);
  assert.equal(f.calls.length,previous);
  const updated={...sample,bids:[{name:'크레별',amount:37}]};
  f.show(updated);
  assert.equal(f.stage.querySelector('.th-parent'),parent);
  assert.equal(f.stage.querySelector('.th-info'),info);
  assert.equal(f.stage.querySelector('.th-bid-value').textContent,'37만원');
  const added=f.calls.slice(previous);
  assert.ok(added.length);
  assert.ok(added.every(a=>a.el.closest('[data-bid-metric="live"]')));
  const frames=added.find(a=>a.el.matches('.cm-frames')).keyframes;
  assert.equal(new Set(frames.map(x=>x.transform)).size,40);
  assert.equal(frames[40].transform,frames[0].transform);
  const after=f.calls.length;
  f.show({...updated,state:{...updated.state,page2Ticker:'테스트'}});
  assert.equal(f.calls.length,after);
  f.show({...sample,page:2,state:{mode:'sold'}});
  assert.ok(f.stage.querySelector('.cm-prize'));
  assert.ok(f.calls.slice(after).every(a=>a.el.closest('.cm-prize')));
  const sold=f.calls.length;
  f.show({...sample,state:{mode:'sold'}});
  assert.equal(f.calls.length,sold);
  f.show({...sample,channel:{id:'clab-1210'}});
  assert.equal(f.stage.querySelector('.clab-moon,.cm-frames'),null);
  assert.ok(f.calls.every(a=>a.cancelled));
  assert.deepEqual(f.warnings,[]);
});
test('motion is suppressed in editor, hidden source and reduced motion, without losing numbers',t=>{
  const f=setup();t.after(()=>f.dispose());
  f.show({...sample,editor:true});
  assert.equal(f.calls.length,0);
  const update=amount=>f.show({...sample,bids:[{name:'봄',amount}]});
  update(40);
  assert.ok(f.calls.length>0);
  const n=f.calls.length;
  f.motion.matches=true;
  f.motion.dispatchEvent(new f.window.Event('change'));
  assert.ok(f.calls.every(a=>a.cancelled));
  update(41);
  assert.equal(f.calls.length,n);
  f.motion.matches=false;
  f.window.dispatchEvent(new f.window.CustomEvent('obsSourceVisibleChanged',{detail:{visible:false}}));
  update(42);
  assert.equal(f.calls.length,n);
  assert.equal(f.stage.querySelector('.th-bid-value').textContent,'42만원');
  f.window.dispatchEvent(new f.window.CustomEvent('obsSourceVisibleChanged',{detail:{visible:true}}));
  update(42);
  assert.equal(f.calls.length,n);
  update(43);
  assert.ok(f.calls.length>n);
  assert.deepEqual(f.warnings,[]);
});
test('artwork failure leaves a normal usable broadcast in place',t=>{
  const f=setup();t.after(()=>f.dispose());
  f.ctx.window.CreoBroadcastMoon={decorate(){throw Error('asset failure')},sync(){throw Error('animation failure')}};
  f.show(sample);
  assert.equal(f.stage.querySelector('.th-bid-value').textContent,'35만원');
  assert.equal(f.stage.querySelector('.th-parent img').getAttribute('src'),'/parent.webp');
  assert.equal(f.warnings.length,2);
});
test('dedicated studio preview stays synthetic and leaves other sample channels untouched',()=>{
  const query=new URLSearchParams('page=2&edition=clab-20270107');
  const data=Preview.data('material-clab-throne',query);
  assert.equal(data.channel.id,'atelier-preview');
  assert.equal(data.channel.moonPreview,true);
  assert.ok(data.items.every(i=>i.channelId==='atelier-preview'));
  assert.ok(markup({...sample,channel:data.channel}).querySelector('.cm-sample'));
  assert.equal(Preview.data('material-clab-throne').channel.moonPreview,undefined);
  assert.equal(Preview.data('material-grand-palace',query).channel.moonPreview,undefined);
  query.set('previewCase','empty');
  assert.equal(Preview.data('material-clab-throne',query).items.length,0);
});
