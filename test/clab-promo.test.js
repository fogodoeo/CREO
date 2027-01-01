'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const {normalizeChannel}=require('../platform-core');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {programInfo}=require('../vendor-promo-kit');
const Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const {broadcast,campaign}=require('../public/ong/clab-20270107');
const event='clab-20270107',date='2027-01-07',invite='https://band.us/n/a8a8b1h8lbA1j';
const read=path=>fs.readFileSync(require.resolve('../public'+path),'utf8');
const next=()=>new Promise(resolve=>setImmediate(resolve));

test('C-LAB materials require the matching date and channel, including after a date change',()=>{
  const info=programInfo({id:event},date,false);
  assert.equal(info.brand,'clab');
  assert.equal(info.band,'크레용');
  assert.equal(info.day+' '+info.time,'1월 7일 목요일 저녁 8시');
  assert.equal(info.poster,campaign.posters[0].poster);
  assert.equal(info.campaign,undefined);
  for(const [id,d] of [['clab-preview',date],['clab-20270114',date],['rtb',date],['other',date],[event,'2027-01-14']]){
    assert.equal(programInfo({id},d,false).poster,undefined);
  }
  assert.equal(programInfo({id:event},date,true).poster,undefined);
});

test('operator schedule links the public C-LAB kit only for the corresponding January round',()=>{
  const channel={id:event,name:'씨랩',status:'active',dataAdapter:'platform',shippingDefaults:{deliverySchedule:{auctionDate:date}}};
  const s=Home.selection({channels:[channel]},[{channelId:event,familyId:'clab',date}],event,'?channel='+event);
  assert.deepEqual(Shell.entry(s,'promo'),{key:'promo',group:'schedule',label:'씨랩 홍보 원고',scope:'round',href:campaign.page});
  assert.equal(Shell.frame(s,'promo'),campaign.page+'?embedded=1&adminShell=1');
  assert.equal(Shell.resolve(campaign.page,s)?.key,'promo');
  assert.equal(Shell.entry({...s,round:{...s.round,date:''}},'promo').href,campaign.page);
  assert.equal(Shell.entry({...s,round:{...s.round,date:'2027-01-14'}},'promo'),null);
  assert.equal(Shell.entry({...s,archiveId:'other'},'promo'),null);
  assert.equal(Shell.entry({...s,channel:{...channel,id:'clab-preview'}},'promo'),null);
});

test('an assigned vendor gets the same C-LAB kit by link and by signed-in selection, no public account data',async t=>{
  const now=()=>Date.parse('2027-01-02T12:00:00+09:00');
  const f=await createFixture({apiOptions:{bookingNow:now,vendorAccessNow:now}});
  t.after(f.close);
  const channel=normalizeChannel({id:event,name:'회차 내부용',status:'active',dataAdapter:'platform',vendorAccessMode:'invite-only',
    shippingDefaults:{deliverySchedule:{auctionDate:date}}});
  const original=await f.repository.getCatalog();
  await f.repository.saveCatalog([...original.channels,channel],original.version);
  const vendor={id:'sample-vendor',name:'가상 업체',active:true,phone:'01000000001',bankAccount:'private-account'};
  await f.repository.upsertRecord(event,'vendor',vendor);
  const client=await f.login(vendor.phone);
  function ok(r){assert.equal(r.status,200,r.body.slice(0,160));return r.json()}
  const {token}=ok(await f.post(client,'select',{channelId:event,vendorId:vendor.id}));
  const {code}=ok(await f.call(f.client(),'POST','/api/platform/channels/'+event+'/vendor-checkout-link',
    {vendorId:vendor.id},{'x-creo-admin':f.secret}));
  const request=body=>f.call(client,'POST','/api/platform/vendor-checkout/promo-kit',{event,date,...body});
  const one=await request({code,campaign:{invite:'https://invalid.example'}}),two=await request({token});
  assert.deepEqual(ok(one),ok(two));
  assert.deepEqual(one.json().campaign,campaign);
  assert.match(one.headers['Cache-Control'],/no-store/);
  assert.doesNotMatch(one.body,/회차 내부용|가상 업체|01000000001|private-account|sample-vendor|token=|code=/);
  assert.notEqual((await request({})).status,200);
  assert.equal((await request({code,date:'2027-01-14'})).status,409);
  assert.notEqual((await request({token,event:'rtb-20270105'})).status,200);
  f.restart();
  assert.deepEqual(ok(await request({code})),ok(one));
});

function page(decode=async()=>{}){
  const {document}=parseHTML(read(campaign.page));
  const panel=document.getElementById('clab-material');
  assert.equal(panel.querySelector('img').getAttribute('src'),broadcast.poster);
  assert.equal(panel.querySelector('a[target]').getAttribute('href'),invite);
  const u={ic:()=>'',e:String,map:(rows,fn)=>rows.map(fn).join('')};
  let captured;
  const clipboard={write:async ([item])=>{captured=item.values},writeText:async s=>{captured=s}};
  class ClipboardItem{constructor(values){this.values=values}}
  function Image(){const img=document.createElement('img');img.decode=()=>decode(img.src);return img}
  const location={origin:'https://test.invalid',href:'https://test.invalid/vendor-entries.html?token=private&code=secret'};
  const ctx=vm.createContext({window:{OngMobile:u,ClipboardItem},document,Image,Blob,URL,location,navigator:{clipboard}});
  for(const script of ['promo','clab-20270107'])vm.runInContext(read('/ong/'+script+'.js'),ctx);
  const get=selector=>panel.querySelector(selector);
  async function act(selector){await panel.onclick({target:get(selector)});return captured}
  return {panel,get,act,ctx};
}

test('both finished posters work with all three drafts and a single Creyon invitation, separately from the page link',async()=>{
  const {panel,get,act}=page();await next();
  assert.equal(campaign.invite,invite);
  assert.equal(get('.kit-share a').getAttribute('href'),campaign.bundle);
  assert.ok(get('.kit-share a').getAttribute('download').endsWith('.zip'));
  assert.equal(panel.querySelectorAll('[data-poster]').length,2);
  assert.deepEqual([...panel.querySelectorAll('[data-draft]')].map(b=>b.textContent),['방송 소개','참여 업체','짧은 공지']);
  for(const name of ['크레용 대구본점','크레용 제로(부천점)','크레용 블랙(양산점)','참크레','펜타크레'])
    assert.ok(campaign.drafts[1].body.join('\n').includes(name));
  for(const [i,art] of campaign.posters.entries()){
    const m=await require('sharp')(require.resolve('../public'+art.poster)).metadata();
    assert.deepEqual([m.format,m.width,m.height],['jpeg',3200,1600]);
    await act('[data-poster="'+i+'"]');await next();
    assert.equal(get('.kit-cover img').getAttribute('src'),art.poster);
    assert.equal(get('.kit-save a').getAttribute('href'),art.poster);
    assert.ok(get('.kit-save a').getAttribute('download').includes(art.label));
    for(const [j,draft] of campaign.drafts.entries()){
      await act('[data-draft="'+j+'"]');
      assert.equal(get('.kit-subject h3').textContent,draft.title);
      assert.equal(await act('[data-copy=title]'),draft.title);
      const plain=await act('[data-copy=text]');
      assert.equal(plain,[...draft.body,campaign.inviteLabel+'\n'+invite].join('\n\n'));
      assert.equal(plain.split(invite).length,2);
      for(const word of ['1월 7일 목요일 저녁 8시','씨랩','크레스티드게코','라이브 경매','네이버 밴드','크레용'])assert.ok(plain.includes(word),word);
      assert.doesNotMatch(plain,/전국크레|RTB|네이버페이|token=|code=|배송비|경품/);
      const rich=await act('[data-copy=post]');
      assert.equal(await rich['text/plain'].text(),plain);
      const {document}=parseHTML('<html><body>'+await rich['text/html'].text()+'</body></html>');
      assert.equal(document.querySelectorAll('img').length,1);
      assert.equal(document.querySelector('img').getAttribute('src'),'https://test.invalid'+art.poster);
      assert.equal(document.querySelectorAll('a').length,1);
      assert.equal(document.body.lastElementChild.querySelector('a').getAttribute('href'),invite);
    }
  }
  assert.equal(await act('[data-copy=link]'),'https://test.invalid/clab-promo-20270107.html');
});

test('the public archive contains only the current three manuscripts, two spreads and four square posts',async()=>{
  const archive=fs.readFileSync(require.resolve('../public'+campaign.bundle));
  const files=new Map();
  // The existing promo-image-bundle writer uses stored, UTF-8 entries.
  let offset=0;
  while(archive.readUInt32LE(offset)===0x04034b50){
    assert.equal(archive.readUInt16LE(offset+8),0);
    const size=archive.readUInt32LE(offset+18),nameSize=archive.readUInt16LE(offset+26);
    const name=archive.toString('utf8',offset+30,offset+30+nameSize);
    offset+=30+nameSize+archive.readUInt16LE(offset+28);
    assert.doesNotMatch(name,/[/\\]/);assert.ok(!files.has(name));
    files.set(name,archive.subarray(offset,offset+size));
    offset+=size;
  }
  assert.equal(files.size,9);
  for(const [i,d] of campaign.drafts.entries()){
    const plain=files.get('0'+(i+1)+'_'+d.label+'.txt').toString('utf8').replace(/^\ufeff/,'').replaceAll('\r\n','\n');
    assert.equal(plain,[d.title,...d.body,campaign.inviteLabel+'\n'+invite].join('\n\n'));
  }
  for(const [i,stem] of ['A_픽셀뽑기','B_별빛슬라이딩'].entries()){
    const poster=fs.readFileSync(require.resolve('../public'+campaign.posters[i].poster));
    assert.ok(poster.equals(files.get(stem+'_가로합본.jpg')));
    for(const part of ['1_방송안내','2_참여업체']){
      const m=await require('sharp')(files.get(stem+'_'+part+'.jpg')).metadata();
      assert.deepEqual([m.format,m.width,m.height],['jpeg',1600,1600]);
    }
  }
});

test('sharing from the vendor view copies only public content and rejects untrusted artwork or invitation URLs',async()=>{
  const {ctx,panel,act,get}=page();await next();
  const render=change=>ctx.window.OngPromo.renderCampaign(panel,{...broadcast,campaign:{...campaign,...change},
    instagram:[{name:'가상 업체',username:'sample_account'}],
    permits:[{name:'가상 업체',phone:'PRIVATE',address:'PRIVATE',permitNumber:'PRIVATE'}]},()=>true);
  render({});await next();
  for(const blob of Object.values(await act('[data-copy=post]'))){
    assert.doesNotMatch(await blob.text(),/가상 업체|sample_account|PRIVATE|token=|code=/);
  }
  assert.equal(await act('[data-copy=tags]'),'@sample_account');
  assert.match(await act('[data-copy=permits]'),/PRIVATE/);
  assert.equal(await act('[data-copy=link]'),'https://test.invalid/clab-promo-20270107.html');
  render({page:'/vendor-entries.html?code=private',bundle:'https://other.invalid/data.zip'});
  assert.equal(get('.kit-share'),null);
  assert.throws(()=>render({invite:'https://band.us.invalid/n/example'}));
  assert.throws(()=>render({posters:[campaign.posters[0],{poster:'https://other.invalid/b.jpg'}]}));
});

test('a late image, failed download or retry never substitutes the first poster for a later choice',async()=>{
  const pending=[];
  const {act,get}=page(()=>new Promise((resolve,reject)=>pending.push({resolve,reject})));
  await act('[data-draft="1"]');await act('[data-poster="1"]');
  pending[0].resolve();await next();
  assert.equal(get('.kit-cover img'),null);assert.equal(get('.kit-save a'),null);
  pending[1].reject(Error('offline'));await next();
  assert.equal(await act('[data-copy=post]'),await act('[data-copy=text]'));
  get('[data-art-retry]').click();pending[2].resolve();await next();
  assert.equal(get('.kit-save a').getAttribute('href'),campaign.posters[1].poster);
  assert.equal(get('[data-draft="1"]').getAttribute('aria-pressed'),'true');
  await act('[data-poster="0"]');assert.equal(get('.kit-save a'),null);
  await act('[data-poster="1"]');pending[4].resolve();await next();
  pending[3].resolve();await next();
  assert.equal(get('.kit-cover img').getAttribute('src'),campaign.posters[1].poster);
});
