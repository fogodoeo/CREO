'use strict';
// A signed-off historical exception is per seller and per set of sold lots.
// It never edits a lot, delivery, receipt, shared fee rate or bank account.
const {createHash}=require('node:crypto');
const bad=(msg,status=409)=>{throw Object.assign(new Error(msg),{status})};
const key=channelId=>'creo_commission_only_v1::'+channelId;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const sorted=rows=>rows.map(x=>x.id).sort();
const hash=ids=>createHash('sha256').update(JSON.stringify(ids)).digest('hex');
function read(rows,channelId){
 const row=rows.find(r=>r.key===key(channelId));
 if(!row)return [];
 const entries=JSON.parse(row.value);
 if(!Array.isArray(entries)||entries.some(e=>!e||e.channelId!==channelId||!e.vendorId||e.rate!==10||
    !e.payer||!Array.isArray(e.itemIds)||!e.itemIds.length||e.fingerprint!==hash(e.itemIds)||
    !integer(e.priorCredit)||!integer(e.soldAmount)||e.priorCredit>Math.floor(e.soldAmount/10)))
   bad('회차별 수수료 설정을 확인해 주세요.',503);
 return entries;
}
function currentLots(items,id){
 const lots=items.filter(item=>item.vendorId===id&&item.status==='sold');
 if(new Set(sorted(lots)).size!==lots.length||lots.some(i=>!i.id||!integer(i.soldPrice)))bad('낙찰 금액과 개체번호를 확인해 주세요.');
 return lots;
}
function prepare(channel,data,current,stored,body,now){
 const date=data.round?.date;
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>=new Date(now+32400000).toISOString().slice(0,10)||
    date!==body.date||data.round.channelId!==channel.id||channel.vendorSettlement?.enabled||
    data.items.some(i=>i.status==='live'))bad('방송일과 기존 정산 조건을 확인해 주세요.');
 const v=current.vendors.find(x=>x.vendorId===body.vendorId);
 if(!v||!body.name||body.name!==v.vendorName)bad('업체가 변경됐어요.');
 const lots=currentLots(data.items,v.vendorId),ids=sorted(lots),soldAmount=lots.reduce((n,l)=>n+l.soldPrice,0);
 const fingerprint=hash(ids),entry=stored.find(s=>s.vendorId===v.vendorId&&s.fingerprint===fingerprint);
 if(!ids.length||body.expectedCount!==ids.length||body.soldAmount!==soldAmount||!integer(soldAmount)||!soldAmount||
    !integer(body.priorCredit)||body.priorCredit>Math.floor(soldAmount/10)||
    !integer(body.expectedShipping)||body.expectedShipping!==(v.organizerShippingCost??v.totalAmount)||
    body.rate!==10||typeof body.payer!=='string'||!/^[가-힣]{2,14}$/.test(body.payer))bad('기준 금액·납부 이력·배송비를 다시 확인해 주세요.');
 if(entry){
   if(entry.date!==date||entry.priorCredit!==body.priorCredit||entry.payer!==body.payer||entry.soldAmount!==soldAmount)
     bad('같은 회차에 다른 정산 조건이 저장돼 있어요.');
   return {duplicate:true};
 }
 if(v.receivedAmount||v.pendingReport||v.unassignedReceiptCount||v.waivedAt||v.history.length||v.feeAmount||
    stored.some(s=>s.vendorId===v.vendorId&&s.itemIds.some(id=>ids.includes(id))))bad('기존 입금과 정산 내역을 먼저 확인해 주세요.');
 const updated=[...stored,{channelId:channel.id,vendorId:v.vendorId,date,rate:10,payer:body.payer,
  priorCredit:body.priorCredit,itemIds:ids,fingerprint,soldAmount,updatedAt:new Date(now).toISOString()}];
 return {duplicate:false,row:{key:key(channel.id),value:JSON.stringify(updated)}};
}
function project(row,items,agreements){
 const mine=agreements.filter(a=>a.vendorId===row.vendorId);
 if(!mine.length)return row;
 const member=new Set(items.map(i=>i.id));
 const matches=mine.filter(a=>a.itemIds.some(id=>member.has(id)));
 if(!matches.length)return row;
 const term=matches[0],lots=currentLots(items,row.vendorId);
 if(matches.length!==1||term.fingerprint!==hash(sorted(lots))||term.soldAmount!==lots.reduce((n,l)=>n+l.soldPrice,0))
   bad('저장된 수수료 기준과 낙찰 기록이 달라요. 주관사 확인이 필요해요.');
 let cumulative=0;
 const feeItems=lots.map(l=>{
   const before=Math.floor(cumulative/10);
   cumulative+=l.soldPrice;
   const commission=Math.floor(cumulative/10)-before;
   return {id:l.id,code:l.attributes?.displayNumber||l.name||'',broadcastDate:term.date,status:'sold',
     event:false,soldAmount:l.soldPrice,entryFee:0,commission,totalAmount:commission};
 });
 const totalAmount=Math.floor(cumulative/10),receivedAmount=row.receivedAmount+term.priorCredit;
 return {...row,commissionOnly:true,ratePercent:term.rate,organizerName:term.payer,shippingPayer:term.payer,
   organizerShippingCost:row.totalAmount,shippingAmount:0,shippingFeeItems:[],shippingSupportAmount:0,
   entryFeeAmount:0,commissionAmount:totalAmount,feeAmount:totalAmount,feeItems,
   priorCreditAmount:term.priorCredit,totalAmount,receivedAmount,
   remainingAmount:Math.max(0,totalAmount-receivedAmount),overpaidAmount:Math.max(0,receivedAmount-totalAmount)};
}
module.exports={key,read,prepare,project};
