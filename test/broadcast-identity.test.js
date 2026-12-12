'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Identity = require('../public/broadcast-identity');
const { publicBidLog } = require('../platform-core');
const Phone = require('../public/mobile-phone');

test('BAND profiles keep the shop and name, then display the region once', () => {
    for (const [raw, expected] of [
        ['[가상게코] 예서연 / 포항 / 010팔삼팔영일구사영', '[가상게코] 예서연 포항'],
        ['가민경 보령 0000 1111', '가민경 보령'],
        ['구미/가은미/010.0000.2222', '가은미 구미'],
        ['가광수.부평.01000003333', '가광수 부평'],
        ['가승현/충주/010 0000 4444', '가승현 충주'],
        ['(부평) 별빛 / 010둘둘0', '별빛 부평'],
        ['서울／／가상 // 0일0-하나둘셋넷-오육칠팔 / 서울', '가상 서울'],
        ['[가상 게코] 구미\\별빛∕⁄010둘둘0////', '[가상 게코] 별빛 구미'],
        ['별빛 010둘둘0 / 경기 / 수원', '별빛 경기 수원'],
        ['크레집사//민수///경기/수원', '크레집사 민수 경기 수원'],
        ['별빛 대구010공일둘삼사오육칠', '별빛 대구'],
        ['별빛 / 공일공 다섯여섯일곱여덟 0000', '별빛'],
        ['별빛 / +82 10 0000 5555', '별빛'],
        ['별빛//０１０\u200b둘둘０', '별빛'],
        ['별빛 (010-****-7777) //', '별빛'],
        ['010하나둘셋넷0000/이별빛/대전', '이별빛 대전'],
        ['010둘둘0/이영희/구미', '이영희 구미'],
        ['010둘둘0이민수', '이민수'],
        ['행복한친구/010둘둘0x0000', '행복한친구'],
        ['하나둘/010OOO00000', '하나둘'],
        ['별빛/0100000000000', '별빛'],
        ['옹동2', '옹동2'], ['7D가든', '7D가든'], ['A.B게코', 'A.B게코'],
        ['오구 & 둘리', '오구 & 둘리'], ['크레용 대구본점', '크레용 대구본점'],
        ['[가상 게코] 김민구', '[가상 게코] 김민구'],
        ['별빛2026', '별빛2026'], ['010둘둘0', ''], ['／ / //', '']
    ]) {
        assert.equal(Identity.label(raw), expected, raw);
        assert.equal(Identity.label(Identity.label(raw)), expected, raw);
        const [bid] = publicBidLog({bidLog:[{name:raw,amount:1}]});
        assert.equal(Identity.label(bid.name, bid.region), expected, raw);
    }
    assert.equal(Identity.label('별빛 // 구미 // 010둘둘0', '구미시'), '별빛 구미');
    assert.equal(Identity.label('별빛', '충주//010둘둘0'), '별빛 충주');
    assert.equal(Identity.label('가상/경기/수원', '경기 수원'), '가상 경기 수원');
    assert.equal(Phone.extractMobilePhone('별빛/010둘둘0'), '');
});

test('contact position and separator do not change the final P2 label', () => {
    for (const number of ['010둘둘0', '010.0000.1234', '010 0000 1234', '010팔삼팔영일구사영', '0000 1111',
        '공일공-1234-5678', '010둘둘0삼.오666', '공일공팔팔일이공공공공', '010xxxx4444', '010-****-3333']) {
        for (const delimiter of ['//', '／／', ' | ', '.', ' / ', ' ', '\\', '·', '⁄']) {
            for (const pair of [['구미','가민구'], ['가민구','구미']]) {
                for (let i=0; i<3; i++) {
                    const parts = pair.slice();
                    parts.splice(i, 0, number);
                    const raw = parts.join(delimiter);
                    assert.equal(Identity.label(raw), '가민구 구미', raw);
                }
            }
        }
    }
    assert.equal(Identity.label('A.B게코.부평.01000003333'), 'A.B게코 부평');
});
