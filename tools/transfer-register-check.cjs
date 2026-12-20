'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');

// Invoked with the settings check's isolated SQLite sale and browser contexts.
module.exports=async function verifyRegister({f,sale,origin,pageFor,click,select,shot,dir}){
  const entry='[data-open-register]',dialog='dialog.transfer-register-dialog[open]';
  const link=origin+'/buyer-shipping.html?code='+sale.buyerCode;
  const vendor=origin+'/vendor-checkout.html?'+new URLSearchParams({code:sale.vendorCode,event:f.event});
  const view=async(page,name)=>{
    await select(page,entry);
    await shot(page,name);
    await click(page,entry);
    await select(page,dialog+' [data-lots]');
  };
  const download=async(page,role)=>{
    await page.evaluate(()=>{
      const real=URL.createObjectURL;
      URL.createObjectURL=blob=>{
        if(blob.type.includes('spreadsheetml'))blob.arrayBuffer().then(b=>window.savedBytes=Array.from(new Uint8Array(b)));
        return real.call(URL,blob);
      };
      document.addEventListener('click',e=>{if(e.target.download)e.preventDefault();},true);
    });
    await click(page,dialog+' [data-excel]');
    await page.waitForFunction(()=>window.savedBytes?.length>2000);
    const bytes=Buffer.from(await page.evaluate(()=>window.savedBytes));
    assert.equal(bytes.subarray(0,2).toString(),'PK');
    await fs.writeFile(path.join(dir,role+'-register.xlsx'),bytes);
  };
  const buyer=await pageFor(390);
  await buyer.goto(link);
  await view(buyer,'buyer-entry-390');
  assert.equal(await buyer.$eval('.tfr-form [name=phone]',e=>e.value),'010-0000-0002');
  assert.equal(await buyer.$eval('#tfr-address',e=>e.value),'');
  assert.equal(await buyer.$eval('.tfr-form [name=remember]',e=>e.checked),false);
  assert.match(await buyer.$eval('.tfr-lot',e=>e.textContent),/씨랩로 12/);
  await shot(buyer,'buyer-register-390');
  await click(buyer,'.tfr-form [data-address]');
  await select(buyer,'.tf-address-dialog');
  await buyer.waitForFunction(()=>document.querySelector('.tf-address-dialog iframe')?.hidden);
  await click(buyer,'.tf-address-dialog button');
  await buyer.type('.tfr-form input[name=name]','가상 구매자');
  await buyer.type('#tfr-address','가상시 구매로 55, 123동 401호');
  await click(buyer,'.tfr-form input[name=remember]');
  await click(buyer,'.tfr-form [type=submit]');
  await select(buyer,'.tfr-lot[open] .tfr-good');
  assert.match(await buyer.$eval('.tfr-lot',e=>e.textContent),/구매로 55/);
  await shot(buyer,'buyer-registered-390');
  await buyer.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async val=>{window.copiedText=val;}}}));
  await click(buyer,'[data-copy="vendor.address"]');
  await buyer.waitForFunction(()=>window.copiedText==='가상시 씨랩로 12');
  await download(buyer,'buyer');
  const pdfLink=await buyer.$eval('.tfr-actions a',e=>e.href);
  await buyer.keyboard.press('Escape');
  await buyer.waitForFunction(()=>!document.querySelector('dialog.transfer-register-dialog'));
  assert.equal(await buyer.evaluate(()=>document.activeElement.hasAttribute('data-open-register')),true);
  assert.doesNotMatch(await buyer.evaluate(()=>document.body.textContent+JSON.stringify(localStorage)+JSON.stringify(sessionStorage)),/구매로 55|씨랩로 12/);
  await buyer.goto(pdfLink);
  await select(buyer,'#content');
  assert.equal(await buyer.$eval('#address',e=>e.value),'가상시 구매로 55, 123동 401호');
  assert.equal(await buyer.$eval('#same',e=>e.checked),true);
  assert.match(await buyer.evaluate(()=>document.body.innerText),/씨랩로 12/);
  await shot(buyer,'buyer-pdf-ready-390');
  await buyer.close();

  const stranger=await pageFor(390);
  await stranger.goto(vendor);
  await click(stranger,entry);
  await select(stranger,dialog+' [role=alert] button');
  assert.doesNotMatch(await stranger.evaluate(()=>document.body.innerText),/구매로 55/);
  await stranger.close();
  const seller=await pageFor(320,f.owner);
  await seller.goto(vendor);
  await view(seller,'seller-entry-320');
  await shot(seller,'seller-register-320');
  assert.match(await seller.$eval('.tfr-lot',e=>e.textContent),/구매로 55/);
  await click(seller,'[data-filter-lot="missing"]');
  assert.equal((await seller.$$('.tfr-lot')).length,0);
  await click(seller,'[data-filter-lot="ready"]');
  assert.equal((await seller.$$('.tfr-lot')).length,1);
  await download(seller,'seller');
  await seller.close();
  const desk=await pageFor(1280,f.owner);
  await desk.goto(vendor);
  await view(desk,'seller-entry-1280');
  await shot(desk,'seller-register-1280');
  await desk.close();

  const compact=await pageFor(320);
  await compact.goto(link);
  await view(compact,'buyer-entry-320');
  await click(compact,'[data-edit]');
  await shot(compact,'buyer-edit-320');
  assert.equal(await compact.$eval('.tfr-form input[name=name]',e=>e.value),'가상 구매자');
  await compact.close();
};
