const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../reflection.js'),'utf8');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const fixture=()=>{
 const state={cats:['金 · 工作','木 · 创造','水 · 身心','火 · 活力','土 · 积淀','暗 · 独处','混沌 · 探索'],log:[],journeys:[],behaviors:[],xp:0,coins:0};
 const ctx=vm.createContext({state,date:()=> '2026-12-10',jord:d=>typeof d==='string'?Date.parse(d+'T00:00:00Z')/86400000:NaN,jfrom:n=>new Date(n*86400000).toISOString().slice(0,10),energyEventDuration:l=>l.minutes||null,energyEventStart:l=>l.energyStartedAt??null,recordedActual:l=>l.actualPlacement??null,focusRecordTitle:l=>l.focusTitle||l.text||'专注',esc:s=>String(s),save:()=>true});
 vm.runInContext(source.slice(source.indexOf('const reflectColors'),source.indexOf('function reflectElements(')),ctx);
 vm.runInContext(source.slice(source.indexOf('function vitalityGoals('),source.indexOf('function periodReview(')),ctx);
 return {state,ctx,run:s=>vm.runInContext(s,ctx),json:s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)))};
};
const period="{from:'2026-12-07',to:'2026-12-13'}";
test('vitality counts unique element-days and includes zero-duration completions, never future days',()=>{
 const a=fixture();a.state.log=[{type:'task',cat:4,date:'2026-12-07',taskId:'t',minutes:0},{type:'focus',cat:4,date:'2026-12-07',taskId:'t',minutes:60},{type:'focus',cat:4,date:'2026-12-08',minutes:5},{type:'task',cat:3,date:'2026-12-08'},{type:'task',cat:4,date:'2026-12-11'},{type:'energy_calibration',cat:4,date:'2026-12-09'},{type:'behavior_week',cat:4,date:'2026-12-09'}];
 const v=a.json('vitalityData('+period+')');assert.deepEqual(v.rows[4].days,['2026-12-07','2026-12-08']);assert.equal(v.rows[3].active,1);assert.equal(v.recordDays,2);assert.equal(v.days.length,4);
});
test('vitality merges source records without counting projections or guessing event categories',()=>{
 const a=fixture();a.state.journeys=[{id:'j',cat:4,records:[{day:'2026-12-07',minutes:30,focusId:'f'},{day:'2026-12-08',minutes:0}]}];a.state.behaviors=[{cat:3,entries:[{day:'2026-12-08',count:1,minutes:0}],reviews:[{linked:[{day:'2026-12-09'}]}]}];a.state.log=[{type:'focus',id:'f',cat:4,date:'2026-12-07',minutes:30},{type:'energy_event',date:'2026-12-09',linkedJourneyId:'j',minutes:0},{type:'energy_event',cat:2,date:'2026-12-09',minutes:0},{type:'energy_event',date:'2026-12-10',text:'阅读',minutes:30},{type:'energy_event',date:'2026-12-10',linkedJourneyId:'deleted'}];
 const v=a.json('vitalityData('+period+')');assert.equal(v.rows[4].active,3);assert.equal(v.rows[2].active,1);assert.equal(v.rows[3].active,1);assert.equal(v.recordDays,3);a.state.log.splice(1,1);assert.equal(a.run('vitalityData('+period+').rows[4].active'),2);
});
test('weekly markup distinguishes future, unrecorded and active; goals are opt-in',()=>{
 const a=fixture();a.state.log=[{type:'task',date:'2026-12-07',cat:1}];const before=JSON.stringify(a.state);const h=a.run("vitalityMarkup("+period+",'week')");assert.equal((h.match(/vitality-cell active/g)||[]).length,2);assert.match(h,/2026-12-11 尚未到来/);assert.match(h,/2026-12-08 未记录/);assert.match(h,/设置频率目标/);assert.equal(JSON.stringify(a.state),before);assert.doesNotMatch(a.run("vitalityMarkup("+period+",'month')"),/vitality-goals-form/);
});
test('frequency target validates, persists independently and restores prior settings on failed save',()=>{
 const a=fixture();assert.deepEqual(a.json('vitalityGoals()'),[0,0,0,0,0,0,0]);assert.equal(a.run('vitalitySaveGoals([0,5,0,4,5,0,0])'),true);assert.deepEqual(a.json('state.elementVitalityGoals'),[0,5,0,4,5,0,0]);assert.equal(a.run('vitalitySaveGoals([0,8,0,4,5,0,0])'),false);a.ctx.save=()=>false;assert.equal(a.run('vitalitySaveGoals([1,1,1,1,1,1,1])'),false);assert.deepEqual(a.json('vitalityGoals()'),[0,5,0,4,5,0,0]);assert.equal(a.state.xp,0);assert.equal(a.state.coins,0);assert.doesNotMatch(a.run("vitalityMarkup("+period+",'lastweek')"),/vitality-goals-form/);
});
test('vitality is integrated with journey review, scoped to its own UI',()=>{
 assert.match(source,/const effort=bars\+vitalityMarkup\(p,r\.mode\)/);
 assert.match(source,/if\(tab==='effort'\)vitalityBind\(r\.mode,metric\)/);
 assert.match(html,/\.vitality-grid\{/);
});
