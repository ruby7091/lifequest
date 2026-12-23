'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('manual focus form keeps input and rolls back all effects when storage fails, then saves once on retry',()=>{
  const day='2026-12-17',messages=[];
  const form={elements:{name:{value:'阅读'},minutes:{value:'25'},cat:{value:'1'},subject:{value:'journey:j1'},note:{value:'保留这段文字'},reward:{checked:true}}};
  const c={state:{timer:{cat:1},log:[],focusMinutes:0,coins:0,xp:0,tagLibrary:[],tomatoHalfUnits:0,gardenCollection:[],rhythm:{days:{}},tasks:[],journeys:[{id:'j1',name:'阅读旅程',cat:1,records:[]}]},storageIssue:'',date:()=>day,focusLocked:()=>false,journeyCanRecord:()=>true,journeyTimeGoal:()=>true,journeyRecords:p=>p.records,normalizeTaskName:x=>x,focusRecordTitle:l=>l.focusTitle,esc:x=>x,opts:()=>'',tagEditor:()=>'',tagEditorValue:()=>['阅读'],modal:()=>{},el:()=>form,canonicalTags:x=>x,jtxt:x=>x,
    timerSettlement:()=>({coins:2,xp:3,receipt:{id:1}}),journeyEnergyFields:()=>({energy:-1}),dayRecord:()=>({initial:30}),rewardType:()=>['read'],timerRewardTask:()=>({}),cleanTags:()=>[],uid:()=> 'record',confirm:()=>{throw Error('retry must not see a phantom duplicate')},
    imprintAfterSave:(type,id,next)=>{assert.equal(type,'focus');assert.equal(id,'focus1');next()},toast:x=>messages.push(x),closeModal:()=>{c.closed=true},render:()=>{},
    rememberTags:tags=>{c.state.tagLibrary.push(...tags)},gain:(coins,xp)=>{c.state.coins+=coins;c.state.xp+=xp},log:(name,coins,xp,type)=>c.state.log.unshift({id:'focus1',name,coins,xp,type,date:day}),tomatoAward:()=>{c.state.tomatoHalfUnits+=2},
    save:()=>{c.state.gardenCollection.push('plant');if(c.fail){c.storageIssue='浏览器存储空间不足';c.toast(c.storageIssue);return false}c.storageIssue='';c.persisted=structuredClone(c.state);return true}};
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(require.resolve('../manual-focus.js'),'utf8'),c);
  vm.runInContext('manualFocusPreview=()=>{};manualFocusForm()',c);
  const before=structuredClone(c.state);
  c.fail=true;
  form.onsubmit({preventDefault(){},target:form});
  assert.deepEqual(structuredClone(c.state),before);
  assert.deepEqual(messages,['浏览器存储空间不足']);
  assert.equal(c.closed,undefined);
  assert.equal(form.elements.note.value,'保留这段文字');
  c.fail=false;
  form.onsubmit({preventDefault(){},target:form});
  assert.equal(c.closed,true);
  assert.equal(c.persisted.focusMinutes,25);
  assert.equal(c.persisted.log.length,1);
  assert.equal(c.persisted.log[0].note,'保留这段文字');
  assert.equal(c.persisted.journeys[0].records.length,1);
  assert.equal(c.persisted.coins,2);
  assert.equal(c.persisted.xp,3);
  assert.equal(c.persisted.tomatoHalfUnits,2);
  assert.deepEqual(c.persisted.tagLibrary,['阅读']);
  assert.deepEqual(c.persisted.gardenCollection,['plant']);
  form.onsubmit({preventDefault(){},target:form});
  assert.equal(c.state.log.length,1);
});
