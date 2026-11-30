(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoP4Layout=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const defaults=Object.freeze({brand:Object.freeze({x:50,y:32,width:26,fontScale:1}),region:Object.freeze({x:50,y:48,width:28,fontScale:1}),guests:Object.freeze({x:50,y:6,width:90,fontScale:1})});
 const limits={x:[0,100],y:[0,100],width:[4,100],fontScale:[.5,2]};
 function number(value,fallback,range){const n=Number(value);return value!==null&&value!==''&&Number.isFinite(n)?Math.max(range[0],Math.min(range[1],n)):fallback;}
 function normalize(input={}){return Object.fromEntries(Object.entries(defaults).map(([id,base])=>{const raw=input&&typeof input[id]==='object'&&!Array.isArray(input[id])?input[id]:{};return[id,Object.fromEntries(Object.keys(base).map(key=>[key,number(raw?.[key],base[key],limits[key])]))];}));}
 function fromState(state={}){
  if(state.page4Placements&&typeof state.page4Placements==='object'&&!Array.isArray(state.page4Placements))return normalize(state.page4Placements);
  const legacy=['page4CenterX','page4CenterY','page4CenterWidth','page4FontScale'].some(key=>Object.hasOwn(state,key));
  if(!legacy)return normalize();
  const x=number(state.page4CenterX,50,limits.x),y=number(state.page4CenterY,42,limits.y),width=number(state.page4CenterWidth,24,limits.width),fontScale=number(state.page4FontScale,1,limits.fontScale);
  return normalize({brand:{x,y:y-8,width,fontScale},region:{x,y:y+8,width,fontScale}});
 }
 return Object.freeze({defaults,normalize,fromState});
});
