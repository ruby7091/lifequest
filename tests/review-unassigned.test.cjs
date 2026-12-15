const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../reflection.js'),'utf8');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
function fixture(){
 const state={log:[],journeys:[],behaviors:[]};
 const ctx=vm.createContext({state,jord:d=>Date.parse(d+'T00:00:00Z')/86400000,energyEventDuration:l=>l.minutes||null,jf:n=>String(n),esc:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'),recordTraceRowsMarkup:rows=>'<div>'+rows.length+' 条原记录</div>'});
 vm.runInContext(source.slice(source.indexOf('const reflectColors'),source.indexOf('function reflectElements(')),ctx);
 vm.runInContext(source.slice(source.indexOf('function reviewInvestmentGroups('),source.indexOf('function periodReview(')),ctx);
 return {state,run:s=>vm.runInContext(s,ctx),json:s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)))};
}
test('unassigned rows aggregate same name, respect period, omit classified and point records',()=>{
 const a=fixture();a.state.log=[
  {type:'energy_event',date:'2026-12-10',text:'通勤',minutes:25},
  {type:'energy_event',date:'2026-12-11',text:' 通勤 ',minutes:55},
  {type:'energy_event',date:'2026-12-11',text:'午休',minutes:45},
  {type:'energy_event',date:'2026-12-11',text:'通勤',minutes:10,cat:0},
  {type:'energy_event',date:'2026-12-11',text:'通勤',minutes:0},
  {type:'energy_event',date:'2026-12-09',text:'通勤',minutes:90}];
 const rows=a.json("reviewInvestmentGroups(reflectActivityRows('2026-12-10','2026-12-11',true).rows.filter(r=>r.cat===7).map(r=>({...r,amount:r.minutes}))).map(x=>({name:x.name,count:x.records.length,minutes:x.amount}))");
 assert.deepEqual(rows,[{name:'通勤',count:2,minutes:80},{name:'午休',count:1,minutes:45}]);
});
test('unassigned activity names are directly visible and raw records stay collapsed',()=>{
 const a=fixture(),m=a.run("reviewInvestmentMarkup(7,[{name:'<活动>',amount:1505}],'minutes',()=>{})");
 assert.match(m,/^<div class="review-activity-groups" data-review-activity-element="7"><details class="review-activity-group" data-trace-detail="7:&lt;活动>"><summary>/);
 assert.match(m,/1 次/);assert.match(m,/25h 5m/);assert.match(m,/&lt;活动>/);
 assert.equal(a.run("reviewInvestmentMarkup(7,[],'minutes',()=>{})"),'');
 assert.match(html,/\.review-activity-group>summary\{/);
});
