'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {createOngStatic}=require('../ong-static');
const dir=path.resolve(__dirname,'../public');
const routes=['vendor-access','vendor-broadcast','vendor-entries','vendor-checkout'];

test('reporting an organizer payment uses the confirmation dialog of the active vendor and honors cancel',async()=>{
  const index=createOngStatic(dir);
  const text=index.bundle(path.join(dir,'ong-vendor-checkout-tab.js')).body.toString('utf8');
  const handler=text.split('\n').find(line=>line.includes("$('report-organizer-shipping').onclick="));
  assert.ok(handler);
  const button={},feedback={},seen=[],writes=[];
  const ctx={
    window:{confirmShippingSettlement:async(title,amount)=>{seen.push(amount);return false}},
    $:id=>id==='report-organizer-shipping'?button:feedback,
    pending:false,busy:false,ready:true,row:{remainingAmount:84000},money:v=>v,
    api:async()=>writes.push('report')
  };
  vm.runInNewContext(handler,ctx);
  await button.onclick();
  assert.equal(feedback.textContent,undefined);
  assert.deepEqual(seen,[84000]);assert.deepEqual(writes,[]);
  assert.equal(ctx.busy,false);assert.notEqual(button.disabled,true);
});

test('the four vendor entry points share one app, static modules are inert until explicitly mounted',()=>{
  const index=createOngStatic(dir);
  let registry;
  for(const name of routes){
    const html=index.page(path.join(dir,name+'.html')).body.toString();
    const manifest=html.match(/<script type="application\/json" id="ong-routes">([^<]+)<\/script>/);
    assert.ok(manifest,name);
    const map=JSON.parse(manifest[1]);
    assert.deepEqual(Object.keys(map).sort(),[...routes].sort());
    if(registry)assert.deepEqual(map,registry);
    registry=map;
    assert.equal((html.match(/src="\/ong-workspace-tab\.js/g)||[]).length,1);
    assert.equal((html.match(/href="\/ong\/base\.css/g)||[]).length,1);
    assert.equal((html.match(/href="\/ong\/pages\.css/g)||[]).length,1);
    assert.ok(!html.includes('/ong/screens.js'));
    assert.ok(html.includes(map[name].script));
    const calls=[];
    for(const attr of [map[name].script,...map[name].skins.filter(Boolean)]){
      const url=new URL(attr,'https://local.test');
      const resource=index.bundle(path.join(dir,url.pathname));
      assert.equal(url.searchParams.get('rev'),createHash('sha256').update(resource.body).digest('hex').slice(0,24));
      assert.ok(index.assetCache(url));
      url.searchParams.set('user','unexpected');
      assert.equal(index.assetCache(url),null);
      if(attr===map[name].script){
        assert.ok(resource.body.toString().includes('context.install("ong/guide.js")'));
        vm.runInNewContext(resource.body.toString(),{window:{OngWorkspace:{register:(...args)=>calls.push(args)}}});
      }
      else{
        const css=resource.body.toString();
        assert.doesNotMatch(css,/url\(["']?(?:\.\/)?media\//);
        assert.doesNotMatch(css,/font-family:Compact;src:/);
        if(css.includes('camera.webp'))assert.match(css,/url\(["']?\/ong\/media\/3d\/camera\.webp/);
      }
    }
    assert.equal(calls.length,1);
    const [route,template,install]=calls[0];
    assert.equal(route,name);assert.equal(typeof install,'function');
    assert.doesNotMatch(template,/<script\b|<iframe\b/i);
    assert.match(template,/class="/);
    for(const other of routes)if(other!==name)assert.ok(!html.includes('src="'+map[other].script+'"'));
  }
  const buyer=index.page(path.join(dir,'buyer-shipping.html')).body.toString();
  assert.doesNotMatch(buyer,/ong-routes|ong\/workspace\.js|ong-vendor-access/);
  const core=index.bundle(path.join(dir,'ong-workspace-tab.js')).body.toString();
  assert.equal((core.match(/function install\(scope\)/g)||[]).length,1);
  assert.equal((core.match(/OngWorkspace\.helper\("ong\/guide.js"/g)||[]).length,1);
});
