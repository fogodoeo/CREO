'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('December posters include small decodable listing thumbnails with the original aspect ratio',async()=>{
 const sharp=require('sharp'),path=require('node:path');
 for(const name of ['jeoncre-daegu-gyeongbuk-20261207-v2','jeoncre-busan-ulsan-gyeongnam-20261209-v2']){
  const original=path.join(__dirname,'../public/promo-assets',name+'.png'),thumb=original.replace('.png','.thumb.webp');
  assert.ok(fs.existsSync(thumb),name+' listing thumbnail is missing');
  const [full,small]=await Promise.all([sharp(original).metadata(),sharp(thumb).metadata()]);
  assert.equal(small.format,'webp');assert.equal(small.width,640);
  assert.ok(Math.abs(small.height-small.width*full.height/full.width)<=1);
  assert.ok(fs.statSync(thumb).size<fs.statSync(original).size/3);
 }
});
for(const [episode,src] of [['Daegu Gyeongbuk December 7','/promo-assets/jeoncre-daegu-gyeongbuk-20261207-v2.png'],['Busan Ulsan Gyeongnam December 9','/promo-assets/jeoncre-busan-ulsan-gyeongnam-20261209-v2.png'],['Busan November 23','/promo-assets/jeoncre-busan-20261123-v3.jpg'],['Seoul Incheon November 25','/promo-assets/jeoncre-seoul-incheon-20261125-v1.jpg'],['Seoul Incheon subway','/promo-assets/jeoncre-seoul-incheon-20261125-v2.jpg'],['Seoul Incheon white billing','/promo-assets/jeoncre-seoul-incheon-20261125-v3.jpg'],['Gyeonggi November 30','/promo-assets/jeoncre-gyeonggi-20261130-v1.jpg'],['Jeolla Chungcheong December 2','/promo-assets/jeoncre-jeolla-chungcheong-20261202-v1.jpg']])test(`${episode} begins with one selected poster in preview and copied HTML`,()=>{
 const source=fs.readFileSync(require.resolve('../public/promo-center.js'),'utf8');
 const ctx=vm.createContext({URL,location:{origin:'https://creok.onrender.com'},esc:v=>String(v)});
 vm.runInContext(source.slice(source.indexOf(' function imageURL('),source.indexOf('\n let state,template,')),ctx);
 vm.runInContext(source.slice(source.indexOf(' function bodyHTML('),source.indexOf('\n function preview(')),ctx);
 const t={name:'부울경편',title:'전국크레자랑',blocks:[{type:'image',src,alt:'부울경편'},{type:'text',text:'11월 23일 월요일 밤 8시',size:20,bold:true}]};
 assert.equal(ctx.thumbnailImage(t).src,src);
 assert.equal(ctx.postBlocks(t)[0].src,src);
 for(const copy of [false,true]){
  const html=ctx.bodyHTML(t,copy);
  assert.equal((html.match(/<img /g)||[]).length,1);
  assert.ok(html.includes(src));
  assert.doesNotMatch(html,/hero-wolssu|museum|ticket|partners/);
 }
 assert.equal(require('../promo-media.json')[src],'https://creok.onrender.com'+src);
 const selected=[{src:'/selected-busan-partners.png',alt:'부울경 업체'}];
 const withLink={...t,blocks:[...t.blocks,{type:'text',text:'밴드 바로가기',href:'https://band.us/test'}]};
 const before=JSON.stringify(withLink);
 const blocks=ctx.postBlocks(withLink,selected);
 assert.equal(blocks[0].src,src);
 assert.equal(blocks[blocks.length-2].src,selected[0].src);
 assert.equal(JSON.stringify(withLink),before);
 for(const copy of [false,true]){
  const html=ctx.bodyHTML(withLink,copy,selected);
  assert.equal((html.match(/<img /g)||[]).length,2);
  assert.match(html,/selected-busan-partners/);
  assert.doesNotMatch(html,/hero-wolssu|museum|ticket/);
 }
});
