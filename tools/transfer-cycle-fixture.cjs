'use strict';
// Isolated SQLite, fake OTP, no network. Shared by the API and mobile browser checks.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {createFixture} = require('./vendor-portal-preview.cjs');
const {createVendorDirectory} = require('../vendor-directory');
const {normalizeChannel} = require('../platform-core');

function ok(response) {
    assert.equal(response.status, 200, response.body.slice(0, 240));
    return response.json();
}

async function registeredFixture({auctionId='sample-auction',...options}={}) {
    const f = await createFixture(options);
    try {
        const repo = f.repository;
        const companyId = 'fixture-company', event = auctionId;
        const account = f.client();
        const api = (method, path, body, admin=false) => f.call(account, method, '/api/platform'+path, body,
            admin ? {'x-creo-admin':f.secret} : {});
        const admin = (method, path, body) => api(method, path, body, true).then(ok);
        await repo.upsertRecord('national-cre','setting',{id:'vendor-access-policy',mode:'preregistration-only-v1'});
        await admin('POST','/national-vendor-directory',{
            id:companyId, name:'가상 크레', region:'대구·경북', loginPhone:'01000000001'
        });
        const owner = await f.login('01000000001');
        const ownerPost = (route, body={}) => f.post(owner,route,{companyId,...body}).then(ok);
        await ownerPost('claim',{id:companyId});
        const profile = () => ownerPost('profile');
        async function settings() {
            const edit = async fields => ownerPost('profile',{revision:(await profile()).revision,...fields});
            await edit({action:'bank',bankName:'가상은행',bankAccount:'001000000',bankHolder:'가상 대표'});
            await edit({action:'inquiry',inquiryPhoneMode:'separate',inquiryPhone:'02-1234-0005'});
            const otp = await ownerPost('otp',{purpose:'contact',phone:'01000000004'});
            const proof = await ownerPost('verify',{challenge:otp.challenge,code:f.sms.at(-1).fallbackText.match(/\d{6}/)[0]});
            await edit({action:'contact',phone:'01000000004',proof:proof.proof});
            const filing = await ownerPost('transfer-profile');
            await ownerPost('transfer-profile',{action:'save',registrationVersion:filing.registrationVersion,
                expectedRevision:filing.revision,requestId:randomUUID(),
                preferences:{name:'가상 양도인',phone:'01000000008',address:'가상시 양도로 10'}});
        }
        async function launch() {
            const catalog = await repo.getCatalog();
            await repo.saveCatalog([...catalog.channels,normalizeChannel({
                id:event,name:'가상 경매',status:'active',dataAdapter:'platform',shippingDefaults:{pickupLocations:['가상 행사장']}
            })]);
            await repo.setActiveChannel(event);
            const directory = createVendorDirectory(repo);
            const business = await directory.enroll('national-cre',companyId);
            const {vendorId} = await directory.attach(business.id,event);
            await admin('PUT','/channels/'+event+'/entry-policy',{open:true,expectedRevision:0});
            const {code} = await admin('POST','/channels/'+event+'/vendor-checkout-link',{vendorId});
            return {vendorId,code};
        }
        async function sell({vendorId,code},entryFields={}) {
            const entry = {id:randomUUID(),morph:'릴리화이트',sex:'female',weight:'28',photoIds:[],...entryFields};
            const submit = {code,event,type:'submit',entry,requestId:randomUUID()};
            ok(await api('POST','/vendor-entries',submit));
            const base = '/channels/'+event;
            const review = {type:'approve',vendorId,id:entry.id,expectedVersion:1,requestId:randomUUID(),lot:'A01',order:1,startPrice:30000};
            const approvals = await Promise.all([1,2].map(()=>admin('POST',base+'/entries/review',review)));
            assert.deepEqual(approvals.map(r=>r.duplicate).sort(),[false,true]);
            const items = await repo.listRecords(event,'item');
            assert.equal(items.length,1);
            const itemId = items[0].id;
            const transition = body => admin('PUT',base+'/auction-transition',{itemId,...body});
            await transition({status:'live',mode:'live'});
            const item = {soldPrice:30000,winnerName:'가상 낙찰자',winnerPhone:'01000000002'};
            await Promise.all([1,2].map(()=>transition({status:'sold',mode:'sold',item})));
            const notices = await repo.listRecords(event,'notification');
            const buyer = notices.find(n=>n.recipientRole==='buyer');
            const vendor = notices.find(n=>n.recipientRole==='vendor');
            assert.equal(notices.length,2);
            assert.equal(buyer.recipientPhone,'01000000002');
            assert.equal(vendor.recipientPhone,'01000000004');
            const vendorCode=vendor.variables['#{업체접속코드}'];
            assert.ok(vendorCode);
            // The current production checkout can reuse a stable company link.
            // Resolve it against the selected channel and verify the actual lot.
            const checkout=ok(await api('GET','/vendor-checkout?'+new URLSearchParams({code:vendorCode,event})));
            assert.equal(checkout.channel.id,event);
            assert.ok(checkout.buyers.some(b=>b.items.some(row=>row.id===itemId)));
            const buyerCode=buyer.variables['#{접속코드}'];
            assert.ok(buyerCode);
            return {buyerCode,vendorCode,itemId,transition};
        }
        return Object.assign(f,{companyId,event,request:api,admin,owner,ownerPost,profile,settings,launch,sell});
    } catch (error) {
        f.close();
        throw error;
    }
}

module.exports = {registeredFixture,ok};
