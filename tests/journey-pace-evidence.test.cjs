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
for(const type of ['complete','cumulative']){
 test(type+' pace requires distinct active days and inclusive observation span',()=>{
  for(const records of [[entry(today),entry(today),entry(today)],[entry('2026-12-11'),entry(today)],[entry('2026-12-12'),entry('2026-12-14'),entry(today)],[entry('2026-12-11',0,0),entry('2026-12-14'),entry(today)],[entry('2026-11-19'),entry('2026-12-14'),entry(today)]]){
   assert.equal(forecast(type,records).observed,false);
  }
  const actual=forecast(type,[entry('2026-12-11'),entry('2026-12-14'),entry(today),entry(today)]);
  assert.equal(actual.evidence.stage,'initial');
  assert.equal(actual.evidence.count,3);
  assert.equal(actual.evidence.span,7);
  assert.equal(actual.pace,(type==='cumulative'?120:4)/28*7);
  assert.match(actual.finishKind,/初步估算/);
  const established=forecast(type,['2026-11-20','2026-11-24','2026-11-28','2026-12-02','2026-12-06','2026-12-10',today].map(d=>entry(d)));
  assert.equal(established.evidence.stage,'established');
  assert.equal(established.evidence.span,28);
  assert.doesNotMatch(established.finishKind,/初步估算/);
 });
}
test('complete-type time investments without output establish zero actual completion pace',()=>{
 const result=forecast('complete',['2026-12-11','2026-12-14',today].map(d=>entry(d,30,0)));
 assert.equal(result.observed,true);
 assert.equal(result.pace,0);
 assert.equal(result.finish,'');
});
