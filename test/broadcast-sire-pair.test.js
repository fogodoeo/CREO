'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const {createVendorEntries}=require('../vendor-entries');
const {publicItem}=require('../platform-core');
const Summary=require('../public/broadcast-summary');
const Throne=require('../public/broadcast-throne');
const Preview=require('../public/broadcast-atelier-preview');
const Mobile=require('../public/broadcast-mobile-renderer');
const {checkoutItem}=require('../checkout-item-data');
const View=require('../public/checkout-item-view');

test('two sire pictures survive hydration, rotate on P2 and open as separate buyer pictures',async()=>{
 const ref='/__entry_photo__/owner/media/hash/full.webp',url='/api/platform/entry-photo/owner/media/hash/full.webp?token=synthetic';
 const entries=createVendorEntries({}, {resolveMediaUrl:async value=>value===ref?url:value});
 const item={id:'synthetic-a06',name:'A06',vendorName:'가상 업체',attributes:{morph_standard:'rtb-v1',parents:[
  {role:'sire',name:'부 예시',morph:'아잔틱',media:[{url:'/s1.webp'},{url:ref}]},
  {role:'dam',name:'모 예시',media:[{url:'/d.webp'}]}
 ]}};
 const before=JSON.stringify(item),[hydrated]=await entries.hydrateItems('synthetic',[item]);
 const shown=publicItem(hydrated),parents=Summary.parentPhotos(shown);
 assert.equal(shown.attributes.photo_sire_2,url);
 assert.deepEqual(parents,Summary.parentPhotos(hydrated));
 assert.deepEqual(parents.map(p=>p.url),['/s1.webp',url,'/d.webp']);
 assert.equal(parents[1].name,'부 예시');assert.equal(parents[1].morph,'아잔틱');
 const src=(html,selector)=>parseHTML('<html><body>'+html+'</body></html>').document.querySelector(selector).getAttribute('src');
 const throne=now=>src(Throne.render({page:2,now,state:{page2ParentsOn:true},channel:{},item:shown,parents}),'[data-layout-slot="p2-parents"] img');
 assert.deepEqual([0,4999,5000,10000,15000].map(throne),['/s1.webp','/s1.webp',url,'/d.webp','/s1.webp']);
 const d=Preview.data('material-rtb-signal');
 const rtb=now=>src(Mobile.render({page:2,now,material:'rtb-signal',channel:d.channel,item:d.items[0],bids:d.items[0].bidLog,
  terms:[],note:'',progress:d.itemProgress,parents,state:{...d.state,page2ParentRole:'sire',page2ParentsOn:true}}),'.mob-parent img');
 assert.deepEqual([0,5000,10000].map(rtb),['/s1.webp',url,'/s1.webp']);
 const photos=View.pictures(checkoutItem(hydrated),'https://test.local');
 assert.deepEqual(photos.filter(p=>p.group==='부').map(p=>p.url),['https://test.local/s1.webp','https://test.local'+url]);
 assert.equal(JSON.stringify(item),before);
});

test('removed, private, duplicate or extra sire pictures cannot reach the P2 rotation',()=>{
 const attributes={photo_sire:'/stale.webp',photo_sire_2:'/stale-2.webp'};
 for(const [media,privateRole,expected] of [
  [[],false,[]],[[{url:'/s.webp'},{url:'/s2.webp'}],true,[]],
  [[{url:'/s.webp'},{url:'/__entry_photo__/private'}],false,['/s.webp']],
  [[{url:'/s.webp'},{url:'/s.webp'},{url:'/third.webp'}],false,['/s.webp']]
 ]){
  const item={attributes:{...attributes,parents:[{role:'sire',media}],winnerOnlyPhotos:privateRole?['sire']:[]}};
  for(const source of [item,publicItem(item)])assert.deepEqual(Summary.parentPhotos(source).map(p=>p.url),expected);
 }
});
