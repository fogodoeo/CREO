'use strict';
// A disposable, loopback-only catalog. No external SMS, account or auction data.
const http=require('node:http'), path=require('node:path'), fs=require('node:fs');
const {fixture,item}=require('./national-settlement-fixture.cjs');
const {normalizeChannel}=require('../platform-core');
const date='2026-12-09';
const sampleNames=['바람정원','온유게코','구름 숲 & 라임','노을 크레','가을빛 브리딩 스튜디오','달빛정원','새벽게코','초록섬','오후의 정원','파도와 숲'];
const winners=['김하늘','박겨울','이새봄','윤가람','윤가람','한수빈','이보라','김해솔','배건우','송시온','한새별','이다움'];
const phone=n=>'0100000'+String(n).padStart(4,'0');

async function seed({withLive=false}={}) {
    const checkedAt=new Date().toISOString();
    const f=await fixture({apiOptions:{deliverySchedules:{
        isEnabled:()=>false,revision:()=>0, dodosiRoutes:{get:async()=>({
            origin:'s1',checkedAt,discountBp:5000,
            shops:[{id:'s1',label:'[대구] 크레용(대구)',region:'대구'},{id:'s2',label:'[경기/용인] 가상 정거샵',region:'경기'}],
            routes:[{from:'s1',to:'s2',available:true,slots:[{dropoff:'2026-12-13',pickup:'2026-12-13',arrival:'2026-12-17'}],quote:{total:28000}}]
        })},
        estimate:async()=>null, enrichRates:async(_channel,_id,rates)=>rates
    }}});
    try {
        const repo=f.repository;
        const directory=require('../vendor-directory').createVendorDirectory(repo);
        const year=Date.now()<Date.parse('2026-12-15T00:00:00+09:00')?2026:new Date().getFullYear()+1;
        const channel=(id,name,day,status='active')=>normalizeChannel({id,name,status,dataAdapter:'platform',
            ...(id==='rtb-20261215'?{broadcastTheme:'material-rtb-signal'}:{}),
            vendorSettlement:{enabled:true,entryFee:10000,ratePercent:10},
            shippingDefaults:{enabledCarriers:['dodosi'],pickupLocations:['현장 수령'],deliverySchedule:{enabled:true,auctionDate:day}}});
        const first='rtb-20261215',second='clab-1217';
        const channels=[channel('national-cre','전국크레자랑',date),
            channel(first,'RTB · 12월 15일',year+'-12-15'),
            channel(second,'씨랩 · 12월 20일 노말편',year+'-12-20','draft')];
        if(withLive)channels.push(channel('studio-live','진행 중인 가상 방송',date));
        await repo.saveCatalog(channels);
        await repo.setActiveChannel('national-cre');
        const stamp='2026-12-10T02:30:00.000Z';
        for (const channel of channels) {
            const id=channel.id;
            for(let n=0;n<(id===first?10:6);n++){
                const vendorId='v'+(n+1), vendor={id:vendorId,name:sampleNames[n],manager:'담당 '+(n+1),phone:phone(n+101),paymentMethods:['bank_transfer','card'],bankName:'가상은행',bankAccount:'000-000',bankHolder:sampleNames[n]};
                if(id===first&&n>=8)vendor.phone='';
                await repo.upsertRecord(id,'vendor',vendor);
                if(id===first){
                    const {id:directoryId}=await directory.enroll(id,vendorId);
                    const count=n===0?4:n<8?2:0;
                    const entries=[];
                    for(let k=1;k<=count;k++){
                        const key='r'+(n*2+k+(n?2:0));
                        const approved=n>0&&n<=5;
                        entries.push({id:'e'+key,channelId:id,channelVendorId:vendorId,code:'개체 '+k,photoIds:[],parentIds:[],
                            status:approved?'approved':n===7?'draft':'submitted',...(approved?{itemId:key}:{})});
                        if(approved)await repo.upsertRecord(id,'item',item(key,vendorId,{name:'A'+String(n*2+k-2).padStart(2,'0'),status:'waiting',winnerName:'',winnerPhone:'',soldPrice:0,attributes:{broadcastDate:year+'-12-15'}}));
                    }
                    await repo.upsertRows([{key:'vendor_entries_v1::'+directoryId,value:JSON.stringify({schema:1,ownerId:directoryId,entries,parents:[],parentHistory:[],media:[],requests:[]})}]);
                }
            }
        }
        for(let n=1;n<=22;n++){
            const code=n===3?'b03':'a'+String(n).padStart(2,'0'),vendorId='v'+(n===1?1:(n-1)%6+1);
            const i=n<=12?n-1:(n-13)%9;
            const lot=item(code,vendorId,{attributes:{broadcastDate:date,displayNumber:code.toUpperCase()},winnerName:winners[i],winnerPhone:phone(201+i),status:n===22?'passed':'sold',soldPrice:10000*(4+(n*13)%55)});
            await repo.upsertRecord('national-cre','item',lot);
            if([2,3,14,15,19,22].includes(n))continue;
            const paid=![4,16,18].includes(n);
            const delivery=n%3!==1;
            const amount=lot.soldPrice+(delivery?14000:0);
            await repo.upsertRecord('national-cre','shipment',{id:'s'+n,itemId:code,vendorId,recipientName:lot.winnerName,recipientPhone:lot.winnerPhone,
                method:delivery?'delivery':'pickup',carrier:delivery?'도도시':'',address:delivery?'가상 정거샵':'현장 수령',cost:delivery?14000:0,updatedAt:stamp,
                ...(delivery?{pargeRegion:'경기',pargeShop:'가상 정거샵'}:{}),
                paymentMethod:'bank_transfer',buyerSubmittedAt:stamp,paymentStatus:n===21?'refunded':paid?'paid':'bank_transfer_reported',paymentConfirmedAmount:paid?amount:0});
        }
        await repo.upsertRecord('national-cre','archive',{id:'past',title:'지난 전크자',closedAt:'2026-12-07T14:00:00Z'});
        await repo.upsertRecord('national-cre','item',item('archive01','v2',{auctionArchiveId:'past',attributes:{broadcastDate:'2026-12-07'},soldPrice:75000,winnerName:'백샘',winnerPhone:phone(401)}));
        const ledger=[{id:'preview-report-1',vendorId:'v1',vendorName:sampleNames[0],amount:174000,reportedAt:stamp,itemIds:['a01'],status:'pending'},
            {id:'preview-report-2',vendorId:'v2',vendorName:sampleNames[1],amount:17500,reportedAt:'2026-12-08T12:20:00Z',itemIds:['archive01'],status:'pending'}];
        await repo.upsertRows([{key:'creo_organizer_shipping_ledger::national-cre',value:JSON.stringify(ledger)}]);
        if(withLive)await repo.upsertRecord('studio-live','item',item('now','v1',{status:'live',name:'A05',attributes:{broadcastDate:date}}));
        return f;
    } catch(e){f.close();throw e;}
}

async function start({port=0,withLive=false}={}) {
    const f=await seed({withLive}), calls=[];
    const root=path.resolve(__dirname,'../public');
    const server=http.createServer(async(req,res)=>{
        try{
            const url=new URL(req.url,'http://127.0.0.1');
            res.setHeader('Cache-Control','no-store');
            res.setHeader('X-Robots-Tag','noindex');
            res.setHeader('Content-Security-Policy',"connect-src 'self'; form-action 'self'; frame-ancestors 'self'");
            res.setHeader('Referrer-Policy','no-referrer');
            if(req.method!=='GET'){
                res.writeHead(405,{'Content-Type':'application/json; charset=utf-8','Allow':'GET'});
                res.end(JSON.stringify({error:'가상 데이터 미리보기에서는 저장할 수 없어요.'}));return;
            }
            if(url.pathname==='/api/google-sheets/config'){
                res.writeHead(200,{'Content-Type':'application/json'});res.end('{"configured":false}');return;
            }
            if(['/favicon.svg','/favicon.ico'].includes(url.pathname)){res.writeHead(204);res.end();return;}
            if(url.pathname.startsWith('/api/platform/')){
                calls.push(req.method+' '+url.pathname+url.search);
                const result=await f.request(req.method,url.pathname.slice('/api/platform'.length)+url.search);
                res.writeHead(result.status||404,{'Content-Type':'application/json; charset=utf-8'});
                res.end(result.body);return;
            }
            const target=path.resolve(root,'.'+(['/main','/main/','/'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
            if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return;}
            const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
            res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream'});
            if(target===path.join(root,'index.html')){
                res.end(fs.readFileSync(target,'utf8').replace('<title>','<title>[가상 데이터] ')
                    .replace('>운영 관리</a>','>가상 데이터</a>')
                    .replace('CREO<span>운영 관리</span>','CREO<span>가상 데이터</span>'));
                return;
            }
            fs.createReadStream(target).pipe(res);
        }catch(error){if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);}).catch(err=>{f.close();throw err;});
    return {f,calls,origin:'http://127.0.0.1:'+server.address().port,
        close:async()=>{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});f.close();}};
}
module.exports={seed,start};
if(require.main===module)start({port:Number(process.argv[2]||4483)}).then(app=>{
    console.log(app.origin+'/main');
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>app.close().then(()=>process.exit(0)));
}).catch(error=>{console.error(error);process.exitCode=1;});
