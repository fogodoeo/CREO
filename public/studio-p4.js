(() => {
 'use strict';
 const $=id=>document.getElementById(id),dialog=$('studio-p4-dialog'),form=$('studio-p4-form'),open=$('studio-p4-open'),frame=$('studio-p4-preview'),status=$('studio-p4-status');if(!dialog||!form||!open)return;
 const defaults={page4BackgroundOn:true,page4BrandOn:true,page4RegionOn:true,page4GuestsOn:false,page4GuestNames:'',page4CenterX:50,page4CenterY:42,page4CenterWidth:24,page4FontScale:1},keys=Object.keys(defaults);
 let channel=null,version=null,baseline='',busy=false,loaded=false,sequence=0;
 const settings=()=>Object.fromEntries(keys.map(key=>{const input=form.elements.namedItem(key);return[key,input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value];}));
 const dirty=()=>loaded&&JSON.stringify(settings())!==baseline;
 function message(text,error=false){status.textContent=text;status.dataset.error=String(error);}
 function controls(){for(const input of form.querySelectorAll('input,textarea'))input.disabled=busy||!loaded;for(const button of form.querySelectorAll('button'))button.disabled=busy;$('studio-p4-save').disabled=busy||!loaded;$('studio-p4-save').textContent=busy?'저장 중…':'저장';open.disabled=!channel;}
 function fill(value){for(const key of keys){const input=form.elements.namedItem(key),v=value[key]??defaults[key];if(input.type==='checkbox')input.checked=v!==false;else input.value=v;}baseline=JSON.stringify(settings());}
 function preview(){if(!channel||!loaded)return;frame.contentWindow?.postMessage({type:'creo-p4-preview',channelId:channel.id,state:settings()},location.origin);}
 function close(){if(busy)return;dialog.close();frame.removeAttribute('src');open.focus();}
 async function load(){if(!channel)return;const id=channel.id,run=++sequence;loaded=false;version=null;message('설정을 불러오는 중…');controls();try{const data=await CreoPlatform.api(`channels/${encodeURIComponent(id)}/broadcast-background-settings`);if(run!==sequence||channel?.id!==id||!dialog.open)return;version=data.version;fill(data.settings||{});loaded=true;frame.src='/broadcast-background.html?'+new URLSearchParams({channel:id,editor:'1'});message('변경한 내용은 저장 후 송출됩니다.');}catch(error){if(run===sequence)message(error.message||'설정을 불러오지 못했어요.',true);}finally{if(run===sequence)controls();}}
 open.addEventListener('click',()=>{if(!channel)return;dialog.showModal();void load();});
 for(const button of dialog.querySelectorAll('[data-p4-close]'))button.addEventListener('click',close);
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 frame.addEventListener('load',preview);form.addEventListener('input',()=>{preview();message(dirty()?'아직 저장하지 않았어요.':'변경한 내용은 저장 후 송출됩니다.');});
 form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!loaded||!channel||!form.reportValidity())return;const id=channel.id,run=sequence,payload=settings();busy=true;message('저장 중…');controls();try{const data=await CreoPlatform.api(`channels/${encodeURIComponent(id)}/broadcast-background-settings`,{method:'PUT',body:JSON.stringify({settings:payload,expectedVersion:version})});if(run!==sequence||channel?.id!==id)return;version=data.version;fill(data.settings||payload);preview();message('P4 설정을 저장했어요.');}catch(error){if(run===sequence)message(error.status===409?'다른 창에서 P4 설정이 바뀌었어요. 다시 불러온 뒤 수정해 주세요.':error.message||'저장하지 못했어요.',true);}finally{if(run===sequence){busy=false;controls();}}});
 $('studio-p4-reload').addEventListener('click',()=>{if(!busy)void load();});
 for(const button of dialog.querySelectorAll('[data-p4-copy]'))button.addEventListener('click',async()=>{if(!channel)return;const url=new URL('/broadcast-background.html',location.origin);url.search=new URLSearchParams({channel:channel.id,layer:button.dataset.p4Copy}).toString();try{await navigator.clipboard.writeText(url.href);message(button.textContent.replace(' 복사','')+' 주소를 복사했어요.');}catch{message('주소를 복사하지 못했어요. 아래 주소를 직접 복사해 주세요.');const input=$('studio-p4-source');input.hidden=false;input.value=url.href;input.focus();input.select();}});
 window.CreoStudioP4={setChannel(value){sequence++;channel=value;busy=false;loaded=false;version=null;if(dialog.open)dialog.close();frame.removeAttribute('src');controls();},hasUnsaved:()=>dialog.open&&dirty(),isBusy:()=>busy};
 window.addEventListener('beforeunload',event=>{if(dialog.open&&(dirty()||busy)){event.preventDefault();event.returnValue='';}});controls();
})();
