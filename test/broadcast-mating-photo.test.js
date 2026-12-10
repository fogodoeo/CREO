'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createVendorEntries}=require('../vendor-entries');
const {publicItem}=require('../platform-core');
const Summary=require('../public/broadcast-summary'),Throne=require('../public/broadcast-throne');

test('an explicitly selected attachment appears on P2 as mating, without changing its photo or lineage',async()=>{
 const ref='/__entry_photo__/owner/mating/hash/full.webp',url='/api/platform/entry-photo/owner/mating/hash/full.webp?token=synthetic';
 const item={id:'a09',name:'A09',photoUrl:'/specimen.webp',status:'live',attributes:{broadcast_mating_photo_id:'mating',media:[{id:'specimen',url:'/specimen.webp'},{id:'mating',url:ref}],parents:[]}};
 const before=JSON.stringify(item),entries=createVendorEntries({}, {resolveMediaUrl:async value=>value===ref?url:value});
 const [hydrated]=await entries.hydrateItems('synthetic',[item]),shown=publicItem(hydrated),parents=Summary.parentPhotos(shown);
 assert.deepEqual(parents,[{role:'mating',label:'메이팅',name:'',url}]);
 assert.equal(shown.photoUrl,item.photoUrl);assert.equal(shown.attributes.photo_sire,'');assert.equal(shown.attributes.photo_dam,'');assert.equal(shown.attributes.photo_sibling,'');
 const html=Throne.render({page:2,now:0,state:{page2ParentsOn:true},channel:{},item:shown,parents});
 assert.ok(html.includes('alt="메이팅"'));assert.ok(html.includes(url));assert.equal(JSON.stringify(item),before);
});

test('unselected, removed, foreign and unresolved attachments never become public mating photos',()=>{
 for(const attributes of [
  {media:[{id:'mating',url:'/mating.webp'}]},
  {broadcast_mating_photo_id:'missing',media:[{id:'other',url:'/other.webp'}]},
  {broadcast_mating_photo_id:'removed',media:[]},
  ...['/__entry_photo__/private','javascript:alert(1)','//invalid.example/photo'].map(url=>({broadcast_mating_photo_id:'mating',media:[{id:'mating',url}]}))
 ])assert.equal(publicItem({attributes}).attributes.photo_mating,'');
 assert.deepEqual(Summary.parentPhotos(publicItem({attributes:{}})),[]);
});

test('mating photos supplement all three parent roles and obey the photo visibility switch',()=>{
 const attrs={photo_sire:'/sire.webp',photo_dam:'/dam.webp',photo_sibling:'/sibling.webp',broadcast_mating_photo_id:'mate',media:[{id:'mate',url:'/mating.webp'}]};
 const shown=publicItem({id:'item',name:'A09',attributes:attrs}),parents=Summary.parentPhotos(shown);
 assert.deepEqual(parents.map(p=>p.label),['부','모','동배','메이팅']);
 assert.ok(!Throne.render({page:2,now:15000,state:{page2ParentsOn:false},channel:{},item:shown,parents}).includes('p2-parents'));
 assert.ok(Throne.render({page:2,now:15000,state:{page2ParentsOn:true},channel:{},item:shown,parents}).includes('alt="메이팅"'));
});
