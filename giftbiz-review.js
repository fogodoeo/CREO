'use strict';

// Only this campaign is connected. There is deliberately no order or mutation endpoint.
const campaign = 'rtb-20261215';
const pathname = '/api/platform/channels/' + campaign + '/giftbiz-review';
const products = [
    {group:'part1', title:'1부 시청', template:'RTB 1215 1부 시청 당첨', price:5000, count:50},
    {group:'part2', title:'2부 시청', template:'RTB 1215 2부 시청 당첨', price:5000, count:48},
    {group:'sold', title:'낙찰', template:'RTB 1215 낙찰 개체당 혜택', price:10000, count:40}
];
const held = [
    {code:'B223', title:'옹동', reason:'2부 당첨자 확인', price:5000},
    {code:'B383', title:'크레에이트', reason:'2부 당첨자 확인', price:5000},
    {code:'A16', title:'장수크레', reason:'낙찰 혜택 별도 보류', price:10000}
];
function check(ok) {
    if (!ok) throw Error('Invalid gift review data');
}
function parseCampaign(raw) {
    const data = JSON.parse(raw);
    check(data.channel === campaign && /^[A-Za-z0-9]{32}$/.test(data.key));
    const tokens = products.map(({group})=>data.tokens[group]);
    check(new Set(tokens).size===3 && tokens.every(t=>typeof t==='string' && /^[A-Za-z0-9_.~-]{24,256}$/.test(t)));
    const people = new Map(), viewers = new Set(), lots = new Set();
    const groups = products.map(product=>{
        const {group,count} = product;
        const source = data.roster[group], seen = new Set();
        check(Array.isArray(source) && source.length===count);
        const rows = source.map(([ref,name,tail,code])=>{
            // Opaque person reference, pre-masked name, phone suffix and optional lot.
            check(Number.isSafeInteger(ref) && ref>=1 && ref<=114 && typeof tail==='string' && /^\d{4}$/.test(tail));
            check(typeof name==='string' && /^[가-힣A-Za-z]·[가-힣A-Za-z]?$/.test(name));
            check(!people.has(ref) || people.get(ref)===tail);
            people.set(ref,tail);
            if(group==='sold'){
                check(typeof code==='string' && /^(?:A(?:0[1-9]|1[0-578])|B(?:0[1-9]|1[0-9]|2[01])|E0[12])$/.test(code) && !lots.has(code));
                lots.add(code);
            }else{
                check(code==='' && !seen.has(ref));
                viewers.add(ref);
            }
            seen.add(ref);
            return {name,tail,code};
        });
        return {...product,rows,people:seen.size};
    });
    check(people.size===114 && viewers.size===89 && groups[2].people===28);
    return {key:data.key,tokens,groups,totalPeople:people.size};
}

async function readReview(config,fetcher,signal) {
    async function read(path) {
        const response=await fetcher('https://gateway-giftbiz.kakao.com/openapi/giftbiz/v1/'+path,{
            method:'GET',headers:{Authorization:'KakaoAK '+config.key,Accept:'application/json'},
            redirect:'error',signal
        });
        check(response.ok);
        return response.json();
    }
    const [balance,...details] = await Promise.all([
        read('cash/balance'), ...config.tokens.map(token=>read('template/'+encodeURIComponent(token)))
    ]);
    const cash=balance.total_cash;
    check(Number.isSafeInteger(cash) && cash>=0);
    const groups=config.groups.map(({template,...g},i)=>{
        const d=details[i],sent=d.gift_sent_count,stock=d.gift_stock_count;
        check(d.template_name===template && d.product?.product_price===g.price &&
            d.product.product_name==='네이버페이 상품권 '+g.price.toLocaleString('ko-KR')+'원권 (교환권)' &&
            d.budget_type==='LIMITED' && d.gift_budget_count===g.count && d.bm_sender_name==='옹동2 RTB' &&
            d.start_at==='20261216000000' && d.end_at==='20270101000000' && !!d.mc_image_url);
        check(Number.isSafeInteger(sent) && Number.isSafeInteger(stock) && sent>=0 && stock>=0 && sent+stock<=g.count);
        return {...g,sent,stock,active:d.order_template_status==='ALIVE'};
    });
    return {campaign,totalPeople:config.totalPeople,groups,cash,held,checkedAt:new Date().toISOString()};
}

function createReview({hasAdminSession,sendJson,env=process.env,fetcher=globalThis.fetch,timeout=7500}) {
    let pending;
    return async function review(req,res,url) {
        if(url.pathname!==pathname) return false;
        const reply=(status,value)=>{sendJson(res,status,value);return true;};
        if(!await hasAdminSession(req))return reply(401,{error:'관리자로 다시 로그인해 주세요.'});
        if(req.method!=='GET')return reply(405,{error:'조회만 가능합니다.'});
        if(url.search || req.headers['sec-fetch-site']==='cross-site')return reply(403,{error:'운영 홈에서 열어 주세요.'});
        if(!env.CREO_GIFTBIZ_RTB_20261215)return reply(503,{error:'카카오 선물 연결을 기다리고 있어요.'});
        try{
            if(!pending){
                const config=parseCampaign(env.CREO_GIFTBIZ_RTB_20261215);
                pending=readReview(config,fetcher,AbortSignal.timeout(timeout)).finally(()=>{pending=undefined;});
            }
            const verified=await pending;
            if(!res.destroyed)return reply(200,verified);
            return true;
        }catch{
            // Never propagate provider errors: they may contain a URL with a template token.
            return reply(502,{error:'카카오 잔액 또는 템플릿 설정을 확인하지 못했어요. 잠시 후 다시 조회해 주세요.'});
        }
    };
}
module.exports={createReview,parseCampaign,readReview,pathname};
