'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CreoDodosiInbound=api;
})(typeof window==='object'?window:globalThis,function(){
 // Only the destination is shared. Each vendor chooses their own shop and date.
 const destination='대구 하이딩플레이스';
 const url='https://www.dodosi.co.kr/order?shop=55acb9d0-7590-46f5-98cb-410191413300';
 function render(host,ui){
  if(!host)return;
  const modern=typeof ui?.deliveryMark==='string';
  const heading=modern?'<span>보내실 곳</span>':'<h2 id="inbound-title">보내실 곳</h2>';
  const link=modern?ui.deliveryMark+'<span>일정 확인 및 예약</span>'+ui.chevron:'도도시 일정 확인 및 예약';
  host.innerHTML='<div class="send-head">'+heading+'<strong>'+destination+'</strong></div>'+
    '<a class="send-direct" href="'+url+'" target="_blank" rel="noopener noreferrer" aria-label="도도시 일정 확인 및 예약 (새 창)">'+link+'</a>';
 }
 return Object.freeze({render});
});
