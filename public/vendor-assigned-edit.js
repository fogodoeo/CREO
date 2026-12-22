(function(){
 'use strict';
 // Keep the registration sheet mounted so edits to other, still-unassigned slots survive.
 function open({item,today,save,upload,reload,restoreFocus}){
  if(!item?.correction||document.getElementById('assigned-edit'))return;
  const dialog=document.createElement('dialog');
  dialog.id='assigned-edit';dialog.setAttribute('aria-labelledby','assigned-title');
  dialog.innerHTML=`<form novalidate>
   <h2 id="assigned-title"></h2>
   <div class="assigned-fields">
    <div class="assigned-pair">
     <label class="field">성별<select name="sex">
      <option value="female">암컷</option><option value="male">수컷</option><option value="unknown">미구분</option>
     </select></label>
     <label class="field">체중 (g)<input name="weight" type="number" inputmode="decimal" required min=".01" max="1000" step=".01"></label>
    </div>
    <label class="field">출생년월일<input name="hatchDate" type="date" required></label>
    <label class="field">비고<textarea name="note" rows="3" aria-describedby="assigned-count assigned-hint" placeholder="모프, 특징 등"></textarea></label>
    <div class="assigned-counter"><small id="assigned-hint" class="entry-note-hint" role="status" hidden></small><small id="assigned-count" class="entry-note-counter"></small></div>
    <div class="assigned-photo">
     <img alt="출품 개체" hidden width="56" height="56">
     <input type="file" name="animal" accept="image/*" hidden>
     <button type="button" class="text" data-pick></button>
     <button type="button" class="text" data-remove>삭제</button>
    </div>
   </div>
   <p class="form-error" role="alert" hidden></p>
   <button type="button" class="text" data-reload hidden>최신 내역 불러오기</button>
   <div class="step-footer"><button type="button" class="secondary" data-cancel>취소</button><button type="submit" class="primary" disabled>변경사항 저장</button></div>
  </form>`;
  const find=s=>dialog.querySelector(s),form=find('form'),fields=form.elements;
  const submit=find('[type=submit]'),latest=find('[data-reload]'),error=find('[role=alert]');
  const picture=find('img'),pick=find('[data-pick]'),remove=find('[data-remove]'),photo=fields.animal;
  const traits=item.traits||{},keys=['sex','weight','hatchDate','note'];
  find('h2').textContent=item.displayNumber+' 개체 정보 수정';
  fields.sex.value=traits.sex||'unknown';
  if(!fields.sex.value)fields.sex.add(new Option('현재 선택 유지',traits.sex,true,true));
  fields.weight.value=traits.weight||'';
  fields.hatchDate.max=today;fields.hatchDate.value=traits.hatchDate||'';
  fields.note.value=item.correction.note;
  const note=window.EntryNotePolicy.bind(fields.note,{previous:item.correction.note,counter:find('#assigned-count'),error:find('#assigned-hint')});
  const original=Object.fromEntries(keys.map(k=>[k,fields[k].value]));
  const current=item.media?.[0],initial=current?.thumbnailUrl||current?.url||'';
  let working=false,mode='keep',preview='',uploaded='',conflict=false;
  const changed=()=>mode!=='keep'||keys.some(k=>fields[k].value!==original[k]);
  const update=()=>{submit.disabled=working||conflict||!changed();};
  const report=text=>{error.textContent=text;error.hidden=!text;};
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
  pick.onclick=()=>photo.click();
  photo.onchange=()=>{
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
   resetPreview();dialog.remove();restoreFocus();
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
    await save(patch);
   },'저장 중');
  };
  document.body.append(dialog);dialog.showModal();
  window.addEventListener('beforeunload',beforeLeave);
 }
 window.CreoAssignedEdit={open};
})();
