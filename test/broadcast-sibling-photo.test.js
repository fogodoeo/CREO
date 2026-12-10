'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createVendorEntries}=require('../vendor-entries');
const {publicItem}=require('../platform-core');
const Summary=require('../public/broadcast-summary');
const Throne=require('../public/broadcast-throne');

test('uploaded sibling media reaches P2 with its name after private photo hydration',async()=>{
 const ref='/__entry_photo__/owner/media/hash/full.webp',url='/api/platform/entry-photo/owner/media/hash/full.webp?token=synthetic';
 const entries=createVendorEntries({}, {resolveMediaUrl:async value=>value===ref?url:value});
 const item={id:'synthetic-a06',name:'A06',vendorName:'가상 업체',attributes:{photo_sibling:ref,parents:[{role:'sibling',name:'동배 예시',media:[{url:ref}]}]}};
 const before=JSON.stringify(item),[hydrated]=await entries.hydrateItems('synthetic', [item]);
 const shown=publicItem(hydrated),parents=Summary.parentPhotos(shown);
 assert.deepEqual(parents,[{role:'sibling',label:'동배',name:'동배 예시',url}]);
 const html=Throne.render({page:2,now:0,state:{page2ParentsOn:true},channel:{},item:shown,parents});
 assert.ok(html.includes('data-layout-slot="p2-parents"'));assert.ok(html.includes('alt="동배 동배 예시"'));assert.ok(html.includes(url));
 assert.equal(JSON.stringify(item),before,'rendering never rewrites auction records');
});

test('missing or removed sibling media cannot revive a stale photo or expose private references',()=>{
 for(const url of ['/__entry_photo__/private','javascript:alert(1)','//invalid.example/photo']){
  const shown=publicItem({attributes:{photo_sibling:url}});
  assert.equal(shown.attributes.photo_sibling,'');assert.deepEqual(Summary.parentPhotos(shown),[]);
 }
 const removed=publicItem({attributes:{photo_sibling:'/old.webp',parents:[{role:'sibling',name:'removed',media:[]}]}});
 assert.equal(removed.attributes.photo_sibling,'');assert.deepEqual(Summary.parentPhotos(removed),[]);
 assert.deepEqual(Summary.parentPhotos(publicItem({attributes:{photo_sibling:'/legacy.webp',sibling_name:'기존 동배'}})),[{role:'sibling',label:'동배',name:'기존 동배',url:'/legacy.webp'}]);
});

test('changed sibling media is refreshed independently of sire and dam',()=>{
 const parents=[{role:'sire',name:'부',media:[{url:'/sire.webp'}]},{role:'dam',name:'모',media:[{url:'/dam.webp'}]},{role:'sibling',name:'동배',media:[{url:'/before.webp'}]}];
 const before=publicItem({attributes:{parents}});
 const after=publicItem({attributes:{parents:parents.map(p=>p.role==='sibling'?{...p,name:'새 동배',media:[{url:'/after.webp'}]}:p)}});
 assert.equal(after.attributes.photo_sire,before.attributes.photo_sire);assert.equal(after.attributes.photo_dam,before.attributes.photo_dam);
 assert.equal(after.attributes.photo_sibling,'/after.webp');assert.equal(after.attributes.photo_sibling_name,'새 동배');
 assert.equal(Summary.parentPhotos(after).find(p=>p.role==='sibling').name,'새 동배');
});
