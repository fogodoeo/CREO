'use strict';
// One approved public source for the operator page, vendor kit and buyer calendar.
// Keep this file free of account details, roster data and session links.
(()=>{
 const broadcast={
   brand:'rtb',name:'RTB',edition:'열성형질 방송',band:'RTB',
   date:'2027-01-05',day:'1월 5일 화요일',time:'밤 8시',
   poster:'/promo-assets/rtb/rtb-20270105.jpg',posterLayout:'wide',
   posterAlt:'1월 5일 화요일 밤 8시 RTB 열성형질 방송. 1부 50명, 2부 50명 총 100명에게 네이버페이 3,000원권'
 };
 const when=broadcast.day+' '+broadcast.time;
 const prize='1부 50명, 2부 50명!\n시청자 총 100명을 추첨해\n네이버페이 3,000원권을 드립니다.';
 const campaign={
   invite:'https://band.us/n/aba7bax9XdB1b',
   drafts:[
     {label:'방송 소개',title:'R, T 다음은 B? 1월 5일 밤 8시 RTB 라이브 경매',
       body:['R, T 다음은 Y 아니냐고요?\n화요일 밤엔 B가 맞습니다. 😉',
         when+'\n네이버 밴드 RTB에서 크레스티드게코\n열성 모프만 모아 라이브 경매를 엽니다.',
         '아잔틱과 초초, 어느 쪽에 더 눈이 가세요?\n입찰 없이 구경만 하셔도 좋아요.',
         prize]},
     {label:'시청 이벤트',title:'입찰 없이도 응모! RTB 시청자 100명에게 네이버페이 3,000원권',
       body:['“오늘은 구경만 할 건데, 저도 되나요?”\n네, 방송만 보셔도 추첨 대상입니다.',
         prize,when+'\n네이버 밴드 RTB에서 크레스티드게코 열성 모프 라이브 경매를 함께 즐겨요.']},
     {label:'짧은 공지',title:'1월 5일(화) 밤 8시 RTB 열성 모프 라이브 경매',
       body:[when+'\n네이버 밴드 RTB에서 크레스티드게코 열성 모프 라이브 경매가 열립니다.',prize]}
   ]
 };
 if(typeof module==='object'&&module.exports){module.exports={broadcast,campaign};return}
 const panel=document.getElementById('rtb-material');
 if(panel&&window.OngPromo)window.OngPromo.renderCampaign(panel,{...broadcast,campaign,instagram:[],permits:[]},()=>panel.isConnected);
})();
