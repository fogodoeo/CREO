'use strict';
// Share public copy only. Vendor tags and permit details come from the live, scoped kit.
(()=>{
 const broadcast={
   brand:'national',name:'전국크레자랑',edition:'시즌4 서울·인천편',band:'전국크레자랑',
   date:'2027-01-04',day:'1월 4일 월요일',time:'밤 8시',
   poster:'/promo-assets/jeoncre-seoul-incheon-20270104-01.jpg',posterLayout:'pair',
   posterAlt:'전국크레자랑 시즌4 서울·인천편. 1월 4일 월요일 밤 8시 네이버 밴드에서 만나요.',
   posterPages:[
     {src:'/promo-assets/jeoncre-seoul-incheon-20270104-01.jpg',label:'표지',alt:'전국크레자랑 시즌4 서울·인천편. 1월 4일 월요일 밤 8시 네이버 밴드 크레스티드게코 라이브 경매'},
     {src:'/promo-assets/jeoncre-seoul-incheon-20270104-02.jpg',label:'참여 업체',alt:'서울·인천편 참여 업체 11곳. 더숲, 렙소디, 스텔라게코, 헤넥톤, 카민렙타일, 크릭, 베누스게코, 털보삼촌, 오케이게코, 크레리즘, 더블디게코'}
   ]
 };
 const campaign={
   invite:'https://band.us/n/a6a6beMe97Ucc',
   drafts:[
     {label:'방송 소개',title:'새해 첫 전크자, 서울·인천편! 1월 4일(월) 밤 8시',
       body:['1월 4일(월) 밤 8시\n전국크레자랑 시즌4 서울·인천편!',
         '다들 새해 첫 크레는 정하셨나요? ㅎㅎ',
         '서울·인천 업체 11곳이 준비한 크레들,\n한 마리씩 가까이 보여드릴게요.\n궁금한 건 채팅으로 편하게 물어보세요!',
         '매주 월·수 밤 8시 크레스티드게코 라이브 경매\n네이버 밴드 전국크레자랑에서 만나요!']},
     {label:'짧은 공지',title:'1월 4일(월) 밤 8시 전국크레자랑 시즌4 서울·인천편',
       body:['1월 4일(월) 밤 8시\n전국크레자랑 시즌4 서울·인천편!',
         '서울·인천 업체 11곳이 함께하는\n크레스티드게코 라이브 경매입니다.\n네이버 밴드 전국크레자랑에서 만나요!']}
   ]
 };
 if(typeof module==='object'&&module.exports){module.exports={broadcast,campaign};return}
 const panel=document.getElementById('jeoncre-material');
 if(panel&&window.OngPromo)window.OngPromo.renderCampaign(panel,{...broadcast,campaign,instagram:[],permits:[]},()=>panel.isConnected);
})();
