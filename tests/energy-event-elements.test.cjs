const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../schedule.js'),'utf8');
const reflection=fs.readFileSync(require.resolve('../reflection.js'),'utf8');
function fixture(){
 const day='2026-12-14',start=Date.parse(day+'T10:00:00Z'),end=start+1800000;
 const state={cats:['金','木','水','火','土','暗','混沌'],log:[],rhythm:{days:{[day]:{}}},journeys:[],behaviors:[]};
 const ctx=vm.createContext({state,activityTypes:()=>[['life','日常事务',1,1]],esc:s=>s,Date:{now:()=>end+60000},date:()=>day,validPlanDay:d=>d===day,energyEventFeelingValue:(_,n)=>n,energyEventTimeValue:(_,v)=>v==='10:00'?start:end,energyEventFixedPeriodBlocked:()=>false,energyEventNote:v=>v||'',nameSuggestionRestore:()=>{},save:()=>true,saveStateOrRollback:()=>true,opts:cat=>state.cats.map((c,i)=>'<option value="'+i+'" '+(i===cat?'selected':'')+'>'+c+'</option>').join(''),jord:d=>Date.parse(d+'T00:00:00Z')/86400000});
 vm.runInContext(source.slice(source.indexOf('function energyEventElement(value)'),source.indexOf('function energyEventBehaviorIds(')),ctx);
 vm.runInContext(source.slice(source.indexOf('function energyEventStart('),source.indexOf('function energyEventDurationPreview(')),ctx);
 vm.runInContext(reflection.slice(reflection.indexOf('const reflectColors'),reflection.indexOf('function reflectElements(')),ctx);
 return {state,run:s=>vm.runInContext(s,ctx)};
}
test('only period event exposes enabled element selection; old selection is preserved',()=>{
 const {run}=fixture();
 assert.match(run('energyEventElementMarkup(null,false)'),/id="energy-event-element" hidden/);
 assert.match(run('energyEventElementMarkup(null,false)'),/disabled/);
 const markup=run('energyEventElementMarkup({cat:4},true)');
 assert.doesNotMatch(markup,/hidden|disabled/);
 assert.match(markup,/value="4" selected/);
 assert.match(markup,/value="">未选择/);
 assert.match(source,/element\.hidden=!period;if\(f\.energyCat\)f\.energyCat\.disabled=!period/);
});
test('period element is persisted and counted; changing to a point removes it',()=>{
 const {state,run}=fixture();
 const put=(start,cat)=>run("energyEventPut('abc','2026-12-14','阅读',-2,'custom','10:30',"+start+",undefined,undefined,undefined,undefined,"+cat+")");
 assert.equal(put("'10:00'","'4'"),true);
 assert.equal(state.log[0].cat,4);
 assert.equal(run("reflectActivityRows('2026-12-14','2026-12-14').rows[0].minutes"),30);
 assert.equal(run("reflectActivityRows('2026-12-14','2026-12-14').rows[0].cat"),4);
 assert.equal(put("null","'4'"),true);
 assert.equal(Object.hasOwn(state.log[0],'cat'),false);
 assert.equal(run("reflectActivityRows('2026-12-14','2026-12-14').rows.length"),0);
 assert.equal(state.log[0].energy,-2);
 assert.equal(put("'10:00'","''"),true);
 assert.equal(Object.hasOwn(state.log[0],'cat'),false);
 assert.equal(run("reflectActivityRows('2026-12-14','2026-12-14').rows[0].cat"),7);
 assert.equal(put("'10:00'","'0'"),true);
 assert.equal(state.log[0].cat,0);
 assert.equal(put("'10:00'","undefined"),true);
 assert.equal(state.log[0].cat,0);
 assert.equal(put("'10:00'","'9'"),true);
 assert.equal(Object.hasOwn(state.log[0],'cat'),false);
});
test('period category recalls most recent classified same-name record, respects manual choice and existing edits',()=>{
 const {state,run}=fixture();
 state.log=[
 {id:'recent',type:'energy_event',text:'阅读',date:'2026-12-14',cat:0,time:Date.parse('2026-12-14T10:30:00Z'),energyStartedAt:Date.parse('2026-12-14T10:00:00Z'),recordedAt:3},
 {id:'older',type:'energy_event',text:' 阅读 ',date:'2026-12-14',cat:4,time:Date.parse('2026-12-14T10:30:00Z'),energyStartedAt:Date.parse('2026-12-14T10:00:00Z'),recordedAt:2},
 {id:'point',type:'energy_event',text:'阅读',date:'2026-12-14',time:Date.parse('2026-12-14T10:30:00Z'),recordedAt:4},
 {id:'other',type:'energy_event',text:'吃饭',date:'2026-12-14',cat:2,time:Date.parse('2026-12-14T10:30:00Z'),energyStartedAt:Date.parse('2026-12-14T10:00:00Z'),recordedAt:1}
 ];
 run("function nameSuggestionKey(n){return String(n||'').trim()} var form={dataset:{editing:'0'},elements:{event:{value:'阅读'},eventMode:{value:'point'},energyCat:{value:''}}}");
 run('energyEventSyncElement(form)');assert.equal(run('form.elements.energyCat.value'),'');
 run("form.elements.eventMode.value='period';energyEventSyncElement(form)");assert.equal(run('form.elements.energyCat.value'),'0');
 run("form.elements.energyCat.value='3';energyEventElementChanged(form);energyEventSyncElement(form)");assert.equal(run('form.elements.energyCat.value'),'3');
 run("form.elements.event.value='吃饭';energyEventSyncElement(form)");assert.equal(run('form.elements.energyCat.value'),'2');
 run("form.elements.event.value='新活动';energyEventSyncElement(form)");assert.equal(run('form.elements.energyCat.value'),'');
 run("form.dataset.editing='1';form.elements.event.value='阅读';form.elements.energyCat.value='4';energyEventSyncElement(form)");assert.equal(run('form.elements.energyCat.value'),'4');
});
