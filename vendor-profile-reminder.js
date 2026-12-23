'use strict';
const crypto = require('node:crypto');
const { channelKey } = require('./platform-core');
const { participationFor } = require('./national-broadcast');

const ROOT = 'national-cre';
const TEMPLATE = 'vendor_profile_reminder';
const PERMIT = 'vendor_permit_reminder';
// One permit notice per company. Editing the logo or a contact must not
// turn a retry into a second message.
const eventFor = (permit,id,revision) => permit ? 'permit-reminder:v1:'+id : 'profile-reminder:'+id+':'+revision;
const fail = (message, status = 409) => Object.assign(new Error(message), {status});
const digits = value => String(value || '').replace(/[ -]/g, '');

// A single, explicitly selected owner. No supplied phone, custom message or login token.
function createProfileReminder({repository, directory, vendors, notifications, origin, secret, now, permitPending}) {
    async function current(id,permit) {
        if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw fail('업체를 선택해 주세요.', 422);
        const [accounts, list] = await Promise.all([directory(), vendors()]);
        const company = accounts.companies.find(c => c.id === id);
        const vendor = list.find(v => v.id === id);
        if (!company?.registered || !vendor || vendor.active === false || vendor.deletedAt || !participationFor(vendor).enabled)
            throw fail('참여 중인 등록 업체를 확인해 주세요.');
        const target = digits(company.loginPhone);
        if (!/^010\d{8}$/.test(target) || accounts.companies.some(c => c.id !== id && digits(c.loginPhone) === target))
            throw fail('대표번호가 없거나 여러 업체에서 사용 중이에요.');
        const phone = digits(vendor.phone);
        const url = new URL('/vendor-access.html', origin);
        url.searchParams.set('section','profile');
        url.searchParams.set('company',id);
        if (permit) {
            if (target!==phone || list.some(v=>v.id!==id && v.active!==false && !v.deletedAt && digits(v.phone)===target))
                throw fail('업체 연락처와 대표 로그인 번호를 확인해 주세요.');
            if (!permitPending || !await permitPending(id))
                throw fail('허가 여부를 이미 선택했거나 일반 참여 업체가 아니에요.');
            const message = ['[전국크레자랑] '+vendor.name+' 대표님',
                '아래 링크에서 야생동물 영업허가 보유 여부를 선택하고 신고 정보를 저장해 주세요.',
                '허가 대상이 아닌 경우 ‘허가 해당사항 없음’을 선택해 주세요.',
                url.href].join('\n');
            return {name:vendor.name,target,message,missing:['영업허가 보유 여부'],revision:[company.revision,vendor.directoryRevision]};
        }
        const missing = [];
        if (!String(vendor.logoUrl || '').trim()) missing.push('업체 로고');
        // An intentionally private inquiry number is not a missing business contact.
        if (!/^0\d{8,10}$/.test(phone)) missing.push('업체 연락처');
        if (!missing.length) throw fail('로고와 업체 연락처가 이미 등록돼 있어요.');
        const message = ['[전국크레자랑]', vendor.name+' 대표님, 안녕하세요.',
            '방송 준비를 위해 아래 링크에서 대표번호로 로그인한 뒤 '+missing.join('와 ')+'를 등록해 주세요.',
            ...(missing.length===1 && missing[0]==='업체 로고' ? ['등록된 업체 연락처도 함께 확인 부탁드립니다.'] : []),
            url.href].join('\n');
        return {name:vendor.name, target, message, missing, revision:vendor.directoryRevision || 0};
    }

    async function command(body) {
        const id=body.companyId;
        const permit=['permit-reminder-preview','permit-reminder-send'].includes(body.action);
        const action=permit?'permit-reminder':'profile-reminder';
        const {name,target,message,missing,revision}=await current(id,permit);
        const stamp = now();
        const issued = body.action===action+'-preview' ? stamp : body.issued;
        const signature = crypto.createHmac('sha256', secret).update(JSON.stringify([id,target,message,revision,issued])).digest('hex');
        const summary = {name, missing, last4:target.slice(-4)};
        if (body.action===action+'-preview') return {...summary, message, issued, signature};
        if (body.action!==action+'-send' || !Number.isSafeInteger(issued) || issued>stamp || stamp-issued>600000 || body.signature!==signature)
            throw fail('업체 정보가 바뀌었거나 미리보기가 만료됐어요. 다시 확인해 주세요.');
        if (!notifications?.prepare || notifications.provider?.testMode!==false) throw fail('문자 발송 설정을 확인해 주세요.',503);
        const prepared = await notifications.prepare(ROOT, {
            templateKey:permit?PERMIT:TEMPLATE, eventKey:eventFor(permit,id,revision), recipientRole:'vendor',
            recipientPhone:target, variables:{업체키:id}, transport:'sms', allowSmsFallback:false, fallbackText:message
        });
        const n=prepared.record, key=channelKey(ROOT,'notification',n.id);
        if (!prepared.duplicate && n.status!=='queued') throw fail('문자 발송 설정을 확인해 주세요.',503);
        const inserted = !prepared.duplicate && await repository.compareAndSwapRows(key,null,[
            {key,value:JSON.stringify({...n, expiresAt:new Date(stamp+900000).toISOString()})}
        ]);
        const result = inserted ? n : await repository.getRecord(ROOT,'notification',n.id);
        if (!result || result.recipientPhone!==target || result.fallbackText!==message) throw fail('기존 등록 안내 내역을 먼저 확인해 주세요.');
        return {...summary, notificationId:n.id, status:result.status, duplicate:!inserted};
    }

    async function assertCurrent(channelId,n) {
        const stop = () => Object.assign(new Error('업체 정보가 변경되어 등록 안내를 중지했어요.'),{code:'BUYER_LINK_INACTIVE'});
        if (channelId!==ROOT || ![TEMPLATE,PERMIT].includes(n.templateKey) || n.recipientRole!=='vendor' || n.transport!=='sms') throw stop();
        const permit=n.templateKey===PERMIT;
        const id = n.variables?.['#{업체키}'];
        const snapshot = await current(id,permit).catch(error=>{if([409,422].includes(error.status))throw stop();throw error;});
        if (snapshot.target!==n.recipientPhone || snapshot.message!==n.fallbackText
            || n.eventKey!==eventFor(permit,id,snapshot.revision)) throw stop();
    }
    return {command, assertCurrent};
}
module.exports = {createProfileReminder, TEMPLATE};
