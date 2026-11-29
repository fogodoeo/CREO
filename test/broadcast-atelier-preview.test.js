'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom'),Preview=require('../public/broadcast-atelier-preview');
test('atelier previews allow only twelve themes and never inherit caller channel data',()=>{
 assert.equal(Preview.themes.length,12);assert.equal(new Set(Preview.themes.map(t=>t.id)).size,12);
 assert.equal(Preview.data('../bad',new URLSearchParams()),null);assert.equal(Preview.supported('base'),false);
 for(const theme of Preview.themes)for(const variant of ['normal','long','empty']){
  const data=Preview.data(theme.id,new URLSearchParams({previewCase:variant,channel:'production'}));
  assert.equal(data.channel.broadcastTheme,theme.id);assert.equal(data.channel.id,'atelier-preview');assert.equal(data.channel.broadcastProfile,'standard');assert.equal(data.channel.dataAdapter,'platform');
  assert.ok(data.items.every(i=>i.channelId==='atelier-preview'));assert.ok(theme.background.startsWith('/assets/broadcast-atelier/'));
  if(variant==='empty'){assert.equal(data.items.length,0);assert.equal(data.state.mode,'standby');assert.equal(data.state.activeItemId,'');}else assert.equal(data.state.mode,'live');
 }
});
test('each sample returns fresh state and wide/tall placements remain on the stage',()=>{
 const first=Preview.data('royal-lacquer',new URLSearchParams());first.state.layoutPlacements['p2-info'].x=200;first.items[0].name='changed';
 const next=Preview.data('royal-lacquer',new URLSearchParams());assert.notEqual(next.items[0].name,'changed');assert.notEqual(next.state.layoutPlacements['p2-info'].x,200);
 for(const size of ['normal','compact','wide','tall']){
  const placements=Preview.data('royal-lacquer',new URLSearchParams({previewSize:size})).state.layoutPlacements;
  for(const b of Object.values(placements)){assert.ok(b.x>=0&&b.y>=0);assert.ok(b.x+b.width<=100&&b.y+b.height<=100);}
  if(size!=='normal'){for(const slot of ['p2-info','p2-progress','p2-bidders'])assert.equal(placements[slot].autoWidth,false);assert.equal(placements['p2-info'].rightEdge,placements['p2-info'].x+placements['p2-info'].width);}
 }
});
async function background(search,reply){
 const {document,window}=parseHTML('<html><body><img id="background" hidden></body></html>'),calls=[];let poll;window.CreoBroadcastAtelierPreview=Preview;
 const context={document,window,location:{search},URLSearchParams,AbortSignal,setInterval:fn=>(poll=fn,1),clearInterval(){},fetch:async(url,options)=>{calls.push({url,options});if(reply instanceof Error)throw reply;return{ok:true,json:async()=>reply};},CreoBroadcastAtelierPreview:Preview};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/broadcast-background.js'),'utf8'),context);await new Promise(r=>setImmediate(r));
 return {image:document.querySelector('img'),calls,poll};
}
test('fixed background sources never call an API and unknown themes stay transparent',async()=>{
 const f=await background('?theme=royal-lacquer');assert.equal(f.calls.length,0);assert.equal(f.image.getAttribute('src'),Preview.resolve('royal-lacquer').background);
 for(const q of ['', '?theme=base','?channel=../../bad']){const b=await background(q);assert.equal(b.calls.length,0);assert.equal(b.image.hasAttribute('hidden'),true);assert.equal(b.image.getAttribute('src'),null);}
});
test('channel background reads only its own channel and fails transparent on error or mismatch',async()=>{
 const f=await background('?channel=sample',{channel:{id:'sample',broadcastTheme:'rtb-optic'}});assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/platform/channels/sample/broadcast?page=1');assert.equal(f.calls[0].options.method,undefined);assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-optic').background);
 for(const reply of [Error('offline'),{channel:{id:'other',broadcastTheme:'rtb-optic'}},{channel:{id:'sample',broadcastTheme:'base'}}]){const b=await background('?channel=sample',reply);assert.equal(b.image.hasAttribute('hidden'),true);assert.equal(b.image.getAttribute('src'),null);}
});
