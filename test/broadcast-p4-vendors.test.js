'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Vendors=require('../public/broadcast-p4-vendors');
test('P4 vendor catalog projects only public branding and excludes inactive participants',()=>{
 const input=[{id:'v1',name:'업체 A',logoUrl:'/a.png',phone:'secret',bankAccount:'secret',businessRegistrationNumber:'secret',active:true},{id:'v2',name:'불참',logoUrl:'/b.png',active:false},{id:'v3',name:'번호 없음',logoUrl:'javascript:alert(1)'},{id:'v4',name:''}];
 const before=JSON.stringify(input);assert.deepEqual(Vendors.catalog(input),[{id:'v1',name:'업체 A',logoUrl:'/a.png'},{id:'v3',name:'번호 없음',logoUrl:''}]);assert.equal(JSON.stringify(input),before);
 for(const raw of ['data:image/svg+xml,<svg/>','javascript:alert(1)','file:///C:/a.png'])assert.equal(Vendors.safeLogo(raw),'');assert.equal(Vendors.safeLogo('https://example.com/a.png'),'https://example.com/a.png');
});
test('automatic P4 roster retains exact vendor ids and original logo order including same names',()=>{
 const vendors=[{id:'a',name:'같은 업체',logoUrl:'/a.png'},{id:'b',name:'같은 업체',logoUrl:'/b.png'}];assert.deepEqual(Vendors.select('',vendors),vendors);assert.deepEqual(Vendors.select(' \n ',vendors),vendors);assert.deepEqual(Vendors.select('',[]),[]);
});
test('manual legacy guests only match an unambiguous normalized display name and preserve unknown names',()=>{
 const vendors=[{id:'a',name:'JH 랩타일',logoUrl:'/a.png'},{id:'b',name:'같은 업체',logoUrl:'/b.png'},{id:'c',name:'같은업체',logoUrl:'/c.png'}];
 assert.deepEqual(Vendors.select('jh랩타일\n같은 업체\n없는 업체\njh랩타일',vendors),[{id:'a',name:'jh랩타일',logoUrl:'/a.png'},{id:'',name:'같은 업체',logoUrl:''},{id:'',name:'없는 업체',logoUrl:''}]);
});
test('P4 density produces one or two balanced centered rows without discarding companies',()=>{
 for(const count of [0,1,2,4,6,7,8,9,10,11,12,17]){const columns=Vendors.columns(count),rows=count?Math.ceil(count/columns):0;assert.ok(rows<=2);if(rows===2)assert.ok(Math.abs(columns-(count-columns))<=1);assert.ok(columns>=1);}
});
test('common directory cannot become an automatic all-region broadcast roster',()=>{const list=[{id:'a',name:'A',logoUrl:'/a.png'},{id:'b',name:'B',logoUrl:'/b.png'}];assert.deepEqual(Vendors.select('',list,{automatic:false}),[]);assert.deepEqual(Vendors.select('A',list,{automatic:false}),[list[0]]);});
test('deleted vendors are not offered and long manual names cannot match a truncated prefix',()=>{assert.deepEqual(Vendors.catalog([{id:'deleted',name:'삭제',active:true,deletedAt:'2026-01-01'}]),[]);const prefix='a'.repeat(160);assert.equal(Vendors.select(prefix+'suffix',[{id:'a',name:prefix,logoUrl:'/a.png'}])[0].logoUrl,'');});
test('explicit participation off is omitted without rewriting manually entered display copy',()=>{const list=[{id:'off',name:'쉬는 업체',active:true,nationalParticipation:{enabled:false},logoUrl:'/off.png'}];assert.deepEqual(Vendors.catalog(list),[]);assert.deepEqual(Vendors.select('쉬는 업체',list),[{id:'',name:'쉬는 업체',logoUrl:''}]);});
