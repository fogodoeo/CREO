'use strict';
const crypto=require('node:crypto');
const {channelKey}=require('./platform-core');
const conflict=message=>Object.assign(new Error(message),{status:409});
async function prepare(repository,channelId,method,body,itemId){
    if(!Object.hasOwn(body,'editorRequestId'))return null;
    if(!/^[A-Za-z0-9_-]{8,80}$/.test(String(body.editorRequestId||''))||!String(itemId||'').trim())throw Object.assign(new Error('저장 요청을 확인할 수 없어요. 창을 다시 열어 주세요.'),{status:422});
    if(method==='PUT'&&!body.expectedUpdatedAt)throw conflict('개체의 최신 정보를 확인한 뒤 다시 저장해 주세요.');
    const key=`creo_workspace_item_write::${channelId}::${body.editorRequestId}`;
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify([method,itemId,body.expectedUpdatedAt||'',body.expectedRoundDate,body.record,...(body.editorBase?[body.editorBase]:[])])).digest('hex');
    const rows=await repository.getRowsByKeys([key]),receipt=rows[0]?JSON.parse(rows[0].value):null;
    if(receipt&&receipt.fingerprint!==fingerprint)throw conflict('이전 저장 요청과 내용이 달라요. 창을 다시 열어 주세요.');
    return {key,fingerprint,record:receipt?.record||null};
}
async function commit(repository,channelId,record,attempt,current){
    const timestamp=new Date(Math.max(Date.now(),(Date.parse(current?.updatedAt)||0)+1)).toISOString();
    const saved={...record,id:String(record.id),channelId,updatedAt:timestamp,createdAt:record.createdAt||timestamp};
    await repository.upsertRows([
        {key:channelKey(channelId,'item',saved.id),value:JSON.stringify(saved)},
        {key:attempt.key,value:JSON.stringify({fingerprint:attempt.fingerprint,record:saved})}
    ]);
    return saved;
}
function assertScope(channel,data,body,record){
    const date=require('./operation-rounds').currentDate(channel,data.items||[]);
    if(typeof body.expectedRoundDate!=='string'||body.expectedRoundDate!==date)throw conflict('방송일이 바뀌었습니다. 선택한 회차에서 개체를 다시 열어 주세요.');
    const itemDate=record.attributes?.broadcastDate||record.attributes?.vendor_entry?.broadcastDate||'';
    if(date&&itemDate&&itemDate!==date)throw conflict('선택한 회차와 개체의 방송일이 다릅니다. 해당 회차에서 등록해 주세요.');
}
// A vendor can save a correction while the administrator is filling out the
// edit sheet. Replay only fields the operator actually changed, never the
// stale item's attachments, auction state, bid log or vendor relationship.
function rebaseWaiting(channel,current,body,broadcast){
    const base=body.editorBase,incoming=body.record,link=current.attributes?.vendor_entry;
    if(!base?.entryId||base.entryId!==link?.entryId||!base.changes||typeof base.changes!=='object'||Array.isArray(base.changes)||
       !(channel.id==='national-cre'||channel.nationalRound?.parentId==='national-cre')||
       !['active','draft'].includes(channel.status)||!current.attributes.broadcastDate||current.attributes.roundTargetChannelId||
       current.id!==incoming?.id||current.vendorId!==incoming.vendorId||link.ownerId!==incoming.attributes?.vendor_entry?.ownerId||
       base.entryId!==incoming.attributes?.vendor_entry?.entryId||current.attributes.broadcastDate!==incoming.attributes.broadcastDate||
       (current.attributes.auctionKind==='event')!==(incoming.attributes.auctionKind==='event')||
       current.status!=='waiting'||incoming.status!=='waiting'||current.winnerPhone||current.winnerName||current.soldPrice>0||
       (broadcast?.activeItemId===current.id&&broadcast.mode!=='standby'))return null;
    for(const log of [current.bidLog,current.bid_log,current.attributes.bid_log,current.attributes.bidLog]){
        if(log==null||log==='')continue;
        try{const rows=typeof log==='string'?JSON.parse(log):log;if(!Array.isArray(rows)||rows.length)return null;}catch{return null;}
    }
    const facts=require('./public/workspace-item-facts'),values=facts.initial(current),next=facts.initial(incoming);
    const labels={name:'개체 번호',lotNumber:'진행 순서',startPrice:'시작가',category:'모프',points:'포인트',groupId:'그룹',
        sex:'성별',weight:'체중',hatchDate:'출생년월일',note:'비고',sireName:'부개체 이름',damName:'모개체 이름'};
    const keys=Object.keys(base.changes);
    if(!keys.length||keys.some(key=>!Object.hasOwn(labels,key)||typeof base.changes[key]!=='string'))return null;
    const merged={...current};
    for(const key of keys){
        const fact=Object.hasOwn(values,key);
        const latest=String((fact?values:current)[key]??''),desired=String((fact?next:incoming)[key]??'');
        if(latest!==base.changes[key]&&latest!==desired){
            const show=s=>key==='sex'?({M:'수컷',F:'암컷',U:'미구분'})[s]||s||'없음':key==='weight'&&s?s+'g':s.slice(0,60)||'없음';
            throw conflict(labels[key]+' 변경됨 · 현재 '+show(latest)+' / 내 입력 '+show(desired));
        }
        if(fact)values[key]=desired;
        else merged[key]=incoming[key];
        if(key==='name')merged.attributes={...current.attributes,displayNumber:desired};
    }
    const invalid=facts.validate(values,current);
    if(invalid)throw conflict(invalid.message);
    return facts.apply(current,merged,values);
}
module.exports={prepare,commit,assertScope,rebaseWaiting};
