'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {captureIdFor}=require('../capture-api');
const {channelKey,normalizeChannel}=require('../platform-core');
const {withCapturePhotos}=require('../checkout-capture-photos');

const event='rtb-20270105';
function capture(itemId,suffix='first'){
 return {id:captureIdFor(event,itemId),channelId:event,itemId,status:'complete',confirmed:true,
   shareToken:'photo-share-token-'+itemId,confirmationId:'frame-confirmation-'+itemId+'-'+suffix};
}
const key=id=>channelKey(event,'capture',captureIdFor(event,id));
const frameUrl=(id,suffix='first')=>'/api/capture/image/'+event+'/photo-share-token-'+id+'?confirmation=frame-confirmation-'+id+'-'+suffix;

async function checkout(t){
 const f=await createFixture();t.after(f.close);
 const repository=f.repository,client=f.client();
 const call=async(method,path,data,admin=false)=>{
  const response=await f.call(client,method,'/api/platform'+path,data,admin?{'x-creo-admin':f.secret}:{});
  assert.equal(response.status,200,response.status===200?'':response.body);return response.json();
 };
 const channel=normalizeChannel({id:event,name:'RTB',status:'active',dataAdapter:'platform',shippingDefaults:{deliverySchedule:{auctionDate:'2027-01-05'}}});
 await repository.saveCatalog([channel]);
 for(const id of ['first','other']){
  await repository.upsertRecord(event,'vendor',{id,name:'연습업체'+id,active:true,phone:id==='first'?'01000000051':'01000000052',bankName:'체험',bankHolder:'체험',bankAccount:'000000'});
 }
 for(const [i,id] of ['one','two','foreign'].entries()){
  await repository.upsertRecord(event,'item',{id,name:'A0'+(i+1),lotNumber:i+1,vendorId:id==='foreign'?'other':'first',status:'sold',soldPrice:35000,
    winnerName:'예시',winnerPhone:'01000000081',attributes:{broadcastDate:'2027-01-05',media:i?[]:[{url:'/registered.webp'}],
    parents:[{role:'sire',name:'하루',media:[{url:'/sire.webp'}]}]}});
  await repository.upsertRecord(event,'capture',capture(id));
 }
 const shop=await call('POST','/channels/'+event+'/vendor-checkout-link',{vendorId:'first'},true);
 const buyer=await call('POST','/channels/'+event+'/buyer-shipping-link',{itemId:'one'},true);
 const read=(name,code)=>call('GET','/'+name+'?'+new URLSearchParams({code,event}));
 return {f,repository,seller:()=>read('vendor-checkout',shop.code),buyer:()=>read('buyer-shipping',buyer.code)};
}
test('seller and buyer see the same confirmed shot first, including sales without registration media',async t=>{
 const {f,repository,seller,buyer}=await checkout(t);
 const buyers=await buyer();
 const raw=await repository.getRecord(event,'item','one');
 const read=repository.getRowsByKeys.bind(repository),requests=[];
 repository.getRowsByKeys=async(keys,...rest)=>{
  if(keys.some(k=>k.includes('::capture::')))requests.push([...keys]);
  return read(keys,...rest);
 };
 const sale=await seller(),own=sale.buyers.flatMap(v=>v.items);
 assert.equal(own.length,2);
 for(const id of ['one','two']){
  const record=own.find(i=>i.id===id),winner=buyers.items.find(i=>i.id===id);
  assert.equal(winner.media[0].url,frameUrl(id));assert.equal(record.media?.[0]?.url,frameUrl(id));
  assert.deepEqual(record.media,winner.media);assert.equal(record.soldAmount,35000);
  assert.equal(record.parents[0].media[0].url,'/sire.webp');
 }
 assert.equal(own.find(i=>i.id==='one').media[1].url,'/registered.webp');
 assert.doesNotMatch(JSON.stringify(sale),/photo-share-token-foreign/);
 assert.deepEqual(requests.map(keys=>keys.sort()),[[key('one'),key('two')].sort()]);
 assert.deepEqual(await repository.getRecord(event,'item','one'),raw);
 f.restart();await repository.upsertRecord(event,'capture',capture('two','again'));
 const renewed=(await seller()).buyers.flatMap(v=>v.items);
 assert.equal(renewed.find(i=>i.id==='two').media[0].url,frameUrl('two','again'));
 assert.equal(renewed.find(i=>i.id==='two').media.length,1);
});
test('capture service outage preserves seller payment state, parents and registered fallback',async t=>{
 const {repository,seller}=await checkout(t);
 const initial=await seller(),read=repository.getRowsByKeys.bind(repository);
 let failures=0;
 repository.getRowsByKeys=async(keys,...rest)=>{
  if(keys.some(k=>k.includes('::capture::'))){failures++;throw Error('optional images offline')}
  return read(keys,...rest);
 };
 const shown=await seller();
 assert.equal(failures,1);assert.deepEqual(shown.buyers[0].payment,initial.buyers[0].payment);
 const own=shown.buyers.flatMap(v=>v.items);
 assert.equal(own.find(i=>i.id==='one').media[0].url,'/registered.webp');
 assert.equal(own.find(i=>i.id==='two').media,undefined);
 assert.equal(own[0].parents[0].name,'하루');
});
test('batched reads keep item order, reject mismatched and malformed rows and use bounded requests',async()=>{
 const ids=Array.from({length:75},(_,i)=>'item'+i);
 const items=ids.map(id=>({id}));items.push(items[3]);
 const batches=[];
 const repository={async getRowsByKeys(keys){
  batches.push(keys);
  return keys.map(k=>{
    const id=ids.find(i=>key(i)===k);
    if(id==='item0')return {key:k,value:'{'};
    const data=capture(id);
    if(id==='item1')data.itemId='item2';
    if(id==='item2')data.channelId='other';
    if(id==='item4')data.confirmed=false;
    return {key:k,value:JSON.stringify(data)};
  }).reverse();
 }};
 const shown=await withCapturePhotos(repository,event,items);
 assert.equal(batches.flat().length,75);
 assert.ok(batches.every(keys=>keys.length<=32));
 assert.deepEqual(shown.map(i=>i.id),items.map(i=>i.id));
 for(const [i,row] of shown.entries())if([0,1,2,4].includes(i))assert.equal(row,items[i]);else assert.equal(row.media[0].url,frameUrl(row.id));
});
