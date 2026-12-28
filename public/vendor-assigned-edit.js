(function(){
 'use strict';
 // Keep reference uploads local to this form until its one explicit save.
 function familyEditor(root,item,{pickParent,bindParent,uploadReference,update,report}){
  const labels={sire:'부개체 (아빠)',dam:'모개체 (엄마)',sibling:'동배',hatchling:'해츨링'};
  const groups=[],revoke=slot=>{if(slot.preview)URL.revokeObjectURL(slot.preview);slot.preview='';};
  for(const [role,title] of Object.entries(labels)){
   const base=(item.parents||[]).find(p=>p.role===role)||{};
   const detail=document.createElement('details'),isParent=['sire','dam'].includes(role);
   detail.className='lot-relative';detail.dataset.relative=role;
   detail.innerHTML=`<summary><strong>${title}</strong><span></span></summary>
    <div class="relative-media"></div>
    <label class="field">이름<input type="text" maxlength="10" placeholder="10자 이내" autocomplete="off"></label>
    <label class="field">정보<input type="text" maxlength="60" placeholder="모프, 특징 등" autocomplete="off"></label>
    ${isParent?`<label class="relative-privacy"><input type="checkbox" role="switch" aria-label="${title} 사진 송출">송출</label>`:''}`;
   root.append(detail);
   const [name,info]=detail.querySelectorAll('input[type=text]'),summary=detail.querySelector('summary span');
   const share=detail.querySelector('input[type=checkbox]'),shown=!item.winnerOnlyPhotos?.includes(role);
   name.value=base.name||'';info.value=base.morph||'';if(share)share.checked=shown;
   const slots=[];
   const refresh=()=>{
    const selected=slots.filter(x=>x.src);
    summary.textContent=name.value.trim()||(selected.length?selected.length+'장':'');
    for(const [index,slot] of slots.entries()){
     const {box,src,img,clear,add,trigger}=slot;
     box.hidden=index===1&&!slots[0].src&&!src;
     img.hidden=!src;if(src)img.src=src;else img.removeAttribute('src');
     clear.hidden=!src;add.hidden=!!src;
     trigger.setAttribute('aria-label',title+' 사진 '+(index+1)+(src?' 변경':' 추가'));
    }
   };
   name.addEventListener('input',refresh);
   function set(slot,src,id,file=null){
    revoke(slot);
    if(file)slot.preview=URL.createObjectURL(file);
    slot.src=slot.preview||src;slot.file=file;slot.id=id;
    slot.changed=!!file||!!src||!!slot.original;
   }
   function applyParent(parent,images){
    if(!detail.isConnected||detail.closest('form')?.inert)return;
    name.value=parent.name||'';info.value=parent.morph||'';
    slots.forEach((s,i)=>{
     const id=i?parent.photoId2:parent.photoId,img=images.find(m=>m.id===id);
     set(s,img?.thumbnailUrl||img?.url||'',id||'');
    });
    refresh();update();
   }
   if(isParent)bindParent?.(role,name,applyParent);
   for(let index=0;index<(role==='sire'?2:1);index++){
    const box=document.createElement('div'),current=base.media?.[index];
    box.innerHTML=`<button type="button" class="relative-pick"><img alt="" hidden><span>사진 추가</span></button>
     <input type="file" hidden accept="image/jpeg,image/png,image/webp">
     <button type="button" class="relative-clear" aria-label="${title} 사진 ${index+1} 삭제">삭제</button>`;
    const [trigger,clear]=box.querySelectorAll('button'),input=box.querySelector('input');
    const original=current?.thumbnailUrl||current?.url||'';
    const slot={box,trigger,clear,img:box.querySelector('img'),add:box.querySelector('span'),original,src:original};
    slots.push(slot);detail.querySelector('.relative-media').append(box);
    trigger.onclick=()=>{
     const choose=()=>{input.value='';input.multiple=role==='sire'&&!index&&!slots.some(x=>x.src);input.click()};
     if(index||slots.some(x=>x.src)||!isParent||!pickParent?.(role,trigger,choose,applyParent))choose();
    };
    input.onchange=e=>{
     e.stopPropagation();
     const files=Array.from(input.files);if(!files.length)return;
     if(files.length>(input.multiple?2:1)||files.some(f=>!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10*1024*1024||!f.size)){
      report('사진은 한 장에 10MB 이하의 JPG, PNG, WebP를 선택해 주세요.');return;
     }
     files.forEach((file,i)=>set(slots[index+i],'','',file));refresh();update();report('');
    };
    clear.onclick=()=>{set(slot,'','');refresh();update()};
   }
   refresh();
   groups.push({role,slots,fields(){
    const patch={};
    if(name.value!==(base.name||''))patch.name=name.value;
    if(info.value!==(base.morph||''))patch.info=info.value;
    if(share&&share.checked!==shown)patch.winnerOnly=!share.checked;
    return patch;
   }});
  }
  return {
   changed:()=>groups.some(g=>g.slots.some(s=>s.changed)||Object.keys(g.fields()).length),
   clear:()=>groups.forEach(g=>g.slots.forEach(revoke)),
   async collect(){
    const changes={};
    for(const {role,slots,fields} of groups){
     const patch=fields();
     for(const [index,slot] of slots.entries())if(slot.changed){
      if(slot.file&&!slot.id)slot.id=await uploadReference(role,slot.file);
      patch[index?'photoId2':'photoId']=slot.id||'';
     }
     if(Object.keys(patch).length)changes[role]=patch;
    }
    return changes;
   }
  };
 }
 function open({item,today,save,upload,reload,restoreFocus,pickParent,bindParent,uploadReference}){
  if(!item?.correction||document.getElementById('assigned-edit'))return;
  const dialog=document.createElement('dialog');
  dialog.id='assigned-edit';dialog.setAttribute('aria-labelledby','assigned-title');
  dialog.innerHTML=`<form novalidate>
   <h2 id="assigned-title"></h2>
   <div class="assigned-fields od-compact">
    <section class="od-body">
     <div class="od-write">
    <div class="assigned-photo">
     <img alt="출품 개체" hidden width="56" height="56">
     <input type="file" name="animal" accept="image/*" hidden>
     <button type="button" class="text" data-pick></button>
     <button type="button" class="text" data-remove>삭제</button>
    </div>
      <label class="edit-field edit-note"><span>비고<small id="assigned-count" class="entry-note-counter"></small></span><textarea name="note" rows="3" aria-describedby="assigned-count assigned-hint" placeholder="모프와 특징을 적어 주세요&#10;예) 릴리화이트&#10;헷 아잔틱 100%"></textarea></label>
     </div>
     <small id="assigned-hint" class="entry-note-hint" role="status" hidden></small>
     <div class="assigned-pair od-measure">
     <label class="edit-field"><span>성별</span><select name="sex">
      <option value="female">암컷</option><option value="male">수컷</option><option value="unknown">미구분</option>
     </select></label>
     <label class="edit-field"><span>체중(g)</span><input name="weight" type="number" inputmode="decimal" required min=".01" max="1000" step=".01"></label>
    <label class="edit-field"><span>해칭일</span><input name="hatchDate" type="date" required></label>
     </div>
    </section>
    <div class="relative-list"></div>
   </div>
   <p class="form-error" role="alert" hidden></p>
   <button type="button" class="text" data-reload hidden>최신 내역 불러오기</button>
   <div class="step-footer"><button type="button" class="secondary" data-cancel>취소</button><button type="submit" class="primary" disabled>변경사항 저장</button></div>
  </form>`;
  const find=s=>dialog.querySelector(s),form=find('form'),fields=form.elements;
  const submit=find('[type=submit]'),latest=find('[data-reload]'),error=find('[role=alert]');
  const picture=find('img'),pick=find('[data-pick]'),remove=find('[data-remove]'),photo=fields.animal;
  const traits=item.traits||{},keys=['sex','weight','hatchDate','note'];
  find('h2').textContent=item.displayNumber+' 개체 정보';
  fields.sex.value=traits.sex||'unknown';
  if(!fields.sex.value)fields.sex.add(new Option('현재 선택 유지',traits.sex,true,true));
  fields.weight.value=traits.weight||'';
  fields.hatchDate.max=today;fields.hatchDate.value=traits.hatchDate||'';
  fields.note.value=item.correction.note;
  const note=window.EntryNotePolicy.bind(fields.note,{previous:item.correction.note,counter:find('#assigned-count'),error:find('#assigned-hint')});
  const original=Object.fromEntries(keys.map(k=>[k,fields[k].value]));
  const current=item.media?.[0],initial=current?.thumbnailUrl||current?.url||'';
  let working=false,mode='keep',preview='',uploaded='',conflict=false;
  const changed=()=>family?.changed()||mode!=='keep'||keys.some(k=>fields[k].value!==original[k]);
  const update=()=>{submit.disabled=working||conflict||!changed();};
  const report=text=>{error.textContent=text;error.hidden=!text;};
  const family=uploadReference?familyEditor(find('.relative-list'),item,{pickParent,bindParent,uploadReference,update,report}):null;
  function showPhoto(url){
   picture.hidden=!url;if(url)picture.src=url;else picture.removeAttribute('src');
   pick.textContent=url?'개체 사진 변경':'개체 사진 추가';
   remove.hidden=!url;remove.textContent=mode==='replace'?'선택 취소':'삭제';
  }
  function resetPreview(){
   if(preview)URL.revokeObjectURL(preview);
   preview='';uploaded='';photo.value='';
  }
  showPhoto(initial);
  if(item.media?.length>1)find('.assigned-photo').hidden=true;
  pick.onclick=()=>photo.click();picture.onclick=pick.onclick;
  photo.onchange=e=>{
   e.stopPropagation();
   const file=photo.files[0];if(!file)return;
   if(preview)URL.revokeObjectURL(preview);
   uploaded='';preview='';mode='keep';
   if(!file.type.startsWith('image/')||file.size>10*1024*1024){
    report('10MB 이하 사진을 선택해 주세요.');photo.value='';showPhoto(initial);
   }else{
    mode='replace';preview=URL.createObjectURL(file);report('');showPhoto(preview);
   }
   update();
  };
  remove.onclick=()=>{mode=mode==='replace'?'keep':'remove';resetPreview();showPhoto(mode==='keep'?initial:'');report('');update();};
  form.addEventListener('input',()=>{if(!conflict)report('');update();});
  form.addEventListener('change',update);
  function beforeLeave(e){if(working||changed()){e.preventDefault();e.returnValue='';}}
  function dismiss(){if(!working&&(!changed()||confirm('저장하지 않은 변경을 취소할까요?')))dialog.close();}
  dialog.oncancel=e=>{e.preventDefault();dismiss();};
  find('[data-cancel]').onclick=dismiss;
  dialog.onclose=()=>{
   window.removeEventListener('beforeunload',beforeLeave);
   family?.clear();resetPreview();dialog.remove();restoreFocus();
  };
  async function perform(fn,label){
   if(working)return;
   working=true;form.inert=true;submit.textContent=label;report('');update();
   try{await fn();dialog.close();}
   catch(err){
    if([403,409].includes(err.status)){conflict=true;latest.hidden=false;}
    report(err.message||'저장하지 못했어요. 다시 시도해 주세요.');
   }finally{
    working=false;form.inert=false;submit.textContent='변경사항 저장';update();
    if(conflict&&dialog.open)latest.focus();
   }
  }
  latest.onclick=()=>{if(!changed()||confirm('수정 중인 내용을 버리고 최신 내역을 불러올까요?'))perform(reload,'불러오는 중');};
  form.onsubmit=async e=>{
   e.preventDefault();if(working||submit.disabled)return;
   const patch=Object.fromEntries(keys.filter(k=>fields[k].value!==original[k]).map(k=>[k,fields[k].value]));
   for(const key of ['weight','hatchDate'])if(key in patch&&!fields[key].reportValidity())return;
   if('note' in patch&&!note.validate().valid){fields.note.focus();return;}
   await perform(async()=>{
    if(mode==='replace'){
     if(!uploaded)uploaded=await upload(photo);
     patch.photoId=uploaded;
    }else if(mode==='remove')patch.photoId='';
    await save(patch,await family?.collect());
   },'저장 중');
  };
  document.body.append(dialog);dialog.showModal();
  window.addEventListener('beforeunload',beforeLeave);
 }
 window.CreoAssignedEdit={open};
})();
