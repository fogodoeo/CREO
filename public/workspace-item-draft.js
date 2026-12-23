(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./workspace-item-facts'):root.CreoWorkspaceItemFacts);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoWorkspaceItemDraft=api;})(typeof window==='object'?window:globalThis,function(Facts){
    'use strict';
    const numeric=['lotNumber','startPrice','soldPrice','points'];
    const keys=['lotNumber','name','vendorId','groupId','category','startPrice','soldPrice','points','winnerName','winnerAlias','status','photoUrl','note'];
    const text=value=>String(value??'');
    function prizeConfig(record){
        const parts=String(record?.attributes?.checklist||'').split('|');
        const part=parts.find(x=>x.startsWith('sale_config_b64:'));
        if(!part||!parts.includes('sale_mode:quiz'))return null;
        try{
            const bytes=Uint8Array.from(atob(part.slice(16).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
            const cfg=JSON.parse(new TextDecoder().decode(bytes));
            return ['free','winner'].includes(cfg.prizeDelivery)?cfg:null;
        }catch{return null;}
    }
    async function prepareQuiz(record,v){
        if(v.prizeMode!=='quiz')return record;
        const cfg={...prizeConfig(record),version:2,question:v.quizQuestion.trim(),prizeDelivery:v.quizDelivery};
        delete cfg.answer;
        if(v.quizAnswer.trim()){
            const enc=new TextEncoder();
            cfg.answer_salt=crypto.randomUUID().replaceAll('-','');
            const key=await crypto.subtle.importKey('raw',enc.encode(cfg.answer_salt),{name:'HMAC',hash:'SHA-256'},false,['sign']);
            const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(v.quizAnswer.trim().normalize('NFC'))));
            cfg.answer_digest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
        }
        const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(cfg)))).replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'');
        const attrs={...record.attributes};
        const parts=String(attrs.checklist||'').split('|').filter(p=>p&&!/^(sale_mode|sale_config_b64|quiz_answer_b64|quiz_question_b64|quiz_price):/.test(p));
        attrs.checklist=[...parts,'sale_mode:quiz','sale_config_b64:'+encoded].join('|');
        return {...record,...(!record.vendorId&&!record.vendorName?{vendorName:'방송 퀴즈'}:{}),startPrice:0,attributes:attrs};
    }
    function initial(record,context){
        const row=record||{},values=Object.fromEntries(keys.map(key=>[key,text(row[key])]));
        values.status=row.status||'waiting';
        if(!record){
            let n=Math.max(0,...context.items.filter(i=>!i.attributes?.quizSlot).map(i=>Number(i.lotNumber)||0))+1;
            while(context.items.some(i=>Number(i.lotNumber)===n))n++;
            values.lotNumber=text(n);
        }
        values.auctionKind=row.attributes?.auctionKind==='event'?'event':'normal';
        values.broadcastDate=row.attributes?.broadcastDate||context.round?.date||context.channel?.nationalRound?.date||context.channel?.shippingDefaults?.deliverySchedule?.auctionDate||context.channel?.shippingSupport?.broadcastDate||new Date(Date.now()+9*3600000).toISOString().slice(0,10);
        const cfg=prizeConfig(record);
        return {...values,...Facts.initial(record),photoEdits:{},prizeMode:cfg?'quiz':'',quizQuestion:cfg?.question||'',quizAnswer:'',quizDelivery:cfg?.prizeDelivery||'free'};
    }
    function validate(values,context,record){
        if(values.prizeMode==='quiz'){
            if(!text(values.quizQuestion).trim()||values.quizQuestion.length>180)return {field:'quizQuestion',message:'문제를 180자 이내로 입력해 주세요.'};
            if(!text(values.quizAnswer).trim()&&!prizeConfig(record)?.answer_digest)return {field:'quizAnswer',message:'정답을 입력해 주세요.'};
            if(!['winner','free'].includes(values.quizDelivery))return {field:'quizDelivery',message:'배송비 부담을 선택해 주세요.'};
        }
        if(!text(values.name).trim())return {field:'name',message:'개체 번호나 이름을 입력해 주세요.'};
        if(!Number.isSafeInteger(Number(values.lotNumber))||Number(values.lotNumber)<1)return {field:'lotNumber',message:'진행 순서는 1 이상의 정수로 입력해 주세요.'};
        for(const key of ['startPrice','soldPrice'])if(!Number.isSafeInteger(Number(values[key]||0))||Number(values[key]||0)<0)return {field:key,message:'금액은 0 이상의 원 단위 숫자로 입력해 주세요.'};
        if(!Number.isFinite(Number(values.points||0)))return {field:'points',message:'포인트를 숫자로 입력해 주세요.'};
        if(context.channel?.vendorSettlement?.enabled&&values.auctionKind==='event'&&!/^E\d{2,}$/.test(text(values.name).trim()))return {field:'name',message:'이벤트 개체 번호는 E01처럼 입력해 주세요.'};
        return Facts.validate(values,record);
    }
    function payload(record,values,context){
        const result={...(record||{})};
        for(const key of keys){
            if(key==='vendorId'&&!context.channel?.features?.vendors)continue;
            if(key==='groupId'&&!context.channel?.features?.groups)continue;
            result[key]=numeric.includes(key)?Number(values[key]||0):text(values[key]);
        }
        if(context.channel?.vendorSettlement?.enabled)result.attributes={...record?.attributes,auctionKind:values.auctionKind==='event'?'event':'normal',broadcastDate:values.broadcastDate,displayNumber:values.name};
        return Facts.apply(record,result,values);
    }
    function correctionBase(record,values,context){
        const entryId=record?.attributes?.vendor_entry?.entryId;
        if(!entryId||record.status!=='waiting'||Object.keys(values.photoEdits||{}).length||
           !(context.channelId==='national-cre'||context.channel?.nationalRound?.parentId==='national-cre'))return {};
        const before=initial(record,context),changes={};
        for(const key of [...keys,'auctionKind','broadcastDate','sex','weight','hatchDate','sireName','damName']){
            if(text(values[key])===before[key]||(numeric.includes(key)&&Number(values[key])===Number(before[key])))continue;
            if(!['name','lotNumber','startPrice','category','sex','weight','hatchDate','note','sireName','damName','points','groupId'].includes(key))return {};
            changes[key]=before[key];
        }
        return Object.keys(changes).length?{editorBase:{entryId,changes}}:{};
    }
    function create({write,scope,prepare=null,onChange=()=>{},onSaved=()=>{},onError=()=>{},makeId=()=>crypto.randomUUID().replace(/-/g,'')}){
        let context=null,record=null,baseline='',pending=null,unresolved=null,createId='';
        const busy=()=>Boolean(pending);
        const dirty=values=>Boolean(context)&&JSON.stringify(values)!==baseline;
        function open(row,next){if(pending)return null;context=structuredClone(next);record=row?structuredClone(row):null;unresolved=null;createId='item_'+makeId();const values=initial(record,context);baseline=JSON.stringify(values);return values;}
        function save(input){
            if(pending)return pending;
            if(!context||scope()!==context.channelId){onError(new Error('방송일이 바뀌었습니다. 원래 방송일에서 다시 열어 주세요.'));return Promise.resolve(false);}
            const values=structuredClone(input),invalid=validate(values,context,record);if(invalid){onError(Object.assign(new Error(invalid.message),invalid));return Promise.resolve(false);}
            pending=Promise.resolve().then(async()=>{
                try{
                    // Resolve an uncertain previous response before applying any newly edited input.
                    if(unresolved){const previous=unresolved;const result=await write(context.channelId,previous.method,previous.body);if(!result?.record?.id)throw Error('저장 결과를 확인하지 못했어요. 다시 저장해 주세요.');record=result.record;unresolved=null;if(JSON.stringify(values)===previous.signature){baseline=JSON.stringify(values);await onSaved(record);return true;}}
                    if(scope()!==context.channelId)throw Error('방송일이 바뀌었습니다. 원래 방송일에서 다시 열어 주세요.');
                    let next=payload(record,values,context);if(values.prizeMode==='quiz')next=await prepareQuiz(next,values);next.id=record?.id||createId;if(prepare)next=await prepare(next,values,context);
                    if(scope()!==context.channelId)throw Error('방송일이 바뀌었습니다. 원래 방송일에서 다시 열어 주세요.');
                    unresolved={signature:JSON.stringify(values),method:record?'PUT':'POST',body:{record:next,expectedUpdatedAt:record?.updatedAt,expectedRoundDate:context.round?.date||context.channel?.nationalRound?.date||context.channel?.shippingDefaults?.deliverySchedule?.auctionDate||'',editorRequestId:'editor_'+makeId(),...correctionBase(record,values,context)}};
                    const result=await write(context.channelId,unresolved.method,unresolved.body);
                    if(!result?.record?.id)throw Error('저장 결과를 확인하지 못했어요. 다시 저장해 주세요.');
                    record=result.record;unresolved=null;baseline=JSON.stringify(values);await onSaved(record);return true;
                }catch(error){if(error.status>=400&&error.status<500)unresolved=null;onError(error);return false;}
                finally{pending=null;onChange(false);}
            });
            onChange(true);return pending;
        }
        return {open,save,busy,dirty,uncertain:()=>Boolean(unresolved)};
    }
    return {initial,validate,payload,create,prizeConfig,prepareQuiz};
});
