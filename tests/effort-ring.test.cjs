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
  assert.match(html,/review-ring-label outside/);assert.match(html,/<path d=/);assert.doesNotMatch(html,/data-ring-cat="6"/);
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
  assert.ok(ys.every(v=>v>=17&&v<=223));
  for(let i=1;i<ys.length;i++)assert.ok(ys[i]-ys[i-1]>=20);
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
