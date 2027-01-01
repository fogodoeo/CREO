'use strict';
const National=require('./national-broadcast');
const {createRoundRoster,plain,ROOT}=require('./vendor-round-roster');
const Instagram=require('./public/ong/instagram');
const {isRtb}=require('./rtb-broadcast-date');
const januaryRtb=require('./public/ong/rtb-20270105');
const seoulOpener=require('./public/ong/jeoncre-20270104');
const januaryClab=require('./public/ong/clab-20270107');
const {format,valid}=require('./public/contact-number');
const {start}=require('./broadcast-booking');

const dayLabel=date=>{
 const d=new Date(date+'T00:00:00Z');
 return (d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일 '+('일월화수목금토'[d.getUTCDay()])+'요일';
};

// Only an exact match may use finished artwork. New dates get the live brand
// template, never a cropped launch ad or a poster from the last broadcast.
const artwork=new Map([
 ['national-cre/2026-12-23','/promo-assets/jeoncre-grand-20261223-v2.jpg'],
 ['rtb-20261215/2026-12-15','/promo-assets/rtb/launch-20261215.png']
]);

function publicTitle(channel,date,national){
 if(national){
   if(National.isGrand(date))return {brand:'national',name:'전국크레대자랑',edition:'',band:'전국크레자랑'};
   const number=National.seasonForDate(date),season=number?'시즌'+number:National.SEASON3_DATES.includes(date)?'시즌3':'';
   return {brand:'national',name:'전국크레자랑',band:'전국크레자랑',edition:[season,National.sessionName(date)+'편'].filter(Boolean).join(' ')};
 }
 if(isRtb(channel))return {brand:'rtb',name:'RTB',band:'열성가락',edition:'열성 모프 경매'};
 const label=plain(channel.name).replace(/(?:\s*[·-]?\s*)(?:20\d\d[./-])?\d{1,2}(?:[./-]|월\s*)\d{1,2}일?(?:\s*\([월화수목금토일]\))?$/,'').trim();
 return {brand:'live',name:label||'옹동2',edition:''};
}
function materialsFor(channel,date,national){
   if(national&&date===seoulOpener.broadcast.date)return seoulOpener;
   if(!national&&channel.id==='clab-20270107'&&date===januaryClab.broadcast.date)return januaryClab;
   // RTB keeps its original channel ID when the scheduled broadcast changes.
   if(!national&&date===januaryRtb.broadcast.date&&isRtb(channel)&&channel.id!=='rtb-preview')return januaryRtb;
   const hour=national?new Date(start(date)+9*3600000).getUTCHours():null;
   const time=hour==null?'':(hour>=18?'밤 ':hour>=12?'오후 ':'오전 ')+(hour%12||12)+'시';
   return {broadcast:{date,time,day:dayLabel(date),...publicTitle(channel,date,national)}};
}
function programInfo(channel,date,national){
   return {...materialsFor(channel,date,national).broadcast};
}
function usableHandle(value){
 try{return Instagram.normalize(value||'')}catch{return ''}
}
function publish(handles,records){
 const seenTags=new Set(),seenPermits=new Set(),instagram=[],permits=[];
 for(const v of handles){
   const username=usableHandle(v.instagramId);
   if(!username||seenTags.has(username))continue;
   seenTags.add(username);instagram.push({name:plain(v.name),username});
 }
 for(const record of records){
   if(!record)continue;
   const name=plain(record.name),permitNumber=plain(record.permitNumber);
   const address=plain(record.address),phone=plain(format(plain(record.phone)));
   if(!name||!permitNumber||!address||!valid(phone))continue;
   const key=JSON.stringify([name,permitNumber,address,phone]);
   if(seenPermits.has(key))continue;
   seenPermits.add(key);permits.push({name,permitNumber,address,phone});
 }
 permits.sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 return {instagram,permits};
}

function createVendorPromoKit({directory,booking,entries,access,documents,subject}){
 const resolve=createRoundRoster({directory,booking,entries});
 return async function kit(context,date){
   const {scope,national,rows}=await resolve(context,date),{channel}=context;
   const [profiles,epochs]=await Promise.all([directory.read(),access.filingEpochs()]);
   const byProfile=new Map(profiles.profiles.filter(p=>!p.deletedAt).map(p=>[p.id,p]));
   const contexts=[],seen=new Set();
   for(const v of rows){
     const d=byProfile.get(v.directoryId);
     if(!d||!d.members.some(m=>m.channelId===scope&&m.vendorId===v.id))continue;
     const companyId=d.members.find(m=>m.channelId===ROOT)?.vendorId;
     if(companyId&&!epochs.has(companyId))continue;
     const vendorSubject=subject(scope,v,d);
     if(seen.has(vendorSubject))continue;
     seen.add(vendorSubject);
     contexts.push({vendorSubject,filingEpoch:epochs.get(companyId)||d.standaloneFilingEpoch||''});
   }
   // The same explicit publication grant as the broadcast and promo library.
   // Missing or revoked grants never fall back to shipping or filing addresses.
   const records=contexts.length?await documents.promotionalPermits(contexts,{national}):[];
   const {broadcast:info,campaign}=materialsFor(channel,date,national);
   return {...info,poster:info.poster||artwork.get(scope+'/'+date)||'',
     ...(campaign?{campaign}:{}),...publish(rows,records)};
 };
}
module.exports={createVendorPromoKit,programInfo};
