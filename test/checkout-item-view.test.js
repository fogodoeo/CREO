const test=require('node:test'),assert=require('node:assert/strict');
const {pictures,lotLabel,imageUrl,itemTitle,traitSummary,parentDetails}=require('../public/checkout-item-view');
const origin='https://creok.onrender.com';
test('animal headings avoid repeated IDs and parent text can exist without a photo placeholder',()=>{
 assert.equal(itemTitle({displayNumber:'A01',name:'A01'}),'A01');
 assert.equal(itemTitle({displayNumber:'A01',name:'개체 이름'}),'A01 · 개체 이름');
 assert.equal(traitSummary({traits:{morph:'릴리화이트',sex:'female',weight:'28'}}),'릴리화이트 · 암컷 · 28g');
 assert.equal(parentDetails({parents:[null,{role:'dam',name:'사진 없는 부모',media:[]}]}).length,1);
 assert.match(pictures({parents:[{role:'sire',name:'부모',media:['/s.webp']}],parentInfoState:'snapshot'},origin)[0].label,/등록 당시 자료/);
});
test('photo URL policy rejects script, credentials and unrelated external origins',()=>{
 for(const url of ['javascript:alert(1)','data:image/svg+xml,<svg/>','http://169.254.169.254/','https://example.com/x','https://user:pass@creok.onrender.com/x','//evil.test/photo','https://creok.onrender.com/\nphoto'])assert.equal(imageUrl(url,origin),'',url);
 assert.equal(imageUrl('/photos/a.webp',origin),origin+'/photos/a.webp');
 assert.equal(imageUrl('https://demo.supabase.co/storage/v1/object/public/pets/a.webp',origin),'https://demo.supabase.co/storage/v1/object/public/pets/a.webp');
});
test('text-only items do not invent photo or parent placeholders',()=>{
 assert.deepEqual(pictures({id:'a',name:'개체'},origin),[]);
 assert.deepEqual(pictures({photoUrl:'javascript:bad',parents:[{role:'sire',name:'부 이름'}]},origin),[]);
});
test('ordered child and parent pictures dedupe within group, keep attribution, and do not fetch full size for thumbnails',()=>{
 const p=pictures({media:[{url:'/a.webp',thumbnailUrl:'/a-small.webp'},'/a.webp','/b.webp'],parents:[{role:'sire',name:'부 이름',media:['/s.webp']},{role:'dam',name:'모 이름',media:['/d.webp']}]},origin);
 assert.deepEqual(p.map(x=>x.group),['개체','개체','부','모']);
 assert.equal(p[0].thumbnailUrl,origin+'/a-small.webp');assert.equal(p[1].thumbnailUrl,'');assert.match(p[2].label,/부 이름/);
});
test('legacy parent fields remain compatible and long photo collections are bounded',()=>{
 assert.deepEqual(pictures({photoItem:'/i.webp',attributes:{photo_sire:'/s.webp',photo_dam:'/d.webp'}},origin).map(x=>x.group),['개체','부','모']);
 assert.equal(pictures({media:Array.from({length:30},(_,i)=>'/'+i+'.webp')},origin).length,12);
});
test('lot codes retain A/B numbering without turning missing values into lot zero',()=>{
 assert.equal(lotLabel({lotNumber:'A01'}),'A01');assert.equal(lotLabel({lotNumber:3}),'03');assert.equal(lotLabel({lotNumber:0}),'');assert.equal(lotLabel({lotCode:'B15',lotNumber:30}),'B15');
});

function viewerFixture(){
 const {parseHTML}=require('linkedom'),{document,window}=parseHTML('<html><body><button id="opener">사진 보기</button></body></html>');
 const viewer=require('../public/checkout-item-view').createViewer({document,origin}),dialog=document.querySelector('dialog');
 dialog.showModal=()=>{dialog.open=true};dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new window.Event('close'))};
 return{viewer,dialog,$:selector=>dialog.querySelector(selector)};
}
test('photo controls reflect the available pictures after reopening for another lot',()=>{
 const {viewer,$}=viewerFixture();
 const controls=()=>[$('.checkout-photo-groups').hidden,$('footer').hidden];
 viewer.open({media:['/one.webp']});
 assert.deepEqual(controls(),[true,true]);
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/one.webp');
 viewer.open({media:['/one.webp','/two.webp']});
 assert.deepEqual(controls(),[true,false]);
 $('[data-photo-next]').click();
 assert.equal($('footer span').textContent,'2 / 2');
 viewer.open({media:['/two.webp'],parents:[{role:'sire',media:['/sire.webp']}]});
 assert.deepEqual(controls(),[false,false]);
 $('[data-photo-group="부"]').click();
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/sire.webp');
 viewer.open({parents:[{role:'dam',media:['/dam.webp']}]});
 assert.deepEqual(controls(),[false,true]);
 assert.equal($('[data-photo-group="모"]').getAttribute('aria-pressed'),'true');
 viewer.open({parents:[{role:'sire',name:'해'}]});
 assert.deepEqual(controls(),[true,true]);
 viewer.open({media:['/new.webp']});
 assert.deepEqual(controls(),[true,true]);
 assert.equal($('img').getAttribute('src'),origin+'/new.webp');
});
test('one receipt can switch lots, reset the parent tab and forget the receipt on reopen',()=>{
 const {viewer,dialog,$}=viewerFixture();
 const a={name:'A01',media:['/one.webp'],parents:[{role:'sire',name:'하루',media:['/sire.webp']}]};
 const b={name:'A02',media:['/two.webp']},c={name:'A03',traits:{morph:'레드'},soldAmount:30000};
 const receipt=[a,b,c];
 viewer.open(b,null,null,receipt);
 assert.equal($('img').getAttribute('src'),origin+'/two.webp');
 assert.equal($('[data-photo-lot="1"]').getAttribute('aria-pressed'),'true');
 $('[data-photo-lot="0"]').click();
 $('[data-photo-group="부"]').click();
 assert.equal($('img').getAttribute('src'),origin+'/sire.webp');
 $('[data-photo-lot="2"]').click();
 assert.equal($('img').getAttribute('src'),null);
 assert.equal($('[data-photo-original]').getAttribute('href'),null);
 assert.equal($('.checkout-parent-info').textContent,'');
 assert.match($('.checkout-photo-facts').textContent,/레드.*30,000원/);
 $('[data-photo-lot="0"]').click();
 assert.equal($('img').getAttribute('src'),origin+'/one.webp');
 assert.equal($('h2').textContent,'A01');
 dialog.close();
 assert.equal($('[data-photo-lot]'),null);
 viewer.open({name:'B01',media:['/other.webp']});
 assert.equal($('.checkout-photo-lots').hidden,true);
 assert.equal($('.checkout-photo-facts').hidden,true);
 assert.equal($('h2').hidden,false);
 assert.equal($('img').getAttribute('src'),origin+'/other.webp');
 viewer.clear();
 assert.equal(dialog.textContent.includes('하루'),false);
});
test('original photo follows child and parent navigation, uses full size and clears on text-only items',()=>{
 const {viewer,$}=viewerFixture();
 viewer.open({name:'개체',media:[{url:'/full.webp',thumbnailUrl:'/thumb.webp'}],parents:[{role:'sire',name:'부모',media:['/parent.webp']}]});
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/full.webp');
 assert.equal($('[data-photo-original]').getAttribute('rel'),'noopener noreferrer');
 assert.match($('[data-photo-original]').getAttribute('aria-label'),/새 창/);
 $('[data-photo-next]').click();
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/parent.webp');
 $('img').onerror();assert.equal($('[data-photo-retry]').hidden,false);
 $('[data-photo-retry]').click();assert.equal($('img').hidden,false);
 viewer.open({name:'사진 없는 개체',parents:[{role:'dam',name:'모 이름'}]});
 assert.equal($('.checkout-photo-meta').hidden,true);
 assert.equal($('[data-photo-original]').hasAttribute('href'),false);
});
test('clearing viewer removes the original photo URL and rejects unsafe image links',()=>{
 const {viewer,$}=viewerFixture();
 viewer.open({name:'개체',media:['/safe.webp']});viewer.clear();
 assert.equal($('[data-photo-original]').hasAttribute('href'),false);
 assert.equal($('[data-photo-original]').hasAttribute('aria-label'),false);
 viewer.open({name:'개체',media:['javascript:alert(1)'],parents:[{role:'sire',name:'부모'}]});
 assert.equal($('.checkout-photo-meta').hidden,true);
 assert.equal($('[data-photo-original]').hasAttribute('href'),false);
});
test('viewer supports horizontal swipe between photos and downward header drag to close',()=>{
 const {viewer,dialog,$}=viewerFixture(),fire=(node,type,props)=>{const e=new dialog.ownerDocument.defaultView.Event(type);Object.assign(e,props);node.dispatchEvent(e)};
 viewer.open({name:'개체',media:['/one.webp','/two.webp'],parents:[{role:'sire',name:'부모',media:['/three.webp']}]});
 fire($('.checkout-photo-stage'),'pointerdown',{pointerId:1,clientX:240,clientY:200});
 fire($('.checkout-photo-stage'),'pointerup',{pointerId:1,clientX:120,clientY:205});
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/two.webp');
 fire($('.checkout-photo-stage'),'pointerdown',{pointerId:2,clientX:120,clientY:200});
 fire($('.checkout-photo-stage'),'pointerup',{pointerId:2,clientX:220,clientY:202});
 assert.equal($('[data-photo-original]').getAttribute('href'),origin+'/one.webp');
 fire($('header'),'pointerdown',{pointerId:3,clientY:80,target:$('h2')});
 fire($('header'),'pointermove',{pointerId:3,clientY:190});
 fire($('header'),'pointerup',{pointerId:3,clientY:190});
 assert.equal(dialog.open,false);
});

test('photo viewer groups and parent details render sire, dam, sibling and hatchling roles in order',()=>{
 const {viewer,$}=viewerFixture();
 const item={
  name:'A07 · 릴리',media:['/item.webp'],
  parents:[
   {role:'sire',name:'부 이름',morph:'화이트월',media:['/sire.webp']},
   {role:'dam',name:'모 이름',morph:'릴리',media:['/dam.webp']},
   {role:'sibling',name:'동배 이름',morph:'트라이',media:['/sib.webp']},
   {role:'hatchling',name:'해츨링 이름',morph:'세이블',media:['/hat.webp']}
  ]
 };
 assert.deepEqual(pictures(item,origin).map(p=>p.group),['개체','부','모','동배','해츨링']);
 assert.equal(parentDetails(item).length,4);
 viewer.open(item);
 assert.deepEqual([...dialogButtons($)].map(b=>b.textContent),['개체','부','모','동배','해츨링']);
 assert.deepEqual([...$('.checkout-parent-info').querySelectorAll('small')].map(n=>n.textContent),['부','모','동배','해츨링']);
 function dialogButtons(q){return q('.checkout-photo-groups').querySelectorAll('button');}
});
