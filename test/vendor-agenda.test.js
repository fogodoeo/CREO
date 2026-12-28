'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const tasks = require('../public/vendor-task-state');
const work = require('../public/vendor-work-model');
const intake = require('../vendor-intake-window');
const inbound = require('../public/dodosi-inbound');

const time = Date.parse('2026-12-28T15:00:00Z');
const vendor = {id:'v1', region:'서울·인천'};
const dates = [
    {date:'2027-01-20',season:5, regionName:vendor.region, opensOn:'2027-01-12'},
    {date:'2027-01-04',season:4, regionName:vendor.region, maxQuantityAvailable:4},
    {date:'2027-01-06',season:4, regionName:'경기'},
    {date:'2027-01-11',regionName:'전라·충청', panelAssigned:true, opensOn:'2027-01-03'},
    {date:'2027-01-13',regionName:vendor.region, paused:true},
    {date:'2027-01-18',regionName:vendor.region, participationBlocked:true},
    {date:'2026-12-23',allRegions:true},
];
const state = {now:new Date(time).toISOString(), vendor, dates, reservations:[]};
const days = rows => rows.map(v=>v.date);
test('vendor calendar includes the next assigned season and panel dates before intake, without exposing other regions',()=>{
    const agenda=tasks.vendorAgenda(state);
    assert.deepEqual(days(agenda),['2027-01-04','2027-01-11','2027-01-20']);
    assert.equal(agenda[1].panelOnly,true);
    assert.equal(agenda[2].season,5);
    assert.equal(agenda[2].opensOn,'2027-01-12');
    assert.equal(tasks.broadcastNeedsAction(dates[0],null,state.now),false);
    const broadcasts=tasks.vendorBroadcasts(state);
    const events=[{kind:'national',companyId:'one',agenda,broadcasts},
        {channelId:'rtb-19',companyId:'one',name:'RTB',opensOn:'2027-01-11',date:'2027-01-19'},
        {channelId:'clab-7',companyId:'one',name:'씨랩',entriesOpen:false,date:'2027-01-07'},
        {channelId:'rtb-5',companyId:'one',name:'RTB',entriesOpen:true,date:'2027-01-05'}];
    assert.deepEqual(days(work.upcoming(events)),['2027-01-04','2027-01-05']);
    assert.deepEqual(days(work.upcoming(events.concat(events),true)),['2027-01-04','2027-01-05','2027-01-11','2027-01-19','2027-01-20']);
    for(const key of ['canClaim','unavailable','finished','setupRequired']){
        assert.deepEqual(work.upcoming(events.map(r=>({...r,[key]:true})),true),[]);
    }
});
test('Seoul has a quiet interval from Jan 5 to Jan 11, while the calendar keeps Jan 20',()=>{
    const midnight=Date.parse('2027-01-12T00:00:00+09:00');
    for(const at of [Date.parse('2027-01-05T00:00:00+09:00'),midnight-1,midnight]){
        const yes=at===midnight;
        const s={...state, now:new Date(at).toISOString(), dates:dates.slice(0,2).map(d=>
            ({...d,opensOn:intake.pending(d.date,at)}))};
        assert.deepEqual(days(tasks.vendorAgenda(s)),['2027-01-20']);
        assert.deepEqual(days(work.upcoming([{kind:'national',broadcasts:tasks.vendorBroadcasts(s)}])),
            yes?['2027-01-20']:[]);
    }
});
test('eight full Korean calendar days can cross year, month and leap boundaries',()=>{
    for(const [date,open] of [['2027-01-04','2026-12-27'],['2027-01-05','2026-12-28'],
        ['2027-01-06','2026-12-29'],['2027-01-19','2027-01-11'],['2027-01-20','2027-01-12'],['2028-03-08','2028-02-29']]){
        const t=Date.parse(open+'T00:00:00+09:00');
        assert.equal(intake.pending(date,t-1),open);
        assert.equal(intake.pending(date,t),'');
    }
});
test('inbound guidance shares only the Daegu destination, with no dates, origin or quantity prefilled',()=>{
    for (const ui of [undefined,{deliveryMark:'도도시',chevron:'>'}]){
        const host={innerHTML:''};
        inbound.render(host,ui);
        assert.match(host.innerHTML,/대구 하이딩플레이스/);
        assert.match(host.innerHTML,/rel="noopener noreferrer"/);
        const link = new URL(host.innerHTML.match(/href="([^"]+)"/)[1]);
        assert.equal(link.origin+link.pathname,'https://www.dodosi.co.kr/order');
        assert.deepEqual([...link.searchParams],[['shop','55acb9d0-7590-46f5-98cb-410191413300']]);
        assert.doesNotMatch(host.innerHTML,/파르게|출발 정거샵|마지막 맡김일|접수 마감|도착 예정|<input|<select/);
    }
});
