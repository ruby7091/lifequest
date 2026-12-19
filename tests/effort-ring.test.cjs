'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../reflection.js'),'utf8');
const ctx=vm.createContext({state:{cats:['金 · 工作','木 · 创造','水 · 身心','火 · 活力','土 · 积淀','暗 · 独处','混沌 · 探索'],log:[]},jf:n=>String(Math.round(n*100)/100),esc:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')});
vm.runInContext(source,ctx);
const run=(js)=>vm.runInContext(js,ctx);
test('three effort metrics use labelled rings with positive segments only',()=>{
 for(const metric of ['minutes','xp','tasks']){
  const html=run(`elementDonut([{cat:0,${metric}:94},{cat:1,${metric}:5},{cat:5,${metric}:1},{cat:6,${metric}:0}],'${metric}','总量','100','review-element',true)`);
  assert.match(html,/review-ring/);assert.match(html,/金/);assert.match(html,/木/);assert.match(html,/暗/);
  assert.match(html,/review-ring-label outside/);assert.match(html,/<path d=/);assert.match(html,/review-ring-chip-value/);assert.match(html,/review-ring-center-unit/);assert.doesNotMatch(html,/data-ring-cat="6"/);
  assert.equal((html.match(/role="button"/g)||[]).length,3);
  assert.doesNotMatch(html,/>[^<]*%<\/text>|review-ring-center-share/);
  assert.match(html,/aria-label="[^"]*94%"/);
 }
});
test('empty rings remain valid and noninteractive callers are unchanged',()=>{
 const empty=run("elementDonut([{cat:0,xp:0}],'xp','获得经验','0 XP','review-element',true)");
 assert.doesNotMatch(empty,/NaN|Infinity|role="button"/);
 const original=run("elementDonut([{cat:0,xp:10}],'xp','获得经验','10 XP')");
 assert.match(original,/role="img"/);assert.doesNotMatch(original,/review-ring/);
});
test('small labels on each side avoid overlap and remain in bounds',()=>{
 const rows=Array.from({length:8},(_,cat)=>({cat,xp:cat===0?993:1}));
 ctx.testRows=rows;
 const layout=run("reviewRingLayout(testRows,'xp',1000)");
 for(const side of [-1,1]){
  const ys=layout.filter(v=>v.outside&&v.side===side).map(v=>v.labelY).sort((a,b)=>a-b);
  assert.ok(ys.every(v=>v>=15&&v<=255));
  for(let i=1;i<ys.length;i++)assert.ok(ys[i]-ys[i-1]>=25);
 }
 assert.equal(run('reviewRingShare(0.01)'),'＜0.1%');
});
test('same activity is grouped and keeps individual source refs',()=>{
 const rows=[{name:'阅读',amount:15,ref:{type:'focus',id:'a'}},{name:'阅读 ',amount:25,ref:{type:'task',id:'b'}},{name:'学习',amount:10,ref:{type:'task',id:'c'}}];
 ctx.groupRows=rows;const groups=run('reviewInvestmentGroups(groupRows)');
 assert.equal(groups.length,2);assert.equal(groups[0].amount,40);assert.equal(groups[0].records.length,2);assert.equal(groups[0].records[1].ref.id,'b');
});
test('selecting an element closes the previous group and toggles selected group',()=>{
 const details=[0,1].map(cat=>({dataset:{reviewElement:String(cat)},open:false}));
 const root={querySelectorAll:()=>details,querySelector:()=>null};
 const node={closest:()=>root};ctx.node=node;
 run('reviewElementSelect(node,0)');assert.equal(details[0].open,true);
 run('reviewElementSelect(node,1)');assert.equal(details[0].open,false);assert.equal(details[1].open,true);
 run('reviewElementSelect(node,1)');assert.equal(details[1].open,false);
});

test('element labels preserve joined emoji and Chinese element names',()=>{
 assert.equal(run("reviewRingLabel('❤️‍🔥火 · 活力')"),'❤️‍🔥火');
 assert.equal(run("reviewRingLabel('☄️混沌 · 探索')"),'☄️混沌');
});

test('effort sector gaps are bounded and single segment has no artificial gap',()=>{
 for(const p of [0.0001,1,49.99,50,50.2,99.999]){const path=run('reviewRingSector(0,'+p+')');assert.match(path,/^M.*A.*Q.*Z$/);assert.doesNotMatch(path,/NaN|Infinity/);}
 const single=run("elementDonut([{cat:0,xp:10}],'xp','获得经验','10 XP','review-element',true)");
 assert.match(single,/<circle cx="190" cy="135"/);assert.doesNotMatch(single,/review-ring-leader/);
 assert.equal(run("reviewRingValueParts('33.13 h').number"),'33.13');
 assert.equal(run("reviewRingValueParts('33.13 h').unit"),'小时');
 assert.equal(run("reviewRingValueParts('240 XP').unit"),'XP');
 assert.match(single,/>\s*10 XP<\/tspan>/);
});
test('label chips stay inside the viewbox, do not touch the ring and use leaders only for displaced labels',()=>{
 const rows=Array.from({length:8},(_,cat)=>({cat,xp:cat===0?1000000:1}));
 ctx.testRows=rows;
 const layout=run("reviewRingLayout(testRows,'xp',1000007)");
 for(const v of layout){
  assert.ok(v.labelX>=3&&v.labelX+v.width<=377);
  assert.equal(v.leader,Math.abs(v.labelY-v.desiredY)>10);
  const dx=v.side<0?190-(v.labelX+v.width):v.labelX-190,dy=Math.max(0,Math.abs(v.labelY-135)-11.5);
  assert.ok(Math.hypot(dx,dy)>=92);
 }
 assert.ok(layout.some(v=>v.leader));
});
