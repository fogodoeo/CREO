'use strict';
const crypto=require('node:crypto');
const reference=id=>crypto.createHash('sha256').update(String(id)).digest('base64url').slice(0,12);
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
function link(code,reportId){return `https://creok.onrender.com/o/${code}#${reference(reportId)}`;}
function message(amount,url,includesVendorFees=true,vendorName=''){
 // Keep the full action URL within the provider's 90-byte SMS limit.
 const label=includesVendorFees?'정산':'배송비';
 const name=String(vendorName||'').normalize('NFC')
  .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ')
  .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gi,' ')
  .replace(/[^\p{L}\p{N}\p{M}㈜&()_\-+ '·]/gu,' ')
  .replace(/\s+/g,' ').trim();
 if(name){
  const fits=line=>Buffer.byteLength(line+'\n'+url,'utf8')<=90;
  const shown=Number(amount).toLocaleString('ko-KR')+'원';
  const exact=Number(amount)%1000===0?String(Number(amount)/10000)+'만':String(amount)+'원';
  const forms=[...new Set([name,name.replaceAll(' ','')])];
  // Use a full name, never silently round the amount. The destination shows
  // the unabbreviated name, exact amount, lot list and explicit review action.
  for(const form of forms){
   const candidates=[form+' '+label+'신고 '+shown,form+' 신고 '+shown,form+' 신고 '+exact,form+' 신고'+exact];
   const line=candidates.find(fits);
   if(line)return line+'\n'+url;
  }
  for(const form of forms){
   const line=[form+' '+label+'신고',form+' 신고'].find(fits);
   if(line)return line+'\n'+url;
  }
  const letters=Array.from(forms.at(-1));
  for(let n=Math.min(20,letters.length-1);n>=1;n--){
   const short=letters.slice(0,n).join('')+'… 신고';
   if(fits(short))return short+'\n'+url;
  }
 }
 const candidates=[`${label}신고 ${Number(amount).toLocaleString('ko-KR')}원\n${url}`,`${label}신고 ${Number(amount)}원\n${url}`,`${label} 입금신고\n${url}`,`입금신고\n${url}`];
 const text=candidates.find(v=>Buffer.byteLength(v,'utf8')<=90);
 if(!text)fail('입금 확인 링크를 만들지 못했어요. 다시 시도해 주세요.',503);
 return text;
}
function target(ledger,workspace,ref){
 if(!/^[A-Za-z0-9_-]{12}$/.test(ref||''))fail('원래 입금신고 알림의 링크를 다시 열어 주세요.',422);
 const matches=ledger.filter(r=>reference(r.id)===ref);
 if(matches.length!==1)fail('입금신고를 찾을 수 없어요. 정산 목록에서 확인해 주세요.',404);
 const r=matches[0],ids=new Set(r.itemIds||[]),items=workspace.items.filter(i=>ids.has(i.id));
 if(!ids.size||items.length!==ids.size||items.some(i=>i.vendorId!==r.vendorId))fail('입금신고의 회차 연결을 확인해 주세요. 정산 목록에서 확인할 수 있어요.');
 const archives=[...new Set(items.map(i=>i.auctionArchiveId||''))];
 if(archives.length!==1)fail('여러 회차가 연결된 입금입니다. 정산 목록에서 회차를 확인해 주세요.');
 return {reportId:r.id,vendorId:r.vendorId,archiveId:archives[0]};
}
module.exports={reference,link,message,target};
