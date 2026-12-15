const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../patterns.js'),'utf8');
const ref=fs.readFileSync(require.resolve('../reflection.js'),'utf8');
function fixture(){
 const state={log:[]},today='2026-12-10',b={id:'b',created:'2026-11-01'},rows=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06','2026-12-07','2026-12-08','2026-12-09','2026-12-10'].map((day,i)=>({day,status:['occurred','occurred','occurred','absent','absent','absent','unknown','outside','unknown','occurred'][i]}));
 const r={p:{from:rows[0].day,to:today},days:30,rows},rhythm=rows.map((x,i)=>({day:x.day,initialValue:i===0?null:i<3?40:i<6?30:20,endValue:i<3?10:i<6?20:null}));
 const entries=[],ctx=vm.createContext({state,b,r,date:()=>today,jord:d=>Date.parse(d+'T00:00:00Z')/86400000,jfrom:n=>new Date(n*86400000).toISOString().slice(0,10),reflectIn:(d,a,z)=>d>=a&&d<=z,epRound:n=>Math.round(n*10)/10,patternRhythm:()=>({rows:rhythm}),blEntries:()=>entries,reviewSampleSource:l=>l.source,patternBehaviorCoverage:()=>r});
 vm.runInContext(src.slice(src.indexOf('const patternMinimum'),src.indexOf('const patternSlots')),ctx);
 vm.runInContext(src.slice(src.indexOf('function patternStats('),src.indexOf('function patternLedgerAt(')),ctx);
 vm.runInContext(src.slice(src.indexOf('function patternMean('),src.indexOf('function patternRhythm(')),ctx);
 vm.runInContext(src.slice(src.indexOf('const associationMetrics=')),ctx);
 return {state,entries,r,rhythm,run:()=>JSON.parse(JSON.stringify(vm.runInContext('patternBehaviorAssociation(b,30)',ctx)))};
}
test('association uses only completed occurred/confirmed absent days and per-metric minimum',()=>{
 const a=fixture(),v=a.run(),m=Object.fromEntries(v.metrics.map(x=>[x.key,x]));
 assert.equal(m.initial.occurred.count,2);assert.equal(m.initial.difference,null);
 assert.equal(m.end.occurred.count,3);assert.equal(m.end.absent.count,3);assert.equal(m.end.difference,-10);
 assert.equal(m.nextInitial.occurred.count,3);assert.equal(m.nextInitial.absent.count,3);assert.equal(m.nextInitial.difference,10);
 assert.equal(m.focus.occurred.count,0);assert.equal(m.focus.absent.average,null);
});
test('focus compares only explicit positive records and sums each day',()=>{
 const a=fixture();a.state.log=[{type:'focus',date:'2026-12-01',minutes:20},{type:'focus',date:'2026-12-01',minutes:30},{type:'focus',date:'2026-12-04',minutes:10},{type:'focus',date:'2026-12-05',minutes:0},{type:'task',date:'2026-12-02',minutes:100},{type:'focus',date:'2026-12-07',minutes:100}];
 const m=a.run().metrics.find(x=>x.key==='focus');assert.equal(m.occurred.count,1);assert.equal(m.occurred.average,50);assert.equal(m.absent.count,1);assert.equal(m.absent.average,10);assert.equal(m.difference,null);
});
test('feedback includes neutral manual and subjective linked sources once, excludes estimates and mismatches',()=>{
 const a=fixture();a.entries.push({id:'a',day:'2026-12-01',count:1,energy:0},{id:'b',day:'2026-12-02',count:1,energy:null},{id:'energy_event:e',day:'2026-12-03',count:1,linked:true},{id:'energy_event:e',day:'2026-12-03',count:1,linked:true},{id:'task:t',day:'2026-12-04',count:1,linked:true},{id:'focus:f',day:'2026-12-05',count:1,linked:true},{id:'energy_event:missing',day:'2026-12-06',count:1,linked:true});
 a.state.log=[{id:'e',type:'energy_event',date:'2026-12-03',energy:6,source:'subjective'},{id:'t',type:'task',date:'2026-12-04',energy:-9,source:'estimate'},{id:'f',type:'focus',date:'2026-12-06',energy:-5,source:'subjective'}];
 const before=JSON.stringify(a.state),f=a.run().feedback;assert.equal(f.count,2);assert.equal(f.average,3);assert.equal(f.neutral,1);assert.equal(f.manual,1);assert.equal(f.linked,1);assert.equal(JSON.stringify(a.state),before);
});
test('next-day energy can use today but never substitutes missing confirmation',()=>{
 const a=fixture();a.r.rows[8].status='occurred';a.rhythm[9].initialValue=55;let m=a.run().metrics.find(x=>x.key==='nextInitial');assert.equal(m.occurred.count,4);a.rhythm[9].initialValue=null;m=a.run().metrics.find(x=>x.key==='nextInitial');assert.equal(m.occurred.count,3);
});
test('existing behavior report uses the new comparison and feedback panels',()=>{
 assert.match(ref,/const r=patternBehaviorAssociation\(b,days\)/);assert.match(ref,/\+behaviorAssociationFeedback\(r,feedbackLink\)\+behaviorAssociationComparison\(r\)/);assert.match(ref,/样本不足/);
});

test('compact association UI has a single shared comparison table and folded coverage',()=>{
 assert.match(ref,/class="association-compare-table"/);
 assert.match(ref,/scope="col">确认未进行/);
 assert.match(ref,/class="association-calendar-details"/);
 assert.doesNotMatch(ref,/class="association-compare-values"/);
});

test('comparison values and sample day counts share a nonwrapping inline row',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(ref,/class="association-sample"><strong>.*<\/strong><small>· .*天<\/small><\/span>/);
 assert.match(html,/\.association-compare-table \.association-sample\{[^}]*display:inline-flex;[^}]*white-space:nowrap/);
 assert.match(html,/\.association-table-wrap\{[^}]*overflow-x:auto/);
});
