'use strict';
const National=require('./national-broadcast');
const {programInfo}=require('./vendor-promo-kit');
const {validDate,ROOT}=require('./vendor-round-roster');
const {today}=require('./vendor-intake-window');

const live=c=>c?.status==='active'&&c.dataAdapter==='platform'&&!c.deletedAt&&
  c.features?.auction!==false&&c.features?.broadcast!==false&&c.features?.shipping!==false;

// Project the public programme only. The buyer history remains a separate,
// permission-scoped list. Never forward a channel, custom name, code or roster.
function broadcastCalendar(catalog,now){
  const list=catalog?.channels||[],from=today(now),programmes=new Map();
  const add=info=>{
    if(validDate(info.date)&&info.date>=from)programmes.set(info.date+'/'+info.brand,info);
  };
  if(list.some(c=>c.id===ROOT&&live(c))){
    const {dates,blocked}=National.applicationCalendar(list);
    for(const c of list)if(National.isRegionalRound(c)){
      // A dated output stays in draft until the studio takes it live.
      // An announced date can already accept entries and be advertised.
      const announced=c.status==='draft'&&National.APPLICATION_DATES.includes(c.nationalRound.date);
      if(!live(announced?{...c,status:'active'}:c))blocked.add(c.nationalRound.date);
    }
    for(const date of dates)if(date>=from&&!blocked.has(date))add(programInfo(null,date,true));
  }
  for(const c of list){
    if(!live(c)||c.nationalRound)continue;
    const date=c.shippingDefaults?.deliverySchedule?.auctionDate;
    if(!validDate(date)||date<from)continue;
    if(/^rtb(?:-\d{8})?$/.test(c.id))add(programInfo(c,date,false));
    if(/^(?:clab|creyon)(?:-\d{8})?$/.test(c.id)){
      const info=programInfo({name:'씨랩'},date,false);
      add({...info,brand:'clab',edition:'크레용 라이브'});
    }
  }
  return {today:from,events:[...programmes.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.brand.localeCompare(b.brand)).slice(0,60)};
}
module.exports={broadcastCalendar};
