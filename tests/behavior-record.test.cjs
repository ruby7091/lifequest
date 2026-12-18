'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../behavior.js'),'utf8');
function fixture(){
 const today='2026-12-18',b={id:'water',name:'喝水',icon:'💧',unit:'杯',created:'2026-12-01',entries:[{id:'first',day:today,count:2,minutes:0,quantity:0,logId:'one'}],reviews:[],rules:[{from:'2026-12-01',metric:'count'}]};
 const state={behaviors:[b],log:[{id:'one',type:'behavior_activity',behaviorId:'water',behaviorEntryId:'first'},{id:'other',type:'task',behaviorId:'water',behaviorEntryId:'first'}],journeys:[]},events=[],form={};
 const ctx=vm.createContext({Date,Math,JSON,state,b,events,date:()=>today,jord:d=>Date.parse(d+'T00:00:00Z')/86400000,JDAY:86400000,jfrom:n=>new Date(n*86400000).toISOString().slice(0,10),jround:n=>Math.round(n*100)/100,jf:String,esc:s=>String(s).replace(/</g,'&lt;').replace(/"/g,'&quot;'),blEntries:(b,from,to)=>b.entries.filter(e=>(!from||e.day>=from)&&(!to||e.day<=to)),jproject:()=>null,journeyLinkProject:()=>true,journalNote:()=>'',epText:String,recordTraceButton:()=>'<button>编辑</button>',modal:(title,html)=>events.push({title,html}),el:()=>form,save:()=>true,confirm:()=>true,toast:s=>events.push(s),render:()=>events.push('rendered'),closeModal:()=>events.push('closed'),validPlanDay:d=>/^\d{4}-\d{2}-\d{2}$/.test(d)});
 vm.runInContext(code,ctx);return {ctx,state,b,events,run:s=>vm.runInContext(s,ctx)}
}
test('record form prioritizes its main metric and preserves optional fields',()=>{
 const a=fixture();a.run("behaviorRecordForm('water')");let html=a.events.at(-1).html;
 assert.match(html,/data-entry-main><div class="behavior-entry-metric" data-entry-metric="count"/);
 assert.match(html,/增加一次/);assert.match(html,/其他记录指标/);assert.match(html,/能量与备注/);assert.match(html,/关联长期旅程/);assert.doesNotMatch(html,/class="ghost behavior-entry-delete"/);
 a.b.rules[0].metric='minutes';a.run("behaviorRecordForm('water')");html=a.events.at(-1).html;
 assert.match(html,/data-entry-main><div class="behavior-entry-metric" data-entry-metric="minutes"/);
 assert.match(html,/name="minutes"[^>]*min="1"[^>]*required/);
 a.b.rules[0].metric='quantity';a.run("behaviorRecordForm('water','first')");html=a.events.at(-1).html;
 assert.match(html,/data-entry-main><div class="behavior-entry-metric" data-entry-metric="quantity"/);
 assert.match(html,/name="quantity"[^>]*min="0.01"[^>]*required/);assert.match(html,/class="ghost behavior-entry-delete"/);
});
test('grouped details expose delete only on editable manual originals and support older rows',()=>{
 const a=fixture();a.b.entries.push({id:'linked',day:'2026-12-18',title:'关联活动',linked:true,count:1,source:'任务'},{id:'locked',day:'2026-12-10',count:1});
 a.b.reviews=[{week:'2026-12-07'}];
 a.run("behaviorHistory('water',7,'detail')");const html=a.events.at(-1).html;
 assert.match(html,/今天 · 12-18/);assert.match(html,/2026-12-10/);assert.match(html,/随原记录更新/);assert.match(html,/该周已确认 · 不可修改/);
 assert.equal((html.match(/>删除<\/button>/g)||[]).length,1);
 for(let i=0;i<45;i++)a.b.entries.push({id:'extra'+i,day:'2026-12-18',count:1});
 a.run("behaviorHistory('water',7,'detail')");assert.match(a.events.at(-1).html,/查看更多/);
 a.run("behaviorHistory('water',7,'detail',30,80)");assert.doesNotMatch(a.events.at(-1).html,/查看更多/);
});
test('delete confirmation cancels safely, protects settled weeks, and rolls back failure',()=>{
 const a=fixture();a.ctx.confirm=()=>false;
 assert.equal(a.run("behaviorConfirmDelete('water','first',()=>events.push('done'))"),false);assert.equal(a.b.entries.length,1);
 a.ctx.confirm=()=>true;a.b.reviews=[{week:'2026-12-14'}];
 assert.equal(a.run("behaviorConfirmDelete('water','first',()=>events.push('done'))"),false);assert.equal(a.b.entries.length,1);
 a.b.reviews=[];a.ctx.save=()=>false;
 assert.equal(a.run("behaviorConfirmDelete('water','first',()=>events.push('done'))"),false);
 assert.equal(a.run('state.behaviors[0].entries.length'),1);assert.equal(a.run('state.log.length'),2);
 a.ctx.save=()=>true;assert.equal(a.run("behaviorConfirmDelete('water','first',()=>events.push('done'))"),true);
 assert.equal(a.run('state.behaviors[0].entries.length'),0);assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.log[0].id'),'other');
 assert.ok(a.events.includes('done'));
});
