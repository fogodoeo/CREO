const test=require('node:test'),assert=require('node:assert/strict');
const Content=require('../public/broadcast-material-content');
const Layout=require('../public/broadcast-material-layout');
const Mobile=require('../public/broadcast-mobile-renderer');
test('legacy note pages preserve all Unicode code points and explicit lines',()=>{
 for(const value of ['가'.repeat(98),'첫째\n둘째\n셋째\n넷째\n다섯째','🦎'.repeat(82),'색상 확인\n'+('먹이 반응 좋음 '.repeat(7))]){
  const pages=Content.notePages(value);assert.equal(pages.join(''),value);
  for(const page of pages){assert.ok(Array.from(page).length<=40);assert.ok(page.split('\n').length<=3);}
 }
 assert.deepEqual(Content.notePages(' \n '),[]);
});
test('default or position-only material placement grows naturally; explicit sizes fit',()=>{
 const base=Layout.defaults('material-cinema-scarlet')['p2-info'];
 assert.equal(Content.flow('cinema-scarlet').mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,y:10,rightEdge:95}}}).mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,height:30}}}).mode,'manual');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,height:30,autoWidth:true}}}).mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{themeLayoutPlacements:{'material-cinema-scarlet':{'p2-info':{...base,width:38}}}}).mode,'manual');
});
test('all legacy note pages render on successive six-second phases without changing source',()=>{
 const note='가'.repeat(40)+'나'.repeat(40)+'마지막';
 const model={material:'cinema-scarlet',page:2,channel:{},state:{page2BiddersOn:false,page2VendorLogoOn:false},item:{id:'one',name:'A01',vendorName:'업체'},note,traits:[]};
 for(const [n,part]of Content.notePages(note).entries()){
  const html=Mobile.render({...model,now:n*6000});assert.ok(html.includes(`<span>${part}</span>`));assert.ok(html.includes(`${n+1}/3`));
 }
 assert.equal(model.note,note);
});
test('blank vendor, traits and notes leave no empty plate',()=>{
 const html=Mobile.render({material:'cinema-scarlet',page:2,channel:{},state:{page2BiddersOn:false,page2VendorLogoOn:false},item:{id:'one',name:'A01',vendorName:'  '},note:' \n ',traits:[{text:' '}]});
 assert.ok(!html.includes('class="mob-vendor"'));assert.ok(!html.includes('class="mob-traits"'));assert.ok(!html.includes('class="mob-note"'));
});
