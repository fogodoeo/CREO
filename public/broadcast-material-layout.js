(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastMaterialLayout=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const box=(x,y,width,height,fontScale=1,visible=true)=>({x,y,width,height,fontScale,opacity:100,visible,autoWidth:false});
 const common=()=>({'p1-host-1':box(12,76,22,9),'p1-host-2':box(66,76,22,9),'p1-host-3':box(39,76,22,9),'p1-ticker':box(3,89,94,9),'p1-progress':box(3,5,20,12,1,false),'p2-progress':box(3,3,12,7,1,false),'p2-info':{...box(72,4,26,19),rightEdge:98},'p2-bidders':box(3,15,23,49),'p2-price':box(3,72,27,23),'p2-parents':box(82,70,16,27),'p2-vendor-logo':box(87,35,11,20),'p2-ticker':box(3,91,94,7,1,false),'p2-waiting':box(34,35,32,25),'p3-board':box(4,5,92,90)});
 const rows={
  'rtb-signal':{
   'p1-host-1':box(10,76,26,11.5),'p1-host-2':box(64,76,26,11.5),'p1-host-3':box(38,76,24,11.5),
   'p1-ticker':box(.6,93.1,98.8,5.85),'p1-progress':box(2.5,3.5,18.5,10),
   'p2-progress':box(.6,1.05,19.8,6.2),'p2-info':{...box(72.9,1.05,26.5,24),rightEdge:99.4,autoWidth:true},
   'p2-bidders':{...box(.6,7.9,19.8,12),autoWidth:true},'p2-price':box(.6,8.35,23,12),
   'p2-bid-terms':box(37.7,1.05,24.6,5.6),'p2-buyer-amount':box(22.8,80.8,54.4,11.2),
   'p2-parents':box(78.4,63,21,29),'p2-vendor-logo':box(88.9,39,10.5,16),
   'p2-ticker':box(.6,93.1,98.8,5.85),'p2-sold':{...box(25,28,50,40),autoWidth:true},'p3-board':box(5,6,90,88)
  },
  'clab-throne':{'p1-host-1':box(11,77,26,12),'p1-host-2':box(61,77,26,12),'p1-host-3':box(39,77,22,12),'p1-ticker':box(3,93,94,5),'p1-progress':box(2.5,3.5,17,9),'p2-progress':box(2.5,3,17,9),'p2-info':{...box(71,3,26.5,24),rightEdge:97.5,autoWidth:true},'p2-price':box(2.5,15,27,24),'p2-parents':box(75.5,55,22,24),'p2-vendor-logo':box(86,40,11.5,10),'p2-ticker':box(2.5,94,95,4.5),'p2-sold':box(25,28,50,40),'p3-board':box(5,5,90,90)},
  'porcelain-native':{'p1-host-1':box(12,76,19,9),'p1-host-2':box(69,76,19,9),'p2-info':{...box(75,4,23,25),rightEdge:98},'p2-bidders':box(2.5,12,23,51),'p2-price':box(2.5,72,28,23)},
  'graphite-glass':{'p1-host-1':box(14,76,19,10),'p1-host-2':box(67,76,19,10),'p2-info':{...box(72,4,26,18),rightEdge:98},'p2-bidders':box(2.5,12,24,57),'p2-price':box(2.5,69,24,26),'p3-board':box(4,6,92,88)},
  'cinema-scarlet':{'p1-host-1':box(13,75,20,10),'p1-host-2':box(67,75,20,10),'p1-ticker':box(2,89,96,9),'p2-info':{...box(71,4,27,18),rightEdge:98},'p2-bidders':box(2,15,23,48),'p2-price':box(2,72,33,24),'p3-board':box(4,5,92,90)},
  'signal-modern':{'p1-host-1':box(15,77,22,10),'p1-host-2':box(65,77,22,10),'p1-ticker':box(0,91,100,9),'p2-info':{...box(70,4,28,20),rightEdge:98},'p2-price':box(0,0,24,36),'p2-bidders':box(0,36,24,64),'p2-parents':box(81,69,17,28),'p3-board':box(4,5,92,91)},
  'daylight-air':{'p1-host-1':box(13,75,21,9),'p1-host-2':box(66,75,21,9),'p1-ticker':box(3,89,94,10),'p2-info':{...box(72,4,26,19),rightEdge:98},'p2-price':box(3,13,27,22),'p2-bidders':box(3,42,24,52),'p2-parents':box(83,69,15,28)},
  'bronze-vault':{'p1-host-1':box(16,77,22,9),'p1-host-2':box(62,77,22,9),'p1-ticker':box(0,90,100,10),'p2-info':{...box(71,4,27,19),rightEdge:98},'p2-bidders':box(2,15,24,53),'p2-price':box(2,71,28,24),'p3-board':box(5,5,90,91)},
  'oled-live':{'p1-host-1':box(12,75,19,10),'p1-host-2':box(69,75,19,10),'p1-ticker':box(1.5,90,97,9),'p2-info':{...box(72,4,26,19),rightEdge:98},'p2-bidders':box(3,13,24,57),'p2-price':box(3,70,24,25),'p3-board':box(3,4,94,92)}
 };
 // Independent coordinates keep sponsor reels out of the three nameplates and the parent photos.
 rows['grand-palace']={
  ...rows['rtb-signal'],
  'p1-progress':box(.9,1.6,19.5,10.8),
  'p1-host-1':box(9.7,78.4,26,11.3),'p1-host-2':box(64.3,78.4,26,11.3),
  'p1-host-3':box(38,78.4,24,11.3),'p1-banner':box(81.1,1.6,18,18),
  'p2-progress':box(.6,1.05,28.4,6.45),
  'p2-bidders':box(.6,8,28.4,6.4,1.1),
  'p2-info':{...box(72.9,1.05,26.5,24,1.2),rightEdge:99.4,autoWidth:true},
  'p2-parents':box(78.4,60,21,32),
  'p2-banner':box(.6,71.5,20.5,20.5),
  'p2-solo-banner':box(78.9,71.5,20.5,20.5),
  'p3-board':box(4,4.5,92,91)
 };
 delete rows['grand-palace']['p2-bid-terms'];
 const supported=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(rows,id.replace(/^material-/,''))&&id.startsWith('material-');
 const copy=value=>JSON.parse(JSON.stringify(value));
 function defaults(id){
  if(!supported(id))return null;
  const value=copy({...common(),...rows[id.slice(9)]});
  if(id==='material-clab-throne'){
   const panel=(y,h)=>({...box(2.5,y,13,h),autoWidth:true,backgroundOpacity:90});
   value['p2-bid-terms']=panel(13.5,7.4);
   value['p2-bidders']=panel(22.2,16);
   value['p2-buyer-amount']=panel(40.3,16);
   value['p2-buyer-count']=panel(58.4,16);
   value['p3-buyer-amount']=box(2.5,15,21.875,30);
   value['p3-buyer-count']=box(2.5,46.3,21.875,30);
  }
  if(['graphite-glass','cinema-scarlet','daylight-air','oled-live'].includes(id.slice(9))){
   value['p2-progress']=box(2.5,3,18.5,8);
   value['p2-ticker']=box(2.5,94,95,5.2);
   value['p2-parents']={...value['p2-parents'],y:63,height:28};
   value['p2-bidders']={...box(2.5,13,18.5,64),autoWidth:true};
   value['p2-price']={...value['p2-price'],y:13,height:26};
  }
  return value;
 }
 function resolve(id,state={}){
  const base=defaults(id),saved=state.themeLayoutPlacements?.[id]||{};
  const result=copy(base?{...base,...saved}:{...(state.layoutPlacements||{})});
  if(id==='material-clab-throne'){
   const slots=['p2-bid-terms','p2-bidders','p2-buyer-amount','p2-buyer-count'];
   const old=saved['p2-bidders'];
   // The former combined placement positioned the terms, then the live list.
   // Split it once, preserving the original top-left and the operator's settings.
   if(old && slots.every(key=>key==='p2-bidders'||!saved[key]) && old.height===65 && old.width===18.5){
    const top=Math.max(0,Math.min(30,old.y));
    for(const key of slots){
     const panel=result[key]=copy(base[key]);
     panel.x=old.x;panel.y=+(top+base[key].y-base['p2-bid-terms'].y).toFixed(5);
     panel.fontScale=old.fontScale??1;panel.visible=old.visible!==false;
     panel.backgroundOpacity=old.backgroundOpacity??(old.opacity<100?old.opacity:90);
    }
   }
  }
  if(id==='material-rtb-signal'){
   const previous=[
    ['p1-ticker',[2.5,92,95,5.7]],['p2-ticker',[2.5,92.8,95,5.2]],
    ['p2-progress',[2.5,2.5,19.8,6.2]],['p2-bidders',[2.5,9.35,19.8,12]],
    ['p2-bid-terms',[38,85.25,24,5.75]],['p2-buyer-amount',[24.5,80.75,51,10.25]],
    ['p2-buyer-amount',[24.5,81.75,51,10.25]],
    ['p2-parents',[76.5,61,21,29]],['p2-vendor-logo',[87,39,10.5,16]],
    ['p2-price',[2.5,9.8,23,12]],['p2-info',[71,3,26.5,24]],
    ['p2-progress',[2.5,3,18.5,8]],['p2-progress',[2.5,2.5,21.5,6.4]],
    ['p2-bidders',[2.5,13,18.5,65]],['p2-bidders',[2.5,9.8,21.5,17]],
    ['p2-buyer-amount',[2.5,69,18.5,21.5]],['p2-buyer-amount',[76,38,21.5,20.5]]
   ];
   // Pre-strip launch layout. Identify the old block set before migrating it.
   // Any intentional edits, including a later move back to a side table, win.
   const oldRank=saved['p2-buyer-amount'];
   if(!saved['p2-bid-terms']&&oldRank?.width===21.5&&oldRank.height===20.5&&
      Math.abs(oldRank.x-78.63354)<.001&&Math.abs(oldRank.y-31.69748)<.001){
    previous.push(
     ['p2-buyer-amount',[oldRank.x,oldRank.y,21.5,20.5]],
     ['p2-progress',[.271608829498291,1.2394961604365595,21.5,6.4]],
     ['p2-bidders',[.06902774175008153,9.079711688006366,21.5,17]],
     ['p2-parents',[79.53872426350912,62.800729257089124,21,29]],
     ['p2-info',[71,.6590643988715268,26.5,24]]
    );
   }
   for(const [slot,rect] of previous){
    if(saved[slot]&&['x','y','width','height'].every((key,i)=>saved[slot][key]===rect[i])){
     if(slot==='p2-info'){
      if(saved[slot].rightEdge!=null&&saved[slot].rightEdge!==97.5)continue;
      result[slot].rightEdge=base[slot].rightEdge;
     }
     for(const key of ['x','y','width','height'])result[slot][key]=base[slot][key];
    }
   }
  }
  return result;
 }
 function stateFor(id,state={}){return supported(id)?{...state,layoutPlacements:resolve(id,state)}:state;}
 return Object.freeze({supported,defaults,resolve,stateFor});
});
