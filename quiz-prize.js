'use strict';

const crypto = require('node:crypto');
const { normalizePhone } = require('./band-membership');
const { buyerDisplayName } = require('./public/mobile-phone');

function config(item) {
    const parts = String(item?.attributes?.checklist || '').split('|');
    if (!parts.includes('sale_mode:quiz')) return null;
    const encoded = parts.find(p => p.startsWith('sale_config_b64:'));
    if (!encoded) return null;
    try {
        const data = JSON.parse(Buffer.from(encoded.slice(16),'base64url').toString('utf8'));
        if (!['free','winner'].includes(data.prizeDelivery)) return null;
        return {question: String(data.question || '').trim().slice(0,180),
            digest: String(data.answer_digest || ''), delivery: data.prizeDelivery};
    } catch { return null; }
}

function fail(message) {
    throw Object.assign(new Error(message), { status:409 });
}

// The authenticated monitor holds the per-installation answer key. No plaintext
// answers or raw comments are needed by this endpoint or the public overlay.
async function reserve({current,body,broadcast,registeredPhone}){
    const claim=body.quizClaim;
    const active=config(current);
    if (!active || !active.digest || active.digest!==claim.answerDigest ||
        !claim.runId || claim.runId!==current.attributes.quizRunId || current.status!=='live' ||
        broadcast?.activeItemId!==current.id || broadcast.mode!=='live' ||
        !body.expectedUpdatedAt || body.status || body.state || body.item || body.mode) {
        fail('진행 중인 퀴즈와 정답 접수가 일치하지 않습니다.');
    }
    const key=String(claim.memberKey||'').trim();
    if (!key || key.length>160) return null;
    if (current.attributes.quizReservation) fail('이미 정답자가 접수되었습니다.');
    const name=buyerDisplayName(String(claim.name||'').trim())?.slice(0,72)||'정답자';
    const bid={name,bidder_key:key,amount:0,time:new Date(Date.now()+9*3600000).toISOString().slice(11,19),entry_type:'quiz_winner',sale_mode:'quiz',isQuiz:true};
    const attrs={...current.attributes,bid_log:JSON.stringify([bid]),quizReservation:bid};
    const probe={...current,winnerName:name,winnerAlias:key,attributes:attrs};
    if (!normalizePhone(await registeredPhone(probe,key))) return null;
    return {...current,attributes:attrs};
}

async function transition({current, candidate, body, broadcast, registeredPhone}) {
    const attrs = candidate.attributes = {...candidate.attributes};
    const previous = current.attributes || {};
    const quiz = config(candidate);
    delete attrs.quizRunId;
    delete attrs.quizPrize;
    delete attrs.quizReservation;
    if (body.status === 'live' && quiz) {
        if (!quiz.question || !/^[a-f0-9]{64}$/.test(quiz.digest)) fail('문제와 정답을 다시 저장해 주세요.');
        attrs.quizRunId = current.status === 'live' && previous.quizRunId || crypto.randomUUID();
        if(current.status==='live'&&previous.quizReservation){
            attrs.quizReservation=previous.quizReservation;
            attrs.bid_log=previous.bid_log;
        } else attrs.bid_log = '[]';
        return true;
    }
    if (body.status === 'waiting' || body.status === 'passed') return true;
    if (previous.quizRunId) attrs.quizRunId = previous.quizRunId;
    if (previous.quizReservation) {
        attrs.quizReservation=previous.quizReservation;
        attrs.bid_log=previous.bid_log;
    }
    if (previous.quizPrize) attrs.quizPrize = previous.quizPrize;
    const claim = body.quizConfirm;
    if (!claim && body.status !== 'sold') return true;
    if (!claim && !quiz && !previous.quizRunId) return true;
    if (!claim && previous.quizPrize && current.status === 'sold') {
        Object.assign(candidate,{soldPrice:0,winnerName:current.winnerName,winnerAlias:current.winnerAlias,winnerPhone:current.winnerPhone});
        attrs.bid_log = previous.bid_log;
        return true;
    }
    const active = config(current);
    if (!claim || body.item || body.status !== 'sold' || body.mode !== 'sold' || body.state ||
        !active || !previous.quizReservation || previous.quizReservation.bidder_key!==claim.memberKey ||
        !previous.quizRunId || previous.quizRunId !== claim.runId ||
        !body.expectedUpdatedAt || current.status !== 'live' ||
        broadcast?.activeItemId !== current.id || broadcast.mode !== 'live') {
        fail('진행 중인 퀴즈와 당첨 요청이 일치하지 않습니다. 새로고침해 주세요.');
    }
    const {bidder_key:key,name} = previous.quizReservation;
    delete attrs.quizReservation;
    Object.assign(candidate,{soldPrice:0, winnerName:name, winnerAlias:key, winnerPhone:''});
    const phone = normalizePhone(await registeredPhone(candidate,key));
    if (!phone) fail('접수된 회원의 등록 연락처를 다시 확인해 주세요.');
    candidate.winnerPhone = phone;
    attrs.quizPrize = {delivery:active.delivery, runId:previous.quizRunId};
    return true;
}

function overlay(item, state) {
    const quiz = config(item);
    if (!quiz || !item.attributes.quizRunId || state?.activeItemId !== item.id) return null;
    const closed = state.mode === 'sold' && item.status === 'sold' && item.attributes.quizPrize;
    if (!closed && !(state.mode === 'live' && item.status === 'live')) return null;
    return {question:quiz.question, delivery:quiz.delivery, prize:item.name,
        reserved:closed?'':buyerDisplayName(item.attributes.quizReservation?.name||''),
        status:closed?'closed':'open', winner:closed?buyerDisplayName(item.winnerName):''};
}

module.exports = {config,reserve,transition,overlay};
