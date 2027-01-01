'use strict';

const crypto = require('node:crypto');
const { orderedReads } = require('./ordered-reads');
const AuctionRounds = require('./auction-rounds');
const { cleanText, channelKey } = require('./platform-core');
const { normalizePhone } = require('./band-membership');
const { imageUrl } = require('./public/checkout-item-view');
const { privatePhotoReference } = require('./entry-photo-storage');
const Numbering = require('./public/entry-numbering');
const EntryNote = require('./public/entry-note-policy');
const Morph = require('./public/entry-morph-template');
const { isRtb } = require('./rtb-broadcast-date');
const Intake = require('./vendor-intake-window');
const locks = new WeakMap();
const KEY = 'vendor_entries_v1::';
const uuid = value => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(value || ''));
const fail = (text, status = 409) => Object.assign(new Error(text), { status });
// Keep historical captions intact when the vendor only replaces the picture.
function referenceName(value, previous = '') {
    if (typeof value !== 'string' || /[\r\n]/.test(value)) throw fail('참고 개체 이름은 한 줄로 입력해 주세요.', 422);
    const name = cleanText(value, value.length);
    if (name.length > 10 && name !== previous) throw fail('참고 개체 이름은 10자까지 입력해 주세요.', 422);
    return name;
}
const copy = value => structuredClone(value);
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const empty = ownerId => ({ schema:1, version:0, ownerId, entries:[], parents:[], parentHistory:[], media:[], requests:[] });

// Reformat only a confirmed selection. Keep the original free text of imports
// and use each snapshot's own choices, even when a newer draft is being edited.
function withSelectedMorph(facts) {
    const selected=Morph.selection(facts?.morphSelection);
    return selected ? {...facts,morph:Morph.format(selected)} : facts;
}

function photoPrivacy(value) {
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.some(role=>!['sire','dam'].includes(role)))throw fail('부모 사진 공개 범위를 다시 확인해 주세요.',422);
    return ['sire','dam'].filter(role=>value.includes(role));
}

function entryPhotoIds(input, current) {
    const previous=current?.photoIds||[];
    if(!Object.hasOwn(input,'photoIds'))return [...previous];
    if(!Array.isArray(input.photoIds)||input.photoIds.some(id=>typeof id!=='string'||id.length>80))throw fail('출품 사진을 다시 선택해 주세요.',422);
    const ids=[...new Set(input.photoIds.map(id=>cleanText(id,80)).filter(Boolean))];
    // A vendor can keep or remove historical photos without losing them on a text-only edit.
    if(ids.length>1&&ids.some(id=>!previous.includes(id)))throw fail('출품 개체 사진은 1장만 등록할 수 있어요.',422);
    return ids;
}

function validatePhotoSlots(raw, role) {
    if(Object.keys(raw).some(key=>/^photoId\d+$/.test(key)&&key!=='photoId2'))throw fail('사진 수를 확인해 주세요.',422);
    for(const key of ['photoId','photoId2']){
        if(Object.hasOwn(raw,key)&&(typeof raw[key]!=='string'||raw[key].length>80))throw fail('참고 사진을 다시 선택해 주세요.',422);
    }
    if(role!=='sire'&&raw.photoId2)throw fail('부개체만 사진을 2장까지 등록할 수 있어요.',422);
}

function normalizeEntry(input = {}, current) {
    const morphSelection=input.morphSelection==null?null:Morph.selection(input.morphSelection);
    if(input.morphSelection!=null&&!morphSelection)throw fail('모프 선택값이 올바르지 않아요. 입력 화면에서 다시 선택해 주세요.',422);
    const weight=cleanText(input.weight,8), hatchDate=cleanText(input.hatchDate,10);
    if(weight && (!/^\d+(\.\d{1,2})?$/.test(weight)||Number(weight)<=0||Number(weight)>1000))throw fail('체중은 0보다 크고 1,000g 이하로 입력해 주세요.',422);
    if(hatchDate && (!/^\d{4}-\d{2}-\d{2}$/.test(hatchDate)||!Number.isFinite(Date.parse(hatchDate))||new Date(hatchDate).toISOString().slice(0,10)!==hatchDate))throw fail('해칭일을 다시 확인해 주세요.',422);
    const sourceId=uuid(input.sourceId)?input.sourceId.toLowerCase():'';
    return {
        auctionKind:input.auctionKind==='event'?'event':'regular',
        ...(input.winnerOnlyPhotos!==undefined?{winnerOnlyPhotos:photoPrivacy(input.winnerOnlyPhotos)}:{}),
        morph:morphSelection?Morph.format(morphSelection):cleanText(input.morph,60), ...(morphSelection?{morphSelection}:{}), sex:['male','female','unknown'].includes(input.sex)?input.sex:'unknown',
        weight:morphSelection&&weight?String(Number(weight)):weight, hatchDate, size:['베이비','아성체','준성체','성체'].includes(input.size)?input.size:'', note:morphSelection?EntryNote.inspect(input.note,EntryNote.RTB_LIMITS).text:EntryNote.normalize(input.note),
        photoIds:entryPhotoIds(input,current),
        sireId:cleanText(input.sireId,80), damId:cleanText(input.damId,80), siblingId:cleanText(input.siblingId,80), hatchlingId:cleanText(input.hatchlingId,80),
        sourceId, sourceUrl:sourceId?`https://www.feedle.me/pet/${sourceId}`:''
    };
}

function validateEntryNote(input, current) {
    const value = current && !Object.hasOwn(input || {}, 'note') ? current.note : input?.note;
    const result = EntryNote.validate(value, current ? current.note ?? '' : undefined);
    if (!result.valid) throw fail(result.message, 400);
    if(Morph.selection(input?.morphSelection))return EntryNote.inspect(result.text,EntryNote.RTB_LIMITS).text;
    // A legacy note is preserved byte-for-byte when another field is edited.
    return current && result.text === EntryNote.normalize(current.note) ? current.note ?? '' : result.text;
}

function createVendorEntries(repository, { resolveMediaUrl = async value => value, maxMediaBytes = 100000000, now = Date.now } = {}) {
    maxMediaBytes=Number.isSafeInteger(maxMediaBytes)&&maxMediaBytes>0?maxMediaBytes:100000000;
    async function resolvePhoto(photo) {
        const result = { ...photo };
        for (const field of ['url', 'thumbnailUrl']) {
            if (!privatePhotoReference(result[field])) continue;
            try { result[field] = await resolveMediaUrl(result[field]); }
            catch { /* Keep a non-public reference; a storage outage must not block checkout. */ }
        }
        return result;
    }
    async function resolveFacts(facts) {
        if (!facts) return facts;
        return { ...facts,
            ...(facts.media ? { media: await Promise.all(facts.media.map(resolvePhoto)) } : {}),
            ...(facts.parents ? { parents: await Promise.all(facts.parents.map(resolveFacts)) } : {})
        };
    }
    function owner(context) {
        const id=context.profile?.id;
        if(!uuid(id))throw fail('업체 정보를 다시 불러와 주세요.',409);
        if(!context.profile.members.some(member=>member.channelId===context.channel.id&&member.vendorId===context.vendor.id))throw fail('해당 경매의 업체 권한이 없습니다.',403);
        return id;
    }
    async function readOwner(ownerId) {
        if(!uuid(ownerId))throw fail('업체 자료를 확인할 수 없습니다.',403);
        const rows=await repository.getRowsByKeys([KEY+ownerId]),row=rows.find(row=>row.key===KEY+ownerId);
        return decodeOwner(ownerId,row);
    }
    function decodeOwner(ownerId,row) {
        if(!row)return empty(ownerId);
        let state;
        try{state=JSON.parse(row.value)}catch{throw fail('출품 자료를 읽지 못했습니다. 운영자에게 문의해 주세요.',503)}
        if(state.schema!==1||state.ownerId!==ownerId||!['entries','parents','parentHistory','media','requests'].every(key=>Array.isArray(state[key])))throw fail('출품 자료를 읽지 못했습니다. 운영자에게 문의해 주세요.',503);
        return state;
    }
    // Read only counters for the operator dashboard. Do not expand media,
    // parents or per-owner URLs, and don't read the same profile per entry.
    async function reviewCounts(channel, vendors, date, assignedIds) {
        const source = channel.nationalRound?.parentId || channel.id;
        if(source === 'national-cre' && !date) return null;
        const byOwner = new Map();
        for(const v of vendors) {
            if(!uuid(v.directoryId) || (isRtb(channel) && inactiveVendor({vendor:v})))continue;
            if(!byOwner.has(v.directoryId)) byOwner.set(v.directoryId,new Set());
            byOwner.get(v.directoryId).add(v.id);
        }
        const counts = {submitted:0, draft:0, approved:0, changes_requested:0, unlinked:0, byVendor:[]};
        // The national directory spans regions. Absence of a form there does not
        // mean a vendor was due to enter this specific national round.
        if(source!=='national-cre')counts.expectedVendorIds=vendors
            .filter(v=>v.active!==false&&!v.deletedAt&&byOwner.get(v.directoryId)?.has(v.id))
            .map(v=>v.id);
        const owners = [...byOwner.keys()], tallies = new Map();
        for(let i=0;i<owners.length;i+=24){
            const chunk = owners.slice(i,i+24);
            const records = await repository.getRowsByKeys(chunk.map(id=>KEY+id));
            const rows = new Map(records.map(row=>[row.key,row]));
            for(const id of chunk) {
                if(!rows.has(KEY+id))continue;
                for(const entry of decodeOwner(id,rows.get(KEY+id)).entries) {
                    const vendorId = entry.channelVendorId;
                    if(entry.channelId!==source || !byOwner.get(id).has(vendorId)) continue;
                    if(source==='national-cre' ? entry.broadcastDate!==date : date && entry.broadcastDate && entry.broadcastDate!==date)continue;
                    if(!['submitted','draft','approved','changes_requested'].includes(entry.status))continue;
                    counts[entry.status]++;
                    if(!tallies.has(vendorId))tallies.set(vendorId,{vendorId,submitted:0,draft:0,approved:0,changes_requested:0,unlinked:0});
                    const tally=tallies.get(vendorId);
                    tally[entry.status]++;
                    if(entry.status==='approved'&&!assignedIds.has(entry.itemId)&&!assignedIds.has(entry.id)){
                        counts.unlinked++;tally.unlinked++;
                    }
                }
            }
        }
        counts.byVendor=[...tallies.values()].map(row=>({...row,name:vendors.find(v=>v.id===row.vendorId)?.name||'업체 미확인'}));
        return counts;
    }
    function locked(ownerId, work) {
        let map=locks.get(repository);if(!map){map=new Map();locks.set(repository,map)}
        const next=(map.get(ownerId)||Promise.resolve()).catch(()=>{}).then(work);map.set(ownerId,next);
        return next.finally(()=>{if(map.get(ownerId)===next)map.delete(ownerId)});
    }
    function photos(state, ids) {
        return (ids||[]).filter(Boolean).map(id=>{
            const media=state.media.find(media=>media.id===id);
            if(!media)throw fail('사진을 다시 선택해 주세요.',422);
            return {url:media.url,thumbnailUrl:media.thumbnailUrl,label:media.label||''};
        });
    }
    function parentPhotoFields(state, role, raw, previous) {
        validatePhotoSlots(raw,role);
        const fields=role==='sire'?['photoId','photoId2']:['photoId'];
        const ids=fields.map(key=>Object.hasOwn(raw,key)?cleanText(raw[key],80):previous?.[key]||'').filter(Boolean);
        if(ids.length===2&&ids[0]===ids[1])throw fail('서로 다른 부개체 사진을 선택해 주세요.',422);
        photos(state,ids);
        return {photoId:ids[0]||'',...(ids[1]?{photoId2:ids[1]}:{})};
    }
    function parentMedia(state, role, value) {
        return photos(state,role==='sire'?[value.photoId,value.photoId2]:[value.photoId]);
    }
    function parent(state, id, role) {
        if(!id)return null;
        const value=state.parents.find(parent=>parent.id===id);
        if(!value||!(role==='sire'?value.sex==='male':role==='dam'?value.sex==='female':['sibling','hatchling'].includes(role)&&['male','female','unknown'].includes(value.sex)))throw fail('부·모 정보를 다시 선택해 주세요.',422);
        return value;
    }
    function selectedParent(state,role,patch) {
        if(!Object.hasOwn(patch,'selectedParentId'))return null;
        if(!['sire','dam'].includes(role)||!patch.selectedParentId)throw fail('부·모 정보를 다시 선택해 주세요.',422);
        const chosen=parent(state,patch.selectedParentId,role);
        if(chosen.vendorId!==state.ownerId||patch.selectedParentVersion!==(chosen.version||0))
            throw fail('부모개체 정보가 바뀌었어요. 다시 선택해 주세요.',409);
        return chosen;
    }
    function parentPhotos(state, source) {
        return ['sire','dam','sibling','hatchling'].map(role=>{
            const value=parent(state,source[role+'Id'],role);
            return value?{role,id:value.id,name:value.name,morph:value.morph,version:value.version,media:parentMedia(state,role,value)}:null;
        }).filter(Boolean);
    }
    function addReference(state,sex,name,morph,fields) {
        const id=crypto.randomUUID();
        state.parents.push({id,vendorId:state.ownerId,name,morph,code:'REF-'+id.slice(0,20),sex,...fields,sourceId:'',version:1,updatedAt:now()});
        return id;
    }
    function matchingParent(state,sex,name,fields,previous) {
        const matches=p=>p.vendorId===state.ownerId&&p.sex===sex&&p.name===name&&
            (p.photoId||'')===fields.photoId&&(p.photoId2||'')===(fields.photoId2||'');
        if(previous&&matches(previous))return previous;
        // A name alone cannot identify a parent from a different entry.
        return fields.photoId ? state.parents.find(matches) : null;
    }
    function applyReferenceDetails(state, entry, details) {
        if(details===undefined)return;
        const roles=['sire','dam','sibling','hatchling'];
        if(!details||typeof details!=='object'||Array.isArray(details)||Object.keys(details).some(role=>!roles.includes(role)))throw fail('부모·참고 정보를 다시 확인해 주세요.',422);
        for(const role of roles){
            if(!Object.hasOwn(details,role))continue;
            const raw=details[role];
            if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!['name','morph','photoId','photoId2'].includes(key)))throw fail('부모·참고 정보를 다시 확인해 주세요.',422);
            if(typeof raw.morph!=='string'||raw.morph.length>60||/[\r\n]/.test(raw.morph))throw fail('참고 개체 정보는 한 줄로 60자까지 입력해 주세요.',422);
            const existing=parent(state,entry[role+'Id'],role),name=referenceName(raw.name,existing?.name),morph=cleanText(raw.morph,60);
            const fields=parentPhotoFields(state,role,raw,existing);
            if(existing&&existing.name===name&&(existing.morph||'')===morph&&(existing.photoId||'')===fields.photoId&&(role!=='sire'||existing.photoId2===fields.photoId2))continue;
            if(!name&&!morph&&!fields.photoId){entry[role+'Id']='';continue;}
            // Copy on edit: another offspring and already approved facts keep the old parent.
            const sex=existing?.sex||(role==='sire'?'male':role==='dam'?'female':'unknown');
            entry[role+'Id']=addReference(state,sex,name,morph,fields);
        }
    }
    function snapshot(state, entry) {
        const facts={...normalizeEntry(entry,entry), media:photos(state,entry.photoIds), parents:parentPhotos(state,entry)};
        const privateRoles=facts.winnerOnlyPhotos||[];
        const hidden=new Set(facts.parents.filter(p=>privateRoles.includes(p.role)).flatMap(p=>p.media.map(m=>m.url)));
        if([...facts.media,...facts.parents.filter(p=>!privateRoles.includes(p.role)).flatMap(p=>p.media)].some(m=>hidden.has(m.url)))throw fail('낙찰자 전용 사진을 공개 사진으로 함께 쓸 수 없어요.',422);
        return facts;
    }
    const intakeDay=()=>Intake.today(now());
    function inactiveVendor({vendor}) {
        return vendor?.active === false || !!vendor?.deletedAt;
    }
    function entriesOpen(context, policy) {
        const time=now();
        // Keep the channel and membership accessible for advance planning.
        // Only the vendor intake waits, including when an old direct link is used.
        return !inactiveVendor(context) && ['draft','active'].includes(context.channel.status) && Intake.accepting(policy, time) &&
            (!context.vendor || !Intake.pending(policy.endsOn,time));
    }
    async function policy(channel) {
        // ID-only callers merge stored settings. Only a trusted channel can
        // supply the RTB default, without seeding or migrating any rows.
        const channelId=typeof channel==='string'?channel:channel.id;
        const value=await repository.getRecord(channelId,'setting','entry-policy');
        const standard=value?.morphStandard===Morph.STANDARD || (value?.morphStandard==null && isRtb(channel));
        // A regional series takes applications on its parent calendar, never on a
        // dated output channel. Legacy bookings retain their own opening rules.
        const regional=channel?.id==='national-cre' && Intake.followsSchedule(value) &&
            (await repository.getRecord(channelId,'setting','national-cycle-config'))?.mode===require('./national-broadcast').MODE;
        const window=Intake.windowFor(channel,value,now(),regional);
        const panelOnlyVendorIds=Array.isArray(value?.panelOnlyVendorIds)?value.panelOnlyVendorIds:[];
        const panelVendorIds=Array.isArray(value?.panelVendorIds)?value.panelVendorIds:[];
        return {...window,...(panelVendorIds.length?{panelVendorIds}:{}),revision:Number(value?.revision)||0,...(panelOnlyVendorIds.length?{panelOnlyVendorIds}:{}),...(standard?{morphStandard:Morph.STANDARD}:{}),...(value?.closesAt?{closesAt:value.closesAt}:{}),...(value?.fulfillment?{fulfillment:value.fulfillment}:{}),...(value?.settlementContact!==undefined?{settlementContact:value.settlementContact}:{})};
    }
    function panelOnly(context,settings) {
        return isRtb(context.channel)&&settings?.panelOnlyVendorIds?.includes(context.vendor.id)===true;
    }
    function panelAssigned(context,settings) {
        return context.channel.id!=='national-cre'&&!context.channel.nationalRound&&
            settings?.panelVendorIds?.includes(context.vendor.id)===true;
    }
    async function summary(context) {
        const [currentPolicy,state] = await Promise.all([
            policy(context.channel),
            context.profile ? readOwner(owner(context)) : null
        ]);
        const opensOn=Intake.pending(currentPolicy.endsOn,now());
        return {...(opensOn?{opensOn}:{}),entriesOpen:entriesOpen(context,currentPolicy),entryCount:state ? state.entries.filter(entry => entry.status !== 'deleted' && entry.channelId === context.channel.id && entry.channelVendorId === context.vendor.id).length : 0};
    }
    function view(state, context) {
        const memberships=context.profile.members;
        const entries=state.entries.filter(entry=>entry.status!=='deleted'&&memberships.some(member=>member.channelId===entry.channelId&&member.vendorId===entry.channelVendorId));
        const mediaIds=new Set([...state.parents.flatMap(parent=>[parent.photoId,parent.photoId2]),...entries.flatMap(entry=>[...(entry.photoIds||[]),...(entry.approved?.photoIds||[]),...(entry.submission?.photoIds||[])])].filter(Boolean));
        // Recent unattached uploads survive a lost response or an interrupted draft.
        const recent = new Set(state.media.filter(media=>!mediaIds.has(media.id)).slice(-12).map(media=>media.id));
        return {version:state.version,ownerId:state.ownerId,entries:copy(entries),parents:copy(state.parents),media:copy(state.media.filter(media=>mediaIds.has(media.id)||recent.has(media.id))),mediaUsage:{bytes:state.media.reduce((sum,media)=>sum+media.size+media.thumbnailSize,0),limitBytes:maxMediaBytes}};
    }
    async function read(context) {
        const state=await readOwner(owner(context));
        const currentPolicy=await policy(context.channel);
        const events=await Promise.all(context.profile.members.map(async member=>{
            const channel=context.catalog.channels.find(channel=>channel.id===member.channelId);
            if(!channel)return null;
            // Read each round's own schedule, including newly added series.
            const vendor=channel.id===context.channel.id?context.vendor:member;
            const settings=channel.id===context.channel.id?currentPolicy:await policy(channel);
            const opensOn=Intake.pending(settings.endsOn,now());
            const date=channel.nationalRound?.date||settings.endsOn||channel.shippingDefaults?.deliverySchedule?.auctionDate||'';
            return {id:channel.id,name:channel.name,status:channel.status,...(opensOn?{opensOn}:{}),
                ...(settings.ended?{ended:true}:{}),
                ...(settings.endsOn&&!settings.closesAt?{endsOn:settings.endsOn}:{}),
                ...(date||isRtb(channel)?{date}:{}),
                entriesOpen:entriesOpen({channel,vendor},settings)};
        }));
        const visible=view(state,context);
        visible.media=await Promise.all(visible.media.map(resolvePhoto));
        visible.entries=await Promise.all(visible.entries.map(async entry=>({...withSelectedMorph(entry),
            ...(entry.approved?{approved:await resolveFacts(withSelectedMorph(entry.approved))}:{}),
            ...(entry.submission?{submission:await resolveFacts(withSelectedMorph(entry.submission))}:{})
        })));
        if(currentPolicy.endsOn&&context.items){
            const assigned=visible.entries.filter(entry=>entry.channelId===context.channel.id&&(entry.itemId||entry.approved));
            if(assigned.length){
                const live=await repository.getRecord(context.channel.id,'broadcast','state');
                const items=new Map(context.items.map(item=>[item.id,item]));
                for(const entry of assigned)if(!canReviseLinked(context,state,entry,items.get(entry.itemId),live))entry.changeLocked=true;
            }
        }
        const entryRules={};
        if(currentPolicy.morphStandard)entryRules.morphStandard=currentPolicy.morphStandard;
        if(panelOnly(context,currentPolicy))entryRules.panelOnly=true;
        else if(panelAssigned(context,currentPolicy))entryRules.panelAssigned=true;
        return {...visible,...(Object.keys(entryRules).length?{entryRules}:{}),events:events.filter(Boolean),channelId:context.channel.id,vendor:{id:context.vendor.id,name:context.vendor.name},homeSection:(context.items||[]).some(item=>item.vendorId===context.vendor.id&&item.status==='sold')?'settlement':'entries'};
    }
    // Pure preparation shared by web approval and the sheet's atomic transaction.
    function prepareApproval(context, state, entry, input, { items, ownerId, now }) {
        if(entry.status!=='submitted')throw fail('제출된 개체만 출품할 수 있어요. 업체의 제출을 확인해 주세요.');
        const lot=Numbering.normalize(cleanText(input.lot,16)),order=Number(input.order),startPrice=Number(input.startPrice||0);
        if(!Numbering.valid(lot)||!Number.isInteger(order)||order<1||order>10000||!Number.isSafeInteger(startPrice)||startPrice<0)throw fail('경매 번호·순서·시작가를 확인해 주세요.',422);
        const itemId=entry.itemId||'entry-'+entry.id,existing=items.find(item=>item.id===itemId);
        AuctionRounds.assertCurrent(existing);
        if(existing&&!canArrange(existing))throw fail('입찰이 시작된 개체는 출품 변경안으로 덮어쓸 수 없습니다.');
        if(!entry.itemId&&existing)throw fail('연결할 개체를 확인해 주세요.');
        if(existing&&(existing.vendorId!==context.vendor.id||existing.attributes?.vendor_entry?.ownerId!==ownerId||existing.attributes?.vendor_entry?.entryId!==entry.id))throw fail('편성된 개체의 업체 또는 연결 정보가 변경됐어요. 다시 확인해 주세요.');
        if(AuctionRounds.currentItems(items).some(item=>item.id!==itemId&&(Numbering.normalize(item.attributes?.displayNumber||item.name)===lot||Number(item.lotNumber)===order)))throw fail('이미 사용 중인 경매 번호 또는 순서입니다.');
        const facts=withSelectedMorph(entry.submission);
        if(!facts)throw fail('제출 정보를 다시 확인해 주세요.');
        const groupId=cleanText(input.groupId??existing?.groupId??context.vendor.groupId,64),group=context.channel.groups?.find(group=>group.id===groupId);
        if(groupId&&!group)throw fail('이 경매에 등록된 팀을 선택해 주세요.',422);
        const teamName=group?.name||cleanText(input.teamName??existing?.teamName??context.vendor.teamName,60);
        const safe=value=>String(value||'').replace(/[|:]/g,' ');
        const item={...(existing||{}),id:itemId,lotNumber:order,name:lot,vendorId:context.vendor.id,vendorName:context.vendor.name,groupId,teamName,category:facts.morph,status:'waiting',startPrice,soldPrice:0,photoUrl:facts.media[0]?.url||'',createdAt:existing?.createdAt||now,updatedAt:now,attributes:{...(existing?.attributes||{}),checklist:`gender:${{male:'M',female:'F',unknown:''}[facts.sex]}|weight:${facts.weight}|morph:${safe(facts.morph)}|size:${safe(facts.size)}`,displayNumber:lot,entry_traits:{morph:facts.morph,sex:facts.sex,weight:facts.weight,size:facts.size,hatchDate:facts.hatchDate},media:facts.media,parents:facts.parents,vendor_entry:{ownerId,entryId:entry.id}}};
        item.note=facts.note;
        if(facts.morphSelection)item.attributes.morph_standard=Morph.STANDARD;
        if(facts.morphSelection&&facts.sex==='unknown')item.attributes.checklist=item.attributes.checklist.replace('gender:|','gender:U|');
        if(facts.auctionKind==='event')item.attributes.auctionKind='event';
        if(facts.winnerOnlyPhotos!==undefined)item.attributes.winnerOnlyPhotos=photoPrivacy(facts.winnerOnlyPhotos);
        if(entry.broadcastDate)item.attributes.broadcastDate=entry.broadcastDate;
        if(context.channel.vendorSettlement?.enabled)item.attributes.organizerFeePolicy=existing?.attributes?.organizerFeePolicy||require('./auction-settlement').normalizePolicy(context.channel.vendorSettlement);
        entry.approved={...copy(facts),approvedAt:now};entry.itemId=itemId;entry.lot=lot;entry.status='approved';
        return item;
    }
    // The operator can photograph a lot without an entry. Check the same scoped
    // inventory used by the vendor viewer, never an owner's unrelated memberships.
    async function hasBroadcastLots(context,date,panel=false) {
        if(context.channel.id!=='national-cre'||!date)return false;
        const mine=(item,vendorId)=>item.vendorId===vendorId&&item.attributes?.broadcastDate===date&&
            !item.attributes.roundTargetChannelId&&!AuctionRounds.isArchived(item)&&
            (item.attributes.auctionKind==='event')===panel;
        if((await repository.listRecords(context.channel.id,'item')).some(i=>mine(i,context.vendor.id)))return true;
        for(const c of context.catalog?.channels||[]){
            if(c.nationalRound?.parentId!==context.channel.id||c.nationalRound.date!==date)continue;
            const member=context.profile?.members?.find(m=>m.channelId===c.id);
            if(!member)continue;
            const vendor=await repository.getRecord(c.id,'vendor',member.vendorId);
            if(vendor&&vendor.active!==false&&!vendor.deletedAt&&
                (await repository.listRecords(c.id,'item')).some(i=>mine(i,member.vendorId)))return true;
        }
        return false;
    }
    async function command(context, input, { operator=false, auctionChannel=null }={}) {
        if(!operator&&inactiveVendor(context))throw fail('참여가 중지된 업체입니다. 운영자에게 문의해 주세요.',403);
        const ownerId=owner(context),type=String(input.type||'');
        const allowed=operator?['approve','request-changes','renumber','unassign','move-to-regular']:['save','submit','withdraw','revise','parent','import','delete'];
        if(!allowed.includes(type))throw fail('이 작업을 실행할 수 없습니다.',403);
        const requestId=cleanText(input.requestId,80);
        if(requestId.length<8)throw fail('요청을 다시 확인해 주세요.',422);
        const signature=hash({type,entry:input.entry,parent:input.parent,parents:input.parents,id:input.id,expectedVersion:input.expectedVersion,expectedUpdatedAt:input.expectedUpdatedAt,lot:input.lot,order:input.order,startPrice:input.startPrice,teamName:input.teamName,groupId:input.groupId,reason:input.reason,...(input.replaceSubmitted?{replaceSubmitted:true}:{}),...(input.reviewEdit?{reviewEdit:true}:{}),...(input.expectedAuctionDate?{expectedAuctionDate:input.expectedAuctionDate}:{}),...(input.broadcastDate?{broadcastDate:input.broadcastDate}:{}),...(auctionChannel?{auctionChannelId:auctionChannel.id}:{})});
        const execute=()=>locked(ownerId,async()=>{
            const state=await readOwner(ownerId),key=context.channel.id+':'+type+':'+requestId;
            const previous=state.requests.find(request=>request.key===key);
            if(previous){if(previous.signature!==signature)throw fail('같은 요청으로 다른 내용을 저장할 수 없습니다. 다시 시도해 주세요.');return {state:await read(context),result:previous.result,duplicate:true}}
            // Check after replay so a retry of a committed submission still succeeds after midnight.
            const broadcastDate=context.nationalBroadcast?.date||Intake.scheduledDate(context.channel);
            if(!operator&&type!=='parent'&&input.expectedAuctionDate&&
              input.expectedAuctionDate!==(context.channel.nationalRound?.date||broadcastDate||context.channel.shippingDefaults?.deliverySchedule?.auctionDate))
                throw fail('방송 일정이 변경됐어요. 출품할 방송을 다시 선택해 주세요.',409);
            if(!operator&&type!=='parent'&&broadcastDate&&broadcastDate<(context.nationalBroadcast?.today||intakeDay()))throw fail('방송이 종료되어 출품 내역만 확인할 수 있어요.');
            if(!operator&&context.nationalBroadcast&&['save','submit','withdraw','delete','revise'].includes(type)&&
                await hasBroadcastLots(context,broadcastDate,context.nationalBroadcast.panel===true))
                throw fail('방송에 등록됐어요. 방송 목록에서 해당 개체를 선택해 주세요.');
            const existingSubmission=type==='submit'&&input.replaceSubmitted===true&&context.channel.id==='national-cre'&&
                context.nationalBroadcast?.date&&context.assignment?.date===context.nationalBroadcast.date&&
                !context.assignment.schedule.sessions?.[context.nationalBroadcast.date]?.paused;
            const needsOpen=type!=='parent'&&!operator&&type!=='delete'&&!existingSubmission;
            const settings=needsOpen||type==='submit'?await policy(context.channel):null;
            if(type!=='parent'&&!(needsOpen?entriesOpen(context,settings):['draft','active'].includes(context.channel.status)))throw fail('출품 접수가 마감됐어요. 운영자에게 문의해 주세요.');
            if(panelOnly(context,settings)&&['import','save','submit'].includes(type)){
                const current=state.entries.find(entry=>entry.id===input.entry?.id);
                if(input.entry?.auctionKind!=='event'||(current&&current.auctionKind!=='event'))
                    throw fail('이번 RTB에는 패널개체만 등록할 수 있어요.',403);
            }else if(!operator&&!context.nationalBroadcast&&['import','save','submit'].includes(type)&&!panelAssigned(context,settings)){
                // A draft cannot create a new fee-exempt slot after the assignment is removed.
                // A previously submitted lot keeps its classification for review edits.
                const current=type==='import'?null:state.entries.find(entry=>entry.id===cleanText(input.entry?.id,80));
                const isNewPanel=current?current.auctionKind==='event'&&!['submitted','approved'].includes(current.status):input.entry?.auctionKind==='event';
                if(isNewPanel)throw fail('이번 방송에 배정된 패널만 패널 개체를 등록할 수 있어요.',403);
            }
            if(type==='parent'&&!['active','draft'].includes(context.channel.status))throw fail('진행 중인 경매의 업체 페이지에서 부모 정보를 수정해 주세요.');
            const now=new Date().toISOString();let result,item=null;
            const target=auctionChannel||context.channel,auctionContext={...context,channel:target};
            if(auctionChannel&&(context.channel.id!=='national-cre'||target.nationalRound?.parentId!==context.channel.id||!['active','draft'].includes(target.status)||owner(auctionContext)!==ownerId))throw fail('방송 회차와 업체 연결을 다시 확인해 주세요.',403);
            if(type==='import'){
                const normalized=normalizeEntry(input.entry),id=cleanText(input.entry?.id,80);
                if(!uuid(id)||!normalized.sourceId)throw fail('피들 링크를 다시 불러와 주세요.',422);
                const duplicate=state.entries.find(entry=>entry.status!=='deleted'&&entry.channelId===context.channel.id&&entry.sourceId===normalized.sourceId);
                if(duplicate)return {state:await read(context),result:duplicate.id,duplicate:true};
                normalized.note=validateEntryNote(input.entry);
                if(state.entries.some(entry=>entry.id===id))throw fail('이미 사용한 출품 번호예요. 다시 불러와 주세요.');
                for(const role of ['sire','dam']){
                    const raw=input.parents?.[role];normalized[role+'Id']='';if(!raw)continue;
                    if(!uuid(raw.sourceId)||!uuid(raw.id))throw fail('부모 링크 정보를 다시 확인해 주세요.',422);
                    let existing=state.parents.find(parent=>parent.sourceId===raw.sourceId.toLowerCase());
                    const sex=role==='sire'?'male':'female';
                    if(existing&&existing.sex!==sex)throw fail('등록한 부모의 성별이 달라요. 부모 목록을 확인해 주세요.',422);
                    if(!existing){
                        if(state.parents.some(parent=>parent.id===raw.id))throw fail('부모 정보가 변경됐어요. 다시 불러와 주세요.');
                        const value={id:raw.id,vendorId:ownerId,name:referenceName(raw.name??''),code:cleanText(raw.code,30),morph:cleanText(raw.morph,60),sex,...parentPhotoFields(state,role,raw),sourceId:raw.sourceId.toLowerCase(),version:1,updatedAt:now};
                        if(!value.name&&!value.code)throw fail('부모 이름을 입력해 주세요.',422);
                        if(value.code&&state.parents.some(parent=>parent.code.toLowerCase()===value.code.toLowerCase()))throw fail('같은 관리번호의 부모가 있어요. 기존 부모를 선택해 주세요.');
                        state.parents.push(value);existing=value;
                    }
                    normalized[role+'Id']=existing.id;
                }
                const entryNumber=Math.max(0,...state.entries.filter(entry=>entry.channelId===context.channel.id).map(entry=>entry.entryNumber))+1;
                const entry={...normalized,id,vendorId:ownerId,channelVendorId:context.vendor.id,channelId:context.channel.id,entryNumber,code:`출품 ${String(entryNumber).padStart(2,'0')}`,version:1,status:'draft',updatedAt:now};
                snapshot(state,entry);state.entries.push(entry);result=id;
            }else if(type==='parent'){
                const raw=input.parent||{},id=cleanText(raw.id,80),current=state.parents.find(parent=>parent.id===id);
                if(!uuid(id))throw fail('부모 정보를 다시 열어 주세요.',422);
                if(current&&current.version!==input.expectedVersion)throw fail('다른 화면에서 부모 정보가 변경됐어요. 다시 확인해 주세요.');
                const value={id,vendorId:ownerId,name:referenceName(raw.name??'',current?.name),code:cleanText(raw.code,30),morph:cleanText(raw.morph,60),sex:raw.sex,...parentPhotoFields(state,raw.sex==='male'?'sire':'dam',raw,current),sourceId:current?.sourceId||(uuid(raw.sourceId)?raw.sourceId.toLowerCase():''),version:(current?.version||0)+1,updatedAt:now};
                if((!value.name&&!value.code)||!['male','female','unknown'].includes(value.sex))throw fail('부모 이름 또는 관리번호와 성별을 입력해 주세요.',422);
                if(current&&current.sex!==value.sex)throw fail('연결된 개체를 위해 부모의 성별은 변경할 수 없습니다.');
                if(state.parents.some(parent=>parent.id!==id&&((value.code&&parent.code.toLowerCase()===value.code.toLowerCase())||(value.sourceId&&parent.sourceId===value.sourceId))))throw fail('같은 부모가 이미 등록돼 있어요. 목록에서 선택해 주세요.');
                if(current)state.parentHistory.push({...copy(current),replacedAt:now});
                state.parents=state.parents.filter(parent=>parent.id!==id).concat(value);result=id;
            }else if(['save','submit'].includes(type)){
                const id=cleanText(input.entry?.id,80),current=state.entries.find(entry=>entry.id===id);
                if(!uuid(id))throw fail('출품 화면을 다시 열어 주세요.',422);
                if(current&&(current.channelId!==context.channel.id||current.channelVendorId!==context.vendor.id))throw fail('이 출품을 수정할 수 없습니다.',403);
                // A submitted national entry stays submitted until the validated replacement
                // commits atomically. Opening an editor never needs a durable withdrawal.
                const replacing=input.replaceSubmitted===true;
                if(replacing&&(!context.nationalBroadcast||context.channel.id!=='national-cre'||type!=='submit'||current?.status!=='submitted'||current.itemId||current.approved))throw fail('수정할 접수 상태가 변경됐어요. 목록에서 다시 확인해 주세요.');
                const reviewEdit=input.reviewEdit===true;
                if(reviewEdit&&(replacing||context.channel.id==='national-cre'||context.nationalBroadcast||current?.broadcastDate||type!=='submit'||!['submitted','approved'].includes(current?.status)))throw fail('수정할 접수 상태가 변경됐어요. 목록에서 다시 확인해 주세요.');
                if(current&&(current.version!==input.expectedVersion||!(['draft','changes_requested'].includes(current.status)||replacing||reviewEdit)))throw fail('출품 상태가 변경됐어요. 목록에서 다시 열어 주세요.');
                const normalized=normalizeEntry(input.entry,current);
                // An omitted setting from an old client must never make a private photo public.
                if(normalized.winnerOnlyPhotos===undefined&&current?.winnerOnlyPhotos)normalized.winnerOnlyPhotos=photoPrivacy(current.winnerOnlyPhotos);
                if(reviewEdit||current&&broadcastDate&&!context.nationalBroadcast&&(current.approved||current.itemId)){
                    const items=await repository.listRecords(context.channel.id,'item');
                    if(current.approved||current.itemId){
                        const existing=items.find(row=>row.id===current.itemId);
                        const live=await repository.getRecord(context.channel.id,'broadcast','state');
                        if(!canReviseLinked(context,state,current,existing,live))throw fail('입찰이 시작됐거나 편성 정보가 변경됐어요. 목록에서 다시 확인해 주세요.');
                        // Hide immediately on an accepted change request. Revealing a photo again
                        // waits for operator approval, like all other changes to an assigned lot.
                        const restricted=photoPrivacy(existing.attributes?.winnerOnlyPhotos);
                        if(normalized.winnerOnlyPhotos?.some(role=>!restricted.includes(role))){
                            item={...existing,updatedAt:nextItemTimestamp(existing),attributes:{...existing.attributes,
                                winnerOnlyPhotos:[...new Set([...restricted,...normalized.winnerOnlyPhotos])]}};
                        }
                    }else if(items.some(row=>row.id==='entry-'+id||row.attributes?.vendor_entry?.entryId===id))throw fail('이미 편성된 개체예요. 목록을 다시 확인해 주세요.');
                }
                normalized.note=validateEntryNote(input.entry,current);
                applyReferenceDetails(state,normalized,input.entry.referenceDetails);
                if(type==='submit'&&settings.morphStandard===Morph.STANDARD){
                    const message=Morph.submissionError(normalized);
                    if(message)throw fail(message,422);
                }
                const broadcast=context.nationalBroadcast;
                normalized.auctionKind=current?(current.auctionKind==='event'?'event':'regular'):((broadcast?broadcast.panel===true:input.entry.auctionKind==='event')?'event':'regular');
                if(broadcast&&current&&((current.auctionKind==='event')!==(broadcast.panel===true)))throw fail('일반 출품과 패널개체 등록 구분을 확인해 주세요.',403);
                if(broadcast){
                    if(context.channel.id!=='national-cre'||(current?.broadcastDate&&current.broadcastDate!==broadcast.date))throw fail('방송 연결을 확인해 주세요.',403);
                    normalized.sex=['male','female','unknown'].includes(input.entry.sex)?input.entry.sex:'';
                    if(type==='submit'&&(!['male','female','unknown'].includes(input.entry.sex)||!normalized.weight||!normalized.hatchDate||normalized.hatchDate>broadcast.today))throw fail('성별·체중·출생년월일을 확인해 주세요. 미래 출생일은 등록할 수 없어요.',422);
                    for(const role of ['sire','dam','sibling','hatchling']){
                        if(role==='hatchling'&&!Object.hasOwn(input.parents||{},role)){normalized.hatchlingId=current?.hatchlingId||'';continue;}
                        normalized[role+'Id']='';
                        const digest=crypto.createHash('sha256').update(id+':'+role).digest('hex');
                        const parentId=digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-a'+digest.slice(17,20)+'-'+digest.slice(20,32);
                        const old=state.parents.find(p=>p.id===parentId);
                        const patch=input.parents?.[role]||{},chosen=selectedParent(state,role,patch);
                        const previous=chosen||state.parents.find(p=>p.id===current?.[role+'Id']);
                        const name=Object.hasOwn(patch,'name')?referenceName(patch.name,previous?.name):previous?.name||'';
                        const fields=parentPhotoFields(state,role,patch,previous);
                        if(!fields.photoId&&!name)continue;
                        if(role==='sire'||role==='dam'){
                            // Other channels may already use this slot's original parent. Keep it intact on edit.
                            const sex=role==='sire'?'male':'female';
                            const match=matchingParent(state,sex,name,fields,previous);
                            if(match&&(!chosen||match===chosen)){
                                normalized[role+'Id']=match.id;
                                continue;
                            }
                            if(old||chosen){
                                normalized[role+'Id']=addReference(state,sex,name,previous?.morph||'',fields);
                                continue;
                            }
                        }
                        if(old)state.parentHistory.push({...copy(old),replacedAt:now});
                        const value={id:parentId,vendorId:ownerId,name,code:broadcast.date+'-'+(broadcast.slot+1)+'-'+role,morph:previous?.morph||'',sex:role==='sire'?'male':role==='dam'?'female':'unknown',...fields,version:(old?.version||0)+1,updatedAt:now};
                        state.parents=state.parents.filter(p=>p.id!==parentId).concat(value);normalized[role+'Id']=parentId;
                    }
                }
                if(normalized.sourceId&&state.entries.some(entry=>entry.status!=='deleted'&&entry.id!==id&&entry.channelId===context.channel.id&&entry.sourceId===normalized.sourceId))throw fail('이미 가져온 피들 개체예요. 기존 출품을 확인해 주세요.');
                const entryNumber=current?.entryNumber||Math.max(0,...state.entries.filter(entry=>entry.channelId===context.channel.id).map(entry=>entry.entryNumber))+1;
                const entry={...normalized,id,vendorId:ownerId,channelVendorId:context.vendor.id,channelId:context.channel.id,entryNumber,code:`출품 ${String(entryNumber).padStart(2,'0')}`,version:(current?.version||0)+1,status:type==='submit'?'submitted':'draft',updatedAt:now,...(current?.approved?{approved:current.approved,itemId:current.itemId,lot:current.lot,...(current.auctionChannelId?{auctionChannelId:current.auctionChannelId}:{})}: {})};
                if(broadcast)Object.assign(entry,{code:broadcast.panel?'패널개체 '+entryNumber:'개체 '+(broadcast.slot+1),broadcastDate:broadcast.date,broadcastReservationId:broadcast.id,broadcastSlot:broadcast.slot});
                const facts=snapshot(state,entry);
                if(type==='submit'){
                    if(!normalizePhone(context.vendor.phone)||!['bankName','bankAccount','bankHolder'].every(field=>cleanText(context.vendor[field],100)))throw fail('업체 연락처와 계좌를 먼저 등록해 주세요.',422);
                    entry.submission=facts;
                }
                state.entries=state.entries.filter(entry=>entry.id!==id).concat(entry);result=id;
            }else{
                const entry=state.entries.find(entry=>entry.id===input.id&&entry.channelId===context.channel.id&&entry.channelVendorId===context.vendor.id);
                if(!entry)throw fail('출품을 찾을 수 없습니다.',404);
                if(context.nationalBroadcast?.panel&&entry.auctionKind!=='event')throw fail('패널개체를 다시 선택해 주세요.',403);
                if(entry.version!==input.expectedVersion)throw fail('출품이 변경됐어요. 내용을 다시 확인해 주세요.');
                if(input.broadcastDate&&entry.broadcastDate!==input.broadcastDate)throw fail('선택한 방송일의 출품만 처리할 수 있어요.');
                if(!operator&&broadcastDate&&!context.nationalBroadcast&&['revise','withdraw'].includes(type)&&(entry.itemId||entry.approved)){
                    const [existing,live]=await Promise.all([repository.getRecord(context.channel.id,'item',entry.itemId),repository.getRecord(context.channel.id,'broadcast','state')]);
                    if(!canReviseLinked(context,state,entry,existing,live))throw fail('입찰이 시작됐거나 편성 정보가 변경됐어요. 목록에서 다시 확인해 주세요.');
                }
                if(['approve','renumber','unassign'].includes(type)){
                    if(type!=='unassign'&&context.channel.id==='national-cre'&&entry.broadcastDate){
                        const national=require('./national-broadcast'),settings=await repository.getRecord('national-cre','setting','national-broadcasts');
                        if(settings?.participation?.[context.vendor.id]&&!national.participatesOn(context.vendor,settings,entry.broadcastDate,{panel:entry.auctionKind==='event'}))throw fail('업체 참여가 보류된 출품입니다. 참여 설정을 확인해 주세요.');
                    }
                    if(entry.auctionChannelId&&entry.auctionChannelId!==target.id)throw fail('편성된 방송일을 선택해 다시 확인해 주세요.');
                    if(auctionChannel){
                        if(entry.broadcastDate!==target.nationalRound.date)throw fail('다른 방송일에는 출품을 등록할 수 없어요.');
                        const targetItems=await repository.listRecords(target.id,'item');
                        if(targetItems.some(i=>i.status==='live'))throw fail('경매 진행 중에는 편성을 바꿀 수 없어요. 진행을 마친 뒤 다시 시도해 주세요.');
                        const migrated=targetItems.find(i=>i.attributes?.roundSource?.channelId===context.channel.id&&i.attributes.roundSource.itemId===entry.itemId);
                        if(migrated)entry.itemId=migrated.id;
                        entry.auctionChannelId=target.id;
                    }
                }
                if(type==='renumber'||type==='unassign'){
                    if(entry.status!=='approved'||!entry.itemId||!['draft','active'].includes(context.channel.status))throw fail('편성된 대기 개체만 번호를 변경할 수 있어요.');
                    const items=await repository.listRecords(target.id,'item'),existing=items.find(row=>row.id===entry.itemId);
                    if(items.some(row=>row.status==='live')||!existing||!canArrange(existing))throw fail('입찰이 시작된 경매에서는 번호를 변경할 수 없어요.');
                    if(existing.vendorId!==context.vendor.id||existing.attributes?.vendor_entry?.ownerId!==ownerId||existing.attributes?.vendor_entry?.entryId!==entry.id)throw fail('개체 연결 정보를 다시 확인해 주세요.');
                    if(input.expectedUpdatedAt!==existing.updatedAt)throw fail('개체 정보가 변경됐어요. 새로고침 후 다시 시도해 주세요.');
                    if(type==='unassign'){
                        item={...existing,name:entry.code,updatedAt:nextItemTimestamp(existing),attributes:{...existing.attributes,displayNumber:''}};
                        entry.lot='';delete entry.sheetLot;
                    }else{
                        const lot=Numbering.normalize(cleanText(input.lot,16)),order=Number(input.order),startPrice=Number(input.startPrice);
                        if(!Numbering.valid(lot)||!Number.isInteger(order)||order<1||order>10000||!Number.isSafeInteger(startPrice)||startPrice<0)throw fail('경매 번호·순서·시작가를 확인해 주세요.',422);
                        if(AuctionRounds.currentItems(items).some(row=>row.id!==existing.id&&(Numbering.normalize(row.attributes?.displayNumber||row.name)===lot||Number(row.lotNumber)===order)))throw fail('이미 사용 중인 경매 번호 또는 순서입니다.');
                        item={...existing,name:lot,lotNumber:order,startPrice,updatedAt:nextItemTimestamp(existing),attributes:{...existing.attributes,displayNumber:lot}};
                        entry.lot=lot;
                    }
                }else if(type==='move-to-regular'){
                    if(require('./public/operator-home-model').family(context.channel)!=='clab'||entry.broadcastDate||entry.auctionChannelId||auctionChannel)throw fail('씨랩 출품만 일반 등록으로 변경할 수 있어요.',403);
                    if(entry.status!=='submitted'||entry.itemId||entry.approved||entry.auctionKind!=='event'||entry.submission?.auctionKind!=='event')throw fail('편성 전인 패널 출품만 일반 등록으로 변경할 수 있어요.');
                    const items=await repository.listRecords(context.channel.id,'item');
                    if(items.some(row=>row.id==='entry-'+entry.id||row.attributes?.vendor_entry?.entryId===entry.id))throw fail('이미 경매에 반영된 개체예요. 목록을 다시 확인해 주세요.');
                    // Approval uses the submitted facts. Keep the original photos and parent snapshots intact.
                    entry.auctionKind='regular';
                    entry.submission.auctionKind='regular';
                }else if(type==='delete'){
                    if(!['draft','submitted','changes_requested'].includes(entry.status)||entry.itemId||entry.approved)throw fail('이미 편성된 개체는 삭제할 수 없어요. 운영자에게 문의해 주세요.');
                    const items=await repository.listRecords(context.channel.id,'item');
                    if(items.some(item=>item.id==='entry-'+entry.id||item.attributes?.vendor_entry?.entryId===entry.id))throw fail('이미 경매에 반영된 개체예요. 목록을 다시 확인해 주세요.');
                    // Keep a tombstone and its original references: stale saves cannot recreate
                    // this entry, and deleting one offspring never deletes shared parent photos.
                    entry.status='deleted';entry.deletedAt=now;
                }else if(type==='revise'){
                    if(entry.status!=='approved')throw fail('편성된 개체만 변경안을 만들 수 있습니다.');
                    entry.status='draft';delete entry.submission;
                }else{
                    if(entry.status!=='submitted')throw fail('검토 중인 출품만 처리할 수 있습니다.');
                    if(type==='approve'){
                        if(context.channel.id==='national-cre'&&entry.broadcastDate)entry.assignedFromVersion=entry.version;
                        item=prepareApproval(auctionContext,state,entry,input,{items:await repository.listRecords(target.id,'item'),ownerId,now});
                    }else{
                        const reason=cleanText(input.reason,200);
                        if(type==='request-changes'&&!reason)throw fail('수정할 내용을 입력해 주세요.',422);
                        entry.status=type==='withdraw'?'draft':'changes_requested';entry.reason=reason;delete entry.submission;
                    }
                }
                entry.version++;entry.updatedAt=now;result=entry.id;
            }
            state.version++;state.requests.push({key,signature,result});state.requests=state.requests.slice(-500);
            const rows=[{key:KEY+ownerId,value:JSON.stringify(state)}];
            if(item)rows.push({key:channelKey(target.id,'item',item.id),value:JSON.stringify(item)});
            await repository.upsertRows(rows);
            return {state:await read(context),result,duplicate:false,itemId:item?.id||null};
        });
        return operator?locked('review:'+context.channel.id,execute):execute();
    }
    async function saveMany(context, rows, requestId) {
        if (!Array.isArray(rows) || !rows.length || rows.length > (rows.every(row=>row.broadcast?.panel===true)?100:5) || new Set(rows.map(row=>row.input.entry.id)).size !== rows.length) throw fail('등록할 개체를 다시 확인해 주세요.',422);
        return locked(owner(context),async()=>{
            const key=context.channel.id+':save-many:'+requestId,signature=hash(rows.map(row=>({...row,broadcast:{id:row.broadcast.id,date:row.broadcast.date,slot:row.broadcast.slot,...(row.broadcast.panel?{panel:true}:{})}}))),initial=await readOwner(owner(context));
            const prior=initial.requests.find(row=>row.key===key);
            if(prior){if(prior.signature!==signature)throw fail('같은 요청으로 다른 내용을 저장할 수 없습니다. 다시 시도해 주세요.');return {result:prior.result,duplicate:true};}
            const staged=new Map(),inventory=new Map();
            const stage={
                getRowsByKeys:async keys=>{const stored=await repository.getRowsByKeys(keys);return keys.map(key=>staged.get(key)||stored.find(row=>row.key===key)).filter(Boolean);},
                getRecord:repository.getRecord.bind(repository),
                listRecords:(channel,kind,...args)=>{
                    if(kind!=='item'||args.length)return repository.listRecords(channel,kind,...args);
                    if(!inventory.has(channel))inventory.set(channel,repository.listRecords(channel,kind));
                    return inventory.get(channel);
                },
                upsertRows:async values=>{for(const row of values)staged.set(row.key,{...row});}
            };
            const service=createVendorEntries(stage,{resolveMediaUrl,maxMediaBytes,now}),results=[],guards=[];
            for(const row of rows){
                try{
                    const assigned=context.assignment&&row.input.replaceSubmitted===true&&row.input.type==='submit'&&
                        initial.entries.find(e=>e.id===row.input.entry.id&&e.status==='approved');
                    if(assigned)results.push(await submitDuringAssignment(context,row,stage,guards));
                    else results.push(await service.command({...context,nationalBroadcast:row.broadcast},{...row.input,requestId:hash({requestId})+'-'+row.broadcast.slot}));
                }
                catch(error){throw fail(`개체 ${row.broadcast.slot+1}: ${error.message}`,error.status||500);}
            }
            // Commit the entire owner document once. Failed rows never partially submit.
            const final=JSON.parse(staged.get(KEY+owner(context)).value);
            final.requests.push({key,signature,result:results.map(row=>row.result)});final.requests=final.requests.slice(-500);
            staged.set(KEY+owner(context),{key:KEY+owner(context),value:JSON.stringify(final)});
            if(guards.length){
                const [first,...rest]=guards;
                if(!await repository.compareAndSwapRows(first.key,first.value,[...staged.values()],rest))
                    throw fail('편성이 바뀌었어요. 다시 저장해 주세요.');
            }else await repository.upsertRows([...staged.values()]);
            return {result:results.map(row=>row.result),duplicate:results.every(row=>row.duplicate)};
        });
    }
    function canArrange(item) {
        if(AuctionRounds.isArchived(item))return false;
        if(item.status!=='waiting'||item.winnerPhone||item.winnerName||Number(item.soldPrice)>0)return false;
        try {const log=item.attributes?.bid_log;return !log||(Array.isArray(log)?log:JSON.parse(log)).length===0;} catch{return false;}
    }
    function canReviseLinked(context,state,entry,item,live) {
        const ref=item?.attributes?.vendor_entry;
        return !!entry.approved&&!!item&&entry.itemId===item.id&&item.vendorId===context.vendor.id&&
            ref?.ownerId===state.ownerId&&ref.entryId===entry.id&&(!entry.auctionChannelId||entry.auctionChannelId===context.channel.id)&&
            canChangeLot(item,live);
    }
    function canChangeLot(item,broadcast) {
        if((broadcast?.activeItemId===item.id&&broadcast.mode!=='standby')||!canArrange(item))return false;
        // Desktop and browser records may carry different bid-log keys. Fail closed.
        for(const raw of [item.bidLog,item.bid_log,item.attributes?.bid_log,item.attributes?.bidLog]){
            if(raw==null||raw==='')continue;
            try{
                const rows=typeof raw==='string'?JSON.parse(raw):raw;
                if(!Array.isArray(rows)||rows.length!==0)return false;
            }catch{return false;}
        }
        return true;
    }
    function nextItemTimestamp(item) {
        return new Date(Math.max(Date.now(),(Date.parse(item.updatedAt)||0)+1)).toISOString();
    }
    // Stage the existing single-entry command behind all participating owner locks.
    // No item or owner document reaches durable storage until the whole batch succeeds.
    async function batch(channel, contexts, input, { random=Math.random, auctionChannel=null }={}) {
        const requestId=cleanText(input.requestId,80),signature=hash(auctionChannel?{...input,auctionChannelId:auctionChannel.id}:input),type=input.type,target=auctionChannel||channel;
        if(requestId.length<8||!['approve-many','arrange'].includes(type))throw fail('작업을 다시 선택해 주세요.',422);
        const owners=[...new Set(contexts.map(owner))].sort();
        const lockOwners=(n,work)=>n<owners.length?locked(owners[n],()=>lockOwners(n+1,work)):work();
        return locked('review:'+channel.id,()=>lockOwners(0,async()=>{
            const journal=await repository.getRecord(channel.id,'setting','entry-batch-log')||{id:'entry-batch-log',requests:[]};
            const prior=journal.requests.find(r=>r.id===requestId);
            if(prior){if(prior.signature!==signature)throw fail('다른 내용의 요청입니다. 새로고침 후 다시 시도해 주세요.');return {...prior.result,duplicate:true};}
            if(!['draft','active'].includes(channel.status)||!['draft','active'].includes(target.status))throw fail('진행 가능한 경매에서만 편성할 수 있어요.');
            if(auctionChannel&&(channel.id!=='national-cre'||target.nationalRound?.parentId!==channel.id||target.nationalRound.date!==input.broadcastDate))throw fail('방송 회차를 다시 선택해 주세요.');
            const items=AuctionRounds.currentItems(await repository.listRecords(target.id,'item'));
            if(items.some(item=>item.status==='live'))throw fail('경매 진행 중에는 편성을 바꿀 수 없어요. 진행을 마친 뒤 다시 시도해 주세요.');
            const staged=new Map();
            const stage={
                getRowsByKeys:async keys=>{const stored=await repository.getRowsByKeys(keys);return keys.map(key=>staged.get(key)||stored.find(r=>r.key===key)).filter(Boolean);},
                getRecord:async(c,t,id)=>{const row=staged.get(channelKey(c,t,id));return row?JSON.parse(row.value):repository.getRecord(c,t,id);},
                listRecords:async(c,t)=>{const result=new Map((await repository.listRecords(c,t)).map(r=>[r.id,r]));for(const row of staged.values())if(row.key.startsWith(channelKey(c,t,'')+'::')) {const value=JSON.parse(row.value);result.set(value.id,value);}return [...result.values()];},
                upsertRows:async rows=>{for(const row of rows)staged.set(row.key,{...row});}
            };
            let result;
            if(type==='approve-many'){
                const selection=input.entries;
                if(!Array.isArray(selection)||!selection.length||selection.length>120||selection.some(s=>!s||!s.id||!s.vendorId)||new Set(selection.map(s=>s.id)).size!==selection.length||!Numbering.parts.includes(input.part))throw fail('출품할 개체와 부를 선택해 주세요. 한 번에 120마리까지 가능해요.',422);
                const service=createVendorEntries(stage,{resolveMediaUrl,maxMediaBytes}),itemIds=[];
                for(let index=0;index<selection.length;index++){
                    const row=selection[index],context=contexts.find(c=>c.vendor.id===row.vendorId);
                    if(!context||context.channel.id!==channel.id)throw fail('출품 업체를 다시 확인해 주세요.',403);
                    const state=await stage.getRowsByKeys([KEY+owner(context)]),entry=state[0]&&JSON.parse(state[0].value).entries.find(e=>e.id===row.id&&e.channelId===channel.id&&e.channelVendorId===row.vendorId);
                    if(!entry||entry.version!==row.expectedVersion)throw fail('선택한 출품이 변경됐어요. 새로고침 후 다시 선택해 주세요.');
                    if(input.broadcastDate&&entry.broadcastDate!==input.broadcastDate)throw fail('선택한 방송일의 출품만 처리할 수 있어요.');
                    const currentItems=AuctionRounds.currentItems(await stage.listRecords(target.id,'item')),existing=currentItems.find(i=>i.id===entry.itemId||i.attributes?.roundSource?.channelId===channel.id&&i.attributes.roundSource.itemId===entry.itemId);
                    const part=entry.auctionKind==='event'?'이벤':input.part;
                    let order=existing?.lotNumber||AuctionRounds.nextLot(currentItems);
                    if(!existing){
                        const nextPart=currentItems.filter(i=>Numbering.parts.indexOf(Numbering.partOf(i.attributes?.displayNumber||i.name))>Numbering.parts.indexOf(part)).sort((a,b)=>a.lotNumber-b.lotNumber)[0];
                        if(nextPart){
                            order=Number(nextPart.lotNumber);
                            const shifted=currentItems.filter(i=>Number(i.lotNumber)>=order);
                            if(shifted.some(i=>!canArrange(i)))throw fail('뒤 순서에 입찰·낙찰 기록이 있어요. 진행 중인 편성을 확인해 주세요.');
                            if(shifted.some(i=>!Number.isInteger(i.lotNumber)||i.lotNumber>=10000))throw fail('진행 순서가 범위를 벗어났어요. 경매 운영에서 확인해 주세요.');
                            await stage.upsertRows(shifted.map(i=>({key:channelKey(target.id,'item',i.id),value:JSON.stringify({...i,lotNumber:i.lotNumber+1,updatedAt:nextItemTimestamp(i)})})));
                        }
                    }
                    const approved=await service.command(context,{type:'approve',requestId:requestId.slice(0,65)+'-'+index,id:row.id,expectedVersion:row.expectedVersion,...(input.broadcastDate?{broadcastDate:input.broadcastDate}:{}),lot:existing?.attributes?.displayNumber||existing?.name||Numbering.nextCode(part,currentItems),order,startPrice:existing?.startPrice??0},{operator:true,auctionChannel});
                    itemIds.push(approved.itemId);
                }
                result={type,count:selection.length,itemIds};
            }else{
                if(!Numbering.parts.includes(input.part))throw fail('교차 배치할 부를 선택해 주세요.',422);
                const targets=items.filter(i=>Numbering.partOf(i.attributes?.displayNumber||i.name)===input.part);
                const expected=Array.isArray(input.items)?input.items:[];
                if(targets.length<2)throw fail('같은 부에 개체가 2마리 이상 있어야 해요.',422);
                if(expected.length!==targets.length||new Set(expected.map(i=>i.id)).size!==targets.length||targets.some(i=>!expected.some(e=>e.id===i.id&&e.updatedAt===i.updatedAt)))throw fail('편성 목록이 변경됐어요. 새로고침 후 다시 배치해 주세요.');
                if(targets.some(i=>!canArrange(i)))throw fail('입찰·낙찰 기록이 있는 개체는 다시 배치할 수 없어요.');
                const slots=targets.map(i=>Number(i.lotNumber)).sort((a,b)=>a-b);
                if(new Set(items.map(i=>Number(i.lotNumber))).size!==items.length)throw fail('진행 순서가 중복돼 있어요. 경매 운영에서 먼저 확인해 주세요.');
                const ordered=Numbering.interleave(targets,random);
                ordered.forEach((item,index)=>staged.set(channelKey(target.id,'item',item.id),{key:channelKey(target.id,'item',item.id),value:JSON.stringify({...item,lotNumber:slots[index],updatedAt:nextItemTimestamp(item)})}));
                result={type,count:ordered.length,itemIds:ordered.map(i=>i.id)};
            }
            journal.requests.push({id:requestId,signature,result});journal.requests=journal.requests.slice(-500);
            staged.set(channelKey(channel.id,'setting',journal.id),{key:channelKey(channel.id,'setting',journal.id),value:JSON.stringify(journal)});
            await repository.upsertRows([...staged.values()]);
            return {...result,duplicate:false};
        }));
    }
    // Only trusted upload handling may register media; clients cannot write arbitrary URLs.
    async function addMedia(context, media, persist = async () => {}) {
        const ownerId=owner(context);
        if(!uuid(media?.id)||!imageUrl(media.url,'https://creok.onrender.com')||!imageUrl(media.thumbnailUrl,'https://creok.onrender.com')||!Number.isSafeInteger(media.size)||media.size<=0||media.size>400000||!Number.isSafeInteger(media.thumbnailSize)||media.thumbnailSize<=0||media.thumbnailSize>60000)throw fail('사진 업로드 결과를 확인해 주세요.',422);
        return locked(ownerId,async()=>{
            const state=await readOwner(ownerId),existing=state.media.find(row=>row.id===media.id);
            const row={id:media.id,url:media.url,thumbnailUrl:media.thumbnailUrl,size:media.size,thumbnailSize:media.thumbnailSize,label:cleanText(media.label,100),...(media.width&&media.height?{width:media.width,height:media.height}:{}),...(/^[a-f0-9]{64}$/.test(media.sourceHash||'')?{sourceHash:media.sourceHash}:{})};
            if(privatePhotoReference(row.url)&&(!row.url.startsWith(`/__entry_photo__/${ownerId}/${row.id}/`)||!row.thumbnailUrl.startsWith(`/__entry_photo__/${ownerId}/${row.id}/`)))throw fail('업체의 사진만 등록할 수 있습니다.',403);
            if(existing){if(existing.sourceHash&&existing.sourceHash===row.sourceHash)return existing;if(hash(existing)!==hash(row))throw fail('같은 사진 번호를 덮어쓸 수 없습니다.');return existing;}
            if(state.media.reduce((sum,row)=>sum+row.size+row.thumbnailSize,0)+row.size+row.thumbnailSize>maxMediaBytes)throw fail('사진 저장 한도에 도달했어요. 운영자에게 문의해 주세요.',413);
            await persist(row);
            state.media.push(row);state.version++;await repository.upsertRows([{key:KEY+ownerId,value:JSON.stringify(state)}]);return row;
        });
    }
    function mergedParents(item, libraryParents = item.attributes?.parents || []) {
        const overrides = new Set(Array.isArray(item.attributes?.parentPhotoOverrides) ? item.attributes.parentPhotoOverrides : []);
        return ['sire','dam','sibling','hatchling'].map(role => (overrides.has(role) ? item.attributes?.parents : libraryParents)?.find(p => p.role === role)).filter(Boolean);
    }
    // This editor is deliberately narrower than approval. The item is the source
    // of truth for the running sheet, including any subsequent organizer edits.
    function editableAssignment(context,state,item,broadcast) {
        const channel=context.channel,reference=item?.attributes?.vendor_entry;
        if (!item||!reference||reference.ownerId!==state.ownerId||!reference.entryId||!item.updatedAt||
            item.vendorId!==context.vendor.id||context.vendor.active===false||context.vendor.deletedAt||
            item.attributes.roundTargetChannelId||!['draft','active'].includes(channel.status)||
            (channel.id!=='national-cre'&&channel.nationalRound?.parentId!=='national-cre'))return null;
        const date=item.attributes.broadcastDate;
        if (!date||date<new Date(now()+9*3600000).toISOString().slice(0,10)||
            (channel.id!=='national-cre'&&date!==channel.nationalRound.date)||
            !canChangeLot(item,broadcast))return null;
        const root=context.profile.members.find(m=>m.channelId==='national-cre');
        const entry=state.entries.find(e=>e.id===reference.entryId);
        if(!root||!entry||root.vendorId!==entry.channelVendorId||entry.channelId!=='national-cre'||
            entry.broadcastDate!==date||entry.status!=='approved'||!entry.approved||!entry.submission||
            (entry.auctionKind==='event')!==(item.attributes.auctionKind==='event'))return null;
        const original=item.attributes.roundSource;
        if((entry.auctionChannelId||entry.channelId)===channel.id&&entry.itemId===item.id)return entry;
        if(!entry.auctionChannelId&&original?.channelId===entry.channelId&&original.itemId===entry.itemId)return entry;
        return null;
    }
    // A lot photographed on site belongs to the live sheet. Do not create a
    // synthetic submission in storage, or recover a broken entry by guessing.
    const lotStamp=item=>item.updatedAt||'snapshot-'+hash(item);
    function correctionTarget(context,state,item,broadcast){
        const a=item?.attributes,date=a?.broadcastDate,channel=context.channel;
        if(!a||!date)return null;
        if(Object.hasOwn(a,'vendor_entry'))return editableAssignment(context,state,item,broadcast);
        if(item.vendorId!==context.vendor.id||context.vendor.active===false||context.vendor.deletedAt||a.roundTargetChannelId||
            !['draft','active'].includes(channel.status)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
            date<new Date(now()+9*3600000).toISOString().slice(0,10)||
            (channel.id!=='national-cre'&&(channel.nationalRound?.parentId!=='national-cre'||date!==channel.nationalRound.date))||
            !canChangeLot(item,broadcast))return null;
        const root=context.profile.members.find(m=>m.channelId==='national-cre');
        if(!root||context.intake&&root.vendorId!==context.intake.vendor.id)return null;
        if(state.entries.some(e=>e.itemId&&(
            e.itemId===item.id&&(e.auctionChannelId||e.channelId)===channel.id||
            a.roundSource?.channelId===e.channelId&&a.roundSource.itemId===e.itemId)))return null;
        const kind=a.auctionKind==='event'?'event':'regular';
        return {onSite:true,id:'sheet-'+hash([state.ownerId,channel.id,root.vendorId,item.vendorId,date,kind,item.id]),
            version:0,broadcastDate:date,auctionKind:kind};
    }
    const Facts=require('./public/workspace-item-facts');
    const correctionLabels={sex:'성별',weight:'체중',hatchDate:'출생년월일',note:'비고',photoId:'개체 사진'};
    function assignedFields(item) {
        const {sex,weight,hatchDate}=Facts.initial(item);
        return {sex:({F:'female',M:'male',U:'unknown'})[sex]||sex||'unknown',weight,hatchDate,
            note:String(item.note??''),photoId:Facts.photos(item,'child').map(photo=>photo.url)};
    }
    function correctionVersions(item) {
        const ref=item.attributes.vendor_entry,fields=assignedFields(item);
        return Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,hash([ref?.entryId??null,item.id,key,value])]));
    }
    function correctionConflict(key,current,mine) {
        if(key==='photoId')return fail('개체 사진이 바뀌었어요. 최신 사진을 확인해 주세요.');
        const format=s=>key==='sex'?({male:'수컷',female:'암컷',unknown:'미구분'})[s]||s:
            key==='weight'&&s?s+'g':String(s||'없음').slice(0,60);
        return fail(correctionLabels[key]+' 변경됨 · 현재 '+format(current)+' / 내 입력 '+format(mine));
    }
    function referenceVersions(item,parents,side){
        const ref=item.attributes.vendor_entry,parent=parents.find(p=>p.role===side);
        const revision=(key,value)=>hash([item.id,ref?.entryId??null,side,key,value]);
        return {
            name:revision('name',parent?.name||''),
            photos:revision('photos',(parent?.media||[]).map(p=>p.url)),
            privacy:revision('privacy',photoPrivacy(item.attributes.winnerOnlyPhotos).includes(side))
        };
    }
    function checkCorrectionVersion(item,entry,input){
        if(input.entryId!==entry.id)throw fail('개체 연결이 변경됐어요. 최신 내역을 불러와 주세요.');
        if(entry.onSite){
            if(input.expectedVersion!==0||lotStamp(item)!==input.expectedUpdatedAt)throw fail('방송 목록이 변경됐어요. 해당 개체를 다시 열어 주세요.');
            return;
        }
        if(entry.version===input.expectedVersion&&item.updatedAt===input.expectedUpdatedAt)return;
        if(!input.revisions||input.entryId!==entry.id||!Number.isSafeInteger(input.expectedVersion)||
           input.expectedVersion>entry.version||!input.expectedUpdatedAt)throw fail('다른 화면에서 수정했어요. 최신 내역을 불러와 주세요.');
        // A renumber, price update or change in another field need not invalidate
        // the whole form. Never replay a cached full item over the running order.
        const current=assignedFields(item),versions=correctionVersions(item);
        for(const [key,value] of Object.entries(input.changes)){
            if(input.revisions[key]!==versions[key]&&current[key]!==value)throw correctionConflict(key,current[key],value);
        }
    }
    function applyCorrection(state,entry,item,patch){
        const has=k=>Object.hasOwn(patch,k),today=new Date(now()+9*3600000).toISOString().slice(0,10);
        if(has('sex')&&!['female','male','unknown'].includes(patch.sex))throw fail('성별을 선택해 주세요.',422);
        if(has('weight')&&(!patch.weight||patch.weight.length>8||patch.weight!==patch.weight.trim()))throw fail('체중을 확인해 주세요.',422);
        if(has('hatchDate')&&(patch.hatchDate.length!==10||patch.hatchDate>today))throw fail('출생년월일을 확인해 주세요.',422);
        if(has('photoId')&&patch.photoId&&!uuid(patch.photoId))throw fail('사진을 다시 선택해 주세요.',422);
        const normalized=normalizeEntry(patch),values=Facts.initial(item),updates={};
        if(has('sex')){updates.sex=patch.sex;values.sex={male:'M',female:'F',unknown:'U'}[patch.sex];}
        for(const k of ['weight','hatchDate'])if(has(k))updates[k]=values[k]=normalized[k];
        if(has('note'))updates.note=validateEntryNote(patch,item);
        const stamp=nextItemTimestamp(item);
        let saved=Facts.apply(item,{...item,category:item.category??'',updatedAt:stamp,...(has('note')?{note:updates.note}:{})},values);
        if(!Object.hasOwn(item,'category'))delete saved.category;
        const media=has('photoId')?photos(state,patch.photoId?[patch.photoId]:[]):null;
        if(media){
            if(Facts.photos(item,'child').length>1)throw fail('기존 개체 사진이 여러 장이에요. 운영자에게 변경을 요청해 주세요.');
            const hidden=new Set(photoPrivacy(item.attributes?.winnerOnlyPhotos));
            const parents=entry.onSite?(item.attributes.parents||[]):mergedParents(item,parentPhotos(state,entry.approved));
            if(media.some(m=>parents.some(p=>hidden.has(p.role)&&p.media?.some(pm=>pm.url===m.url))))
                throw fail('낙찰자 전용 사진은 출품 사진으로 쓸 수 없어요.',422);
            updates.photoIds=patch.photoId?[patch.photoId]:[];
            saved=Facts.withPhotos(saved,'child',media);
        }
        if(entry.onSite)return saved;
        for(const snapshot of [entry.submission,entry.approved])Object.assign(snapshot,updates,media?{media}:{});
        delete entry.assignedFromVersion;
        Object.assign(entry,updates,{version:entry.version+1,updatedAt:stamp,vendorCorrectedAt:stamp});
        return saved;
    }
    // The form was opened as submitted and the operator assigned a number before
    // its save arrived. Only bridge that exact transition, under the round lock.
    async function submitDuringAssignment(context,row,stage,guards){
        const {target,schedule,date}=context.assignment,{input,broadcast}=row;
        const ownerId=owner(context),ownerKey=KEY+ownerId;
        const state=decodeOwner(ownerId,(await stage.getRowsByKeys([ownerKey]))[0]);
        const entry=state.entries.find(e=>e.id===input.entry.id);
        if(!target||target.profile?.id!==ownerId||context.channel.id!=='national-cre'||!entry||
           entry.channelVendorId!==context.vendor.id||entry.broadcastReservationId!==broadcast.id||
           entry.broadcastDate!==date||date!==broadcast.date||!!broadcast.panel!==(entry.auctionKind==='event')||
           (entry.auctionChannelId||entry.channelId)!==target.channel.id||
           !require('./national-broadcast').participatesOn(context.vendor,schedule,date,{panel:!!broadcast.panel}))
            throw fail('이 방송의 출품 내역을 다시 확인해 주세요.',403);
        if(!Number.isSafeInteger(input.expectedVersion)||entry.assignedFromVersion!==input.expectedVersion||
           schedule.sessions?.[date]?.paused)throw fail('접수 정보가 변경됐어요. 최신 내역을 확인해 주세요.');
        const key=channelKey(target.channel.id,'item',entry.itemId);
        const [raw]=(await stage.getRowsByKeys([key])),item=raw&&JSON.parse(raw.value);
        const live=await repository.getRecord(target.channel.id,'broadcast','state');
        if(!item||editableAssignment(target,state,item,live)!==entry)
            throw fail('입찰이 시작됐거나 편성이 바뀌었어요. 최신 내역을 확인해 주세요.');
        const fields=assignedFields(item),patch={};
        for(const k of ['sex','weight','hatchDate','note']){
            if(!Object.hasOwn(input.entry,k)||input.entry[k]===entry[k])continue;
            if(typeof input.entry[k]!=='string')throw fail('입력한 개체 정보를 확인해 주세요.',422);
            if(fields[k]!==entry[k]&&fields[k]!==input.entry[k])throw correctionConflict(k,fields[k],input.entry[k]);
            patch[k]=input.entry[k];
        }
        const ids=entryPhotoIds(input.entry,entry);
        if(JSON.stringify(ids)!==JSON.stringify(entry.photoIds||[])){
            if(ids.length>1||JSON.stringify(fields.photoId)!==JSON.stringify(entry.approved.media.map(m=>m.url)))throw correctionConflict('photoId');
            patch.photoId=ids[0]||'';
        }
        const prepared=applyAssignedReferences(state,entry,item,input);
        const saved=applyCorrection(state,entry,prepared,patch);
        const hidden=photoPrivacy(saved.attributes?.winnerOnlyPhotos);
        const parents=mergedParents(saved,parentPhotos(state,entry.approved));
        const restricted=new Set(parents.filter(p=>hidden.includes(p.role)).flatMap(p=>p.media?.map(m=>m.url)||[]));
        if([...Facts.photos(saved,'child'),...parents.filter(p=>!hidden.includes(p.role)).flatMap(p=>p.media||[])].some(m=>restricted.has(m.url)))
            throw fail('낙찰자 전용 사진을 공개 사진으로 함께 쓸 수 없어요.',422);
        state.version++;
        guards.push({key,value:raw.value});
        await stage.upsertRows([{key:ownerKey,value:JSON.stringify(state)},{key,value:JSON.stringify(saved)}]);
        return {result:entry.id,itemId:item.id,duplicate:false};
    }
    function applyAssignedReferences(state,entry,item,input){
        const attributes={...item.attributes},references={},changed=[];
        const prior=parentPhotos(state,entry.approved),parents=mergedParents(item,prior);
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const photosOf=parent=>(parent?.media||[]).map(m=>m.url);
        for(const side of ['sire','dam','sibling','hatchling']){
            const raw=input.parents?.[side];
            if(!raw)continue;
            const before=parent(state,entry[side+'Id'],side);
            const fields=parentPhotoFields(state,side,raw,before);
            const name=referenceName(raw.name??before?.name??'',before?.name);
            if(name===(before?.name||'')&&fields.photoId===(before?.photoId||'')&&fields.photoId2===before?.photoId2)continue;
            const original=entry.approved.parents.find(p=>p.role===side),current=parents.find(p=>p.role===side);
            if((original?.name||'')!==(current?.name||'')||!same(photosOf(original),photosOf(current)))
                throw fail('편성 중 참고 개체도 변경됐어요. 최신 사진과 이름을 확인해 주세요.');
            references[side]={...fields,name,morph:before?.morph||''};changed.push(side);
        }
        if(changed.length){
            applyReferenceDetails(state,entry,references);
            const fresh=parentPhotos(state,entry);
            attributes.parents=parents.filter(p=>!changed.includes(p.role)).concat(fresh.filter(p=>changed.includes(p.role)));
            attributes.parentPhotoOverrides=[...new Set([...(attributes.parentPhotoOverrides||[]),...changed])];
            for(const snap of [entry.submission,entry.approved]){
                for(const side of changed)snap[side+'Id']=entry[side+'Id'];
                snap.parents=copy(fresh);
            }
        }
        if(input.entry.winnerOnlyPhotos!==undefined){
            const original=photoPrivacy(entry.winnerOnlyPhotos),next=photoPrivacy(input.entry.winnerOnlyPhotos);
            const restricted=new Set(photoPrivacy(attributes.winnerOnlyPhotos));
            for(const side of ['sire','dam'])if(original.includes(side)!==next.includes(side)){
                if(next.includes(side))restricted.add(side);else restricted.delete(side);
            }
            attributes.winnerOnlyPhotos=[...restricted];
            for(const snap of [entry,entry.submission,entry.approved])snap.winnerOnlyPhotos=[...restricted];
        }
        return {...item,attributes};
    }
    // Both the parent-only controls and the single lot editor patch the same
    // item overrides. Never rewrite the reusable family of another lot.
    function applyReferenceChange(state,item,parents,side,input){
        const hasPhoto=Object.hasOwn(input,'photoId'),hasPhoto2=Object.hasOwn(input,'photoId2');
        const hasName=Object.hasOwn(input,'name'),hasInfo=Object.hasOwn(input,'info'),hasPrivacy=Object.hasOwn(input,'winnerOnly');
        const existing=parents.find(p=>p.role===side)||{role:side,name:'',morph:''};
        const {photoId,photoId2}=input;
        if(hasInfo&&(typeof input.info!=='string'||input.info.length>60||/[\r\n]/.test(input.info)))
            throw fail('참고 정보는 한 줄에 60자까지 입력해 주세요.',422);
        const media=[...(existing.media||[])];
        if(hasPhoto)media[0]=photos(state,[photoId])[0];
        if(hasPhoto2)media[1]=photos(state,[photoId2])[0];
        if((hasPhoto||hasPhoto2)&&media[1]&&media[0]?.url===media[1].url)throw fail('서로 다른 부개체 사진을 선택해 주세요.',422);
        const replacement={...existing,...(hasInfo?{morph:cleanText(input.info,60)}:{}),...(hasName?{name:referenceName(input.name,existing.name)}:{}),media:media.filter(Boolean)};
        if(hasPhoto||hasPhoto2||hasName)rememberAssignedParent(state,side,existing,replacement);
        const restricted=new Set(photoPrivacy(item.attributes?.winnerOnlyPhotos));
        if(hasPrivacy){if(input.winnerOnly)restricted.add(side);else restricted.delete(side);}
        return {...item,updatedAt:nextItemTimestamp(item),attributes:{...item.attributes,
            ...(hasPrivacy?{winnerOnlyPhotos:[...restricted]}:{}),
            ...(hasPhoto||hasPhoto2||hasName||hasInfo?{
            parents:parents.filter(p=>p.role!==side).concat(replacement),
            parentPhotoOverrides:[...new Set([...(Array.isArray(item.attributes?.parentPhotoOverrides)?item.attributes.parentPhotoOverrides:[]),side])]
            }:{})
        }};
    }
    function patchFamily(state,entry,item,changes){
        if(!changes||!Object.keys(changes).length)return item;
        let current=item;
        const library=entry.onSite?null:parentPhotos(state,entry.approved);
        for(const [side,patch] of Object.entries(changes)){
            if(!['sire','dam','sibling','hatchling'].includes(side)||!patch||typeof patch!=='object'||Array.isArray(patch)||
                !Object.keys(patch).length||Object.keys(patch).some(k=>!['name','info','photoId','photoId2','winnerOnly'].includes(k))||
                Object.hasOwn(patch,'photoId2')&&side!=='sire'||
                Object.hasOwn(patch,'winnerOnly')&&(!['sire','dam'].includes(side)||typeof patch.winnerOnly!=='boolean'))
                throw fail('참고 개체 정보를 다시 확인해 주세요.',422);
            validatePhotoSlots(patch,side);
            const parents=library?mergedParents(current,library):current.attributes.parents||[];
            current=applyReferenceChange(state,current,parents,side,patch);
        }
        const parents=library?mergedParents(current,library):current.attributes.parents||[];
        const hidden=new Set(photoPrivacy(current.attributes.winnerOnlyPhotos));
        const restricted=new Set(parents.filter(p=>hidden.has(p.role)).flatMap(p=>(p.media||[]).map(m=>m.url)));
        if([...Facts.photos(current,'child'),...parents.filter(p=>!hidden.has(p.role)).flatMap(p=>p.media||[])].some(m=>restricted.has(m.url)))
            throw fail('낙찰자 전용 사진을 공개 사진으로 함께 쓸 수 없어요.',422);
        return current;
    }
    async function correctAssigned(context,input) {
        const ownerId=owner(context),channelId=context.channel.id,id=input.itemId;
        const family=input.parentChanges;
        if(family!==undefined&&(!family||typeof family!=='object'||Array.isArray(family)))throw fail('참고 개체 정보를 다시 확인해 주세요.',422);
        const patch=input.changes,requestId=input.requestId,allowed=['sex','weight','hatchDate','note','photoId'];
        if(typeof id!=='string'||!id||id.length>64||typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{8,80}$/.test(requestId)||
            !patch||typeof patch!=='object'||Array.isArray(patch)||(!Object.keys(patch).length&&!Object.keys(family||{}).length)||
            Object.keys(patch).some(k=>!allowed.includes(k)||typeof patch[k]!=='string')){
            throw fail('수정할 항목을 다시 확인해 주세요.',422);
        }
        const signature=hash({id,changes:patch,parentChanges:family,entryId:input.entryId,revisions:input.revisions,expectedUpdatedAt:input.expectedUpdatedAt,expectedVersion:input.expectedVersion});
        return locked(ownerId,async()=>{
            const state=await readOwner(ownerId),key=channelId+':correct-assigned:'+requestId;
            const prior=state.requests.find(r=>r.key===key);
            if(prior){
                if(prior.signature!==signature)throw fail('수정 내용이 바뀌었어요. 다시 확인해 주세요.');
                return {duplicate:true,itemId:id};
            }
            const itemKey=channelKey(channelId,'item',id);
            const [rows,broadcast]=await Promise.all([repository.getRowsByKeys([itemKey]),repository.getRecord(channelId,'broadcast','state')]);
            const raw=rows.find(r=>r.key===itemKey)?.value,item=raw?JSON.parse(raw):null;
            if(!item||item.id!==id||item.vendorId!==context.vendor.id)throw fail('이 업체의 개체만 수정할 수 있어요.',403);
            const entry=correctionTarget(context,state,item,broadcast);
            if(!entry)throw fail('입찰이 시작됐거나 편성이 바뀌었어요. 최신 내역을 확인해 주세요.');
            checkCorrectionVersion(item,entry,input);
            const {participatesOn}=require('./national-broadcast');
            if(!participatesOn(context.intake.vendor,context.intake.schedule,entry.broadcastDate,{panel:entry.auctionKind==='event'}))
                throw fail('현재 참여 중인 방송의 출품만 수정할 수 있어요.',403);
            if(context.intake.reservationId){
                const own=entry.onSite?entry.auctionKind!=='event'&&context.intake.schedule.reservations.some(r=>
                    r.status==='confirmed'&&r.vendorId===context.intake.vendor.id&&r.date===entry.broadcastDate&&r.id===context.intake.reservationId):
                    entry.broadcastReservationId===context.intake.reservationId;
                if(!own)throw fail('이 예약의 개체만 수정할 수 있어요.',403);
            }
            if(context.intake.schedule.sessions?.[entry.broadcastDate]?.paused)throw fail('운영자가 이 방송의 접수를 중지했어요.');
            if(family&&Object.keys(family).length&&input.expectedUpdatedAt!==lotStamp(item))
                throw fail('편성이나 사진이 변경됐어요. 해당 개체를 다시 열어 주세요.');
            const corrected=Object.keys(patch).length?applyCorrection(state,entry,item,patch):item;
            const saved=patchFamily(state,entry,corrected,family);
            state.version++;
            state.requests.push({key,signature,result:id});state.requests=state.requests.slice(-500);
            if(!repository.compareAndSwapRows||!await repository.compareAndSwapRows(itemKey,raw,[
                {key:KEY+ownerId,value:JSON.stringify(state)},{key:itemKey,value:JSON.stringify(saved)}
            ]))throw fail('경매 상태가 바뀌었어요. 최신 내역을 불러와 주세요.');
            return {duplicate:false,itemId:id};
        });
    }
    async function auctionPhotos(context) {
        const state = await readOwner(owner(context));
        const memberships=context.channel.id==='national-cre'?context.profile.members:[];
        const channels=new Map(context.catalog?.channels?.filter(c=>c.nationalRound?.parentId==='national-cre').map(c=>[c.id,c]));
        const groups=await orderedReads([null,...memberships],async membership=>{
            if(membership===null)return auctionPhotosFor(context,state);
            const channel=channels.get(membership.channelId);
            if(!channel)return [];
            const vendor=await repository.getRecord(channel.id,'vendor',membership.vendorId);
            if(!vendor||vendor.active===false)return [];
            return auctionPhotosFor({...context,channel,vendor},state);
        });
        return groups.flat().sort((a,b)=>a.date.localeCompare(b.date)||a.lotNumber-b.lotNumber);
    }
    async function auctionPhotosFor(context,state) {
        const items = (await repository.listRecords(context.channel.id,'item')).filter(item => item.vendorId === context.vendor.id && item.attributes?.broadcastDate && !item.attributes?.roundTargetChannelId);
        const [hydrated,broadcast]=await Promise.all([
            hydrateItems(context.channel.id,items),
            items.some(item=>item.status==='waiting')?repository.getRecord(context.channel.id,'broadcast','state'):null
        ]);
        const byId=new Map(items.map(item=>[item.id,item]));
        return hydrated.sort((a,b)=>a.lotNumber-b.lotNumber).map(item => {
            const raw = byId.get(item.id);
            const assigned = correctionTarget(context,state,raw,broadcast);
            const entry = state.entries.find(e=>e.itemId===item.id && (e.auctionChannelId||e.channelId)===context.channel.id && e.channelVendorId===context.vendor.id && e.approved);
            let parents = raw.attributes?.parents || [];
            if(entry)try{parents=mergedParents(raw,parentPhotos(state,entry.approved))}catch{}
            const parentPhotoIds=Object.fromEntries(['sire','dam','sibling','hatchling'].map(role=>{
                const url=parents.find(p=>p.role===role)?.media?.[0]?.url;
                return [role,state.media.find(m=>m.url===url)?.id||''];
            }));
            const second=parents.find(p=>p.role==='sire')?.media?.[1];
            if(second)parentPhotoIds.sire2=state.media.find(m=>m.url===second.url)?.id||'';
            return {
                ...require('./checkout-item-data').checkoutItem(item), channelId:context.channel.id, date:item.attributes.broadcastDate,
                status:item.status, updatedAt:lotStamp(raw), ...(AuctionRounds.isArchived(item)?{archived:true}:{}), auctionKind:item.attributes?.auctionKind==='event'?'event':'regular',
                winnerOnlyPhotos:photoPrivacy(item.attributes?.winnerOnlyPhotos),
                canEdit:item.attributes.broadcastDate>=new Date(now()+9*3600000).toISOString().slice(0,10)&&!AuctionRounds.isArchived(item)&&['draft','active'].includes(context.channel.status)&&context.vendor.active!==false&&['waiting','live','passed'].includes(item.status),
                ...(assigned?{correction:{entryId:assigned.id,version:assigned.version,revisions:correctionVersions(raw),note:String(raw.note??''),
                    references:Object.fromEntries(['sire','dam','sibling','hatchling'].map(side=>[side,referenceVersions(raw,parents,side)]))}}:{}),
                parentPhotoIds
            };
        });
    }
    function rememberAssignedParent(state,side,existing,replacement) {
        if(!['sire','dam'].includes(side)||!replacement.media.length)return;
        const before=existing.media||[],after=replacement.media;
        if(after.length<before.length&&after.every(photo=>before.some(old=>old.url===photo.url)))return;
        if(replacement.name===existing.name&&after.every((photo,i)=>photo.url===before[i]?.url))return;
        // Imported lots can contain photos uploaded by someone else. Resolve only this owner's media.
        const ids=after.map(photo=>state.media.find(m=>m.url===photo.url)?.id).filter(Boolean);
        if(!ids.length)return;
        const fields={photoId:ids[0],...(side==='sire'&&ids[1]&&ids[1]!==ids[0]?{photoId2:ids[1]}:{})};
        const sex=side==='sire'?'male':'female',name=replacement.name||'';
        if(!matchingParent(state,sex,name,fields))addReference(state,sex,name,replacement.morph||'',fields);
    }
    async function updateItemParents(context,input) {
        const ownerId=owner(context),id=cleanText(input.itemId,64),side=input.side,photoId=cleanText(input.photoId,80),requestId=cleanText(input.requestId,80);
        const hasPhoto=Object.hasOwn(input,'photoId'),hasName=Object.hasOwn(input,'name'),name=cleanText(input.name,40);
        const hasPhoto2=Object.hasOwn(input,'photoId2'),photoId2=cleanText(input.photoId2,80);
        if((context.channel.id!=='national-cre'&&context.channel.nationalRound?.parentId!=='national-cre')||!['draft','active'].includes(context.channel.status)||context.vendor.active===false)throw fail('현재 방송에서는 부모정보를 변경할 수 없어요.',403);
        const hasPrivacy=Object.hasOwn(input,'winnerOnly');
        if(hasPrivacy&&(!['sire','dam'].includes(side)||typeof input.winnerOnly!=='boolean'))throw fail('사진 공개 범위를 확인해 주세요.',422);
        if(!['sire','dam','sibling','hatchling'].includes(side)||!id||(!hasPhoto&&!hasPhoto2&&!hasName&&!hasPrivacy)||!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))throw fail('부모정보를 다시 확인해 주세요.',422);
        validatePhotoSlots(input,side);
        return locked(ownerId,async()=>{
            const state=await readOwner(ownerId),key=context.channel.id+':item-parents:'+requestId;
            const signature=hash({id,side,...(Object.hasOwn(input,'selectedParentId')?{selectedParentId:input.selectedParentId,selectedParentVersion:input.selectedParentVersion}:{}),...(hasPhoto?{photoId}:{}),...(hasPhoto2?{photoId2}:{}),...(hasName?{name}:{}),...(hasPrivacy?{winnerOnly:input.winnerOnly}:{}),expectedUpdatedAt:input.expectedUpdatedAt}),prior=state.requests.find(r=>r.key===key);
            if(prior){if(prior.signature!==signature)throw fail('요청 내용이 변경됐어요. 다시 열어 주세요.');return {duplicate:true,itemId:id};}
            const item=await repository.getRecord(context.channel.id,'item',id);
            AuctionRounds.assertCurrent(item);
            if(!item||item.vendorId!==context.vendor.id)throw fail('해당 업체의 개체만 변경할 수 있어요.',403);
            if(item.attributes?.roundTargetChannelId)throw fail('회차로 이동한 개체입니다. 해당 방송일에서 수정해 주세요.');
            if(item.attributes?.broadcastDate&&item.attributes.broadcastDate<new Date(now()+9*3600000).toISOString().slice(0,10))throw fail('방송이 종료되어 출품 내역만 확인할 수 있어요.');
            if(!['waiting','live','passed'].includes(item.status))throw fail('낙찰·종료된 개체는 운영자에게 문의해 주세요.');
            const stale=!input.expectedUpdatedAt||input.expectedUpdatedAt!==lotStamp(item);
            const chosen=selectedParent(state,side,input);
            if(chosen&&(stale||name!==(chosen.name||'')||photoId!==(chosen.photoId||'')||photoId2!==(chosen.photoId2||'')))
                throw fail('개체가 변경됐어요. 최신 자료를 불러와 주세요.',409);
            if(stale&&!input.referenceVersion)throw fail('개체가 변경됐어요. 최신 자료를 불러와 주세요.');
            const entry=state.entries.find(e=>e.itemId===id&&(e.auctionChannelId||e.channelId)===context.channel.id&&e.channelVendorId===context.vendor.id&&e.approved);
            let parents=item.attributes?.parents||[];
            if(entry)parents=mergedParents(item,parentPhotos(state,entry.approved));
            const existing=parents.find(p=>p.role===side)||{role:side,name:'',morph:''};
            if(input.referenceVersion){
                const broadcast=await repository.getRecord(context.channel.id,'broadcast','state');
                if(!input.expectedUpdatedAt||!correctionTarget(context,state,item,broadcast))
                    throw fail('경매 상태가 바뀌었어요. 최신 자료를 확인해 주세요.');
                const version=referenceVersions(item,parents,side);
                if(hasName&&input.referenceVersion.name!==version.name&&existing.name!==input.name)
                    throw fail('참고 개체 이름 변경됨 · 현재 '+(existing.name||'없음')+' / 내 입력 '+(input.name||'없음'));
                if((hasPhoto||hasPhoto2)&&input.referenceVersion.photos!==version.photos)
                    throw fail('참고 개체 사진이 바뀌었어요. 최신 사진을 확인해 주세요.');
                if(hasPrivacy&&input.referenceVersion.privacy!==version.privacy)
                    throw fail('사진 공개 범위가 바뀌었어요. 최신 설정을 확인해 주세요.');
            }
            const saved=applyReferenceChange(state,item,parents,side,{
                ...(hasPhoto?{photoId}:{}),...(hasPhoto2?{photoId2}:{}),...(hasName?{name:input.name}:{}),
                ...(chosen?{info:chosen.morph||''}:{}),
                ...(hasPrivacy?{winnerOnly:input.winnerOnly}:{})
            });
            state.version++;state.requests.push({key,signature,result:id});state.requests=state.requests.slice(-500);
            await repository.upsertRows([{key:KEY+ownerId,value:JSON.stringify(state)},{key:channelKey(context.channel.id,'item',id),value:JSON.stringify(saved)}]);
            return {duplicate:false,itemId:id};
        });
    }
    async function hydrateItems(channelId, items, {broadcast=false}={}) {
        const owners=new Map();
        for(const item of items){
            const ownerId=item.attributes?.vendor_entry?.ownerId;
            if(uuid(ownerId)&&!owners.has(ownerId)){
                // A photo-library outage must not stop payment or shipping. The
                // approved snapshot is still authoritative historical material.
                try{owners.set(ownerId,await readOwner(ownerId))}catch{owners.set(ownerId,null)}
            }
        }
        const hydrated=items.map(item=>{
            const link=item.attributes?.vendor_entry,state=owners.get(link?.ownerId);
            if(link&&owners.has(link.ownerId)&&!state)return {...item,parentInfoState:'snapshot'};
            const entry=state?.entries.find(entry=>entry.id===link.entryId&&(entry.auctionChannelId||entry.channelId)===channelId&&entry.channelVendorId===item.vendorId&&entry.itemId===item.id&&entry.approved);
            if(!entry)return item;
            try{return {...item,attributes:{...item.attributes,parents:mergedParents(item,parentPhotos(state,entry.approved))}}}
            catch{return {...item,parentInfoState:'snapshot'}}
        });
        return Promise.all(hydrated.map(async item=>{
            let attributes=item.attributes||{};
            if(broadcast&&attributes.winnerOnlyPhotos?.length){
                const blocked=new Set(photoPrivacy(attributes.winnerOnlyPhotos));
                const parents=Array.isArray(attributes.parents)?attributes.parents:[];
                const privateURLs=new Set(parents.filter(p=>blocked.has(p.role)).flatMap(p=>(p.media||[]).flatMap(m=>[m.url,m.thumbnailUrl])).filter(Boolean));
                const visible=m=>!privateURLs.has(m.url)&&!privateURLs.has(m.thumbnailUrl);
                attributes={...attributes,parents:parents.map(p=>({...p,media:blocked.has(p.role)?[]:(p.media||[]).filter(visible)})),
                    media:(attributes.media||[]).filter(visible)};
                if(privateURLs.has(item.photoUrl))item={...item,photoUrl:''};
            }
            const result={...item,attributes:await resolveFacts(attributes)};
            if(privatePhotoReference(result.photoUrl)){
                try{result.photoUrl=await resolveMediaUrl(result.photoUrl)}catch{}
            }
            return result;
        }));
    }
    async function hydrateCollectionRecords(records) {
        const owners=new Map();
        for(const record of records){
            const id=record.parentSource?.ownerId;
            if(uuid(id)&&!owners.has(id)){
                try{owners.set(id,await readOwner(id))}catch{owners.set(id,null)}
            }
        }
        return Promise.all(records.map(async record=>{
            let item=copy(record.item);
            const source=record.parentSource,state=owners.get(source?.ownerId);
            if(source?.refs?.length){
                if(!state)item.parentInfoState='snapshot';
                else{
                    let fallback=false;
                    item.parents=(item.parents||[]).map(saved=>{
                        const ref=source.refs.find(ref=>ref.role===saved.role);
                        if(!ref)return saved;
                        try{
                            // Follow the originally selected parent, not a reused
                            // entry's newly selected sire/dam or its new photos.
                            const value=parent(state,ref.id,ref.role);
                            return {role:ref.role,name:value.name,morph:value.morph,media:parentMedia(state,ref.role,value)};
                        }catch{fallback=true;return saved;}
                    });
                    if(fallback)item.parentInfoState='snapshot';
                }
            }
            return resolveFacts(item);
        }));
    }
    return {read,command,saveMany,batch,addMedia,auctionPhotos,hasBroadcastLots,updateItemParents,correctAssigned,hydrateItems,hydrateCollectionRecords,policy,entriesOpen,summary,reviewCounts,withOwnerLock:locked,
        sheetAccess:{readOwner,normalize:normalizeEntry,snapshot,approve:prepareApproval,facts:async(state,entry)=>resolveFacts(snapshot(state,entry))}};
}

module.exports={createVendorEntries,normalizeEntry};
