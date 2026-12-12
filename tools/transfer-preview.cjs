'use strict';
// Synthetic data, isolated SQLite, fake notification provider. No production writes.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {fixture}=require('./national-settlement-fixture.cjs');
async function start(port=4347){
 const origin='http://127.0.0.1:'+port,f=await fixture({origin});
 const registered=await f.repository.getRecord('national-cre','vendor','v1');
 await f.repository.upsertRecord('national-cre','vendor',{...registered,address:'서울특별시 가상구 검수로 10'});
 const vendor=await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId:'v1'});if(vendor.status!==200)throw Error(vendor.body);
 const vcode=vendor.json().code;let failNext=false;
 const item=await f.repository.getRecord('national-cre','item','a01');await f.repository.upsertRecord('national-cre','item',{...item,name:'검수용 크레스티드게코',category:'헷100 아잔틱 릴리'});
 const saved=await f.request('POST','/buyer-shipping',f.saveBody,false);if(saved.status!==200)throw Error(saved.body);
 for(const s of await f.repository.listRecords('national-cre','shipment'))await f.repository.upsertRecord('national-cre','shipment',{...s,recipientName:'가상 구매자',address:'가상 정거샵 주소'});
 const routes={buyer:'/transfer-document.html?role=buyer&code='+f.code+'&itemId=a01',vendor:'/transfer-document.html?role=vendor&code='+vcode+'&itemId=a01',items:'/buyer-shipping.html?code='+f.code+'#items',checkout:'/vendor-checkout.html?code='+vcode,promo:'/rtb-promo.html'};
 const root=path.resolve(__dirname,'../public');
 const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,origin);
  if(url.pathname==='/__preview/fail-next'){failNext=true;res.writeHead(200);res.end('Synthetic next save failure');return;}
  if(url.pathname==='/__preview/restart'){f.restart();res.writeHead(200);res.end('Synthetic API restarted');return;}
  const route=url.pathname.slice(1);
  if(Object.hasOwn(routes,route)){
   res.writeHead(303,{Location:routes[route],'Cache-Control':'no-store'});res.end();return;
  }
  if(url.pathname==='/'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>양도·양수 PDF 로컬 미리보기</title><link rel="stylesheet" href="/checkout-ui.css"><link rel="stylesheet" href="/transfer-document.css">
    <style>
     h1{margin:10px 0;font-size:25px}h2{font-size:16px;margin:28px 0 8px}
     .document-shell{padding-top:32px}p{font-size:15px;color:var(--muted)}
     .route{display:flex;align-items:center;justify-content:space-between;padding:14px 12px;gap:12px;border-bottom:1px solid #dce4ea;font-weight:650;text-decoration:none;color:#214f79;font-size:16px}
     .route small{display:block;color:var(--muted);font-weight:450;font-size:14px;margin-top:4px}
     .route:focus-visible{outline:3px solid var(--focus)}
     .route:hover{background:#f3f6fb}.eyebrow{font-weight:700;color:#214f79}
    </style></head><body><main class="document-shell"><div class="eyebrow">로컬 테스트</div>
    <h1>양도·양수 신고서</h1><p>가상 거래예요. 예시 이름과 서명만 입력하세요. 실제 신고나 알림 발송은 없어요.</p>
    <h2>양쪽 정보 입력</h2>
    <a class="route" href="/vendor"><span>출품업체 <small>등록된 업체 정보 확인과 서명</small></span><span aria-hidden="true">›</span></a>
    <a class="route" href="/buyer"><span>낙찰자 <small>첫 신고에 쓸 정보와 서명 저장</small></span><span aria-hidden="true">›</span></a>
    <h2>거래에서 PDF 열기</h2>
    <a class="route" href="/checkout">업체 낙찰·정산<span aria-hidden="true">›</span></a>
    <a class="route" href="/items"><span>낙찰자 내 개체<small>상세 보기에서 양수 신고서 PDF 열기</small></span><span aria-hidden="true">›</span></a>
    <p>두 사람의 정보를 저장한 뒤 각자 본인의 서명을 확인하고 PDF를 만들 수 있어요.</p>
    </main></body></html>`);return;
  }
  if(failNext&&req.method==='POST'&&url.pathname.endsWith('/transfer')){failNext=false;res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'검수용 저장 실패. 다시 저장해 주세요.'}));return;}
  if(url.pathname.startsWith('/api/')&&await f.api.handle(req,res,url))return;
  const file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.ttf':'font/ttf'}[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
 }catch{res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'로컬 검수 서버 오류'}));}});
 await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));return {origin,routes,f,close:async()=>{await new Promise(resolve=>server.close(resolve));f.close();}};
}
if(require.main===module)start(Number(process.argv.find(arg=>arg.startsWith('--port='))?.slice(7))||4347).then(f=>console.log('Local synthetic preview: '+f.origin+'/')).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={start};
