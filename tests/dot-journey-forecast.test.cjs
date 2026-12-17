'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../journey.js'),'utf8');
const today='2026-12-17';
function forecast(goalType,records){
 const context=vm.createContext({date:()=>today,state:{log:[],behaviors:[]},uid:()=> 'journey1',goalType,records,today});
 vm.runInContext(source,context);
 return vm.runInContext("jforecast({...journeyDefault(),goalType,unit:goalType==='cumulative'?'分钟':'小节',start:'2026-11-01',total:200,records},today)",context);
}
const entry=(day,minutes=30,quantity=1)=>({day,minutes,quantity});
for(const goalType of ['complete','cumulative']){
 test(goalType+' forecast requires actual records spanning seven inclusive days',()=>{
  assert.equal(forecast(goalType,[entry(today),entry(today)]).observed,false);
  assert.equal(forecast(goalType,[entry('2026-12-12'),entry(today)]).observed,false);
  const actual=forecast(goalType,[entry(today),entry('2026-12-11')]);
  assert.equal(actual.observed,true);
  assert.equal(actual.pace,(goalType==='cumulative'?60:2)/28*7);
  assert.equal(forecast(goalType,[entry(today),entry('2026-11-19')]).observed,false);
  assert.equal(forecast(goalType,[entry(today),entry('2026-12-11',0,0)]).observed,false);
 });
}
test('real sessions with zero completed units still establish zero observed pace',()=>{
 const actual=forecast('complete',[entry('2026-12-11',30,0),entry(today,30,0)]);
 assert.equal(actual.observed,true);
 assert.equal(actual.pace,0);
 assert.equal(actual.finish,'');
});
