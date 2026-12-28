(() => {
  const channel=document.getElementById('channel-select'),anchor=document.getElementById('review-entries');
  if(!channel||!anchor)return;
  anchor.parentElement.style.flexWrap='wrap';
  const link=document.createElement('a');link.className='btn';link.textContent='방송 예약 관리';link.style.cssText='min-height:48px;display:inline-flex;align-items:center;text-decoration:none';
  const update=()=>{
    const q=new URL(anchor.href,location.origin).searchParams,date=q.get('broadcastDate');
    const target=date?'national-cre-'+date.replaceAll('-',''):'national-cre';
    if(q.get('channel')!=='national-cre'||channel.value!==target){link.remove();return;}
    link.href='/organizer-bookings.html?'+new URLSearchParams({channel:'national-cre',...(date?{broadcastDate:date,returnChannel:channel.value}:{})});
    if(!link.isConnected)anchor.before(link);
  };
  channel.addEventListener('change',update);new MutationObserver(update).observe(anchor,{attributes:true,attributeFilter:['href']});update();
})();
