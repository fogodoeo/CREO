'use strict';
// Public material only. Vendor contact details and sign-in links stay out of the post.
(()=>{
 const date='2027-01-07',day='1월 7일 목요일',time='저녁 8시',band='크레용';
 const when=day+' '+time;
 const posters=[
   {label:'픽셀 뽑기',poster:'/promo-assets/clab/clab-20270107-pixel.jpg',
     posterAlt:'씨랩 새해 첫 경매 · '+when+' · 크레가 뽑은 주머니 속 참여 업체 다섯 곳'},
   {label:'별빛 슬라이딩',poster:'/promo-assets/clab/clab-20270107-starlight.jpg',
     posterAlt:'씨랩 새해 첫 경매 · '+when+' · 별빛을 타고 만나는 참여 업체 다섯 곳'}
 ];
 const broadcast={brand:'clab',name:'씨랩',edition:'새해 첫 경매',band,date,day,time,
   poster:posters[0].poster,posterAlt:posters[0].posterAlt,posterLayout:'wide'};
 const guests=['크레용 대구본점','크레용 제로(부천점)','크레용 블랙(양산점)','참크레','펜타크레'];
 const campaign={
   page:'/clab-promo-20270107.html',
   bundle:'/promo-assets/clab/clab-20270107-kit.zip',
   invite:'https://band.us/n/a8a8b1h8lbA1j',
   inviteLabel:'네이버 밴드에서 ‘'+band+'’을 검색하거나\n아래 링크로 들어오세요.',
   posters,
   drafts:[
     {label:'방송 소개',title:'새해 첫 입질, 새해 첫 입찰! 1월 7일 씨랩 라이브 경매',
       body:['크레를 볼 때 어디부터 보세요? 👀\n등을 따라 난 무늬? 눈 위로 솟은 볏?',
         '2027년 '+when+'\n씨랩(C-LAB) 새해 첫 라이브 경매가 열려요.',
         '다섯 업체가 준비한 크레스티드게코를\n한 마리씩 가까이 보여 드릴게요.\n궁금한 점은 채팅으로 물어보세요!']},
     {label:'참여 업체',title:'다섯 곳이 함께하는 씨랩 새해 첫 경매에 초대합니다',
       body:['올해 첫 씨랩에 저희도 함께합니다! 👋',
         when+'\n크레스티드게코 라이브 경매에서 만나요.',
         '함께하는 다섯 곳\n'+guests.join('\n')]},
     {label:'짧은 공지',title:'1월 7일(목) 저녁 8시 | 씨랩 새해 첫 경매',
       body:[when+'\n씨랩 새해 첫 크레스티드게코 라이브 경매가 열려요.']}
   ]
 };
 if(typeof module==='object'&&module.exports){module.exports={broadcast,campaign};return}
 const panel=document.getElementById('clab-material');
 if(panel&&window.OngPromo)window.OngPromo.renderCampaign(panel,{...broadcast,campaign,instagram:[],permits:[]},()=>panel.isConnected);
})();
