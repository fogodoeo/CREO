(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.CreoBroadcastIdentity = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
'use strict';

// Display only. Never use these permissive rules to infer a phone or identify a bidder.
const gap = /[\s.·_/\\|,()\[\]~‐–—-]*/u.source;
const digit = /(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|[0-9공영빵일이삼사오육칠팔구*])/u.source;
const zero = '[0공영빵Oo]';
const prefix = '(?:' + zero + '|\\+?82)' + gap + '[1일]' + gap + zero;
const tail = '(?:' + gap + digit + ')';
const mobileTail = '(?:' + gap + '(?:' + digit + '|[xXoO]))';
const mobile = new RegExp(prefix + mobileTail + '{8}[0-9*]*', 'gu');
const localNumber = new RegExp('(?<![가-힣A-Za-z0-9])' + digit + tail + '{7,}', 'gu');
const partial = new RegExp('(?<![0-9])' + prefix + mobileTail + '{1,7}(?:(?![가-힣A-Za-z0-9])|(?<=\\d))', 'gu');
const separator = /[\/\\|∕⁄⧸]+/gu;

function redact(value) {
    const raw = String(value ?? '').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu, '')
        .replace(separator, '/').trim();
    // Resolve an explicit prefix first, even for fragments. Otherwise the
    // surname after "010둘둘0/" could be mistaken for the 7th or 8th digit.
    return raw.replace(mobile, ' ')
        .replace(/(?:\d[.\s-]*){7,}\d/gu, ' ')
        .replace(partial, ' ')
        .replace(localNumber, ' ')
        .replace(/(?<!\d)010(?!\d)|(?<![\p{L}\d])\d{6,7}(?![\p{L}\d])/gu, ' ')
        .replace(/\(\s*\)|\[\s*\]/gu, ' ')
        .replace(/\.+\s+\.*|\s+\.+/gu, ' ')
        .replace(/^[\s/,·.:-]+|[\s/,·.:-]+$/gu, '')
        .replace(/\s+/gu, ' ').trim();
}

const BIDDER_PROVINCE_ALIASES = new Map(Object.entries({
    '서울특별시': '서울', '서울': '서울',
    '부산광역시': '부산', '부산': '부산',
    '대구광역시': '대구', '대구': '대구',
    '인천광역시': '인천', '인천': '인천',
    '광주광역시': '광주', '광주': '광주',
    '대전광역시': '대전', '대전': '대전',
    '울산광역시': '울산', '울산': '울산',
    '세종특별자치시': '세종', '세종': '세종',
    '경기도': '경기', '경기': '경기',
    '강원특별자치도': '강원', '강원도': '강원', '강원': '강원',
    '충청북도': '충북', '충북': '충북',
    '충청남도': '충남', '충남': '충남',
    '전북특별자치도': '전북', '전라북도': '전북', '전북': '전북',
    '전라남도': '전남', '전남': '전남',
    '경상북도': '경북', '경북': '경북',
    '경상남도': '경남', '경남': '경남',
    '제주특별자치도': '제주', '제주도': '제주', '제주': '제주'
}));
const BIDDER_PROVINCE_PREFIXES = Array.from(BIDDER_PROVINCE_ALIASES.keys())
    .sort((a, b) => b.length - a.length);
const BIDDER_LOCAL_REGION_NAMES = new Set(`
    강남 강동 강북 강서 관악 광진 구로 금천 노원 도봉 동대문 동작 마포
    서대문 서초 성동 성북 송파 양천 영등포 용산 은평 종로 중랑 부평
    수원 성남 고양 용인 부천 안산 안양 남양주 화성 평택 의정부 시흥
    파주 김포 광명 군포 이천 오산 하남 양주 구리 안성 포천 의왕 여주 광주
    춘천 원주 강릉 속초 동해 삼척 청주 충주 제천 천안 공주 보령 아산
    서산 논산 계룡 당진 전주 군산 익산 정읍 남원 김제 목포 여수 순천
    나주 광양 포항 경주 김천 안동 구미 영주 영천 상주 문경 경산 창원
    진주 통영 사천 김해 밀양 거제 양산 제주 서귀포 분당 일산 동탄 병점
    과천 동두천 영광 진천 홍성 남지 양평 오남 완도 잠실 수지 진해 광혜원 하단
    전라광주 브뤼셀
`.trim().split(/\s+/));

function stripBidderRegionSuffix(value) {
    return String(value || '').replace(/(?:특별자치시|특별자치도|특별시|광역시|자치시|자치도|시|군|구|읍|면|동)$/u, '');
}

function normalizeBidderRegionPart(value) {
    const original = String(value || '').normalize('NFKC').trim();
    const compact = original
        .replace(/[\(\)\[\]{}（）]/g, '')
        .replace(/\s+/g, '')
        .trim();
    if (!compact) return '';
    if (BIDDER_PROVINCE_ALIASES.has(compact)) {
        return BIDDER_PROVINCE_ALIASES.get(compact);
    }

    for (const prefix of BIDDER_PROVINCE_PREFIXES) {
        if (!compact.startsWith(prefix) || compact.length <= prefix.length) continue;
        const localRaw = compact.slice(prefix.length);
        const local = BIDDER_LOCAL_REGION_NAMES.has(localRaw) ? localRaw : stripBidderRegionSuffix(localRaw);
        const isKnownLocal = BIDDER_LOCAL_REGION_NAMES.has(local);
        const hasAdminSuffix = /^[가-힣]{1,8}(?:시|군|구|읍|면|동)$/u.test(localRaw);
        if (isKnownLocal || hasAdminSuffix) {
            return `${BIDDER_PROVINCE_ALIASES.get(prefix)} ${local || localRaw}`;
        }
    }

    // 안동·강동처럼 이름 자체가 "동"으로 끝나는 실제 지역명은 접미사를
    // 제거하기 전에 먼저 확인한다.
    if (BIDDER_LOCAL_REGION_NAMES.has(compact)) return compact;
    const local = stripBidderRegionSuffix(compact);
    if (BIDDER_LOCAL_REGION_NAMES.has(local)) return local;
    // An arbitrary nickname ending in 구 or 동 is not necessarily a district.
    return '';
}

function parse(value, explicitRegion = '') {
    const raw = redact(value);
    const names = [], regions = new Set();
    function addRegion(region) {
        for (const part of region.split(/\s+/u)) if (part) regions.add(part);
    }
    // Keep bracketed shop labels intact. Only split a dot bordering a location
    // so a brand such as A.B stays recognizable after the phone is removed.
    const tokens = raw.match(/\[[^\]]+\]|\([^)]+\)|[^\s/,·()[\]]+/gu) || [];
    for (const token of tokens) {
        const labelParts = [];
        const parts = /^[[(]/u.test(token) ? [token] : token.split('.');
        for (const part of parts) {
            if (!part) continue;
            const region = normalizeBidderRegionPart(part);
            if (region) addRegion(region);
            else labelParts.push(part);
        }
        if (labelParts.length) names.push(labelParts.join('.'));
    }
    for (const part of redact(explicitRegion).split(/[\s/,·]+/u)) {
        if (part && !names.includes(part)) addRegion(normalizeBidderRegionPart(part) || part);
    }
    return { name: names.join(' '), region: [...regions].join(' ') };
}

function label(value, explicitRegion = '') {
    const { name, region } = parse(value, explicitRegion);
    return [name, region].filter(Boolean).join(' ');
}

return { redact, parse, label };
});
