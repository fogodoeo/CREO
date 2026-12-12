'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const source=fs.readFileSync(require.resolve('../public/booking-workspace-link.js'),'utf8');

test('workspace only mounts the national booking link for the selected national channel or its matching round',async()=>{
  const {document,MutationObserver,Event}=parseHTML('<html><body><select id="channel-select"></select><div><a id="review-entries" href="/vendor-entry-review.html"></a></div></body></html>');
  const select=document.getElementById('channel-select'),review=document.getElementById('review-entries');
  Object.defineProperty(select,'value',{value:'rtb',writable:true});
  const booking=()=>document.querySelector('a[href*="organizer-bookings.html"]');
  const switchChannel=id=>{select.value=id;select.dispatchEvent(new Event('change'));};
  const updateReview=async query=>{
    review.href='/vendor-entry-review.html?'+query;
    await new Promise(resolve=>setImmediate(resolve));
  };
  vm.runInNewContext(source,{document,MutationObserver,location:{origin:'https://operator.invalid'},URL,URLSearchParams});
  assert.equal(booking(),null);
  switchChannel('national-cre');
  await updateReview('channel=national-cre');
  assert.equal(booking().href,'/organizer-bookings.html?channel=national-cre');
  switchChannel('rtb');
  assert.equal(booking(),null,'no stale national link while loading a different channel');
  await updateReview('channel=rtb');
  assert.equal(booking(),null);
  switchChannel('national-cre-20261021');
  await updateReview('channel=national-cre&broadcastDate=2026-10-21');
  assert.equal(booking().href,'/organizer-bookings.html?channel=national-cre&broadcastDate=2026-10-21&returnChannel=national-cre-20261021');
  for(const id of ['rtb-20261215','rtb-preview','jjunine']){
    switchChannel(id);
    assert.equal(booking(),null);
    await updateReview('channel='+id);
    assert.equal(booking(),null);
  }
});

test('RTB operator navigation excludes national booking and region controls',()=>{
  for(const id of ['rtb','rtb-20261215','rtb-preview']){
    const state={channel:{id,dataAdapter:'platform',status:'active'},archiveId:'',round:{}};
    assert.equal(Home.links(state).bookings,undefined);
    const entries=Shell.menu(state).flatMap(group=>group.entries);
    assert.ok(entries.some(e=>e.key==='intake'));
    assert.ok(!entries.some(e=>e.key==='bookings'||e.key==='regions'));
  }
});
