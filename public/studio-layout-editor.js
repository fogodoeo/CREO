(() => {
 'use strict';
 const params=new URLSearchParams(location.search),channelId=String(params.get('channel')||'').replace(/[^a-z0-9-]/g,''),page=Math.max(1,Math.min(3,Number(params.get('page'))||1));
 const $=id=>document.getElementById(id),frame=$('frame'),settingsFrame=$('settings-frame'),drafts=new Map();let model=CreoLayoutDraft.create(),layoutThemeId='';
 const quick=$('rtb-quick');
 let displayReady=false;
 const fullQuickControls=()=>['material-rtb-signal','material-grand-palace'].includes(layoutThemeId);
 function showQuick(){
  quick.hidden=page!==2||!displayReady;
  const full=fullQuickControls();
  const gala=layoutThemeId==='material-grand-palace',rank=quick.querySelector('[data-display="page2BuyerAmountOn"]').closest('label');
  for(const el of quick.querySelectorAll('[data-gala-key]'))el.hidden=!gala;
  rank.lastChild.textContent=$('ranking-shortcut').textContent=gala?'업체 순위':'누적 순위';
  rank.title=gala?'실시간 업체 순위 표시 전환 (Alt+2)':'누적 낙찰액 순위 표시 전환 (Alt+2)';
  for(const input of quick.querySelectorAll('[data-display]')){
   const field=input.dataset.display;
   const unsupported=field==='page2ClosingOn'?!gala:field==='rtbFinish'?layoutThemeId!=='material-rtb-signal':!full&&field!=='page2ParentsOn';
   (input.closest('label')||input).hidden=unsupported;
   input.disabled=unsupported;
  }
  quick.querySelector('details').hidden=!full;
  quick.classList.toggle('photos-only',!full);
 }
 function useTheme(id){const key=String(id||'');if(key===layoutThemeId)return;drafts.set(layoutThemeId,model);layoutThemeId=key;model=drafts.get(key)||CreoLayoutDraft.create();drafts.set(key,model);showQuick();
  const gala=key==='material-grand-palace';
  for(const option of $('p2-scene').querySelectorAll('[data-gala-scene]'))option.hidden=!gala;
  if(!gala&&['solo','family','closing'].includes($('p2-scene').value)){
   $('p2-scene').value='item';
   frame.contentWindow?.postMessage({type:'creo-preview-p2-scene',scene:'item'},location.origin);
  }}
 for(const input of quick.querySelectorAll('[data-display]'))input.onchange=()=>{
  if(!quick.hidden&&!input.disabled)settingsFrame.contentWindow.postMessage({type:'creo-rtb-toggle',channelId,name:input.dataset.display,value:input.type==='checkbox'?input.checked:input.value},location.origin);
 };
 function quickKey(event){
  if(quick.hidden||event.defaultPrevented||event.repeat||event.isComposing||!event.altKey||event.ctrlKey||event.shiftKey||event.metaKey||
      event.target?.isContentEditable||event.target?.closest?.('textarea,select:not([data-display]),input:not([type="checkbox"]),[contenteditable]'))return;
  const key=event.code?.replace(/^(?:Digit|Numpad)/,'');
  const role=({0:'all',4:'sire',5:'dam',6:'sibling',7:'hatchling',8:'mating'})[key];
  const field=role?'page2ParentRole':({1:'page2BidTermsOn',2:'page2BuyerAmountOn',3:'page2ParentsOn',9:'page2ClosingOn'})[key];
  if(!field||(!fullQuickControls()&&field!=='page2ParentsOn'))return;
  const control=quick.querySelector('[data-display="'+field+'"]');
  if(!control||control.disabled)return;
  event.preventDefault();
  if(role)control.value=role;else control.checked=!control.checked;
  control.onchange();
 }
 window.addEventListener('keydown',quickKey);
 if(page===2)window.CreoP2Shortcut=quickKey;
 frame.addEventListener('load',()=>{if(page===2)frame.contentWindow.addEventListener?.('keydown',quickKey);});
 settingsFrame.addEventListener('load',()=>{if(page===2)settingsFrame.contentWindow.addEventListener?.('keydown',quickKey);});
 window.addEventListener('click',event=>{if(!quick.contains(event.target))quick.querySelector('details').open=false;});
 function syncQuick(data){
  if(page!==2||!data.display)return;
  for(const input of quick.querySelectorAll('[data-display]')){
   const value=data.display[input.dataset.display];
   if(input.type==='checkbox')input.checked=value!==false;
   else if(value)input.value=value;
  }
  const label=$('rtb-quick-status');
  label.textContent=data.settingsError?'저장 실패 · 아래 설정 확인':data.saving?'저장 중…':'즉시 반영';
  label.toggleAttribute('data-error',!!data.settingsError);
  displayReady=true;
  showQuick();
 }
 const anyLayoutDirty=()=>model.dirty()||[...drafts.values()].some(draft=>draft.dirty());
 const labels={'p1-host-1':'네임택 1','p1-host-2':'네임택 2','p1-host-3':'네임택 3','p1-banner':'배너','p1-ticker':'자막','p2-progress':'경매 진행률','p2-info':'개체 정보','p2-waiting':'개체 대기 화면','p2-bidders':'실시간 입찰자','p2-photo':'개체 사진','p2-parents':'부모 사진','p2-price':'가격','p2-sold':'낙찰 알림','p2-banner':'배너','p2-ticker':'자막','p3-board':'집계판','p3-effect':'낙찰·결과 연출'};
 labels['p1-progress']='경매 진행 상황';
 labels['p2-vendor-logo']='업체 로고';
 labels['p2-buyer-amount']='낙찰자별 누적 낙찰액';
 labels['p2-bid-terms']='시작가 · 입찰단위';
 labels['p3-buyer-amount']='최다 낙찰자·누적 낙찰액';
 labels['p3-buyer-count']='최다 낙찰자 TOP 3';
 const throneLabels={'p2-bid-terms':'시작가·입찰단위','p2-bidders':'실시간 입찰','p2-buyer-amount':'누적 낙찰액','p2-buyer-count':'최다 낙찰자'};
 function slotLabel(slot){
  if(layoutThemeId==='material-grand-palace'){
   const titles={'p2-progress':'남은 수 · 시작가·입찰단위','p2-parents':'혈통 사진','p2-banner':'광고 · 혈통 사진 있음','p2-solo-banner':'광고 · 혈통 사진 없음'};
   if(titles[slot])return titles[slot];
  }
  if(channelId==='national-cre-20261223'&&['p1-progress','p2-progress'].includes(slot))return '남은 개체 수';
  if(layoutThemeId==='material-grand-palace'&&slot==='p2-buyer-amount')return '실시간 업체 순위';
  return (layoutThemeId==='material-clab-throne'&&throneLabels[slot])||labels[slot]||slot;
 }
 const buyerPanel=slot=>slot==='p3-buyer-amount'||slot==='p3-buyer-count';
  const throneFlowSlot=slot=>buyerPanel(slot)||(slot==='p2-parents'&&layoutThemeId==='material-clab-throne');
  const placedKey=slot=>slot==='p2-parents'?'thParentPlaced':'thBuyerPlaced';
 const fields=['x','y','width','height','font','opacity','visible'];
 for(const p of [1,2,3])labels['p'+p+'-frame']='게임기 프레임';
 const isFrame=slot=>slot.endsWith('-frame');
 const backgroundOnly=slot=>CreoBroadcastNativeLayout.backgroundOnly(target(slot));
 const usesTransparency=slot=>backgroundOnly(slot)||slot==='p2-parents'||isFrame(slot);
 const textLayout=CreoBroadcastNativeLayout.adapter(CreoBroadcastTextLayout);
 const lowerCaption=element=>element?.classList.contains('is-lower-caption')||element?.dataset.nativeLower==='1';
 const theme=()=>doc()?.body.dataset.broadcastTheme;
 let selected='',drag=null,saving=false,ready=false,toastTimer,loadTimer,pendingTheme=null,pendingStyle=null,settingsDirty=false,settingsSaving=false,assetTrigger=null;
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
 const maxFontScale=slot=>CreoBroadcastNativeLayout.maxFontScale(layoutThemeId,slot);
 const doc=()=>frame.contentDocument;
 const target=(slot=selected)=>doc()?.querySelector(`[data-layout-slot="${slot}"]`);
 function status(){const dirty=model.dirty();$('save-status').textContent=saving?'저장 중…':dirty?'배치 수정 · 아직 저장 전':anyLayoutDirty()?'다른 테마에 저장 전 배치가 있어요':ready?'저장된 배치':'불러오는 중…';$('save-status').dataset.dirty=String(anyLayoutDirty());$('save').disabled=!ready||saving||!dirty;$('p2-scene').disabled=!ready;window.parent.postMessage({type:'creo-layout-draft',channelId,page,dirty:anyLayoutDirty()||settingsDirty,saving:saving||settingsSaving},location.origin);}
 function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2400);}
 function currentBox(element){const rect=element.getBoundingClientRect(),view=doc().documentElement;return {x:rect.left/view.clientWidth*100,y:rect.top/view.clientHeight*100,width:rect.width/view.clientWidth*100,height:rect.height/view.clientHeight*100,...(textLayout.rightAnchored(theme(),element.dataset.layoutSlot)?{rightEdge:rect.right/view.clientWidth*100}:{}),fontScale:Number(element.style.getPropertyValue('--layout-font-scale'))||1,opacity:100,visible:true};}
 const materialDefault=slot=>frame.contentWindow?.CreoBroadcastMaterialLayout?.defaults(layoutThemeId)?.[slot];
 function box(slot=selected){return model.values()[slot]||(target(slot)?materialDefault(slot)||currentBox(target(slot)):null);}
 function manualBox(){const value=box();if(!textLayout.automatic(theme(),selected,value,layoutThemeId))return value;const actual=currentBox(target());return {...value,width:actual.width,height:actual.height,...(lowerCaption(target())?{y:actual.y}:{}),autoWidth:false};}
 function paint(slot,value){
  const element=target(slot);if(!element)return;
  // Keep the reset as a deletion in the draft, but preview the same theme
  // defaults (including auto width and the right edge) used after reload.
  if(value===null){
   const defaults=materialDefault(slot);
   if(defaults){
    paint(slot,defaults);
    if(throneFlowSlot(slot)){element.dataset[placedKey(slot)]='0';frame.contentWindow?.CreoBroadcastThrone?.hydrate(element.closest('.th-scene')?.parentElement);}
    return;
   }
  }
  if(throneFlowSlot(slot)){element.dataset[placedKey(slot)]=value===null?'0':'1';for(const property of ['--th-buyers-top','--th-parent-top','--th-parent-image-height'])element.style.removeProperty(property);}
  textLayout.apply(element,theme(),slot,value);
  if(value===null){delete element.dataset.layoutCustom;delete element.dataset.layoutHidden;for(const name of ['x','y','width','height','font-scale','opacity','content-width','content-height'])element.style.removeProperty('--layout-'+name);return;}
  element.dataset.layoutCustom='1';element.dataset.layoutHidden=value.visible?'0':'1';
  for(const name of ['x','y','width','height'])element.style.setProperty('--layout-'+name,value[name]+'%');
  element.style.setProperty('--layout-font-scale',value.fontScale);CreoBroadcastNativeLayout.paintOpacity(element,value);
  // Match the renderer's existing content sizing contract exactly.
  if(slot==='p2-info'||slot==='p2-progress')element.style.setProperty('--layout-content-width',Math.min(slot==='p2-info'?92:100-value.x,value.width*1.2)+'%');
  if(slot==='p2-progress')element.style.setProperty('--layout-content-height',Math.min(100-value.y,value.height*1.2)+'%');
  if(slot==='p1-ticker'||slot==='p2-ticker')frame.contentWindow?.CreoApplyTickerFontScale?.(element,value.fontScale);
  if(element.classList.contains('th-bid-box')||element.classList.contains('th-parent')||element.classList.contains('th-ticker'))frame.contentWindow?.CreoBroadcastThrone?.hydrate(element.closest('.th-scene')?.parentElement);
 }
 function change(slot,value){
  const next={x:clamp(value.x,0,96),y:clamp(value.y,0,96),width:clamp(value.width,4,100),height:clamp(value.height,4,100),fontScale:clamp(value.fontScale,.5,maxFontScale(slot)),opacity:clamp(value.opacity??100,0,100),visible:value.visible!==false};
  if(typeof value.autoWidth==='boolean')next.autoWidth=value.autoWidth;
  if(value.backgroundOpacity!==undefined)next.backgroundOpacity=clamp(value.backgroundOpacity,0,100);
  if(textLayout.rightAnchored(theme(),slot)||value.rightEdge!==undefined)next.rightEdge=textLayout.rightEdge(value.rightEdge!==undefined?value:(box(slot)||value),theme());
  model.change(slot,next);paint(slot,next);
  const peer=slot==='p1-ticker'?'p2-ticker':slot==='p2-ticker'?'p1-ticker':'';
  if(peer&&model.values()[peer])model.change(peer,{...model.values()[peer],fontScale:next.fontScale});
  syncFields();status();
 }
 function syncFields(){
  const value=box();for(const id of fields)$(id).disabled=!value;
  for(const name of ['x','y','width','height'])if(document.activeElement!==$(name))$(name).value=value?value[name].toFixed(1):'';
  for(const name of ['x','y','width','height'])$(name).disabled=!value||isFrame(selected);
  const rightAnchored=textLayout.rightAnchored(theme(),selected);
  $('x-label').textContent=rightAnchored?'오른쪽 기준':'가로 X';$('x').min=rightAnchored?'4':'0';$('x').max=rightAnchored?'120':'96';$('right-anchor-note').hidden=!rightAnchored;
  if(value&&rightAnchored&&document.activeElement!==$('x'))$('x').value=textLayout.rightEdge(value,theme()).toFixed(1);
  const maxScale=maxFontScale(selected);
  $('font').max=String(maxScale);$('font-number').max=String(maxScale*100);
  $('font').disabled=!value||selected==='p2-parents'||selected==='p2-vendor-logo'||isFrame(selected);$('font').value=value?.fontScale||1;$('font-value').textContent=Math.round((value?.fontScale||1)*100)+'%';
  $('font-number').disabled=$('font').disabled;if(document.activeElement!==$('font-number'))$('font-number').value=Math.round((value?.fontScale||1)*100);
  const canFit=textLayout.supports(theme(),selected,layoutThemeId),autoWidth=textLayout.automatic(theme(),selected,value,layoutThemeId);
  $('auto-width-field').hidden=!canFit;$('auto-width').disabled=!value||!canFit;$('auto-width').checked=autoWidth;
  $('manual-size-note').hidden=!canFit;
  if(autoWidth){const rect=target()?.getBoundingClientRect(),view=doc()?.documentElement;if(rect&&view){if(document.activeElement!==$('width'))$('width').value=(rect.width/view.clientWidth*100).toFixed(1);if(document.activeElement!==$('height'))$('height').value=(rect.height/view.clientHeight*100).toFixed(1);}}
  $('font-label').textContent=selected.endsWith('-ticker')?'글자 크기 · P1/P2 공용':'글자 크기';
  const opacity=backgroundOnly(selected)?value?.backgroundOpacity??value?.opacity??100:value?.opacity??100;
  const displayOpacity=usesTransparency(selected)?100-opacity:opacity;
  $('opacity-label').textContent=backgroundOnly(selected)?'배경 투명도':usesTransparency(selected)?'투명도':'불투명도';$('opacity').value=displayOpacity;$('opacity-value').textContent=Math.round(displayOpacity)+'%';$('visible').checked=value?.visible!==false;
  $('reset').disabled=!value||!model.values()[selected];
  requestAnimationFrame(()=>{$('fit-note').hidden=![...(target()?.querySelectorAll('.host-role,.host-name,.item-inline-pill,h1,h2,.live-bid-name,.ticker-text,[data-native-fit],.native-vendor-name,.native-bid-name,.native-info-traits')||[])].some(el=>el.clientWidth>0&&(el.scrollWidth>el.clientWidth+2||el.dataset.nativeFit==='box'&&el.clientHeight>0&&el.scrollHeight>el.clientHeight+2))});
 }
 function select(slot){selected=target(slot)?slot:'';$('slot').value=selected;doc()?.querySelectorAll('[data-layout-slot]').forEach(el=>el.classList.toggle('layout-selected',el.dataset.layoutSlot===selected));syncFields();}
 function install(){
  const document=doc();if(!document)return;
  if(pendingTheme)frame.contentWindow?.CreoApplyBroadcastTheme?.(pendingTheme,pendingStyle);
  const elements=[...document.querySelectorAll('[data-layout-slot]')].filter(el=>!isFrame(el.dataset.layoutSlot)||document.body.dataset.broadcastTheme==='pixel');
  $('slot').replaceChildren(new Option(elements.length?'요소 선택':'표시할 요소 없음',''),...elements.map(el=>new Option(slotLabel(el.dataset.layoutSlot),el.dataset.layoutSlot)));
  let style=document.getElementById('creo-layout-editor-style');
  if(!style){style=document.createElement('style');style.id='creo-layout-editor-style';style.textContent='body[data-layout-editor="1"] [data-layout-slot]{outline:1px dashed #91b4ff99;outline-offset:4px}body[data-layout-editor="1"] [data-layout-slot].layout-selected{outline:3px solid #91b4ff;box-shadow:0 0 0 5px #3370f529}body[data-layout-editor="1"] [data-layout-slot]:focus-visible{outline:4px solid #fff}.creo-layout-handle{position:absolute!important;right:-10px!important;bottom:-10px!important;width:20px!important;height:20px!important;border:3px solid #10151d!important;border-radius:5px!important;background:#91b4ff!important;cursor:nwse-resize!important;z-index:9999!important;zoom:1!important;touch-action:none}.layout-selected>.creo-layout-handle{display:block!important}[data-layout-slot]:not(.layout-selected)>.creo-layout-handle{display:none!important}';document.head.appendChild(style);}
  for(const [slot,value] of Object.entries(model.pending()))paint(slot,value);
  for(const element of elements)if(throneFlowSlot(element.dataset.layoutSlot)&&model.values()[element.dataset.layoutSlot])paint(element.dataset.layoutSlot,model.values()[element.dataset.layoutSlot]);
  for(const element of elements){
   if(!throneFlowSlot(element.dataset.layoutSlot))textLayout.apply(element,theme(),element.dataset.layoutSlot,model.values()[element.dataset.layoutSlot]||materialDefault(element.dataset.layoutSlot));
   if(isFrame(element.dataset.layoutSlot))continue;
   const slot=element.dataset.layoutSlot;element.tabIndex=0;element.setAttribute('role','button');element.setAttribute('aria-label',slotLabel(slot)+' 위치 조절');element.style.touchAction='none';
   let handle=element.querySelector(':scope > .creo-layout-handle');if(!handle){handle=document.createElement('span');handle.className='creo-layout-handle';handle.setAttribute('aria-hidden','true');element.appendChild(handle);}
   element.onfocus=()=>select(slot);
   element.onkeydown=event=>{const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(event.key==='Enter'||event.key===' '){event.preventDefault();select(slot);return;}if(!steps[event.key])return;event.preventDefault();select(slot);const [dx,dy]=steps[event.key],value=box(),step=event.shiftKey?1:.1;change(slot,textLayout.move(theme(),slot,value,dx*step,dy*step));};
   const rightAnchored=textLayout.rightAnchored(theme(),slot);handle.style.setProperty('left',rightAnchored?'-10px':'auto','important');handle.style.setProperty('right',rightAnchored?'auto':'-10px','important');handle.style.setProperty('cursor',rightAnchored?'nesw-resize':'nwse-resize','important');
   const start=(event,type)=>{if(drag||event.button!==0)return;event.preventDefault();event.stopPropagation();select(slot);const value=type==='resize'?manualBox():box();drag={slot,type,pointer:event.pointerId,startX:event.clientX,startY:event.clientY,box:value};event.currentTarget.setPointerCapture(event.pointerId);};
   element.onpointerdown=event=>{if(event.target!==handle)start(event,'move')};handle.onpointerdown=event=>start(event,'resize');
  }
  document.onpointermove=event=>{if(!drag||event.pointerId!==drag.pointer)return;const view=document.documentElement,dx=(event.clientX-drag.startX)/view.clientWidth*100,dy=(event.clientY-drag.startY)/view.clientHeight*100;change(drag.slot,(drag.type==='move'?textLayout.move:textLayout.resize)(theme(),drag.slot,drag.box,dx,dy));};
  document.onpointerup=document.onpointercancel=()=>{drag=null};
  select(target(selected)?selected:elements[0]?.dataset.layoutSlot||'');ready=true;clearTimeout(loadTimer);$('preview-error').hidden=true;status();
 }
 function resize(){const surface=$('canvas-surface'),width=surface.clientWidth,height=surface.clientHeight,mobile=matchMedia('(max-width:660px)').matches;const scale=Math.max(.05,Math.min(width/1920,mobile?width/1920:height/1080));$('preview').style.width=1920*scale+'px';$('preview').style.height=1080*scale+'px';frame.style.transform=`scale(${scale})`;$('preview-scale').textContent=Math.round(scale*100)+'%';}
 async function save(showToast=true){
  if(saving)return false;if(!model.dirty())return true;
  const snapshot=model.snapshot(),savedModel=model,savedTheme=layoutThemeId,scoped=savedTheme.startsWith('material-');saving=true;$('save-error').hidden=true;status();
  try{const result=await CreoPlatform.api(`channels/${encodeURIComponent(channelId)}/broadcast-state`,{method:'PUT',body:JSON.stringify({layoutPlacements:snapshot.values,...(scoped?{layoutThemeId:savedTheme}:{})})});savedModel.saved(scoped?result.state?.themeLayoutPlacements?.[savedTheme]:result.state?.layoutPlacements,snapshot);if(model===savedModel)loadPreview();if(showToast)toast('송출 배치를 저장했어요');return true;}
  catch(error){if(error.status===401)window.parent.postMessage({type:'creo-admin-required'},location.origin);$('save-error').textContent=(error.message||'저장하지 못했어요.')+' 변경사항은 유지돼요. 배치 저장을 다시 눌러 주세요.';$('save-error').hidden=false;$('save-error').focus();return false;}
  finally{saving=false;status();}
 }
 function loadPreview(){clearTimeout(loadTimer);ready=false;status();$('preview-error').hidden=true;frame.src=`auction-live.html?channel=${encodeURIComponent(channelId)}&page=${page}&editor=1&scene=${$('p2-scene').value}&examples=${$('example-preview').checked?1:0}&refresh=${Date.now()}`;loadTimer=setTimeout(()=>{if(!ready)$('preview-error').hidden=false},15000);}
 window.addEventListener('message',async event=>{
  if(event.origin!==location.origin)return;
  if(event.source===window.parent&&event.data?.type==='creo-broadcast-theme'&&event.data.channelId===channelId){pendingTheme=event.data.theme;pendingStyle=event.data.broadcastTheme;useTheme(pendingStyle);frame.contentWindow?.CreoApplyBroadcastTheme?.(pendingTheme,pendingStyle);settingsFrame.contentWindow?.postMessage(event.data,location.origin);requestAnimationFrame(install);return;}
  if(event.source===frame.contentWindow&&event.data?.type==='creo-layout-ready'&&Number(event.data.page)===page){if(pendingStyle&&event.data.broadcastVariant!==pendingStyle)return;useTheme(event.data.broadcastVariant||doc()?.body.dataset.broadcastVariant);
   if(page===2)$('example-option').hidden=!fullQuickControls()&&layoutThemeId!=='material-clab-throne';
   if(event.data.broadcastVariant==='material-clab-throne'){
    const previewDoc=doc();await previewDoc?.fonts?.ready;
    await Promise.all([...previewDoc.querySelectorAll('.th-parent img')].map(img=>img.decode?.().catch(()=>{})));
    if(doc()!==previewDoc)return;
    frame.contentWindow?.CreoBroadcastThrone?.hydrate(previewDoc.querySelector('.th-scene')?.parentElement);
    for(const el of previewDoc.querySelectorAll('.th-buyer-panel,.th-parent')){const slot=el.dataset.layoutSlot;if(el.dataset[placedKey(slot)]!=='1')event.data.placements[slot]={...event.data.placements[slot],...currentBox(el)};}
   }model.receive(event.data.placements);requestAnimationFrame(install);return;}
  if(event.source===settingsFrame.contentWindow&&event.data?.type==='creo-settings-draft'&&event.data.channelId===channelId&&Number(event.data.page)===page){settingsDirty=event.data.dirty===true;settingsSaving=event.data.saving===true;syncQuick(event.data);status();return;}
  if(event.source===settingsFrame.contentWindow&&event.data?.type==='creo-admin-required'){window.parent.postMessage({type:'creo-admin-required'},location.origin);return;}
  if(event.source===settingsFrame.contentWindow&&event.data?.type==='creo-asset-manager'){const open=event.data.open===true;settingsFrame.classList.toggle('assets-open',open);document.querySelectorAll('.editor-head,.workspace,.settings-head').forEach(element=>{element.inert=open});window.parent.postMessage({type:'creo-asset-manager',channelId,page,open},location.origin);if(!open&&assetTrigger){assetTrigger.focus();assetTrigger=null}return;}
  if(event.source===settingsFrame.contentWindow&&event.data?.type==='creo-broadcast-settings-saved'&&event.data.channelId===channelId){
   if(page===2&&ready&&fullQuickControls()&&event.data.rtbDisplay){
    frame.contentWindow.postMessage({type:'creo-rtb-display',channelId,patch:event.data.rtbDisplay},location.origin);
    return;
   }
   if(page===2&&!fullQuickControls()&&typeof event.data.rtbDisplay?.page2ParentsOn==='boolean'){
    // Other editors keep reference placeholders visible for layout. Reloading
    // their canvas would interrupt drag edits without changing the preview.
    toast(event.data.rtbDisplay.page2ParentsOn?'송출에 참고 사진을 표시해요.':'송출에서 참고 사진을 숨겼어요.');
    return;
   }
   loadPreview();toast(model.dirty()?'문구 설정 반영됨 · 배치 수정은 아직 저장 전이에요':'문구·표시 설정을 반영했어요');
  }
 });
 $('slot').onchange=()=>select($('slot').value);
 for(const name of ['x','y','width','height','opacity'])$(name).oninput=()=>{if(box()&&$(name).value!=='')change(selected,{...(['width','height'].includes(name)?manualBox():box()),[name==='opacity'&&backgroundOnly(selected)?'backgroundOpacity':name==='x'&&textLayout.rightAnchored(theme(),selected)?'rightEdge':name]:name==='opacity'&&usesTransparency(selected)?100-Number($(name).value):$(name).value})};
 $('font').oninput=()=>box()&&change(selected,{...box(),fontScale:$('font').value});$('visible').onchange=()=>box()&&change(selected,{...box(),visible:$('visible').checked});
 $('font-number').oninput=()=>{const value=Number($('font-number').value);if(box()&&value>=50&&value<=maxFontScale(selected)*100)change(selected,{...box(),fontScale:value/100});};
 $('font-number').onchange=()=>{if(box())change(selected,{...box(),fontScale:clamp($('font-number').value,50,maxFontScale(selected)*100)/100});$('font-number').value=Math.round((box()?.fontScale||1)*100);};
 $('auto-width').onchange=()=>{if(!box())return;const value=box(),actual=currentBox(target());change(selected,{...value,...(!$('auto-width').checked?{width:actual.width,height:actual.height,...(lowerCaption(target())?{y:actual.y}:{})}:{}),autoWidth:$('auto-width').checked});};
 $('reset').onclick=()=>{if(!selected)return;model.change(selected,null);paint(selected,null);syncFields();status();toast('배치 저장을 누르면 기본 위치로 반영돼요');};
 const settings=()=>$('settings-dock').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'});
 $('content').onclick=settings;$('banners').onclick=()=>{assetTrigger=$('banners');settingsFrame.contentWindow?.postMessage({type:'creo-open-assets',filter:'banner'},location.origin)};
  $('save').onclick=()=>save();$('retry-preview').onclick=loadPreview;
  $('p2-scene').onchange=()=>{
   const scene=$('p2-scene').value;
   if(layoutThemeId==='material-grand-palace'&&['family','solo'].includes(scene))selected=scene==='solo'?'p2-solo-banner':'p2-banner';
   frame.contentWindow?.postMessage({type:'creo-preview-p2-scene',scene},location.origin);
  };
 $('p2-scene-option').hidden=page!==2;
 $('example-preview').onchange=()=>frame.contentWindow?.postMessage({type:'creo-preview-examples',enabled:$('example-preview').checked},location.origin);
 $('page-chip').textContent=$('settings-page').textContent='P'+page;$('editor-title').textContent=({1:'진행 화면',2:'경매 화면',3:'집계 화면'})[page]+' 배치';if(page===3)$('banners').hidden=true;$('example-option').hidden=page!==3;
 new ResizeObserver(resize).observe($('canvas-surface'));resize();loadPreview();settingsFrame.src=`auction-control.html?channel=${encodeURIComponent(channelId)}&page=${page}&embedded=1&compact=1`;
 window.addEventListener('beforeunload',event=>{if((anyLayoutDirty()||saving||settingsDirty||settingsSaving)&&window.frameElement?.dataset.layoutDraftHost!=='1'){event.preventDefault();event.returnValue='';}});
})();
