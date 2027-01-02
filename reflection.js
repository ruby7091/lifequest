/* V0.8: local reflection reports and unified journal. No rewards are granted by reports. */
'use strict';
/* Report drill-through: ephemeral navigation only, never saved to user data. */
const recordTraceStack=[],recordTraceActions=new Map();let recordTraceSerial=0;
function recordTraceRegister(open,back,backLabel='返回上级分析'){
 const n=++recordTraceSerial;
 recordTraceActions.set(n,{open,back,backLabel});
 return n;
}
function recordTraceButton(open,back,label='查看原记录',icon=''){
 const n=recordTraceRegister(open,back);
 if(icon)return '<button type="button" class="life-card-edit" aria-label="'+esc(label)+'" title="'+esc(label)+'" onclick="recordTraceInvoke('+n+')">'+journalIcon(icon)+'</button>';
 return '<button type="button" class="ghost trace-link" onclick="recordTraceInvoke('+n+')">'+esc(label)+' <span aria-hidden="true">›</span></button>';
}
function recordTracePrune(html){const keep=new Set([...html.matchAll(/recordTraceInvoke\((\d+)\)/g)].map(m=>Number(m[1])));for(const n of recordTraceActions.keys())if(!keep.has(n))recordTraceActions.delete(n)}
function recordTraceActive(){return recordTraceStack.length>0}
function recordTraceInvoke(n){
 const a=recordTraceActions.get(n);if(!a)return false;
 const sheet=el('modal').querySelector?.('.sheet'),details=[...(sheet?.querySelectorAll?.('details')||[])];
 const open=details.map(d=>d.open);
 const openByKey=new Map(details.filter(d=>d.dataset?.traceDetail).map(d=>[d.dataset.traceDetail,d.open]));
 recordTraceStack.push({back:a.back,backLabel:a.backLabel,scroll:sheet?.scrollTop||0,open,openByKey});
 a.open();return true;
}
function recordTraceBack(){
 const a=recordTraceStack.pop();if(!a)return false;
 a.back();
 const sheet=el('modal').querySelector?.('.sheet');
 if(sheet){
  [...(sheet.querySelectorAll?.('details')||[])].forEach((d,i)=>{
   const wasOpen=d.dataset?.traceDetail?a.openByKey.get(d.dataset.traceDetail):a.open[i];
   if(typeof wasOpen==='boolean')d.open=wasOpen;
  });
  reviewElementSync(sheet.querySelector?.('.review-elements'));
  sheet.scrollTop=a.scroll;
 }
 return true;
}
function recordTraceHeader(){return recordTraceActive()?'<button type="button" class="ghost trace-back" onclick="closeModal()">‹ '+esc(recordTraceStack.at(-1).backLabel)+'</button>':''}
function recordTraceRef(type,id,parent=''){return typeof id==='string'&&(/^[a-z0-9]+$/i.test(id)||(['rhythm','daily'].includes(type)&&validPlanDay(id)))&&(!parent||/^[a-z0-9]+$/i.test(parent))?{type,id,parent}:null}
function recordTraceExists(ref){
 if(!ref)return false;
 if(ref.type==='personal')return state.lifeNotes.some(n=>n.id===ref.id);
 if(ref.type==='xp')return state.log.some(l=>l.id===ref.id&&Number.isFinite(l.xp)&&l.xp>0);
 if(ref.type==='rhythm'||ref.type==='daily')return Object.hasOwn(state.rhythm.days,ref.id);
 if(ref.type==='journey')return !!jproject(ref.parent)?.records.some(r=>r.id===ref.id&&!r.focusId);
 if(ref.type==='behavior')return !!behaviorById(ref.parent)?.entries.some(e=>e.id===ref.id);
 return state.log.some(l=>l.id===ref.id&&l.type===ref.type&&['task','focus','energy_event'].includes(l.type));
}
function recordTraceOriginal(ref,back,label='查看原记录',icon=''){
 return recordTraceExists(ref)?recordTraceButton(()=>recordTraceView(ref),back,label,icon):'<small class="muted">原记录不可定位</small>';
}
function recordTraceView(ref){
 if(!recordTraceExists(ref)){modal('原始记录','<p class="muted">这条原记录已不存在或无法定位。</p>');return}
 if(ref.type==='personal')return lifeNoteForm(ref.id);
 if(ref.type==='xp'){
  const l=state.log.find(x=>x.id===ref.id&&Number.isFinite(x.xp)&&x.xp>0);
  modal('经验原记录','<div class="journal-card"><h3>'+esc(l.text||'经验记录')+'</h3><small>'+esc(journalDateLabel(l.date))+' · '+esc(reflectName(l.cat))+'</small><p>+'+jf(l.xp)+' XP</p></div>','journal-sheet');
  return;
 }
 if(ref.type==='rhythm')return lifeRhythmEdit(ref.id);
 if(ref.type==='daily')return lifeDailyNoteEdit(ref.id);
 if(ref.type==='task')return completionDetail(ref.id);
 if(ref.type==='focus')return focusNoteForm(ref.id);
 if(ref.type==='energy_event')return energyEventForm(ref.id);
 if(ref.type==='journey')return journeyEditRecord(ref.parent,ref.id);
 const b=behaviorById(ref.parent),e=b.entries.find(x=>x.id===ref.id),locked=behaviorReview(b,bweek(e.day));
 modal('行为原记录','<div class="journal-card"><h3>'+esc(b.name)+'</h3><small>'+esc(e.day)+'</small><p>'+e.count+' 次 · '+e.minutes+' 分钟 · '+e.quantity+' '+esc(b.unit)+'</p>'+(Number.isFinite(e.energy)?'<p>'+reviewEnergyText(e.energy)+'</p>':'')+(e.note?'<p>'+esc(e.note)+'</p>':'')+behaviorJourneyCaption(e)+'</div>'+(locked?'<p class="muted">该周已结算，原记录保持锁定。</p>':'<button class="ghost full" type="button" onclick="behaviorRecordForm(\''+b.id+'\',\''+e.id+'\')">编辑行为记录</button><button class="danger full" type="button" onclick="recordTraceRemoveBehavior(\''+b.id+'\',\''+e.id+'\')">删除此记录</button>'),'journal-sheet');
}
function recordTraceRemoveBehavior(id,eid){return behaviorDeleteFromForm(id,eid)}
function recordTraceRowsMarkup(rows,back){
 const sorted=rows.slice().sort((a,b)=>b.day.localeCompare(a.day));
 return sorted.length?'<div class="journal-list trace-record-list">'+sorted.map(r=>'<div class="journal-card trace-row"><div class="flex between trace-row-heading"><strong>'+esc(r.name||'未命名记录')+'</strong><strong>'+esc(r.value)+'</strong></div><div class="trace-row-meta"><small>'+esc(r.day)+' · '+esc(r.label)+'</small>'+recordTraceOriginal(r.ref,back)+'</div></div>').join('')+'</div>':'<p class="muted">当前条件下暂无记录。</p>';
}
function recordTraceRows(title,rows,back){
 modal(title,recordTraceRowsMarkup(rows,back),'journal-sheet');
}
function recordTraceLogRef(l){if(l.type==='investment_xp')return l.investmentKind==='energy'?recordTraceRef('energy_event',l.investmentSource):recordTraceRef('journey',l.investmentSource,l.investmentParent);return ['behavior_activity','behavior'].includes(l.type)?recordTraceRef('behavior',l.behaviorEntryId,l.behaviorId):recordTraceRef(l.type,l.id)}
function reviewInvestmentProjectFields(taskId){
 if(!taskId)return {};
 const p=(state.tasks||[]).find(t=>Array.isArray(t.subtaskIds)&&t.subtaskIds.includes(taskId));
 return p?{projectId:p.id,projectName:p.name,taskId}:{taskId};
}
function recordTraceInvestmentRows(from,to,metric,activityRows=null){
 if(metric==='xp')return state.log.filter(l=>reflectIn(l.date,from,to)&&Number.isFinite(l.xp)&&l.xp>0).map(l=>{
  const ref=recordTraceLogRef(l);
  const name=l.type==='focus'?focusRecordTitle(l):l.type==='investment_xp'?String(l.text||'').replace(/^投入经验 · /,''):l.text;
  return {day:l.date,cat:reflectCat(l.cat),name,...reviewInvestmentProjectFields(['task','focus'].includes(l.type)?l.taskId:''),label:l.type==='behavior_week'?'行为周结算':reviewSampleKind(l),amount:l.xp,value:jf(l.xp)+' XP',ref:recordTraceExists(ref)?ref:recordTraceRef('xp',l.id)};
 });
 const tasks=metric==='tasks',labels={task:'任务',focus:'专注',journey:'长期旅程',activity:'行为',energy_event:'能量事件'};
 return (activityRows||reflectActivityRows(from,to,true,true).rows)
  .filter(r=>tasks?r.source==='task':r.minutes>0||r.rawMinutes>0)
  .map(r=>({...r,...reviewInvestmentProjectFields(r.taskId),label:labels[r.source]||'活动',amount:tasks?1:r.minutes,value:tasks?'1 项':jf(r.minutes)+' min'+(r.rawMinutes>r.minutes?'（原 '+jf(r.rawMinutes)+' min）':'')}));
}
function recordTraceInvestment(mode,metric,cat=null,day=null){
 const p=reviewPeriod(mode),from=day||p.from,to=day||p.to;
 const rows=recordTraceInvestmentRows(from,to,metric).filter(r=>cat===null||r.cat===cat);
 const back=()=>recordTraceInvestment(mode,metric,cat,day),title=day?day+' · 记录依据':reflectName(cat)+' · 投入明细';
 recordTraceRows(title,rows,back);
}
function recordTraceFocus(days,tab,metric,filters){
 focusPatternFilters={...filters};const r=patternFocus(days,filters,date(),'records'),back=()=>recordTraceFocus(days,tab,metric,filters);
 recordTraceRows('专注样本记录',r.rows.map(l=>({day:l.day,name:l.name,label:'专注记录',value:jf(l.minutes)+' min',ref:recordTraceRef('focus',l.id)})),back);
}
const reflectColors=['#b49a60','#78916e','#6f9bab','#bd826c','#a38b70','#51485f','#72998f'];
function reflectCat(n){return Number.isInteger(n)&&n>=0&&n<7?n:7}
// Historic tasks may have no trustworthy settlement element. Keep their reward ledger
// untouched; a separately confirmed activity element is used only for activity reporting.
function reviewRecordCat(l){const cat=reflectCat(l?.cat);return cat===7&&['task','focus'].includes(l?.type)?reflectCat(l.reviewElement):cat}
function reflectName(i){return reflectCat(i)===7?'未归属':state.cats[i]}
function reflectPeriod(mode='week',today=date()){let n=jord(today),w=jord(bweek(today)),month=today.slice(0,7)+'-01';if(mode==='lastweek')return {from:jfrom(w-7),to:jfrom(w-1),label:'上周'};if(mode==='month')return {from:month,to:today,label:'本月'};if(mode==='lastmonth'){let end=jfrom(jord(month)-1);return {from:end.slice(0,7)+'-01',to:end,label:'上月'}}return {from:jfrom(w),to:jfrom(n),label:'本周'}}
function reflectIn(day,from,to){return typeof day==='string'&&day>=from&&day<=to&&Number.isFinite(jord(day))}
function reflectMinutes(v){return Number.isFinite(v)&&v>0?v:0}
// Time attribution is read-only. Never infer intervals from plans or paused focus.
function reflectInvestmentKey(name){return String(name||'未命名活动').trim().normalize('NFKC').toLowerCase().replace(/\s+/g,' ')||'未命名活动'}
function reflectInvestmentRange(l){
 if(!reflectMinutes(l.minutes)||l.type==='focus'&&l.sessionHadPause===true)return null;
 const p=l.type==='task'?((l.actualPlacement||l.agendaPlacement?.kind==='backfill')?recordedActual(l):null):l.type==='focus'?{start:l.sessionStartedAt,end:l.sessionEndedAt}:null;
 if(!p||!Number.isFinite(p.start)||!Number.isFinite(p.end)||p.end> Date.now()||date(p.start)!==l.date||date(p.end-1)!==l.date||Math.floor(p.end/60000)-Math.floor(p.start/60000)!==l.minutes)return null;
 return [Math.floor(p.start/60000),Math.floor(p.end/60000)];
}
// Keep task identity distinct from the normalized name used to match an energy event.
function reflectActivityIdentity(row){return JSON.stringify([row.cat,row.taskId?'task':'name',row.taskId||row.activityKey])}
function reflectActivityNameKey(row){return JSON.stringify([row.cat,row.activityKey])}
function reflectActivityRows(from,to,includeNames=false,includeRefs=false,onlyTaskIds=null,scopedLogs=null,rewardBasis=false){
 const activityCat=l=>rewardBasis?reflectCat(l.cat):reviewRecordCat(l);
 let logs=(scopedLogs||state.log).filter(l=>reflectIn(l.date,from,to)&&(!onlyTaskIds||onlyTaskIds.has(l.taskId)&&['task','focus'].includes(l.type))),tasks=logs.filter(l=>l.type==='task'),focus=logs.filter(l=>l.type==='focus'),byTask=new Map(),byFocus=new Map(focus.filter(l=>l.id).map(l=>[l.id,l])),usedFocus=new Set(),rows=[],missing=0;
 // Only exact, independently recorded intervals can establish separate investment.
 const timedTaskRows=new Map(),timedTaskKeys=new Set(),linkedTimedFocus=new Map(),visibleLinkedFocus=new Set();
 for(const l of focus)if(l.taskId){let key=l.taskId+':'+l.date;if(!byTask.has(key))byTask.set(key,[]);byTask.get(key).push(l)}
 for(const l of tasks){
  const key=l.taskId?l.taskId+':'+l.date:'',linked=key?byTask.get(key)||[]:[],actualRange=reflectInvestmentRange(l);
  let mins=reflectMinutes(l.minutes),range=actualRange;
  if(actualRange&&key)timedTaskKeys.add(key);
  // A known task duration with no reliable interval is the inclusive total for its
  // same-day linked focus. If the task itself has no duration, count actual focus only.
  if(!mins){
   const known=linked.filter(f=>reflectMinutes(f.minutes)>0);
   if(!known.length)missing++;
   if(known.length===1){mins=reflectMinutes(known[0].minutes);range=reflectInvestmentRange(known[0]);for(const f of linked)usedFocus.add(f)}
   else if(known.length>1){for(const f of linked)if(!reflectInvestmentRange(f)){usedFocus.add(f);mins+=reflectMinutes(f.minutes)}}
   else for(const f of linked)usedFocus.add(f);
  }else{
   for(const f of linked)if(!actualRange||!reflectInvestmentRange(f))usedFocus.add(f);
   if(!range&&linked.length===1&&reflectMinutes(linked[0].minutes)===mins)range=reflectInvestmentRange(linked[0]);
  }
  const row={cat:activityCat(l),day:l.date,minutes:mins,source:'task',taskId:l.taskId||'',activityKey:reflectInvestmentKey(l.text||'未命名任务'),sortId:String(l.id||''),range,...(includeRefs?{ref:recordTraceRef('task',l.id)}:{}),...(includeNames?{name:l.text||'未命名任务'}:{})};
  if(actualRange&&key)timedTaskRows.set(row,key);rows.push(row);
 }
 for(const l of focus)if(!usedFocus.has(l)){
  let mins=reflectMinutes(l.minutes),range=reflectInvestmentRange(l);if(!mins)missing++;
  const row={cat:activityCat(l),day:l.date,minutes:mins,source:'focus',taskId:l.taskId||'',activityKey:reflectInvestmentKey(focusRecordTitle(l)),sortId:String(l.id||''),range,...(includeRefs?{ref:recordTraceRef('focus',l.id)}:{}),...(includeNames?{name:focusRecordTitle(l)}:{})};
  const key=l.taskId?l.taskId+':'+l.date:'';if(range&&timedTaskKeys.has(key))linkedTimedFocus.set(row,key);rows.push(row);
 }
 if(!onlyTaskIds&&!scopedLogs)for(const p of state.journeys)for(const r of p.records){if(!reflectIn(r.day,from,to)||r.focusId&&byFocus.has(r.focusId))continue;let mins=reflectMinutes(r.minutes);if(!mins)missing++;rows.push({cat:reflectCat(p.cat),day:r.day,minutes:mins,source:'journey',...(includeRefs?{ref:recordTraceRef('journey',r.id,p.id)}:{}),...(includeNames?{name:p.name||'长期旅程'}:{})})}
 if(!onlyTaskIds&&!scopedLogs)for(const b of state.behaviors||[])for(const e of b.entries||[]){if(!reflectIn(e.day,from,to))continue;let mins=reflectMinutes(e.minutes);if(!mins)missing++;rows.push({cat:reflectCat(b.cat),day:e.day,minutes:mins,source:'activity',...(includeRefs?{ref:recordTraceRef('behavior',e.id,b.id)}:{}),...(includeNames?{name:b.name||'行为记录'}:{})})}
 // Feedback-only events and points do not represent independent investment.
 const baseByDay=new Map(),eventsByDay=new Map();
 for(const row of rows)if(row.range){row.rawMinutes=row.minutes;row.minutes=0;const list=baseByDay.get(row.day)||[];list.push(row);baseByDay.set(row.day,list)}
 for(const l of logs)if(l.type==='energy_event'&&!l.energyFeedbackOnly){
  const mins=reflectMinutes(energyEventDuration(l));if(!mins)continue;
  const start=l.energyStartedAt,end=l.time;
  const range=Number.isFinite(start)&&Number.isFinite(end)&&date(start)===l.date&&date(end-1)===l.date&&Math.floor(end/60000)-Math.floor(start/60000)===mins?[Math.floor(start/60000),Math.floor(end/60000)]:null;
  const row={cat:reflectCat(l.cat),day:l.date,minutes:range?0:mins,rawMinutes:mins,range,source:'energy_event',activityKey:reflectInvestmentKey(l.text||'能量事件'),sortId:String(l.id||''),...(includeRefs?{ref:recordTraceRef('energy_event',l.id)}:{}),...(includeNames?{name:l.text||'能量事件'}:{})};
  rows.push(row);if(range){const list=eventsByDay.get(l.date)||[];list.push(row);eventsByDay.set(l.date,list)}
 }
 // Distinct activities may overlap. Deduplicate only matching activity slices and the linked task/focus pair.
 const stable=(a,b)=>a.range[0]-b.range[0]||a.range[1]-b.range[1]||a.source.localeCompare(b.source)||a.sortId.localeCompare(b.sortId);
 for(const day of new Set([...baseByDay.keys(),...eventsByDay.keys()])){
  const base=(baseByDay.get(day)||[]).sort(stable),events=(eventsByDay.get(day)||[]).sort(stable),bounds=[...new Set([...base,...events].flatMap(r=>r.range))].sort((a,b)=>a-b);
  for(let i=1;i<bounds.length;i++){
   const a=bounds[i-1],b=bounds[i],m=b-a,covers=r=>r.range[0]<=a&&r.range[1]>=b;
   const actual=base.filter(covers),taskKeys=new Set(actual.filter(row=>timedTaskRows.has(row)).map(row=>timedTaskRows.get(row)));
   // Within an exact overlap, the settled task owns the minute; linked focus owns
   // only its remaining time. Other independent overlaps keep the original policy.
   const matches=actual.filter(row=>!linkedTimedFocus.has(row)||!taskKeys.has(linkedTimedFocus.get(row)));
   const counted=new Set(),byName=new Map();
   for(const row of matches){
    if(linkedTimedFocus.has(row))visibleLinkedFocus.add(row);
    const identity=reflectActivityIdentity(row),name=reflectActivityNameKey(row),ids=byName.get(name)||new Set();
    ids.add(identity);byName.set(name,ids);
    if(counted.has(identity))continue;counted.add(identity);row.minutes+=m;
   }
   // An event has no task ID. Suppress a matching slice only when exactly one
   // existing activity identity can own it; distinct same-name tasks remain independent.
   const countedEvents=new Set();
   for(const row of events.filter(covers)){
    const name=reflectActivityNameKey(row);
    if(byName.get(name)?.size===1||countedEvents.has(name))continue;
    countedEvents.add(name);row.minutes+=m;
    if((byName.get(name)?.size||0)>1)row.ambiguousMinutes=(row.ambiguousMinutes||0)+m;
   }
  }
 }
 return {rows:rows.filter(row=>!linkedTimedFocus.has(row)||visibleLinkedFocus.has(row)),missing,logs}
}
/* Confirmed, XP-only investment receipts. The original sources and reward amounts stay intact. */
function investmentXpSourceKey(kind,id,parent=''){return kind==='energy'?'ixpe'+id:'ixpj'+parent.length.toString(36).padStart(3,'0')+parent+id}
function investmentXpRate(name,cat,type){const k=rewardType({name,cat,rewardType:type,rewardMode:'auto'}),r=state.rewardSettings;return Math.round(1000*k[3]*r.globalXp*r.xp[cat])}
function investmentXpTotals(rows){const totals=Array(7).fill(0);for(const l of rows)totals[l.cat]+=l.xp;return totals}
function investmentXpValid(s){
 if(s.investmentXPEnabled!==undefined&&typeof s.investmentXPEnabled!=='boolean')return false;
 const rows=s.log.filter(l=>l.type==='investment_xp'),keys=new Set();
 if(rows.length&&!s.investmentXPEnabled)return false;
 for(const l of rows){
  if(!['energy','journey'].includes(l.investmentKind)||!jid(l.investmentSource)||l.investmentKind==='journey'&&!jid(l.investmentParent)||l.id!==investmentXpSourceKey(l.investmentKind,l.investmentSource,l.investmentParent||'')||keys.has(l.id)||!Number.isInteger(l.cat)||l.cat<0||l.cat>6||l.coins!==0||!Number.isSafeInteger(l.xp)||l.xp<0||!Number.isInteger(l.investmentRate)||l.investmentRate<0||l.investmentRate>27000||!Number.isFinite(l.investmentMinutes)||l.investmentMinutes<0||l.investmentMinutes>1440||l.xp!==Math.round(l.investmentMinutes*l.investmentRate/1000)||Object.hasOwn(l,'energy')||Object.hasOwn(l,'minutes'))return false;
  keys.add(l.id);
 }
 const totals=investmentXpTotals(rows);return totals.every((x,i)=>Number.isSafeInteger(x)&&x<=s.attr[i])&&Number.isSafeInteger(totals.reduce((a,b)=>a+b,0))&&totals.reduce((a,b)=>a+b,0)<=s.xp;
}
function investmentXpPlan(){
 const raw=state.log.filter(l=>l.type!=='investment_xp'),old=state.log.filter(l=>l.type==='investment_xp'),previous=new Map(old.map(l=>[l.id,l])),taken=new Set(raw.map(l=>l.id)),today=date(),manual=[],candidates=[],byDay=new Map(),manualByDay=new Map(),days=[];
 const add=(map,day,value)=>{const list=map.get(day)||[];list.push(value);map.set(day,list)};
 for(const l of raw)if(['task','focus','energy_event'].includes(l.type)&&reflectIn(l.date,'0001-01-01',today)){add(byDay,l.date,l);days.push(l.date)}
 for(const p of state.journeys||[])for(const r of p.records||[])if(!r.focusId&&reflectIn(r.day,'0001-01-01',today)&&reflectMinutes(r.minutes)){const v={p,r};manual.push(v);add(manualByDay,r.day,v);days.push(r.day)}
 if(!days.length)return {raw,receipts:[],totals:Array(7).fill(0),oldTotals:investmentXpTotals(old),skipped:0};
 days.sort();
 const rows=reflectActivityRows(days[0],days.at(-1),true,true,null,null,true).rows,events=new Map(rows.filter(r=>r.source==='energy_event').map(r=>[r.sortId,r])),baseRows=rows.filter(r=>['task','focus'].includes(r.source)),visibleIds=new Set(baseRows.map(r=>r.sortId)),uncertain=new Map();
 for(const r of rows)if(['task','focus'].includes(r.source)&&!r.range&&(r.minutes>0||r.source==='task'))add(uncertain,r.day,r);
 const same=(name,cat,l)=>reflectCat(l.cat)===cat&&reflectInvestmentKey(l.type==='focus'?focusRecordTitle(l):l.text)===reflectInvestmentKey(name);
 const linked=(l,p)=>l.linkedJourneyId===p.id||l.taskJourneyId===p.id||l.journeyId===p.id;
 let skipped=0;
 const entry=(kind,id,parent,day,name,cat,minutes,type,at)=>{
  const key=investmentXpSourceKey(kind,id,parent),prior=previous.get(key);
  if(taken.has(key))throw new Error('investment receipt collision');
  taken.add(key);
  if(!minutes&&!prior)return;
  const rate=prior?.cat===cat?prior.investmentRate:investmentXpRate(name,cat,type),xp=Math.round(minutes*rate/1000);
  candidates.push({id:key,type:'investment_xp',date:day,text:'投入经验 · '+name,cat,coins:0,xp,investmentKind:kind,investmentSource:id,investmentParent:parent,investmentRate:rate,investmentMinutes:minutes,...(Number.isFinite(at)?{time:at}:{})});
 };
 for(const l of raw){
  if(l.type!=='energy_event'||!jid(l.id)||reflectCat(l.cat)===7||!reflectIn(l.date,'0001-01-01',today))continue;
  const row=events.get(l.id),duration=reflectMinutes(energyEventDuration(l)),name=l.text||'能量事件';
  if(!duration||l.xp>0||!String(l.text||'').trim()||l.time>Date.now())continue;
  if(l.energyFeedbackOnly){entry('energy',l.id,'',l.date,name,l.cat,0,l.activityType,l.time);continue;}
  const unknown=(uncertain.get(l.date)||[]).some(r=>r.cat===l.cat&&r.activityKey===reflectInvestmentKey(name));
  const hidden=(byDay.get(l.date)||[]).some(x=>{
   if(!['task','focus'].includes(x.type)||visibleIds.has(x.id)||!same(name,l.cat,x))return false;
   const r=reflectInvestmentRange(x);
   if(r&&(r[0]>=Math.floor(l.time/60000)||r[1]<=Math.floor(l.energyStartedAt/60000)))return false;
   return !baseRows.some(b=>b.day===l.date&&b.cat===l.cat&&b.taskId&&b.taskId===x.taskId&&b.activityKey===reflectInvestmentKey(name)&&b.range&&r&&b.range[0]<=r[0]&&b.range[1]>=r[1]);
  });
  const manualMatch=(manualByDay.get(l.date)||[]).some(({p})=>p.cat===l.cat&&(linked(l,p)||reflectInvestmentKey(p.name)===reflectInvestmentKey(name)));
  const rewardedMatch=(byDay.get(l.date)||[]).some(x=>x!==l&&x.type==='energy_event'&&x.xp>0&&same(name,l.cat,x)&&Number.isFinite(energyEventStart(x))&&energyEventStart(x)<l.time&&l.energyStartedAt<x.time);
  const minutes=row?.range&&!unknown&&!hidden&&!manualMatch&&!rewardedMatch?Math.max(0,row.minutes-(row.ambiguousMinutes||0)):0;
  if(minutes<duration)skipped++;
  entry('energy',l.id,'',l.date,name,l.cat,minutes,l.activityType,l.time);
 }
 for(const {p,r} of manual){
  if(!jid(p.id)||!jid(r.id)||reflectCat(p.cat)===7||r.rewarded||r.xp>0||r.minutes>1440)continue;
  const conflict=(byDay.get(r.day)||[]).some(l=>!l.energyFeedbackOnly&&(l.type!=='energy_event'||reflectMinutes(energyEventDuration(l)))&&(linked(l,p)||same(p.name,p.cat,l)));
  const other=(manualByDay.get(r.day)||[]).some(v=>v.p.id!==p.id&&v.p.cat===p.cat&&reflectInvestmentKey(v.p.name)===reflectInvestmentKey(p.name));
  const minutes=conflict||other?0:reflectMinutes(r.minutes);
  if(!minutes)skipped++;
  entry('journey',r.id,p.id,r.day,p.name,p.cat,minutes,r.activityType);
 }
 return {raw,receipts:candidates,totals:investmentXpTotals(candidates),oldTotals:investmentXpTotals(old),skipped};
}
function investmentXpApply(){
 if(state.investmentXPEnabled!==true)return null;
 const p=investmentXpPlan(),delta=p.totals.map((x,i)=>x-p.oldTotals[i]),xp=state.xp+delta.reduce((a,b)=>a+b,0),attr=state.attr.map((x,i)=>x+delta[i]);
 if(!Number.isSafeInteger(xp)||xp<p.totals.reduce((a,b)=>a+b,0)||!attr.every((x,i)=>Number.isSafeInteger(x)&&x>=p.totals[i]))throw new Error('investment XP balance invalid');
 const before={log:state.log,xp:state.xp,attr:state.attr};
 state.log=p.raw.concat(p.receipts);state.xp=xp;state.attr=attr;
 return before;
}
function investmentXpRollback(before){if(before){state.log=before.log;state.xp=before.xp;state.attr=before.attr}}
let investmentXpPreviewKey='';
function investmentXpPlanKey(p){return JSON.stringify([p.receipts.map(l=>[l.id,l.date,l.cat,l.investmentMinutes,l.investmentRate,l.xp]),p.skipped,state.xp,state.attr])}
function investmentXpPreview(){
 if(state.investmentXPEnabled)return;
 const p=investmentXpPlan(),total=p.totals.reduce((a,b)=>a+b,0);investmentXpPreviewKey=investmentXpPlanKey(p);
 modal('历史投入经验补算','<div class="journal-card"><div class="flex between"><strong>预计补充经验</strong><strong>+'+total+' XP</strong></div><small>角色 Lv. '+characterProgress(state.xp).level+' → Lv. '+characterProgress(state.xp+total).level+'</small>'+p.totals.map((x,i)=>'<div class="statline"><span>'+esc(state.cats[i])+'</span><strong>+'+x+' XP</strong></div>').join('')+'</div><p class="muted">仅补算独立且有明确元素、时长的能量事件与手动旅程记录。按当前活动类型及经验倍率计算，已结算倍率保留。重复或无法确认的投入不额外发放经验。'+(p.skipped?' '+p.skipped+' 条记录含不补算的时段。':'')+' 金币、EP、番茄及原始记录不变。确认后将先保留本机备份，并启用今后的自动结算。</p><button class="primary full" onclick="investmentXpEnableUI()">确认补算并启用</button>','journal-sheet');
}
function investmentXpEnable(expected){
 if(state.investmentXPEnabled||storageIssue||storageQuarantined||!localStorageCurrent())return false;
 const p=investmentXpPlan();if(expected!==investmentXpPlanKey(p))return false;
 const before=JSON.stringify(state),key=KEY+'-pre-investment-xp';
 try{
  const existing=localStorage.getItem(key);
  if(existing!==before){
   // Preserve an older attempt when the original data changed before retry.
   if(existing!==null){const archive=key+'-'+uid();localStorage.setItem(archive,existing);if(localStorage.getItem(archive)!==existing)return false}
   localStorage.setItem(key,before);if(localStorage.getItem(key)!==before)return false;
  }
 }catch{return false}
 state.investmentXPEnabled=true;
 if(!saveStateOrRollback(before))return false;
 return true;
}
function investmentXpEnableUI(){
 if(state.investmentXPEnabled)return;
 if(investmentXpPlanKey(investmentXpPlan())!==investmentXpPreviewKey){investmentXpPreview();toast('记录已变化，请重新确认预计经验。');return}
 if(!investmentXpEnable(investmentXpPreviewKey)){toast('未启用补算，请检查本地存档空间或刷新后重试。');return}
 closeModal();render();toast('历史投入经验已补算，今后自动结算。');
}
function investmentXpBackupButton(){
 try{const key=KEY+'-pre-investment-xp',keys=[];if(localStorage.getItem(key))keys.push(key);for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(key+'-')&&/^[a-z0-9]+$/.test(k.slice(key.length+1)))keys.push(k)}
 return keys.map((k,i)=>'<button class="full" style="margin-top:10px" data-key="'+esc(k)+'" onclick="exportInvestmentXpBackup(this.dataset.key)">'+(i?'导出更早的补算前备份 '+i:'导出经验补算前备份')+'</button>').join('')}catch{return ''}
}
function exportInvestmentXpBackup(key=KEY+'-pre-investment-xp'){
 const prefix=KEY+'-pre-investment-xp';if(key!==prefix&&(!key.startsWith(prefix+'-')||!/^[a-z0-9]+$/.test(key.slice(prefix.length+1))))return;
 try{const raw=localStorage.getItem(key);if(raw)driveDownloadRecovery(raw,'lifequest-before-investment-xp.json')}catch{toast('无法读取补算前备份。')}
}
function reflectElements(from,to,data=reflectActivityRows(from,to)){let {rows,missing,logs}=data,values=Array.from({length:8},(_,cat)=>({cat,minutes:0,xp:0,tasks:0,activities:0}));for(const r of rows){let v=values[r.cat];v.minutes+=r.minutes;v.activities++;if(r.source==='task')v.tasks++}for(const l of logs)if(Number.isFinite(l.xp)&&l.xp>0)values[reflectCat(l.cat)].xp+=l.xp;return {values,missing,totalMinutes:values.reduce((s,x)=>s+x.minutes,0),totalXP:values.reduce((s,x)=>s+x.xp,0),totalTasks:values.reduce((s,x)=>s+x.tasks,0)}}
const reflectMetrics=[['minutes','时间'],['xp','经验'],['tasks','任务']];
function reflectMetricValue(v,m){return m==='minutes'?jf(v/60)+' h':m==='xp'?jf(v)+' XP':jf(v)+' 项'}
function reflectTabs(items,current,fn,extra=''){return '<div class="tabs reflect-tabs'+(extra?' '+extra:'')+'">'+items.map(([v,n])=>'<button class="'+(current===v?'active':'')+'" onclick="'+fn(v)+'">'+n+'</button>').join('')+'</div>'}
function reportSegments(items,current,fn,extra=''){
 return '<div class="report-segments '+extra+'" style="--report-columns:'+items.length+'" role="group" aria-label="'+(({ 'report-periods':'统计周期','review-main-tabs':'复盘栏目','profile-main-tabs':'成长档案栏目','energy-main-tabs':'能量分析栏目','focus-main-tabs':'活动档案栏目','report-filters':'统计筛选'})[extra]||'统计指标')+'">'+items.map(([v,n])=>'<button type="button" class="'+(v===current?'active':'')+'" aria-pressed="'+(v===current)+'" onclick="'+fn(v)+'">'+n+'</button>').join('')+'</div>';
}
function reportDateText(day){return Number(day.slice(5,7))+'月'+Number(day.slice(8,10))+'日'}
function reportDateRange(p){return p.from.slice(0,4)===p.to.slice(0,4)?reportDateText(p.from)+' — '+reportDateText(p.to):p.from+' — '+p.to}
function reportPeriodToolbar(mode,p,action,detail='',legacy=null){
 const yearMode='year:'+date().slice(0,4),custom=customReviewPeriod(mode),selected=custom&&mode!==yearMode?[mode,custom.label]:legacy;
 const options=reviewPeriods.map(([value,label])=>'<option value="'+value+'" '+(value===mode?'selected':'')+'>'+label+'</option>').join('')+(selected?'<option value="'+esc(selected[0])+'" selected'+(custom?'':' disabled')+'>'+esc(selected[1])+'</option>':'')+'<option value="choose-month">选择月份…</option><option value="'+yearMode+'" '+(mode===yearMode?'selected':'')+'>今年</option><option value="choose-year">选择年份…</option>';
 return '<div class="review-period-toolbar"><label class="review-period-choice'+(custom?' custom-period':'')+'"><select aria-label="统计周期" onchange="'+esc(action)+'">'+options+'</select></label><div class="review-period-dates"><strong>'+reportDateRange(p)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div></div>';
}
function reportReviewDate(r,metric,tab='overview',focused=false){
 return reportPeriodToolbar(r.mode,r.p,"periodReview(this.value,'"+metric+"','"+tab+"'"+(focused?',reviewNavigationElement':'')+")",r.recordDays+'/'+r.days+' 天有记录');
}

/* Effort report only: labelled ring, element disclosure and existing record drill-through. */
function reviewRingChars(name){
 const text=String(name);
 return typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(text),s=>s.segment):Array.from(text);
}
function reviewRingLabel(name){
 const chars=reviewRingChars(String(name).split(' · ')[0]);
 return chars.length>4?chars.slice(0,3).join('')+'…':chars.join('');
}
function reviewRingShare(p){return p>0&&p<0.1?'＜0.1%':jf(p)+'%'}

const reviewRingGeometry={width:380,height:270,cx:190,cy:135,outer:92,inner:55,labelHeight:23};
function reviewRingValueParts(formatted){
 const raw=String(formatted),m=raw.match(/^(.*?)\s*(h|XP|项)$/);
 return m?{number:m[1].trim(),unit:m[2]==='h'?'小时':m[2]}:{number:raw,unit:''};
}
function reviewRingLayout(rows,metric,total){
 if(!(total>0))return [];
 const {cx,cy,outer,width,height,labelHeight}=reviewRingGeometry;
 let offset=0;
 const layout=rows.map(v=>{
  const share=v[metric]/total*100,start=offset;
  offset+=share;
  const angle=(start+share/2)*Math.PI/50,name=reviewRingLabel(reflectName(v.cat));
  const x=Math.sin(angle),y=-Math.cos(angle),value=reflectMetricValue(v[metric],metric).replace(/\s+h$/,'h');
  const textWidth=reviewRingChars(name).length*12+Array.from(value).length*6.4+5;
  return {cat:v.cat,share,start,name,value,textWidth,width:Math.min(90,Math.max(39,textWidth+12)),x,y,outside:true,side:x<0?-1:1,labelY:cy+(outer+16)*y,desiredY:cy+(outer+16)*y};
 });
 for(const side of [-1,1]){
  const labels=layout.filter(v=>v.side===side).sort((a,b)=>a.labelY-b.labelY);
  labels.forEach((v,i)=>{v.labelY=Math.max(15,v.labelY,i?labels[i-1].labelY+labelHeight+2:15)});
  for(let i=labels.length-1;i>=0;i--)labels[i].labelY=Math.min(labels[i].labelY,i===labels.length-1?height-15:labels[i+1].labelY-labelHeight-2);
  labels.forEach(v=>{
   const distance=Math.max(0,Math.abs(v.labelY-cy)-labelHeight/2),extent=Math.sqrt(Math.max(0,outer*outer-distance*distance)),edge=cx+side*(extent+6);
   v.labelX=side<0?Math.max(3,edge-v.width):Math.min(width-v.width-3,edge);
   v.leader=Math.abs(v.labelY-v.desiredY)>10;
  });
 }
 return layout;
}
function reviewRingSector(start,share){
 const {cx,cy,outer,inner}=reviewRingGeometry;
 const a0=start*Math.PI/50,span=share*Math.PI/50;
 if(!(span>0))return '';
 const gap=Math.min(.014,span*.12),a=a0+gap,b=a0+span-gap;
 const round=Math.min(2.5,(b-a)*inner*.15),ro=round/outer,ri=round/inner,largeOuter=b-a-2*ro>Math.PI?1:0,largeInner=b-a-2*ri>Math.PI?1:0;
 const point=(radius,angle)=>[cx+radius*Math.sin(angle),cy-radius*Math.cos(angle)].map(n=>Number(n.toFixed(4))).join(' ');
 return 'M'+point(outer,a+ro)+' A'+outer+' '+outer+' 0 '+largeOuter+' 1 '+point(outer,b-ro)+' Q'+point(outer,b)+' '+point(outer-round,b)+' L'+point(inner+round,b)+' Q'+point(inner,b)+' '+point(inner,b-ri)+' A'+inner+' '+inner+' 0 '+largeInner+' 0 '+point(inner,a+ri)+' Q'+point(inner,a)+' '+point(inner+round,a)+' L'+point(outer-round,a)+' Q'+point(outer,a)+' '+point(outer,a+ro)+' Z';
}
function reviewElementRing(rows,metric,total,label,formatted,prefix,defs){
 const {width,height,cx,cy,outer,inner,labelHeight}=reviewRingGeometry,parts=reviewRingValueParts(formatted);
 const size=parts.number.length>10?16:parts.number.length>7?20:parts.number.length>5?25:33;
 const layout=reviewRingLayout(rows,metric,total);
 const slices=layout.map(v=>{
  const title=reflectName(v.cat)+' · '+v.value+' · '+reviewRingShare(v.share),fill='url(#'+prefix+'-'+v.cat+')';
  const shape=layout.length===1?'<circle cx="'+cx+'" cy="'+cy+'" r="'+((outer+inner)/2)+'" fill="none" stroke="'+fill+'" stroke-width="'+(outer-inner)+'"/>':'<path d="'+reviewRingSector(v.start,v.share)+'" fill="'+fill+'"/>';
  return '<g class="review-ring-slice" data-ring-cat="'+v.cat+'" role="button" tabindex="0" aria-pressed="false" aria-label="'+esc(title)+'" onclick="reviewElementSelect(this,'+v.cat+')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();reviewElementSelect(this,'+v.cat+')}"><title>'+esc(title)+'</title>'+shape+'</g>';
 }).join('');
 const labels=layout.map(v=>{
  const coord=n=>Number(n.toFixed(2)),x=coord(v.labelX),y=coord(v.labelY),edge=coord(v.side<0?x+v.width:x),textX=coord(x+v.width/2);
  const leader=v.leader?'<path class="review-ring-leader" d="M'+coord(cx+outer*v.x)+' '+coord(cy+outer*v.y)+' L'+coord(cx+(outer+3)*v.x)+' '+coord(cy+(outer+3)*v.y)+' L'+edge+' '+y+'" fill="none" stroke="var(--muted)" stroke-width="0.8"/>':'';
  const fit=v.textWidth>v.width-10?' textLength="'+(v.width-10)+'" lengthAdjust="spacingAndGlyphs"':'';
  return '<g class="review-ring-label outside" data-ring-cat="'+v.cat+'" aria-hidden="true" onclick="reviewElementSelect(this,'+v.cat+')">'+leader+'<rect class="review-ring-chip" x="'+x+'" y="'+coord(y-labelHeight/2)+'" width="'+v.width+'" height="'+labelHeight+'" rx="7"/><text x="'+textX+'" y="'+y+'" dy="0.35em" text-anchor="middle" font-size="12"'+fit+'><tspan font-weight="650">'+esc(v.name)+'</tspan><tspan class="review-ring-chip-value"> '+esc(v.value)+'</tspan></text></g>';
 }).join('');
 const empty=layout.length?'':'<circle cx="'+cx+'" cy="'+cy+'" r="'+((outer+inner)/2)+'" fill="none" stroke="var(--line)" stroke-width="'+(outer-inner)+'"/>';
 return '<svg class="element-donut review-ring" viewBox="0 0 '+width+' '+height+'" role="group" aria-label="'+esc(label+' '+formatted)+'" data-ring-label="'+esc(label)+'" data-ring-total="'+esc(formatted)+'"><defs>'+defs+'</defs>'+empty+slices+labels+'<text class="review-ring-center-label" x="'+cx+'" y="'+(cy-21)+'" text-anchor="middle" font-size="12" fill="var(--muted)">'+esc(label)+'</text><text class="review-ring-center-total" x="'+cx+'" y="'+(cy+12)+'" text-anchor="middle" font-size="'+size+'" font-weight="650" fill="var(--ink)">'+esc(parts.number)+'</text><text class="review-ring-center-unit" x="'+cx+'" y="'+(cy+31)+'" text-anchor="middle" font-size="11" fill="var(--muted)">'+esc(parts.unit)+'</text></svg>';
}
function reviewElementSync(root){
 if(!root)return;
 const ring=root.querySelector('.review-ring'),selected=root.querySelector('details[data-review-element][open]');
 if(!ring)return;
 const cat=selected?.dataset.reviewElement;
 ring.querySelectorAll('[data-ring-cat]').forEach(n=>{
  const on=n.dataset.ringCat===cat;
  n.classList.toggle('selected',on);
  if(n.hasAttribute('aria-pressed'))n.setAttribute('aria-pressed',String(on));
 });
 const label=selected?selected.dataset.reviewName:ring.dataset.ringLabel;
 const total=selected?selected.dataset.reviewValue:ring.dataset.ringTotal,parts=reviewRingValueParts(total);
 const labelNode=ring.querySelector('.review-ring-center-label'),totalNode=ring.querySelector('.review-ring-center-total');
 labelNode.textContent=selected?reviewRingLabel(label):label;
 totalNode.textContent=parts.number;
 totalNode.setAttribute('font-size',parts.number.length>10?16:parts.number.length>7?20:parts.number.length>5?25:33);
 ring.querySelector('.review-ring-center-unit').textContent=parts.unit;
}
function reviewElementSelect(node,cat){
 const root=node.closest('.review-elements');
 if(!root)return;
 const details=[...root.querySelectorAll('details[data-review-element]')],selected=details.find(d=>Number(d.dataset.reviewElement)===cat);
 if(!selected)return;
 const opening=!selected.open;
 details.forEach(d=>{d.open=d===selected&&opening});
 if(root.dataset?.elementShortcut==='true')reviewNavigationElement=opening?cat:null;
 reviewElementSync(root);
}
const reviewRingStyles='<style>.review-elements .review-ring{max-width:380px;margin:8px auto 12px;overflow:visible}.review-ring-slice,.review-ring-label{cursor:pointer}.review-ring-slice:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}.review-ring-slice.selected path,.review-ring-slice.selected circle{filter:brightness(1.1)}.review-ring-label text{fill:var(--ink)}.review-ring-chip{fill:var(--metric);stroke:var(--line);stroke-width:.6}.review-ring-chip-value{fill:var(--muted);font-weight:500}.review-ring-label.selected .review-ring-chip{stroke:var(--green);stroke-width:1.2}.review-ring-leader{opacity:.65}.review-elements details[data-review-element]{border-bottom:1px solid var(--line)}.review-elements details[data-review-element]>summary{min-height:44px;cursor:pointer;list-style:none}.review-elements details[data-review-element]>summary::-webkit-details-marker{display:none}.review-elements details[data-review-element]>summary>span:after{content:"›";color:var(--muted);flex:none;margin-left:2px}.review-elements details[data-review-element][open]>summary>span:after{transform:rotate(90deg)}.review-elements details[data-review-element][open]>summary{color:var(--green)}.review-elements .review-element-empty{padding:4px 12px 10px}.review-elements .review-activity-share-track{grid-column:1/-1;height:3px;background:var(--line);border-radius:3px;overflow:hidden;margin-bottom:2px}.review-elements .review-activity-share-track i{height:100%;display:block;background:var(--element-gradient);border-radius:3px}</style>';

function elementDonut(values,metric,label,formatted,prefix='element-share',interactive=false){
 const rows=values.filter(v=>Number.isFinite(v[metric])&&v[metric]>0),total=rows.reduce((n,v)=>n+v[metric],0);
 const defs=rows.map(v=>'<linearGradient id="'+prefix+'-'+v.cat+'" data-element="'+v.cat+'" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="var(--element-stop-start)"/><stop offset="50%" stop-color="var(--element-stop-mid)"/><stop offset="100%" stop-color="var(--element-stop-end)"/></linearGradient>').join('');
 if(interactive)return reviewElementRing(rows,metric,total,label,formatted,prefix,defs);
 let offset=0;const parts=rows.map(v=>{const share=v[metric]/total*100,start=offset;offset+=share;return '<circle cx="100" cy="100" r="75" pathLength="100" fill="none" stroke="url(#'+prefix+'-'+v.cat+')" stroke-width="29" stroke-dasharray="'+share+' '+Math.max(0,100-share)+'" stroke-dashoffset="'+(-start)+'" transform="rotate(-90 100 100)"><title>'+esc(reflectName(v.cat)+' · '+jf(share)+'%')+'</title></circle>'}).join('');
 const size=String(formatted).length>12?16:String(formatted).length>8?20:26;
 return '<svg class="element-donut" viewBox="0 0 200 200" role="img" aria-label="'+esc(label+' '+formatted)+'"><defs>'+defs+'</defs><circle cx="100" cy="100" r="75" fill="none" stroke="var(--line)" stroke-width="29"/>'+parts+'<text x="100" y="91" text-anchor="middle" font-size="11" fill="var(--muted)">'+esc(label)+'</text><text x="100" y="118" text-anchor="middle" font-size="'+size+'" font-weight="650" fill="var(--ink)">'+esc(formatted)+'</text></svg>';
}
function elementShareLegend(values,metric,format){
 const total=values.reduce((n,v)=>n+v[metric],0);
 return '<div class="element-share-legend">'+values.filter(v=>v[metric]>0).map(v=>'<div><i data-element="'+v.cat+'"></i><span>'+esc(reflectName(v.cat))+'</span><strong>'+esc(format(v[metric]))+'</strong><small>'+jf(v[metric]/total*100)+'%</small></div>').join('')+'</div>';
}
function reflectLogsByDay(logs){const byDay=new Map();for(const l of logs){let rows=byDay.get(l.date);if(!rows)byDay.set(l.date,rows=[]);rows.push(l)}return byDay}
// An explicit neutral observation is evidence, even when no balance changes.
function reflectManualNeutralLogs(from,to,logs=state.log){
 const activityLogs=logs.filter(l=>reflectIn(l.date,from,to)&&['task','focus','behavior','behavior_activity','energy_event'].includes(l.type)&&Number.isFinite(l.energy));
 const linked=new Set(activityLogs.filter(l=>l.type==='behavior_activity'||l.type==='behavior').map(l=>l.date+':'+l.behaviorId+':'+l.behaviorEntryId)),ids=new Set(activityLogs.filter(l=>l.id).map(l=>l.date+':'+l.id)),result=[];
 for(const b of state.behaviors||[])for(const e of b.entries||[])if(reflectIn(e.day,from,to)&&e.energy===0&&!linked.has(e.day+':'+b.id+':'+e.id)&&!ids.has(e.day+':'+e.logId))result.push({type:'behavior_activity',behaviorId:b.id,behaviorEntryId:e.id,date:e.day,time:e.time,text:'实际活动 · '+b.name,cat:b.cat,energy:0,minutes:e.minutes,note:e.note});
 return result;
}
function reflectEnergyDay(day,logs=state.log,manualNeutralCount=null){let d=state.rhythm.days[day],entries=energyLedgerOrder(day,logs),known=!!d&&Number.isFinite(d.initial)&&Number.isFinite(d.cap)&&d.cap>0,cap=known?Math.max(1,Math.min(200,d.cap)):null,initial=known?Math.max(0,Math.min(cap,d.initial)):null,adjust=known?Number(d.adjust)||0:null,raw=known?epRound(Math.min(cap,initial+adjust)):null,low=known?Math.min(initial,raw):null,recovery=0,drain=0,calibration=0;for(const l of entries){if(l.type==='energy_calibration')calibration+=l.energy;else if(l.energy>0)recovery+=l.energy;else drain-=l.energy;if(known){raw=epRound(Math.min(cap,raw+l.energy));low=Math.min(low,raw)}}const activityLogs=logs.filter(l=>l.date===day&&['task','focus','energy_event','behavior','behavior_activity'].includes(l.type)&&Number.isFinite(l.energy)&&l.energySource!=='settled');const manualNeutral=manualNeutralCount??reflectManualNeutralLogs(day,day,activityLogs).length;const activityEntries=activityLogs.length+manualNeutral,neutral=activityLogs.filter(l=>l.energy===0).length+manualNeutral,observedEntries=entries.length+neutral;return {day,known,initial,cap,adjust,raw,low,recovery:epRound(recovery),drain:epRound(drain),calibration:epRound(calibration),entries:observedEntries,activityEntries,neutral,checked:!!(d?.checkedAt||d?.notes||d?.season&&d.season!=='auto'),season:/^[0-3]$/.test(String(d?.season))?Number(d.season):null}}
function reflectEnergy(days=7,today=date()){days=days===30?30:7;return reflectEnergyRange(jfrom(jord(today)-days+1),today)}
function reflectEnergyRange(from,today){let n=jord(today),days=n-jord(from)+1,logs=state.log.filter(l=>reflectIn(l.date,from,today)&&Number.isFinite(l.energy)&&l.type!=='behavior_week'),byDay=reflectLogsByDay(logs),neutralByDay=reflectLogsByDay(reflectManualNeutralLogs(from,today,logs)),rows=Array.from({length:days},(_,i)=>{const day=jfrom(n-days+1+i);return reflectEnergyDay(day,byDay.get(day)||[],neutralByDay.get(day)?.length||0)}),known=rows.filter(x=>x.known),sources=new Map();for(const l of logs){if(l.type==='energy_calibration'||l.energy===0)continue;let name=String(l.type==='focus'?focusRecordTitle(l):l.text||'未命名活动').trim()||'未命名活动',v=sources.get(name)||{name,recovery:0,drain:0,recoveryCount:0,drainCount:0};if(l.energy>0){v.recovery+=l.energy;v.recoveryCount++}else{v.drain-=l.energy;v.drainCount++}sources.set(name,v)}let avg=k=>known.length?epRound(known.reduce((s,r)=>s+r[k],0)/known.length):null;return {rows,known:known.length,averageInitial:avg('initial'),averageEnd:avg('raw'),overdraw:known.filter(r=>r.low<0).length,recovery:epRound(rows.reduce((s,r)=>s+r.recovery,0)),drain:epRound(rows.reduce((s,r)=>s+r.drain,0)),sources:[...sources.values()]}}
// Coverage-aware ledger observation. A budget alone is not an observed activity day.
function energyTrendInsight(rows,today=date()){
 const observed=rows.filter(d=>d.day<=today&&d.known&&d.entries>0&&Number.isFinite(d.low)&&Number.isFinite(d.raw));
 const over=observed.filter(d=>d.low<0),complete=observed.filter(d=>d.day<today&&Number.isFinite(d.initial)&&d.initial>0);
 return {observed:observed.length,over:over.map(d=>d.day),complete:complete.length,low:complete.filter(d=>d.raw<=d.initial*.2).map(d=>d.day)};
}
function energyTrendInsightMarkup(rows){
 const x=energyTrendInsight(rows);
 if(!x.observed)return '<p class="muted">暂无同时保存预算和能量流水的日期，暂不判断能量规律。</p>';
 const body='有 '+x.observed+' 天同时保存预算和能量流水，其中 '+x.over.length+' 天账面能量曾低于 0 EP。';
 const remaining=x.complete?'已过去的 '+x.complete+' 个有正起始能量的记录日中，'+x.low.length+' 天记录剩余不超过当日起始能量的20%。':'尚无可比较的已过去日期。';
 return '<section class="journal-card atlas-findings"><h3>能量观察</h3><p>'+esc(body)+'</p><p>'+esc(remaining)+'</p>'+(x.over.length?'<small>超支日期：'+esc(x.over.map(reportDateText).join('、'))+'</small>':'')+'<p><small>仅描述账面记录；今日不计入低剩余比较，缺失不视为零，不代表真实疲劳程度。</small></p></section>';
}
function energyReportForReview(mode='week',metric='minutes'){const context={mode:validReviewPeriod(mode)?mode:'week',metric:reflectMetrics.some(x=>x[0]===metric)?metric:'minutes'};return recordTraceInvoke(recordTraceRegister(()=>energyReport(7,'drain',context),()=>{energyNavState.context=null;periodReview(context.mode,context.metric,'rhythm')},'返回旅程复盘'))}
function energyReport(days=7,key='drain',context=null){if(!arguments.length){energyNavState.context=null;return rhythmPatternReport(7,null,'week')}return rhythmPatternReport(rhythmPeriods.includes(days)?days:7,context)}
const lifeKinds=[['all','全部'],['task','任务'],['focus','专注'],['journey','旅程'],['rhythm','身心'],['energy','能量'],['behavior','行为']];
function lifeMigrate(s){let seen=new Set();s.lifeNotes=(Array.isArray(s.lifeNotes)?s.lifeNotes:[]).filter(n=>n&&Number.isFinite(jord(n.day))&&typeof n.note==='string'&&n.note.trim()).map(n=>{let id=jid(n.id)&&!seen.has(n.id)?n.id:uid();seen.add(id);return {id,day:n.day,title:jtxt(n.title||'随笔',100),note:jtxt(n.note,10000),tags:libraryTagNames(n.tags),cat:Number.isInteger(n.cat)&&n.cat>=0&&n.cat<7?n.cat:null,time:Number.isFinite(n.time)?n.time:null}});if(s.imprintKeywords!==undefined)s.imprintKeywords=imprintKeywordSettings(s.imprintKeywords);if(s.lifeTreasureRefs!==undefined)s.lifeTreasureRefs=lifeTreasureClean(s.lifeTreasureRefs);deepReviewMigrate(s);return s}
function lifeEntries(from=null,to=null,onlyDays=null){const inScope=day=>onlyDays?onlyDays.has(day):from===null||to===null||reflectIn(day,from,to);let rows=[],focus=new Map(state.log.filter(l=>l.type==='focus'&&l.id).map(l=>[l.id,l])),pairs=new Map();for(const p of state.journeys)for(const r of p.records)if(r.focusId)pairs.set(r.focusId,{p,r});function push(e){if(inScope(e.day)&&typeof e.note==='string'&&e.note.trim()&&Number.isFinite(jord(e.day)))rows.push(e)}
 for(const l of state.log){if(!inScope(l.date))continue;if(l.type==='energy_event')push({kind:'energy',id:l.id,day:l.date,time:l.time,title:l.text,note:energyEventNote(l.energyNote),cat:energyEventDuration(l)>0?l.cat:undefined,minutes:energyEventDuration(l),energy:l.energy});if(l.type==='task')push({kind:'task',id:l.id,day:l.date,time:l.time,title:l.text,note:l.note,tags:l.tags,cat:reviewRecordCat(l),minutes:l.minutes,energy:l.energy});if(l.type==='focus'){let pair=pairs.get(l.id);push({kind:pair?'journey':'focus',also:pair?'focus':'',id:l.id,day:l.date,time:l.time,title:pair?pair.p.name:focusRecordTitle(l),journeyKind:pair?'long':'',note:[...new Set([l.note,pair?.r.note].filter(n=>typeof n==='string'&&n.trim()))].join('\n\n'),tags:l.tags,cat:reviewRecordCat(l),minutes:l.minutes,energy:l.energy,estimatedEnergy:l.estimatedEnergy,focusRecord:l,edit:'focus',projectId:pair?.p.id})}}
 for(const p of state.journeys)for(const r of p.records){if(r.focusId&&focus.has(r.focusId))continue;push({kind:'journey',journeyKind:'long',id:r.id,day:r.day,title:p.name,note:r.note,cat:p.cat,minutes:r.minutes,energy:r.energy,projectId:p.id,edit:r.focusId?'none':'journey'})}
 for(const [day,d] of Object.entries(state.rhythm.days)){push({kind:'rhythm',id:day,day,title:'身心状态',note:d.notes,initial:d.initial});push({kind:'journey',journeyKind:'daily',id:'daily-'+day,day,title:'旅程随记',note:d.journeyNote,edit:'daily'})}
 for(const b of state.behaviors||[])for(const e of b.entries)push({kind:'behavior',id:e.id,day:e.day,time:e.time,title:b.name,note:e.note,cat:b.cat,minutes:e.minutes,energy:e.energy,behaviorId:b.id});
 for(const n of state.lifeNotes||[])push({...n,kind:'personal'});
 for(const n of state.periodReviews||[])if(n.saved&&deepReviewBounds(n.kind,n.start))push({id:deepReviewKey(n.kind,n.start),kind:'personal',review:n,day:deepReviewBounds(n.kind,n.start).to,time:n.updated,title:deepReviewTitle(n.kind,n.start),note:deepReviewMarkdown(n),tags:[],cat:null});
 return rows.sort((a,b)=>b.day.localeCompare(a.day)||(b.time||0)-(a.time||0))}
function lifeKindLabel(k){return lifeKinds.find(x=>x[0]===k)?.[1]||'随笔'}
function lifeSourceLabel(e){return e.review?'复盘':e.kind==='journey'?(e.journeyKind==='daily'?'每日旅程':'长期旅程'):lifeKindLabel(e.kind)}
function lifeCardEdit(label,fn,args,icon='pencil'){if(!args.every(x=>typeof x==='string'&&(/^[a-z0-9]+$/i.test(x)||/^\d{4}-\d{2}-\d{2}$/.test(x))))return '';return '<button type="button" class="life-card-edit" aria-label="'+esc(label)+'" title="'+esc(label)+'" onclick="'+fn+'('+args.map(x=>"'"+x+"'").join(',')+')">'+journalIcon(icon)+'</button>'}
// Store stable original-record references only, never duplicate the note.
function lifeTreasureClean(value){
 const map=new Map();for(const v of Array.isArray(value)?value:[]){
  if(!v||!['personal','task','focus','energy_event','daily','rhythm','journey','behavior'].includes(v.type))continue;
  if(['journey','behavior'].includes(v.type)&&!v.parent)continue;
  const ref=recordTraceRef(v.type,v.id,['journey','behavior'].includes(v.type)?v.parent:'');
  if(ref)map.set(JSON.stringify(ref),ref);
 }return [...map.values()];
}
function lifeTreasureRef(e){return e&&!e.review?imprintSource(e):null}
function lifeTreasureHas(e,refs=lifeTreasureClean(state.lifeTreasureRefs)){
 const ref=lifeTreasureRef(e);return !!ref&&refs.some(v=>JSON.stringify(v)===JSON.stringify(ref));
}
function lifeTreasureSet(ref,on){
 const clean=lifeTreasureClean([ref])[0];if(!clean)return false;
 const key=JSON.stringify(clean),previous=state.lifeTreasureRefs,refs=lifeTreasureClean(previous);
 if(on&&(!recordTraceExists(clean)||!lifeEntries().some(e=>JSON.stringify(lifeTreasureRef(e))===key)))return false;
 state.lifeTreasureRefs=refs.filter(v=>JSON.stringify(v)!==key);
 if(on)state.lifeTreasureRefs.push(clean);
 if(save())return true;
 if(previous===undefined)delete state.lifeTreasureRefs;else state.lifeTreasureRefs=previous;
 return false;
}
function lifeTreasureToggle(button,ref,month=''){
 const on=button.getAttribute('aria-pressed')!=='true';
 if(!lifeTreasureSet(ref,on)){toast('未能保存珍藏，请检查存档。');return}
 if(month){const sheet=el('modal').querySelector?.('.sheet'),open=sheet?.querySelector?.('[data-trace-detail=monthly-life-choose]')?.open,scroll=sheet?.scrollTop||0;monthlyLifePortrait(month);const next=el('modal').querySelector?.('.sheet'),details=next?.querySelector?.('[data-trace-detail=monthly-life-choose]');if(details&&open)details.open=true;if(next)next.scrollTop=scroll;return}
 const key=JSON.stringify(ref);
 for(const node of document.querySelectorAll('[data-life-treasure]'))if(node.dataset.lifeTreasure===key){node.setAttribute('aria-pressed',String(on));node.setAttribute('aria-label',on?'取消珍藏':'珍藏手记');node.title=on?'取消珍藏':'珍藏手记'}
}
function lifeTreasureButton(e,month=''){
 const ref=lifeTreasureRef(e);if(!ref||!recordTraceExists(ref))return '';
 const on=lifeTreasureHas(e),label=on?'取消珍藏':'珍藏手记',key=JSON.stringify(ref);
 return '<button type="button" class="life-treasure-button" data-life-treasure="'+esc(key)+'" aria-pressed="'+on+'" aria-label="'+label+'" title="'+label+'" onclick="'+esc('lifeTreasureToggle(this,'+key+','+JSON.stringify(month)+')')+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z"/></svg></button>';
}
function lifeCard(e,highlightTerm='',back=null){
 const label=lifeSourceLabel(e)+(e.also?' · 专注':''),isFocus=e.edit==='focus'||e.kind==='focus',focus=isFocus?e.focusRecord:null;
 const source=e.kind==='journey'?'<span>'+(e.journeyKind==='daily'?'每日':'长期')+'</span>': '<span>'+esc(label)+'</span>';
 const meta=(e.kind==='journey'&&e.also?'<span>专注</span>':'')+(Number.isInteger(e.cat)&&e.cat>=0&&e.cat<7?'<span>'+esc(state.cats[e.cat])+'</span>':'')+(focus?journalInlineMood(focus.focusMood):'');
 const metrics=journalInlineDuration(e.minutes)+(Number.isFinite(e.initial)?'<span class="life-inline-initial">起始 '+esc(jf(e.initial))+' EP</span>':'')+(Number.isFinite(e.energy)||Number.isFinite(e.estimatedEnergy)?journalEnergy(e):'');
 const detail=focus?journalFocusDetail(focus,{showJourney:false}):'';
 let action=e.edit==='daily'?lifeCardEdit('编辑旅程随记','lifeDailyNoteEdit',[e.day]):e.review?lifeCardEdit('编辑复盘','deepReviewEditor',[e.review.kind,e.review.start]):e.kind==='personal'?lifeCardEdit('编辑随笔','lifeNoteForm',[e.id]):e.kind==='task'?lifeCardEdit('编辑想法','editTaskNote',[e.id]):e.edit==='focus'||e.kind==='focus'?lifeCardEdit('编辑专注','focusNoteForm',[e.id]):e.edit==='journey'?lifeCardEdit('编辑学习记录','journeyEditRecord',[e.projectId,e.id]):e.kind==='energy'?lifeCardEdit('编辑能量事件','lifeEnergyEdit',[e.id]):e.kind==='behavior'?lifeCardEdit('查看原记录','behaviorHistory',[e.behaviorId],'sliders'):e.kind==='rhythm'&&Number.isFinite(jord(e.day))?lifeCardEdit('编辑感受','lifeRhythmEdit',[e.day]):'';
 if(typeof back==='function')action=recordTraceOriginal(imprintSource(e),back,'查看原记录','pencil');
 const bookmark=lifeTreasureButton(e);return journalInlineCard(e.title,action,meta,metrics,detail,journalInlineTags(e.tags,'life'),e.note,{tagsWithMeta:true,highlightTerm:typeof highlightTerm==='string'?highlightTerm:'',lifeCompact:true,bookmark,source,afterNote:timeMailThread(e,true)});
}
function lifeEnergyEdit(id){energyEventForm(id,true)}
function lifeDailyNoteSave(day,note){const d=state.rhythm.days[day];if(!validPlanDay(day)||!d||typeof note!=='string'||note.length>1000)return false;const before=JSON.stringify(state);d.journeyNote=note;return saveStateOrRollback(before)}
function lifeDailyNoteEdit(day){const d=state.rhythm.days[day];if(!validPlanDay(day)||!d)return;modal('编辑旅程随记','<p>'+esc(journalDateLabel(day))+'</p><form id="life-daily-note"><textarea name="note" rows="6" maxlength="1000" style="width:100%">'+esc(d.journeyNote||'')+'</textarea><button class="primary full" type="submit">保存随记</button>'+(recordTraceActive()?'':'<button class="ghost full" type="button" onclick="lifeJournal(lifeFilter,lifeJournalPeriod)">返回手记</button>')+'</form>','journal-sheet');el('life-daily-note').onsubmit=e=>{e.preventDefault();if(lifeDailyNoteSave(day,e.target.elements.note.value)){imprintAfterSave('daily',day,()=>{if(!recordTraceBack())lifeJournal(lifeFilter,lifeJournalPeriod);toast('旅程随记已保存。')})}else toast('请检查随记长度。')}}
let lifeFilter='all',lifeQuery='',lifeJournalTag='',lifeJournalLimit=200,lifeJournalPeriod='all';
function lifeJournalSelectTag(tag){const n=libraryTagNames([tag])[0]||'';lifeJournalTag=taskTagKey(lifeJournalTag)===taskTagKey(n)?'':n;lifeFilter='all';lifeQuery='';lifeJournalLimit=200;lifeJournal(lifeFilter,lifeJournalPeriod)}
function lifeJournalClearTag(){lifeJournalTag='';lifeFilter='all';lifeQuery='';lifeJournalLimit=200;lifeJournal(lifeFilter,lifeJournalPeriod)}
function lifeJournalMore(){lifeJournalLimit+=200;lifeJournal(lifeFilter,lifeJournalPeriod)}
function lifeFiltered(){let q=normalizeTaskName(lifeQuery),key=taskTagKey(lifeJournalTag),p=lifeJournalPeriod==='all'?null:imprintBounds(lifeJournalPeriod).p;return lifeEntries().filter(e=>(!p||reflectIn(e.day,p.from,p.to))&&(lifeFilter==='all'||e.kind===lifeFilter||e.also===lifeFilter)&&(!key||libraryTagNames(e.tags).some(n=>taskTagKey(n)===key))&&[e.title,e.note,e.day,lifeSourceLabel(e),lifeKindLabel(e.kind),e.journeyKind==='daily'?'今日随记':'',reflectName(e.cat),...libraryTagNames(e.tags),...imprintCleanTerms(state.imprintRecordKeywords?.[imprintRecordKey(imprintSource(e))])].some(v=>normalizeTaskName(v).includes(q)))}
function lifeJournal(filter,mode='all'){
 if(filter===undefined){imprintOpen('week');return}
 const next=lifeKinds.some(x=>x[0]===filter)?filter:'all',period=imprintPeriods.some(x=>x[0]===mode)||customReviewPeriod(mode)?mode:'all';if(next!==lifeFilter||period!==lifeJournalPeriod)lifeJournalLimit=200;lifeFilter=next;lifeJournalPeriod=period;let rows=lifeFiltered();
 const active=lifeJournalTag?'<div class="focus-active-filter"><button type="button" class="focus-active-tag" onclick="lifeJournalClearTag()" aria-label="取消标签筛选">#'+esc(lifeJournalTag)+' <span aria-hidden="true">×</span></button><button type="button" class="ghost" onclick="lifeJournalClearTag()">清除筛选</button></div>':'';
 const tabs=reflectTabs(imprintTabs,'notes',v=>imprintAction('imprintReport',period==='all'?'month':period,v),'imprint-tabs');
 const select='<div class="review-period-toolbar imprint-toolbar"><label class="review-period-choice'+(customReviewPeriod(period)?' custom-period':'')+'"><select aria-label="统计周期" onchange="lifeJournal(lifeFilter,this.value)">'+[['all','全部时间'],...imprintPeriodOptions(period)].map(([v,n])=>'<option value="'+v+'" '+(v===period?'selected':'')+'>'+n+'</option>').join('')+'</select></label><div class="review-period-dates"><strong>'+ (period==='all'?'全部时间':esc(reportDateRange(imprintBounds(period).p)))+'</strong></div></div>';
 modal('人生手记',select+tabs+journalSearch('life-search',lifeQuery,'搜索手记、标签、日期')+reflectTabs(lifeKinds,lifeFilter,v=>imprintAction('lifeJournal',v,period),'life-journal-tabs')+active+'<div class="journal-toolbar flex between"><small>'+rows.length+' 条手记</small><button class="journal-action" onclick="exportLifeJournal()">'+journalIcon('export')+' 导出当前筛选</button></div><div class="journal-list">'+lifePortraitMemoryGroups(rows.slice(0,lifeJournalLimit),e=>lifeCard(e),{journal:true})+'</div>'+(!rows.length?'<p class="journal-empty">'+(lifeJournalTag||lifeQuery?'没有匹配的手记。':'暂无手记。完成活动并记录感受后，手记会自动汇集。')+'</p>':'')+(rows.length>lifeJournalLimit?'<button type="button" class="ghost full focus-archive-more" onclick="lifeJournalMore()">加载更多 · 已显示 '+lifeJournalLimit+'/'+rows.length+' 条</button>':'')+(imprintReturn?'<button class="ghost full" type="button" onclick="imprintBack()">返回旅程复盘</button>':''),'journal-sheet');el('life-search').onsubmit=e=>{e.preventDefault();lifeQuery=jtxt(new FormData(e.target).get('q'),200);lifeJournalLimit=200;lifeJournal(lifeFilter,lifeJournalPeriod)};
}

/* Local journal word index: document frequency, not sentiment. */
const imprintPeriods=[['week','本周'],['lastweek','上周'],['month','本月'],['lastmonth','上月'],['year','今年'],['lastyear','去年']];
const imprintStop=new Set(('今天 昨天 明天 前天 现在 最近 目前 时候 时间 一天 一次 一下 一点 一些 一个 一种 一会 这样 那样 这个 那个 这些 那些 什么 怎么 为什么 真的 感觉 觉得 认为 知道 发现 其实 还是 只是 但是 而且 因为 所以 如果 虽然 不过 然后 之后 之前 以及 还有 可以 需要 应该 已经 没有 不是 不会 不能 不想 非常 比较 有点 有些 很多 特别 一直 自己 我们 你们 他们 她们 它们 起来 下来 过去 回来 进行 开始 结束 事情 东西 内容 方面 一样 可能 也许 终于 继续 以后 每天 有时候 对于 关于 通过 the a an and or but if so because although while when where what which who why how this that these those it its i me my mine myself we our ours us you your yours he she they them their his her is am are was were be been being have has had do does did done can could would should will shall may might must not no yes very really just only also too more most less much many some any all each every other another such same there here then now today yesterday tomorrow time day days thing things feel felt feeling think thought know get got make made going went want wanted need needed like one two of in on at for to from with by as about into out over up down off after before again still even than ever never').split(/\s+/));
// High precision function words and conversational fragments, never substring-filter meaningful nouns.
const imprintMoreStop=new Set((`都不 都没 都没有 都是 都在 都要 都会 都能 都有 都很 都想 都可以 都已经 也不 也没 也没有 也是 也在 也要 也会 也能 也有 也很 也想 也可以 又不 又没 又是 又在 又要 又会 又有 又想 还不 还没 还是 还有 还在 还要 还会 还想 就不 就没 就是 就在 就要 就会 就能 就有 就想 就好 就可以 并不 并没 并非 并不是 并没有 并不会 不再 不太 不怎么 不知道 不清楚 不一定 不用 不要 不必 不敢 不得 不得不 不仅 不只 不过 不论 无论 无非 未必 未能 未曾 没法 没能 没什么 有没有 是不是 能不能 会不会 要不要 可不可以 好不好 对不对 怎么样 怎么办 怎么说 怎么想 怎样 如何 如此 那么 这么 多么 那些 这些 那边 这边 那里 这里 那儿 这儿 哪里 哪儿 哪些 哪个 各种 每个 每次 每当 每一 每年 每月 每周 每晚 每晚都 这次 那次 上次 下次 此次 此时 此刻 当时 当下 之后 之前 以后 以前 从前 后来 起初 最后 最初 首先 其次 接着 接下来 总之 总是 往往 通常 经常 偶尔 有时 一直 一旦 一般 一定 不断 逐渐 稍微 稍稍 似乎 仿佛 大概 大约 大致 差不多 几乎 至少 至多 甚至 反而 当然 果然 居然 竟然 原来 本来 毕竟 恰好 刚好 正好 正在 刚才 刚刚 刚开始 才会 才能 才是 只要 只有 只会 只想 仅仅 而已 罢了 之类 等等 之中 其中 之内 之外 以外 以内 以上 以下 左右 前后 上下 时候 期间 部分 某些 某个 某种 任何 所有 一切 整个 其他 另外 别的 彼此 相互 大家 人家 别人 有人 无人 本人 我自己 你自己 他自己 她自己 给我 对我 让我 把我 跟我 和我 我的 你的 他的 她的 我是 我想 我会 我也 我都 我就 我还 我在 我不 你是 你想 你会 你也 你都 他也 她也 它也 他们的 我们的 你们的 什么的 之所以 以至于 由于 因此 从而 进而 并且 以及 即使 即便 尽管 哪怕 倘若 假如 若是 无论如何 既然 所谓 可是 然而 同时 否则 尽量 比如 例如 譬如 诸如 具体来说 相对而言 看起来 听起来 说起来 想起来 做起来 说什么 做什么 想什么 的话 的话呢 之于 来说 而言 之下 之上 所有的 好像 有点儿 一点儿 一些些 好多 太多 太少 多了 少了 更加 越来越 越发 更好 最好 最多 最少 挺好 还好 真好 很好 好了 算了 对了 行了 哈哈 哈哈哈 呵呵 嘿嘿 啊啊 嗯嗯 哦哦 啦啦 呢呢 吧吧 哈哈哈哈 isn’t aren’t wasn’t weren’t don’t doesn’t didn’t can’t couldn’t won’t wouldn’t shouldn’t hasn’t haven’t hadn’t i'm you're we're they're he's she's it's that's there's what's i've you've we've they've i'll you'll we'll they'll i'd you'd we'd they'd isn't aren't wasn't weren't don't doesn't didn't can't couldn't won't wouldn't shouldn't hasn't haven't hadn't`).split(/\s+/));
function imprintIsNoise(w){
 if(imprintStop.has(w)||imprintMoreStop.has(w))return true;
 // A segment composed entirely of pronouns, particles, negation or degree markers.
 return /^(?:我|你|他|她|它|咱|们|的|地|得|了|着|过|吗|呢|吧|啊|呀|哦|嘛|啦|么|哈|嗯|都|也|又|还|就|才|只|很|太|更|最|真|挺|不|没|有|是|在|要|能|会|可|将|与|和|及|或|而|并|却|那|这|些|个|一|之|所|其|为|被|把|给|让){2,}$/u.test(w);
}
const imprintPhrases=('专注力 创造力 执行力 恢复力 生命感 意义感 自主感 安全感 归属感 掌控感 幸福感 成就感 松弛感 边界感 自我接纳 自我怀疑 自我观察 自我理解 自我成长 自我关怀 个人空间 自由时间 工作压力 情绪波动 情绪管理 身心状态 精力充沛 身心疲惫 心流 独处 阅读 写作 创造 探索 接纳 焦虑 疲惫 平静 满足 快乐 烦躁 放松 陪伴 自由 成长 教学 备课 运动 家庭 尊巴 散步 游戏 休息 学习 工作 灵感 睡眠 关系 友谊 孤独 无聊 好奇 期待 感恩 勇气 信任 温暖 幸福 生命 生活 兴趣 意义 自主 迷茫 困惑 不安 压力 失落 难过 难受 舒适 充实 安静 自信 精力 记忆 习惯 节律').split(' ').sort((a,b)=>b.length-a.length);
let imprintSegmenter,imprintGraphemes;
function imprintNormalize(text){return String(text||'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'")}
// Map normalized UTF-16 boundaries back to the original note, including emoji,
// compatibility characters and composed accents. Never mark part of a grapheme.
function imprintMappedText(text){
 const raw=String(text||''),normalized=imprintNormalize(raw);
 const build=pieces=>{let n='',at=0,offsets=new Map([[0,0]]);for(const piece of pieces){n+=imprintNormalize(piece);at+=piece.length;offsets.set(n.length,at)}return {n,offsets}};
 let m=build(raw);
 if(m.n!==normalized){
  if(imprintGraphemes===undefined){try{imprintGraphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null}catch{imprintGraphemes=null}}
  m=build(imprintGraphemes?[...imprintGraphemes.segment(raw)].map(x=>x.segment):(raw.match(/\P{M}\p{M}*|\p{M}+/gu)||[]));
 }
 // Context-sensitive lowercase can differ but a matching original slice is
 // still required. If offsets cannot be proven, omit rather than mis-highlight.
 return {raw,normalized,offsets:m.n.length===normalized.length?m.offsets:new Map()};
}
function imprintValidTerm(term){return typeof term==='string'&&(/^[\p{Script=Han}]{2,12}$/u.test(term)||/^[a-z]+(?:['-][a-z]+)*$/.test(term)&&term.length>=2&&term.length<=30)}
function imprintKeywordSettings(value=state.imprintKeywords){
 const clean=v=>[...new Set((Array.isArray(v)?v:[]).filter(x=>typeof x==='string').map(x=>imprintNormalize(x.trim())).filter(imprintValidTerm))].slice(0,200);
 const hidden=clean(value?.hidden),custom=clean(value?.custom).filter(t=>!hidden.includes(t));
 return {custom,hidden};
}
function imprintKeywordSave(oldTerm,newTerm,action='replace'){
 const old=imprintNormalize(String(oldTerm||'').trim()),next=imprintNormalize(String(newTerm||'').trim());
 if(!['replace','hide','restore'].includes(action)||action!=='replace'&&!imprintValidTerm(old)||action==='replace'&&(!imprintValidTerm(next)||old&&!imprintValidTerm(old)))return false;
 const previous=state.imprintKeywords,settings=imprintKeywordSettings(previous),custom=new Set(settings.custom),hidden=new Set(settings.hidden);
 if(action==='restore'){hidden.delete(old);custom.delete(old)}
 else if(action==='hide'){hidden.add(old);custom.delete(old)}
 else{if(old&&old!==next){hidden.add(old);custom.delete(old)}hidden.delete(next);custom.add(next)}
 if(custom.size>200||hidden.size>200)return false;
 state.imprintKeywords={custom:[...custom],hidden:[...hidden]};
 if(save())return true;
 if(previous===undefined)delete state.imprintKeywords;else state.imprintKeywords=previous;
 return false;
}
function imprintSpans(text){
 const {raw,normalized,offsets}=imprintMappedText(text),spans=[],settings=imprintKeywordSettings(),manual=new Set(settings.custom),hidden=new Set(settings.hidden);
 const add=(term,start,end)=>{
  if(hidden.has(term)||(!manual.has(term)&&imprintIsNoise(term))||!imprintValidTerm(term))return;
  const from=offsets.get(start),to=offsets.get(end);
  if(from===undefined||to===undefined||imprintNormalize(raw.slice(from,to))!==term)return;
  spans.push({term,start:from,end:to});
 };
 let han=normalized.replace(/[^\p{Script=Han}]/gu,m=>' '.repeat(m.length));
 if(imprintSegmenter===undefined){try{imprintSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'word'}):null}catch{imprintSegmenter=null}}
 const boundaries=imprintSegmenter?new Set([0,han.length,...[...imprintSegmenter.segment(han)].flatMap(x=>[x.index,x.index+x.segment.length])]):null;
 // Dictionary phrases may join adjacent segments, but never cut through them.
 // E.g. 孤独 + 处境 is not 独处; 独 + 处 may be joined into 独处.
 const candidates=[];
 // User-specified Chinese phrases intentionally override automatic segmentation.
 for(const phrase of settings.custom.filter(t=>/^[\p{Script=Han}]+$/u.test(t)).sort((a,b)=>b.length-a.length)){
  let at=han.indexOf(phrase);while(at>=0){const end=at+phrase.length;add(phrase,at,end);han=han.slice(0,at)+' '.repeat(phrase.length)+han.slice(end);at=han.indexOf(phrase,at+1)}
 }
 for(const phrase of imprintPhrases.filter(t=>!hidden.has(t))){let at=han.indexOf(phrase);while(at>=0){const end=at+phrase.length;if(!boundaries||boundaries.has(at)&&boundaries.has(end))candidates.push({phrase,at,end});at=han.indexOf(phrase,at+1)}}
 candidates.sort((a,b)=>b.phrase.length-a.phrase.length||a.at-b.at);
 for(const {phrase,at,end} of candidates){if(han.slice(at,end)!==phrase)continue;add(phrase,at,end);han=han.slice(0,at)+' '.repeat(end-at)+han.slice(end)}
 if(imprintSegmenter)for(const item of imprintSegmenter.segment(han))if(item.isWordLike)add(item.segment,item.index,item.index+item.segment.length);
 const part=c=>!!c&&/[\p{L}\p{M}\p{N}_]/u.test(c)&&!/\p{Script=Han}/u.test(c);
 for(const m of normalized.matchAll(/[a-z]+(?:['-][a-z]+)*/g)){
  const end=m.index+m[0].length,before=Array.from(normalized.slice(0,m.index)).pop(),after=String.fromCodePoint(normalized.codePointAt(end)||0);
  if(!part(before)&&!part(after))add(m[0],m.index,end);
 }
 return spans.sort((a,b)=>a.start-b.start||b.end-a.end);
}
function imprintTerms(text){return new Set(imprintSpans(text).map(x=>x.term))}
// Per-record keywords are separate from the global extraction dictionary.
function imprintRecordKey(ref){return ref&&['personal','task','focus','energy_event','daily','rhythm','journey','behavior'].includes(ref.type)?JSON.stringify(ref):''}
function imprintManualTerm(v){return typeof v==='string'?imprintNormalize(v.trim()):''}
function imprintManualValid(v){return !!v&&v.length<=30&&/[\p{L}\p{N}]/u.test(v)&&!/[\u0000-\u001f\u007f]/.test(v)}
function imprintCleanTerms(v){return Array.isArray(v)?[...new Set(v.map(imprintManualTerm).filter(imprintManualValid))]:[]}
function imprintRecordOverrides(value=state.imprintRecordKeywords){const out={};if(!value||typeof value!=='object'||Array.isArray(value))return out;for(const [key,terms] of Object.entries(value)){try{const r=JSON.parse(key),clean=recordTraceRef(r.type,r.id,r.parent);if(clean&&imprintRecordKey(clean)===key&&Array.isArray(terms))out[key]=imprintCleanTerms(terms)}catch{}}return out}
// Compare the original note against the last durable save, including legacy confirmed words.
function imprintRecordNote(s,ref){
 const {type,id,parent}=ref;
 if(type==='personal')return s.lifeNotes?.find(n=>n.id===id)?.note||'';
 if(type==='daily'||type==='rhythm')return s.rhythm?.days?.[id]?.[type==='daily'?'journeyNote':'notes']||'';
 if(type==='journey')return s.journeys?.find(p=>p.id===parent)?.records?.find(r=>r.id===id)?.note||'';
 if(type==='behavior')return s.behaviors?.find(b=>b.id===parent)?.entries?.find(e=>e.id===id)?.note||'';
 const l=s.log?.find(l=>l.id===id&&l.type===type);
 if(type==='energy_event')return energyEventNote(l?.energyNote);
 if(type==='focus'){
  let linked;for(const p of s.journeys||[])for(const r of p.records||[])if(r.focusId===id)linked=r.note;
  return [...new Set([l?.note,linked].filter(n=>typeof n==='string'&&n.trim()))].join('\n\n');
 }
 return l?.note||'';
}
function imprintPruneRecordKeywords(){
 if(state.imprintRecordKeywords===undefined)return;
 const out=imprintRecordOverrides(),keys=Object.keys(out);let previous=null;
 if(keys.length&&typeof persistedRaw==='string'){try{previous=JSON.parse(persistedRaw)}catch{}}
 for(const key of keys){
  const ref=JSON.parse(key),note=imprintRecordNote(state,ref),old=previous?.imprintRecordKeywords?.[key];
  if(!recordTraceExists(ref)||!String(note).trim()||Array.isArray(old)&&JSON.stringify(imprintCleanTerms(old))===JSON.stringify(out[key])&&imprintRecordNote(previous,ref)!==note)delete out[key];
 }
 state.imprintRecordKeywords=out;
}
function imprintEntryTerms(e){const key=imprintRecordKey(imprintSource(e)),v=state.imprintRecordKeywords;if(key&&Array.isArray(v?.[key]))return new Set(imprintCleanTerms(v[key]));return imprintTerms(e.note)}
function imprintRecordEntry(ref){const key=imprintRecordKey(ref);return key?lifeEntries().find(e=>imprintRecordKey(imprintSource(e))===key):null}
function imprintSuggestedTerms(e){
 const spans=imprintSpans(e.note).filter(x=>!/(?:没有|并不|不再|从不|不觉得|不|没|无)\s*$/.test(e.note.slice(Math.max(0,x.start-8),x.start)));
 if(e.kind!=='energy')return [...new Set(spans.map(x=>x.term))];
 const feeling=new Set([...imprintPhrases,'寒冷','不适','舒服','开心','生气','紧张','轻松','愉快','疲劳','痛苦']);
 const custom=new Set(imprintKeywordSettings().custom);
 return [...new Set(spans.filter(x=>feeling.has(x.term)||custom.has(x.term)).map(x=>x.term))].slice(0,3);
}
function imprintSaveRecord(ref,terms){const key=imprintRecordKey(ref);if(!key||!imprintRecordEntry(ref)||!Array.isArray(terms))return false;const before=JSON.stringify(state);state.imprintRecordKeywords={...imprintRecordOverrides(),[key]:imprintCleanTerms(terms)};return saveStateOrRollback(before)}
let imprintReviewDraft=null;
function imprintReviewMarkup(){const d=imprintReviewDraft;return d.words.map((w,i)=>'<span class="imprint-review-chip" data-imprint-tone="'+imprintTone(w)+'"><span>'+esc(w)+'</span><button type="button" aria-label="移除 '+esc(w)+'" onclick="imprintReviewRemove('+i+')">×</button></span>').join('')}
function imprintReviewRemove(i){if(!imprintReviewDraft)return;imprintReviewDraft.words.splice(i,1);el('imprint-review-words').innerHTML=imprintReviewMarkup()}
function imprintReviewAdd(){if(!imprintReviewDraft)return false;const input=el('imprint-review-input'),term=imprintManualTerm(input.value);if(!term)return false;if(!imprintManualValid(term)){toast('请输入不超过30字符的关键词');return false}if(!imprintReviewDraft.words.includes(term))imprintReviewDraft.words.push(term);input.value='';el('imprint-review-words').innerHTML=imprintReviewMarkup();return true}
function imprintReviewFinish(accept=true){const d=imprintReviewDraft;if(!d)return false;if(accept&&el('imprint-review-input').value?.trim()&&!imprintReviewAdd())return true;const terms=accept?d.words:d.original;if(!imprintSaveRecord(d.ref,terms)){if(imprintRecordEntry(d.ref)){toast('关键词未保存，原记录已保留。');return true}}imprintReviewDraft=null;d.next();return true}
function imprintAfterSave(type,id,next=()=>closeModal(),parent=''){
 const ref=recordTraceRef(type,id,parent),e=imprintRecordEntry(ref);
 if(!e){const key=imprintRecordKey(ref);if(key&&Object.hasOwn(state.imprintRecordKeywords||{},key)){const before=JSON.stringify(state);delete state.imprintRecordKeywords[key];saveStateOrRollback(before)}next();return false}
 const stored=state.imprintRecordKeywords?.[imprintRecordKey(ref)],words=Array.isArray(stored)?imprintCleanTerms(stored):imprintSuggestedTerms(e);
 imprintReviewDraft={ref,words:[...words],original:[...words],next};
 modal('关键词确认','<div class="imprint-review"><div class="imprint-review-source"><strong>'+esc(e.title)+'</strong><p>'+esc(e.note)+'</p></div><div class="imprint-review-heading"><strong>心灵印记</strong></div><div id="imprint-review-words" class="imprint-review-words">'+imprintReviewMarkup()+'</div><form id="imprint-review-add" class="imprint-review-add"><input id="imprint-review-input" maxlength="30" placeholder="自定义关键词" aria-label="自定义关键词"><button type="submit" aria-label="添加关键词">＋</button></form><button class="primary full" type="button" onclick="imprintReviewFinish(true)">完成</button></div>');
 el('imprint-review-add').onsubmit=ev=>{ev.preventDefault();imprintReviewAdd()};return true
}
function imprintHighlightedNote(note,term){
 const raw=String(note||''),spans=imprintSpans(raw).filter(x=>x.term===term);
 let out='',at=0;
 for(const x of spans){if(x.start<at)continue;out+=esc(raw.slice(at,x.start))+'<mark class="imprint-marker">'+esc(raw.slice(x.start,x.end))+'</mark>';at=x.end}
 return out+esc(raw.slice(at));
}
function imprintPeriodOptions(mode){const custom=customReviewPeriod(mode);return custom?[...imprintPeriods,[mode,custom.label]]:imprintPeriods}
function imprintBounds(mode='month',today=date()){
 const custom=customReviewPeriod(mode,today);if(custom)return {mode,p:custom,previous:reviewPrevious(custom,mode)};
 if(!imprintPeriods.some(x=>x[0]===mode))mode='month';
 let p,previous;
 if(mode==='year'||mode==='lastyear'){
  const year=Number(today.slice(0,4))-(mode==='lastyear'?1:0),from=year+'-01-01',to=mode==='lastyear'?year+'-12-31':today;
  p={from,to,label:mode==='year'?'今年':'去年'};
  const start=(year-1)+'-01-01',end=(year-1)+'-12-31';
  previous={from:start,to:jfrom(Math.min(jord(end),jord(start)+jord(to)-jord(from)))};
 }else{p=reflectPeriod(mode,today);previous=reviewPrevious(p,mode)}
 return {mode,p,previous};
}
function imprintIndex(entries,p){
 const rows=entries.filter(e=>!e.review&&reflectIn(e.day,p.from,p.to)&&typeof e.note==='string'&&e.note.trim()),byTerm=new Map();
 for(const row of rows)for(const term of imprintEntryTerms(row)){if(!byTerm.has(term))byTerm.set(term,[]);byTerm.get(term).push(row)}
 const ranked=[...byTerm].map(([term,notes])=>({term,count:notes.length})).sort((a,b)=>b.count-a.count||a.term.localeCompare(b.term,'zh-CN'));
 return {rows,byTerm,ranked};
}
function imprintData(mode='month',today=date(),entries=lifeEntries()){
 const bounds=imprintBounds(mode,today),current=imprintIndex(entries,bounds.p),prior=imprintIndex(entries,bounds.previous);
 return {...bounds,current,prior};
}
function imprintAction(fn,...args){return esc(fn+'('+args.map(a=>JSON.stringify(a)).join(',')+')')}
const imprintTones=['green','rose','blue','orange','purple','teal'];
function imprintTone(term){
 let hash=2166136261;
 for(const char of imprintNormalize(term))hash=Math.imul(hash^char.codePointAt(0),16777619);
 return imprintTones[((hash^(hash>>>16))>>>0)%imprintTones.length];
}
/* Deterministic circular packing. Measured/estimated boxes never overlap;
 * the virtual viewBox scales with the viewport, without DOM reflow or randomness. */
function imprintCloudLayout(ranked){
 const words=ranked.slice(0,15),max=Math.max(1,...words.map(w=>w.count)),min=Math.min(max,...words.map(w=>w.count)),cx=160,cy=160,radius=150;
 if(!words.length)return [];
 let context=null;try{context=document.createElement('canvas').getContext('2d')}catch{}
 const measure=(term,size)=>{
  if(context){context.font='550 '+size+'px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';return Math.ceil(context.measureText(term).width)+8}
  return Math.ceil(Array.from(term).reduce((n,c)=>n+(/[\p{Script=Han}]/u.test(c)?1:0.83),0)*size)+8;
 };
 const candidates=[];for(let y=-144;y<=144;y+=4)for(let x=-144;x<=144;x+=4){if(x*x+y*y<radius*radius)candidates.push({x:cx+x,y:cy+y,d:x*x+y*y,a:Math.atan2(y,x)})}
 candidates.sort((a,b)=>a.d-b.d||a.a-b.a);
 for(const scale of [1,.93,.86,.79,.72,.65,.58,.51,.44,.37,.30]){
  const placed=[];
  for(const [i,w] of words.entries()){
   const rank=1-i/Math.max(1,words.length-1),relative=max===min?0:Math.sqrt((w.count-min)/(max-min));
   let size=Math.max(7,Math.round((max===min?17+9*rank:15+17*relative+4*rank)*scale));
   while(size>7&&measure(w.term,size)>270)size--;
   const width=measure(w.term,size),height=Math.ceil(size*1.28)+6;
   const spot=candidates.find(c=>{
    if((Math.abs(c.x-cx)+width/2)**2+(Math.abs(c.y-cy)+height/2)**2>radius*radius)return false;
    return placed.every(v=>Math.abs(c.x-v.x)>=(width+v.width)/2+2||Math.abs(c.y-v.y)>=(height+v.height)/2+2);
   });
   if(!spot)break;
   placed.push({...w,size,width,height,x:spot.x,y:spot.y});
  }
  if(placed.length===words.length)return placed;
 }
 // Extremely long words still remain accessible via a readable, centered list.
 return words.map((w,i)=>({...w,size:12,width:Math.min(300,measure(w.term,12)),height:18,x:160,y:25+i*19}));
}
function imprintCloud(r){
 const ranked=r.current.ranked,custom=new Set(imprintKeywordSettings().custom);
 const preferred=[...new Set([...ranked.filter(w=>custom.has(w.term)),...ranked].map(w=>w.term))].slice(0,15);
 const layout=imprintCloudLayout(ranked.filter(w=>preferred.includes(w.term)));
 if(!layout.length)return '<p class="muted imprint-hint">暂未提取到关键词。无需补录。</p>';
 const minY=Math.min(...layout.map(w=>w.y-w.height/2)),maxY=Math.max(...layout.map(w=>w.y+w.height/2)),height=Math.max(104,Math.ceil(maxY-minY+24)),top=(minY+maxY-height)/2;
 const words=layout.map(w=>{const action=imprintAction('imprintDetail',r.mode,w.term,false,30,'imprints');return '<g class="imprint-word" data-imprint-tone="'+imprintTone(w.term)+'" role="button" tabindex="0" aria-label="'+esc(w.term+' · '+w.count+' 篇手记')+'" onclick="'+action+'" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.dispatchEvent(new MouseEvent(\'click\',{bubbles:true}));}"><rect x="'+(w.x-w.width/2)+'" y="'+(w.y-w.height/2)+'" width="'+w.width+'" height="'+w.height+'" rx="5" fill="transparent"/><text x="'+w.x+'" y="'+w.y+'" font-size="'+w.size+'" font-weight="550" text-anchor="middle" dominant-baseline="central" fill="currentColor">'+esc(w.term)+'</text></g>'}).join('');
 return '<div class="imprint-cloud"><svg class="imprint-cloud-svg" viewBox="0 '+top+' 320 '+height+'" role="group" aria-label="关键词云" xmlns="http://www.w3.org/2000/svg">'+words+'</svg></div><p class="imprint-hint">点击词语，重温相关手记</p>';
}
const imprintTabs=[['imprints','印记'],['notes','手记']];
function imprintEntryMarkup(mode,origin,metric='minutes'){
 return '<button type="button" class="ghost imprint-entry" onclick="'+imprintAction('imprintOpen',mode,origin,metric)+'"><span class="imprint-entry-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h6a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H4zM13 8a3 3 0 0 1 3-3h4v12h-4a3 3 0 0 0-3 3M7 9h3M7 12h3M16 9h1"/></svg></span><strong>心灵印记</strong><span class="imprint-entry-arrow" aria-hidden="true">›</span></button>';
}
let imprintReturn=null;
function imprintOpen(mode='month',origin='journal',metric='minutes'){
 imprintReturn=origin==='review'?{mode,metric}:null;imprintReport(mode);
}
function imprintBack(){if(imprintReturn){const {mode,metric}=imprintReturn;imprintReturn=null;periodReview(mode,metric,'overview')}else lifeJournal(lifeFilter,lifeJournalPeriod)}
function imprintKeywordManage(mode='month',term='',tab='imprints'){
 tab='imprints';
 const r=imprintData(mode),settings=imprintKeywordSettings(),selected=settings.hidden.includes(term)?'':term;
 const custom=new Set(settings.custom);
 const detected=[...new Set([selected,...r.current.ranked.map(w=>w.term),...r.prior.ranked.map(w=>w.term)].filter(t=>t&&!custom.has(t)))];
 const group=(label,terms)=>terms.length?'<optgroup label="'+label+'">'+terms.map(t=>'<option value="'+esc(t)+'"'+(t===selected?' selected':'')+'>'+esc(t)+'</option>').join('')+'</optgroup>':'';
 const options='<option value="">新增关键词</option>'+group('自动提取',detected)+group('自定义词',settings.custom);
 const actions='<div class="imprint-keyword-actions"><button type="button" class="ghost" id="imprint-hide-term">移除原关键词</button><button type="button" class="ghost" id="imprint-restore-term"'+(custom.has(selected)?'':' hidden')+'>恢复默认</button></div>';
 modal('关键词管理','<form id="imprint-keyword-form"><label class="field">原关键词<select id="imprint-keyword-selection" name="old">'+options+'</select></label><label class="field">新关键词<input name="next" type="text" maxlength="30" value="'+esc(selected)+'" placeholder="例如：松弛感、自我接纳"></label><p class="muted">支持 2–12 个汉字或英文单词。仅影响未逐条确认的自动提取关键词，按手记原文匹配。</p><button class="primary full" type="submit">保存关键词</button>'+actions+'</form><button class="ghost full" type="button" onclick="'+imprintAction('imprintReport',mode,tab)+'">返回</button>','journal-sheet');
 const form=el('imprint-keyword-form'),selection=el('imprint-keyword-selection'),restore=el('imprint-restore-term');
 selection.onchange=()=>{restore.hidden=!custom.has(selection.value)};
 form.onsubmit=e=>{
  e.preventDefault();
  if(imprintKeywordSave(selection.value,new FormData(form).get('next'))){imprintReport(mode,tab);toast('关键词已更新')}
  else toast('请输入有效关键词');
 };
 el('imprint-hide-term').onclick=()=>{
  if(imprintKeywordSave(selection.value,'','hide')){imprintReport(mode,tab);toast('已移除关键词')}
  else toast('请先选择原关键词');
 };
 restore.onclick=()=>{
  const value=selection.value;
  if(custom.has(value)&&imprintKeywordSave(value,'','restore'))imprintKeywordManage(mode,'',tab);
 };
}
function imprintReport(mode='month',tab='imprints'){
 if(tab==='notes'){lifeJournal(lifeFilter,mode);return}
 if(!imprintTabs.some(x=>x[0]===tab))tab='imprints';
 const r=imprintData(mode),rows=r.current.rows,total=rows.length;
 const chars=rows.reduce((n,row)=>n+Array.from(row.note.replace(/\s/gu,'')).length,0);
 const select='<div class="review-period-toolbar imprint-toolbar"><label class="review-period-choice'+(customReviewPeriod(r.mode)?' custom-period':'')+'"><select aria-label="统计周期" onchange="imprintReport(this.value,\''+tab+'\')">'+imprintPeriodOptions(r.mode).map(([v,n])=>'<option value="'+v+'" '+(v===r.mode?'selected':'')+'>'+n+'</option>').join('')+'</select></label><div class="review-period-dates"><strong>'+esc(reportDateRange(r.p))+'</strong><small>'+total+' 篇 · '+chars.toLocaleString('zh-CN')+' 字符</small></div></div>';
 const tabs=reflectTabs(imprintTabs,tab,v=>imprintAction('imprintReport',r.mode,v),'imprint-tabs');
 const content=imprintCloud(r)+'<div class="imprint-manage-row"><button class="ghost" type="button" onclick="'+imprintAction('imprintKeywordManage',r.mode,'','imprints')+'">关键词管理</button></div>';
 const explanation=tab==='imprints'?'<details class="imprint-explanation"><summary>分析说明</summary><p class="muted">关键词云字号主要反映包含该词的手记篇数，同频词有轻微排版差异；逐条确认的关键词优先于自动提取；全局关键词管理仅影响未确认的自动提取；正文字符数不含空白。只分析手记正文，不包含周期复盘，关联专注与旅程沿用人生手记去重规则。中英文在本机分词，每篇同一词只计一次，不联网、不做情绪判断；分词可能遗漏或误切，旧浏览器中文仅识别本地词表。</p></details>':'';
 modal('人生手记',select+tabs+'<div class="imprint-content">'+content+'</div>'+explanation+(imprintReturn?'<button class="ghost full" type="button" onclick="imprintBack()">返回旅程复盘</button>':''),'journal-sheet');
}
function imprintSource(e){
 if(e.edit==='daily')return recordTraceRef('daily',e.day);
 if(e.edit==='focus'||e.kind==='focus')return recordTraceRef('focus',e.id);
 if(e.edit==='journey')return recordTraceRef('journey',e.id,e.projectId);
 if(e.kind==='journey')return null;
 if(e.kind==='behavior')return recordTraceRef('behavior',e.id,e.behaviorId);
 return recordTraceRef(e.kind==='energy'?'energy_event':e.kind,e.id);
}
function imprintDetail(mode,term,prior=false,limit=30,tab='imprints'){
 tab='imprints';
 const r=imprintData(mode),index=prior?r.prior:r.current,p=prior?r.previous:r.p,rows=index.byTerm.get(term)||[];
 limit=Math.max(30,Math.floor(Number(limit)||30));
 const tone=imprintTone(term);
 const heading='<div class="imprint-detail-heading" data-imprint-tone="'+tone+'"><h3>'+esc(term)+'</h3><small>'+esc(reportDateRange(p))+' · '+rows.length+' 篇相关手记</small></div>';
 const more=rows.length>limit?'<button class="ghost full" type="button" onclick="'+imprintAction('imprintDetail',r.mode,term,prior,limit+30,tab)+'">加载更多 · '+limit+'/'+rows.length+'</button>':'';
 const label='印记';
 const back='<button class="imprint-detail-back ghost" type="button" aria-label="返回'+label+'" onclick="'+imprintAction('imprintReport',r.mode,tab)+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14"/></svg><span>'+label+'</span></button>';
 modal('人生手记','<div class="imprint-detail-nav">'+heading+back+'</div><div class="imprint-manage-row"><button type="button" class="ghost" onclick="'+imprintAction('imprintKeywordManage',r.mode,term,tab)+'">修改关键词</button></div><div class="journal-list" data-imprint-tone="'+tone+'">'+lifePortraitMemoryGroups(rows.slice(0,limit),e=>lifeCard(e,term,()=>imprintDetail(r.mode,term,prior,limit,tab)),{journal:true})+'</div>'+more,'journal-sheet');
}
function lifeSaveNote(id,data){let old=id?state.lifeNotes.find(n=>n.id===id):null;if(id&&!old)return false;let day=data.day,note=String(data.note||'').trim(),title=String(data.title||'').trim().slice(0,100)||'随笔',tags=canonicalTags(data.tags||[]),cat=data.cat===null||data.cat===''?null:Number(data.cat);if(!Number.isFinite(jord(day))||day>date()||!note||note.length>10000||tags.length>12||tags.join('，').length>300||cat!==null&&(!Number.isInteger(cat)||cat<0||cat>6))return false;const before=JSON.stringify(state);rememberTags(tags,old?.tags);let v={day,title,note,tags,cat,time:old?old.time:day===date()?Date.now():null};if(old)Object.assign(old,v);else state.lifeNotes.push({id:uid(),...v});return saveStateOrRollback(before)}
function lifeNoteForm(id,draft){let n=id?state.lifeNotes.find(x=>x.id===id):draft||{day:date(),title:'',note:'',tags:[],cat:null};if(!n)return;modal(id?'编辑随笔':'写一篇随笔','<form id="life-note">'+field('日期','day',n.day,'date','max="'+date()+'"')+'<label class="field">标题（选填）<input name="title" maxlength="100" value="'+esc(n.title)+'"></label><label class="field">归属元素（选填）<select name="cat"><option value="" '+(n.cat===null?'selected':'')+'>不归属</option>'+opts(n.cat)+'</select></label><label class="field">此刻想记录什么？<textarea name="note" rows="7" maxlength="10000" required style="width:100%">'+esc(n.note)+'</textarea></label>'+tagEditor(n,'focus')+editActionBar(id?'lifeDeleteNote(\''+id+'\')':'','删除随笔')+(recordTraceActive()?'':'<button class="ghost full" type="button" onclick="lifeJournal(lifeFilter,lifeJournalPeriod)">返回手记</button>')+'</form>','journal-sheet');el('life-note').onsubmit=e=>{e.preventDefault();let f=e.target.elements,tags=tagEditorValue(e.target,'focus');if(!tags)return;if(lifeSaveNote(id,{day:f.day.value,title:f.title.value,note:f.note.value,cat:f.cat.value,tags})){imprintAfterSave('personal',id||state.lifeNotes.at(-1).id,()=>{if(!recordTraceBack())lifeJournal(lifeFilter,lifeJournalPeriod);toast('随笔已保存。')})}else toast('请检查日期与正文。')}}
function lifeDeleteNote(id){if(!confirm(state.timeMailReplies?.[imprintRecordKey(recordTraceRef('personal',id))]?.length?'删除这篇随笔及其回信？':'删除这篇随笔？'))return;state.lifeNotes=state.lifeNotes.filter(n=>n.id!==id);if(save()&&!recordTraceBack())lifeJournal(lifeFilter,lifeJournalPeriod)}
function lifeRhythmEdit(day){let d=state.rhythm.days[day];if(!d||!Number.isFinite(jord(day)))return;modal('编辑身心感受','<p>'+esc(day)+'</p><form id="life-rhythm"><textarea name="note" rows="5" maxlength="300" style="width:100%">'+esc(d.notes||'')+'</textarea><button class="primary full">保存感受</button></form>');el('life-rhythm').onsubmit=e=>{e.preventDefault();d.notes=jtxt(e.target.elements.note.value,300);d.stateRecordedAt=Date.now();if(save())imprintAfterSave('rhythm',day,()=>{if(!recordTraceBack())lifeJournal(lifeFilter,lifeJournalPeriod)})}}
function lifeMarkdown(rows=lifeFiltered()){return '# 七境 · 人生手记\n\n'+rows.map(e=>'## '+e.day+' · '+e.title+'\n\n来源：'+lifeSourceLabel(e)+(e.also?' / 专注':'')+(Number.isInteger(e.cat)&&e.cat>=0&&e.cat<7?' · '+state.cats[e.cat]:'')+'\n\n'+(libraryTagNames(e.tags).length?'标签：'+libraryTagNames(e.tags).map(n=>'#'+n).join(' ')+'\n\n':'')+e.note+timeMailReplies(e).map(r=>'\n\n> '+r.day+' · 回信\n> '+r.text.replaceAll('\n','\n> ')).join('')+'\n\n').join('')}
function exportLifeJournal(){let u=URL.createObjectURL(new Blob([lifeMarkdown()],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='lifequest-journal-'+date()+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
const reflectionMenuIcons={"portrait":["#78916E","<path d=\"M3 5h6a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H3zM12 8a3 3 0 0 1 3-3h6v12h-6a3 3 0 0 0-3 3M6 9h3m-3 3h3m6-3h3m-3 3h3\"/>"],"review":["#748675","<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18M8 14h8m-8 3h5\"/>"],"atlas":["#9582B5","<path d=\"m6 3-4 6 10 12L22 9l-4-6H6ZM2 9h20M6 3l6 18 6-18\"/>"],"elements":["#A58D61","<path d=\"M21 12a9 9 0 1 1-9-9v9Z\"/><path d=\"M15 3.5a7.5 7.5 0 0 1 5.5 5.5H15Z\"/>"],"journal":["#A38B74","<rect x=\"4\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M2 7h4M2 12h4M2 17h4M9 7h5m-5 4h3\"/><path d=\"m14 18 1-4 5-5 2 2-5 5-3 2Z\" fill=\"var(--paper)\"/>"],"behavior":["#748A91","<path d=\"M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3\"/><path d=\"M3 12s3.3-5 9-5 9 5 9 5-3.3 5-9 5-9-5-9-5Z\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>"],"tasks":["#948B76","<path d=\"m3 6 1.5 1.5L7 4m-4 8 1.5 1.5L7 10m-4 8 1.5 1.5L7 16M10 6h11M10 12h11M10 18h11\"/>"],"focus":["#68958A","<circle cx=\"12\" cy=\"14\" r=\"8\"/><path d=\"M9 2h6m-3 4V2m0 12 3-4m3-3 2-2\"/>"],"rewards":["#B59A62","<ellipse cx=\"10\" cy=\"6\" rx=\"7\" ry=\"3\"/><path d=\"M3 6v4c0 1.7 3.1 3 7 3h1m-8-3v4c0 1.7 3.1 3 7 3h1\"/><ellipse cx=\"16\" cy=\"14\" rx=\"5\" ry=\"2.5\"/><path d=\"M11 14v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4\"/>"]};
function reflectionMenuIcon(key){const [color,shape]=reflectionMenuIcons[key];return '<span class="reflection-menu-icon" style="--reflection-icon-color:'+color+'"><svg data-reflection-icon="'+key+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shape+'</svg></span>'}
function reflectionLinks(){const items=[['review','旅程复盘','periodReview()'],['portrait','生命图谱','monthlyLifePortrait()'],['atlas','个人能量图谱','energyAtlas()'],['journal','人生手记','lifeJournal()'],['behavior','日常观察',"openBehaviorFrom('profile')"],['tasks','活动档案','taskArchive()'],['rewards','奖励流水','rewardLedger()']];return '<div class="reflection-links">'+items.map(([key,label,action])=>'<button type="button" onclick="'+action+'">'+reflectionMenuIcon(key)+'<div><strong>'+label+'</strong></div><b>›</b></button>').join('')+'</div>'}


/* V0.17: read-only period review and personal energy atlas. */
const reviewPeriods=[['week','本周'],['lastweek','上周'],['month','本月'],['lastmonth','上月']];
// Custom modes carry their exact date through every drill-down and tab, never into saved state.
function customReviewPeriod(mode,today=date()){
 const match=typeof mode==='string'&&/^(month|year):(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(mode);
 if(!match||Number(match[2])<1001||(match[1]==='month')!==!!match[3])return null;
 const year=match[2],month=match[3],from=year+(month?'-'+month:'-01')+'-01';
 if(!validPlanDay(from)||from>today)return null;
 const end=month?jfrom(jord(jfrom(jord(from)+32).slice(0,7)+'-01')-1):year+'-12-31';
 return {from,to:end>today?today:end,label:year+'年'+(month?Number(month)+'月':'')};
}
function validReviewPeriod(mode,today=date()){return reviewPeriods.some(x=>x[0]===mode)||!!customReviewPeriod(mode,today)}
function validAtlasPeriod(mode,today=date()){return atlasPeriods.some(x=>x[0]===mode)||!!customReviewPeriod(mode,today)}
function reviewPeriod(mode,today=date()){return customReviewPeriod(mode,today)||reflectPeriod(reviewPeriods.some(x=>x[0]===mode)?mode:'week',today)}
function reviewPeriodKind(mode){return mode.startsWith('year:')?'year':mode.startsWith('month:')||mode.endsWith('month')?'month':'week'}
// Use ordinary year/month fields: Safari's intrinsic native month input can
// overflow a narrow bottom sheet even with width:100%.
function reportPeriodMonthLimit(year,today=date()){
 const y=String(year);if(!/^\d{4}$/.test(y)||Number(y)<1001||y>today.slice(0,4))return 0;
 return y===today.slice(0,4)?Number(today.slice(5,7)):12;
}
function reportPeriodPicker(kind,mode,open,back){
 const current=date(),p=atlasPeriod(mode),month=kind==='month',year=p.from.slice(0,4),selectedMonth=p.from.slice(5,7);
 return recordTraceInvoke(recordTraceRegister(()=>{
  const label=month?'选择月份':'选择年份',yearField='<label class="field">年份<input name="year" type="number" inputmode="numeric" min="1001" max="'+current.slice(0,4)+'" step="1" value="'+year+'" required></label>';
  const monthField=month?'<label class="field">月份<select name="month" required>'+Array.from({length:12},(_,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'"'+(v===selectedMonth?' selected':'')+(i+1>reportPeriodMonthLimit(year,current)?' disabled':'')+'>'+(i+1)+'月</option>'}).join('')+'</select></label>':'';
  modal(label,'<form id="report-period-picker"><div class="report-period-fields'+(month?'':' single')+'">'+yearField+monthField+'</div><button class="primary full" type="submit">查看统计</button><button class="ghost full" type="button" onclick="closeModal()">取消</button></form>');
  const form=el('report-period-picker'),update=()=>{const f=form.elements,limit=reportPeriodMonthLimit(f.year.value);if(!month||!limit)return;for(const option of f.month.options)option.disabled=Number(option.value)>limit;if(Number(f.month.value)>limit||!f.month.value)f.month.value=String(limit).padStart(2,'0')};
  if(month){form.oninput=update;form.onchange=update}
  form.onsubmit=e=>{e.preventDefault();const f=form.elements,next=kind+':'+String(f.year.value)+(month?'-'+String(f.month.value):'');if(!customReviewPeriod(next)){toast('请选择有效的历史月份或年份。');return}recordTraceStack.pop();open(next)};
 },back,'返回统计'));
}
function reviewPrevious(p,mode){
 const days=jord(p.to)-jord(p.from)+1;
 if(mode.startsWith('year:')){const year=Number(p.from.slice(0,4))-1,from=year+'-01-01',end=year+'-12-31';return {from,to:jfrom(Math.min(jord(end),jord(from)+days-1))}}
 if(mode==='week'||mode==='lastweek'){const start=jord(p.from)-7;return {from:jfrom(start),to:jfrom(start+days-1)}}
 const end=jord(p.from)-1,start=jord(jfrom(end).slice(0,7)+'-01');
 return {from:jfrom(start),to:jfrom(Math.min(end,start+days-1))};
}
/* Activity samples retain original EP and duration, never infer unrecorded time. */
const atlasSources=[['all','全部来源'],['subjective','主观反馈'],['estimate','系统估算'],['other','固定或未明']];
const atlasPeriods=[['7days','近7天'],['30days','近30天'],['alltime','全部'],['14days','近14天'],['60days','近60天'],['90days','近90天'],...reviewPeriods];
function atlasPeriod(mode,today=date()){const n=jord(today);if(/^(7|14|30|60|90)days$/.test(mode))return {from:jfrom(n-Number(mode.slice(0,-4))+1),to:today};if(mode==='alltime'){const days=[today,...state.log.map(l=>l.date),...(state.behaviors||[]).flatMap(b=>(b.entries||[]).map(e=>e.day))].filter(d=>typeof d==='string'&&Number.isFinite(jord(d))&&d<=today);return {from:days.sort()[0],to:today}}return reviewPeriod(mode,today)}
const atlasMetrics=[['average','活动反馈'],['gross','分向累计'],['total','净合计'],['per30','每30分钟']];
// Activity feedback is the sole user-facing metric. Legacy report arguments remain readable.
const atlasVisibleMetrics=atlasMetrics.slice(0,1);
function reviewSampleSource(l){
 if(l.type==='energy_event'||l.type==='behavior_activity'||l.type==='behavior')return 'subjective';
 if((l.type==='task'||l.type==='focus'&&(l.journeyId||l.taskSessionFeedbackId===l.id))&&l.energySource!=='estimate'&&l.energyModel===1&&completionFeelings.some(([v])=>v===l.energyFeedbackLevel))return 'subjective';
 if(l.type==='focus'&&l.journeyId||l.type==='task'&&l.energySource==='estimate')return 'estimate';
 return 'other';
}
function reviewSampleKind(l){return ({task:'任务反馈',focus:'专注记录',behavior:'行为记录',behavior_activity:'行为记录',energy_event:'能量事件',investment_xp:'投入经验'})[l.type]||'其他记录'}
function reviewEnergySamples(from,to){
 const logs=state.log.filter(l=>reflectIn(l.date,from,to)&&['task','focus','behavior','behavior_activity','energy_event'].includes(l.type)&&Number.isFinite(l.energy)&&l.energySource!=='settled');
 // Synthetic evidence is read-only and shared by activity and daily reports.
 logs.push(...reflectManualNeutralLogs(from,to,logs));
 return logs.map(l=>{const clock=patternActivityTime(l);return {name:String(l.type==='focus'?focusRecordTitle(l):l.text||'未命名活动').trim()||'未命名活动',cat:reviewRecordCat(l),day:l.date,time:Number.isFinite(l.time)?l.time:null,energy:l.energy,minutes:l.type==='energy_event'?reflectMinutes(energyEventDuration(l)):reflectMinutes(l.taskEnergyMinutes??l.taskSessionFeedbackMinutes??l.minutes),source:reviewSampleSource(l),kind:reviewSampleKind(l),recordType:l.type,note:typeof (l.type==='energy_event'?l.energyNote:l.note)==='string'?(l.type==='energy_event'?l.energyNote:l.note):'',id:typeof l.id==='string'?l.id:'',ref:recordTraceLogRef(l),start:clock.start,at:clock.at,end:clock.end,timeKind:clock.kind}});
}
function reviewEnergyAtlas(from,to,source='all',element='all'){
 const groups=new Map();
 for(const l of reviewEnergySamples(from,to)){
  if(source!=='all'&&l.source!==source)continue;
  if(element!=='all'&&String(l.cat)!==String(element))continue;
  const key=normalizeTaskName(l.name);
  const g=groups.get(key)||{name:l.name,cat:l.cat,cats:[],count:0,total:0,timedCount:0,timedMinutes:0,timedEnergy:0,recovery:0,drain:0,neutral:0,sources:{subjective:0,estimate:0,other:0},samples:[]};
  if(!g.cats.includes(l.cat))g.cats.push(l.cat);if(g.cats.length>1)g.cat=null;
  g.count++;g.total+=l.energy;if(l.energy>0)g.recovery++;else if(l.energy<0)g.drain++;else g.neutral++;
  if(l.minutes>0){g.timedCount++;g.timedMinutes+=l.minutes;g.timedEnergy+=l.energy}g.sources[l.source]++;g.samples.push(l);groups.set(key,g);
 }
 return [...groups.values()].map(g=>({...g,total:epRound(g.total),average:epRound(g.total/g.count),per30:g.timedMinutes?epRound(g.timedEnergy*30/g.timedMinutes):null})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}

function reviewData(mode='week',today=date(),includeAtlas=true){
 mode=validReviewPeriod(mode,today)?mode:'week';
 const p=reviewPeriod(mode,today),previous=reviewPrevious(p,mode),activity=reflectActivityRows(p.from,p.to,true,true),previousActivity=reflectActivityRows(previous.from,previous.to,true,true),current=reflectElements(p.from,p.to,activity),prior=reflectElements(previous.from,previous.to,previousActivity),days=jord(p.to)-jord(p.from)+1;
 const byEnergyDay=reflectLogsByDay(activity.logs),neutralByDay=reflectLogsByDay(reflectManualNeutralLogs(p.from,p.to,activity.logs)),energyDays=Array.from({length:days},(_,i)=>{const day=jfrom(jord(p.from)+i);return reflectEnergyDay(day,byEnergyDay.get(day)||[],neutralByDay.get(day)?.length||0)}),known=energyDays.filter(d=>d.known);
 const logs=activity.logs,atlas=includeAtlas?reviewEnergyAtlas(p.from,p.to):[];
 const focusMinutes=logs.filter(l=>l.type==='focus').reduce((s,l)=>s+reflectMinutes(l.minutes),0),priorFocusMinutes=previousActivity.logs.filter(l=>l.type==='focus').reduce((s,l)=>s+reflectMinutes(l.minutes),0);
 const notes=lifeEntries(p.from,p.to);
 const activityRows=activity.rows,byDay=new Map();for(const row of activityRows){const n=byDay.get(row.day)||0;byDay.set(row.day,n+row.minutes)}
 const daily=energyDays.map(d=>({...d,minutes:byDay.get(d.day)>0?byDay.get(d.day):null})),recordDays=new Set([...logs.map(l=>l.date),...activityRows.map(x=>x.day),...notes.map(n=>n.day),...known.map(d=>d.day)]).size;
 return {mode,p,previous,current,prior,activityRows,previousRows:previousActivity.rows,days,previousDays:jord(previous.to)-jord(previous.from)+1,focusMinutes,priorFocusMinutes,notes,atlas,daily,recordDays,energy:{initial:known.length?epRound(known.reduce((s,d)=>s+d.initial,0)/known.length):null,end:known.length?epRound(known.reduce((s,d)=>s+d.raw,0)/known.length):null,calibration:epRound(energyDays.reduce((s,d)=>s+d.calibration,0)),calibrationCount:logs.filter(l=>l.type==='energy_calibration'&&Number.isFinite(l.energy)).length,known:known.length,overdraw:known.filter(d=>d.low<0).length,recovery:epRound(energyDays.reduce((s,d)=>s+d.recovery,0)),drain:epRound(energyDays.reduce((s,d)=>s+d.drain,0))}};
}
function reviewDelta(current,prior,unit=''){
 const diff=current-prior;return (diff>0?'+':diff<0?'−':'')+jf(Math.abs(diff))+unit;
}
function reviewEnergyText(n){return Number.isFinite(n)?epText(n)+' EP':'—'}
function reviewAtlasSampleCount(g,metric){return metric==='per30'?g.timedCount:g.count}
function reviewAtlasClass(g,metric){const v=g[metric];return v===null||reviewAtlasSampleCount(g,metric)<patternMinimum?'small':v>0?'recovery':v<0?'drain':'neutral'}
// Descriptive feedback distribution; never use estimated EP as personal advice.
function atlasFeedbackProfile(g){
 const values=g.samples.map(x=>x.energy).filter(Number.isFinite).sort((a,b)=>a-b),count=values.length;
 const recovery=values.filter(v=>v>0).length,drain=values.filter(v=>v<0).length,neutral=count-recovery-drain;
 const quantile=p=>{if(!count)return null;const i=(count-1)*p,j=Math.floor(i);return epRound(values[j]+(values[Math.ceil(i)]-values[j])*(i-j))};
 const direction=count<3?'small':recovery/count>=.75?'recovery':drain/count>=.75?'drain':neutral/count>=.75?'neutral':'mixed';
 const label=({small:'样本不足',recovery:'恢复倾向',drain:'消耗倾向',neutral:'多为持平',mixed:'变化不定'})[direction];
 const confidence=count<3?'仅展示记录':count<8?'初步观察':count<20?'近期倾向':'较多记录';
 return {count,recovery,drain,neutral,direction,label,confidence,median:quantile(.5),q1:quantile(.25),q3:quantile(.75)};
}
function atlasFeedbackUniform(p){return p.count>0?(p.recovery===p.count?'恢复':p.neutral===p.count?'持平':p.drain===p.count?'消耗':null):null}
function atlasFeedbackDistribution(g,p=atlasFeedbackProfile(g)){
 const uniform=atlasFeedbackUniform(p);
 if(uniform)return '<small class="atlas-uniform-summary">'+p.count+' 次记录 · 全部'+uniform+'</small>';
 if(!p.count)return '<small>暂无反馈记录</small>';
 const pct=n=>Math.round(n/p.count*100);
 const parts=[['恢复',p.recovery,'#78916e'],['持平',p.neutral,'#a0a0a0'],['消耗',p.drain,'#bd826c']];
 const label=parts.map(([n,v])=>n+' '+v+'/'+p.count+' 次（'+pct(v)+'%）').join(' · ');
 return '<div class="review-share-track" role="img" aria-label="'+esc(label)+'">'+parts.filter(x=>x[1]).map(([n,v,c])=>'<i style="width:'+v/p.count*100+'%;background:'+c+'"></i>').join('')+'</div><div class="pattern-three">'+parts.map(([n,v])=>'<small>'+n+' '+pct(v)+'% · '+v+' 次</small>').join('')+'</div>';
}
function atlasFeedbackRow(g,detail){
 const p=atlasFeedbackProfile(g),uniform=atlasFeedbackUniform(p);
 if(uniform){
  const ep=reviewEnergyText(p.median),tone=p.median>0?'ep-positive':p.median<0?'ep-negative':'';
  const meta=p.count+' 次记录 · 全部'+uniform+(p.direction==='small'?' · 样本不足':'');
  return '<div class="atlas-insight atlas-uniform"><button class="atlas-reading-row" type="button" onclick="'+detail(g)+'"><span class="atlas-reading-name"><strong>'+esc(g.name)+'</strong><small>'+esc(meta)+'</small></span><span class="atlas-reading-metric"><small>中位数</small><strong class="'+tone+'">'+ep+'</strong></span><span class="atlas-reading-arrow" aria-hidden="true"></span></button></div>';
 }
 return '<div class="atlas-insight"><button class="atlas-activity-open" type="button" onclick="'+detail(g)+'"><strong>'+esc(g.name)+'</strong><span aria-hidden="true">›</span></button><small>'+p.count+' 次记录 · '+p.confidence+'</small>'+atlasFeedbackDistribution(g,p)+'<p class="muted">'+(p.direction==='small'?'样本不足 · 已记录变化 '+g.samples.map(x=>reviewEnergyText(x.energy)).join(' / ')+'，暂不判断规律。':p.label+' · 典型变化（中位数） '+reviewEnergyText(p.median))+'</p></div>';
}
function atlasFeedbackCards(groups,filter,detail){
 const buckets=[['recovery','恢复倾向'],['drain','消耗倾向'],['neutral','多为持平'],['mixed','变化不定'],['small','仍在观察的活动']];
 const rows=groups.map(g=>({g,p:atlasFeedbackProfile(g)}));
 return buckets.map(([k,label])=>{
  if(filter!=='all'&&filter!==k&&k!=='small')return '';
  const items=rows.filter(x=>x.p.direction===k&&(filter==='all'||k!=='small'||filter==='small'||(filter==='recovery'?x.g.average>0:filter==='drain'?x.g.average<0:x.g.average===0))).sort((a,b)=>b.p.count-a.p.count||a.g.name.localeCompare(b.g.name,'zh-CN'));
  return items.length?atlasActivityCard(label,k,items.map(x=>atlasFeedbackRow(x.g,detail)).join('')):'';
 }).join('');
}
function atlasElementLabel(g){return g.cats?.length>1?'跨元素 · '+g.cats.map(reflectName).join(' / '):g.cat===7?'未归属七境':reflectName(g.cat)}
function atlasActivityRow(g,action,value,label,note){
 return '<button type="button" class="atlas-reading-row" onclick="'+action+'">'+
  '<span class="atlas-reading-name"><strong>'+esc(g.name)+'</strong><small>'+esc(note)+'</small></span>'+
  '<span class="atlas-reading-metric"><small>'+esc(label)+'</small><strong class="'+(value>0?'ep-positive':value<0?'ep-negative':'')+'">'+reviewEnergyText(value)+'</strong></span>'+
  '<span class="atlas-reading-arrow" aria-hidden="true"></span></button>';
}
function reviewAtlasRows(rows,metric,detail,pending=false){
 const label=({average:'平均每次',total:'净合计',per30:'每30分钟'})[metric];
 return rows.map(g=>{
  const value=g[metric],count=reviewAtlasSampleCount(g,metric);
  const note='记录 '+g.count+' 次'+(metric==='per30'?(count?' · '+count+' 次有时长':' · 没有明确的持续时长'):'')+(pending?' · 样本不足':'');
  return atlasActivityRow(g,detail(g),value,label,note);
 }).join('');
}
function atlasActivityCard(title,tone,rows){
 return '<section class="journal-card atlas-reading-card" data-tone="'+tone+'"><h3>'+title+'</h3>'+
  (rows||'<p class="muted">暂无该方向记录。</p>')+'</section>';
}
function atlasCalibrationMarkup(p,back=null){
 const records=[...new Set(state.log.filter(l=>l.type==='energy_calibration'&&reflectIn(l.date,p.from,p.to)).map(l=>l.date))].flatMap(day=>energyLedgerOrder(day).filter(l=>l.type==='energy_calibration')).sort((a,b)=>(b.time||0)-(a.time||0)),up=epRound(records.reduce((s,l)=>s+Math.max(0,l.energy),0)),down=epRound(records.reduce((s,l)=>s+Math.min(0,l.energy),0));
 return '<details class="journal-card atlas-calibration"><summary><strong>状态校准</strong><span>'+records.length+' 次 · '+reviewEnergyText(epRound(records.reduce((s,l)=>s+l.energy,0)))+'</span></summary><p class="muted">校准是对当前状态的修正，不归属于具体活动，不参与活动排名或恢复消耗统计。</p><div class="reflect-summary atlas-summary"><div><small>上调</small><strong>'+reviewEnergyText(up)+'</strong></div><div><small>下调</small><strong>'+reviewEnergyText(down)+'</strong></div><div><small>净调整</small><strong>'+reviewEnergyText(epRound(up+down))+'</strong></div></div>'+(records.length?records.map(l=>'<div class="statline"><span>'+esc(l.date)+(Number.isFinite(l.time)?' · '+esc(journeyMinute(l.time)):'')+'</span><strong>'+reviewEnergyText(l.energy)+'</strong>'+(/^[a-z0-9]+$/.test(l.id||'')?(back?recordTraceButton(()=>energyCalibrationDetail(l.id),back,'详情'):'<button class="ghost" type="button" onclick="energyCalibrationDetail(\''+l.id+'\')">详情 ›</button>'):'')+'</div>').join(''):'<p class="muted">本期没有校准记录。</p>')+'</details>';
}
function atlasActivityInsights(groups,filter,metric,source,detail,p){
 if(metric!=='average'||source!=='subjective')return '';
 const results=[];
 for(const g of groups){
  if(g.count<2*patternMinimum||filter!=='all'&&reviewAtlasClass(g,'average')!==filter)continue;
  const a=patternActivityAnalysis(g.samples,[],false);
  for(const [kind,rows] of [['时段',a.slots]]){
   const eligible=rows.filter(x=>x.count>=patternMinimum&&Number.isFinite(x.average)).sort((x,y)=>y.average-x.average);
   if(eligible.length<2)continue;
   const hi=eligible[0],lo=eligible[eligible.length-1],gap=epRound(hi.average-lo.average);
   if(gap<2)continue;
   results.push({gap,g,kind,hi,lo});
  }
 }
 const chosen=results.sort((a,b)=>b.gap-a.gap).slice(0,2);
 return chosen.length?'<section class="journal-card atlas-findings"><h3>能量发现</h3>'+chosen.map(x=>'<div class="atlas-insight"><button class="atlas-activity-open" type="button" onclick="'+detail(x.g)+'"><strong>'+esc(x.g.name)+' · '+x.kind+'差异</strong><span aria-hidden="true">›</span></button><p>'+esc(x.hi.label)+' '+reviewEnergyText(x.hi.average)+'（'+x.hi.count+' 次），'+esc(x.lo.label)+' '+reviewEnergyText(x.lo.average)+'（'+x.lo.count+' 次）。</p></div>').join('')+'<small>同一活动的初步对照 · 每组至少3次，相差至少2 EP；不代表因果。</small></section>':'';
}
function atlasDirectionTotals(g,direction){
 const samples=g.samples.filter(x=>direction==='recovery'?x.energy>0:x.energy<0);
 return {count:samples.length,total:epRound(samples.reduce((n,x)=>n+x.energy,0))};
}
function atlasGrossRows(groups,filter,detail){
 const directions=filter==='all'?['recovery','drain']:[filter];
 return directions.map(key=>{
  const rows=groups.map(g=>({g,...atlasDirectionTotals(g,key)})).filter(x=>x.count).sort((a,b)=>Math.abs(b.total)-Math.abs(a.total)||a.g.name.localeCompare(b.g.name,'zh-CN'));
  const max=Math.max(1,...rows.map(x=>Math.abs(x.total)));
  return atlasActivityCard(key==='recovery'?'能量来源':'能量去向',key,rows.map(({g,count,total})=>
   '<button type="button" class="atlas-reading-row atlas-gross-row" onclick="'+detail(g,key)+'"><span class="atlas-reading-name"><strong>'+esc(g.name)+'</strong><span class="pattern-positive-track"><i style="width:'+Math.abs(total)/max*100+'%;background:'+(key==='recovery'?'#8da584':'#bd826c')+'"></i></span></span><span class="atlas-reading-metric"><small>'+count+' 次</small><strong class="'+(key==='recovery'?'ep-positive':'ep-negative')+'">'+reviewEnergyText(total)+'</strong></span><span class="atlas-reading-arrow" aria-hidden="true"></span></button>').join(''));
 }).join('');
}
function atlasGrossSummary(groups){
 const sum=key=>epRound(groups.reduce((n,g)=>n+atlasDirectionTotals(g,key).total,0));
 const recovery=sum('recovery'),drain=sum('drain'),count=groups.reduce((n,g)=>n+g.count,0);
 return '<div class="reflect-summary atlas-summary atlas-gross-summary"><div><small>累计恢复</small><strong class="ep-positive">'+(count?reviewEnergyText(recovery):'—')+'</strong></div><div><small>累计消耗</small><strong class="ep-negative">'+(count?reviewEnergyText(drain):'—')+'</strong></div></div>';
}
function atlasGrossDetail(mode,filter,source,key,direction,element){
 const p=atlasPeriod(mode),g=reviewEnergyAtlas(p.from,p.to,source,element).find(x=>normalizeTaskName(x.name)===key);
 const back=()=>atlasGrossDetail(mode,filter,source,key,direction,element);
 if(!g){modal('活动能量档案','<p class="muted">该活动已无记录。</p><button class="ghost full" onclick="closeModal()">返回个人能量图谱 ›</button>','activity-pattern-sheet');return}
 const rows=g.samples.filter(x=>direction==='recovery'?x.energy>0:direction==='drain'?x.energy<0:x.energy===0).sort((a,b)=>b.day.localeCompare(a.day)||(b.at??b.time??0)-(a.at??a.time??0));
 const label=direction==='recovery'?'累计恢复':direction==='drain'?'累计消耗':'持平记录';
 const value=epRound(rows.reduce((n,x)=>n+x.energy,0));
 const footer='<button class="ghost full" onclick="'+(recordTraceActive()?'closeModal()':"energyAtlas('"+mode+"','"+filter+"','gross','"+source+"')")+'">返回个人能量图谱 ›</button>';
 modal('活动能量档案','<div class="pattern-identity"><h3>'+esc(g.name)+'</h3><small>'+esc(reportDateRange(p))+' · '+esc(atlasElementLabel(g))+'</small></div><div class="reflect-summary atlas-summary"><div><small>'+label+'</small><strong>'+reviewEnergyText(value)+'</strong></div><div><small>记录次数</small><strong>'+rows.length+' 次</strong></div></div>'+patternSection('原始记录',rows.slice(0,3).map(x=>patternSampleRow(x,back)).join('')||'<p class="muted">该方向暂无记录。</p>')+(rows.length>3?'<details class="journal-card atlas-calibration" data-trace-detail="atlas-gross-older"><summary><strong>其余记录</strong><span>'+(rows.length-3)+' 条</span></summary>'+rows.slice(3).map(x=>patternSampleRow(x,back)).join('')+'</details>':'')+footer,'activity-pattern-sheet');
}
let atlasFiltersOpen=false,atlasMoreOpen=false;
function atlasRememberFilters(node){if(node.isConnected)atlasFiltersOpen=node.open}
function atlasRememberMore(node){if(node.isConnected)atlasMoreOpen=node.open}
function energyAtlas(mode='week',filter='all',metric='gross',source=metric==='gross'?'all':'subjective'){
 if(!arguments.length){energyNavState.context=null;energyNavState.element='all';}
 mode=validAtlasPeriod(mode)?mode:'30days';filter=['all','recovery','drain','neutral','small'].includes(filter)?filter:'all';metric=atlasMetrics.some(x=>x[0]===metric)?metric:'gross';source=atlasSources.some(x=>x[0]===source)?source:'subjective';
 if(metric==='gross'&&!['all','recovery','drain','neutral'].includes(filter))filter='all';
 energyNavState.activity=[mode,filter,metric,source];energyNavState.mode=mode;energyNavState.tab='activity';
 const p=atlasPeriod(mode),groups=reviewEnergyAtlas(p.from,p.to,source,energyNavState.element),baseMetric=metric==='gross'?'average':metric,stable=groups.filter(g=>reviewAtlasClass(g,baseMetric)!=='small'),small=groups.filter(g=>reviewAtlasClass(g,baseMetric)==='small');
 const recovery=stable.filter(g=>g[baseMetric]>0).sort((a,b)=>b[baseMetric]-a[baseMetric]),drain=stable.filter(g=>g[baseMetric]<0).sort((a,b)=>a[baseMetric]-b[baseMetric]),neutral=stable.filter(g=>g[baseMetric]===0),events=groups.reduce((sum,g)=>sum+g.samples.filter(x=>x.recordType==='energy_event').length,0),samples=groups.reduce((sum,g)=>sum+g.count,0);
 const pending=small.filter(g=>filter==='all'||filter==='small'||(g[baseMetric]!==null&&(filter==='recovery'?g[baseMetric]>0:filter==='drain'?g[baseMetric]<0:filter==='neutral'&&g[baseMetric]===0)));
 const call=(m,f,k,s)=>"energyAtlas('"+m+"','"+f+"','"+k+"','"+s+"')",detail=g=>"recordTraceInvoke("+recordTraceRegister(()=>energyAtlasDetail(mode,filter,metric,source,groups.indexOf(g)),()=>energyAtlas(mode,filter,metric,source),'返回个人能量图谱')+")";
 if(metric==='gross'){
  const element=energyNavState.element,root=()=>{energyNavState.element=element;energyAtlas(mode,filter,metric,source)},open=(g,key)=>"recordTraceInvoke("+recordTraceRegister(()=>atlasGrossDetail(mode,filter,source,normalizeTaskName(g.name),key,element),root,'返回个人能量图谱')+")";
  const directions=[['all','全部'],['recovery','恢复'],['drain','消耗'],['neutral','持平']];
  const controls='<details class="atlas-filter-fold" '+(atlasFiltersOpen?'open ':'')+'ontoggle="atlasRememberFilters(this)"><summary><span>'+esc(atlasSources.find(x=>x[0]===source)[1])+' · '+esc(element==='all'?'全部元素':reflectName(Number(element)))+(filter==='all'?'':' · '+esc(directions.find(x=>x[0]===filter)[1]))+'</span><strong>筛选 ›</strong></summary><div class="atlas-controls"><label class="atlas-source-label">数据来源<select onchange="energyAtlas(\''+mode+'\',\''+filter+'\',\'gross\',this.value)">'+atlasSources.map(([k,n])=>'<option value="'+k+'" '+(source===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+atlasElementSelect()+'</div>'+reportSegments(directions,filter,v=>call(mode,v,metric,source),'report-filters')+'</details>';
  const neutral=groups.filter(g=>g.neutral).map(g=>atlasActivityRow(g,open(g,'neutral'),0,'持平',g.neutral+' 次记录')).join('');
  const cards=(filter==='neutral'?'':atlasGrossRows(groups,filter,open))+((filter==='all'||filter==='neutral')&&neutral?'<details class="journal-card atlas-calibration"><summary><strong>持平活动</strong><span>'+groups.reduce((n,g)=>n+g.neutral,0)+' 次</span></summary>'+neutral+'</details>':'');
  modal('个人能量图谱',energyAtlasPeriodMenu(mode,p)+patternEnergyTabs('activity')+atlasGrossSummary(groups)+controls+'<div class="atlas-reading-list" aria-label="活动能量分布">'+(groups.length?cards:'<p class="muted">当前周期与筛选下暂无活动能量记录。</p>')+'</div><details class="atlas-calibration"><summary><strong>统计口径</strong></summary><p class="muted">同名活动按原始记录合并，分别累计正负 EP，单次记录也计入。明确持平可查看；缺失 EP、状态校准和已结算的重复反馈不计。原始 EP 包含上限溢出，固定值和系统估算不代表真实生理能量。</p></details>'+energyBackMarkup(),'atlas-report-sheet');
  return;
 }

 const info=metric==='gross'?'分别合计正负 EP；同一活动可出现在两个方向，单次记录也会计入累计。':metric==='average'?(source==='subjective'?'按实际主观反馈的恢复、持平、消耗次数观察活动倾向。':'固定值与估算仅用于核对记录，不代表实际感受。'):metric==='total'?'同名活动的正负 EP 相抵后，净恢复或净消耗多少。':'仅按有明确时长的记录折算，时间点事件不计入。';
 const directionTabs=[['all','全部'],['recovery','恢复'],['drain','消耗'],...(metric==='gross'?[]:[['neutral','持平']])];
 const feedbackView=metric==='average'&&source==='subjective';
 const directionLabel=filter==='all'?'':' · '+(directionTabs.find(x=>x[0]===filter)?.[1]||'样本不足');
 const controls='<details class="atlas-filter-fold" '+(atlasFiltersOpen?'open ':'')+'ontoggle="atlasRememberFilters(this)">'+
  '<summary><span>'+esc(atlasSources.find(x=>x[0]===source)[1])+' · '+esc(energyNavState.element==='all'?'全部元素':reflectName(Number(energyNavState.element)))+directionLabel+'</span><strong>筛选 ›</strong></summary>'+
  '<div class="atlas-controls"><label class="atlas-source-label">数据来源<select onchange="energyAtlas(\''+mode+'\',\''+filter+'\',\''+metric+'\',this.value)">'+atlasSources.map(([k,n])=>'<option value="'+k+'" '+(source===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+atlasElementSelect()+'</div>'+
  reportSegments(directionTabs,filter,v=>call(mode,v,metric,source),'report-filters')+'</details>';
 const section=(rows,label,tone)=>rows.length?atlasActivityCard(label,tone,reviewAtlasRows(rows,baseMetric,detail)):'';
 const regular=(filter==='all'||filter==='recovery'?section(recovery,'恢复精力','recovery'):'')+
  (filter==='all'||filter==='drain'?section(drain,'消耗精力','drain'):'')+
  (filter==='all'||filter==='neutral'?section(neutral,'能量持平','neutral'):'');
 const pendingRows=metric!=='gross'&&pending.length?reviewAtlasRows(pending,baseMetric,detail,true):'';
 const cards=metric==='gross'?atlasGrossRows(groups,filter,detail):regular||
  (pendingRows?atlasActivityCard('仍在观察的活动','neutral',pendingRows):'<p class="muted">当前周期与筛选下暂无活动能量记录。</p>');
 const summary='<div class="atlas-more-summary"><h4>记录概况</h4><small>'+groups.length+' 种活动 · '+samples+' 条记录</small></div>'+
  '<p class="atlas-event-count">至少有 3 次'+(baseMetric==='per30'?'时长':'')+'记录的活动 '+stable.length+' 种 · 能量事件 '+events+' 次</p>';
 const feedbackCards=feedbackView?atlasFeedbackCards(groups,filter,detail):'';
 const active=metric==='average'?'':'<small>'+atlasMetrics.find(x=>x[0]===metric)[1]+'</small>';
 const more='<details class="journal-card atlas-more" '+(atlasMoreOpen?'open ':'')+'ontoggle="atlasRememberMore(this)">'+
  '<summary><strong>更多统计</strong>'+active+'<span class="atlas-reading-arrow" aria-hidden="true"></span></summary>'+
  (metric==='average'?'':reportSegments(atlasVisibleMetrics,metric,v=>call(mode,filter,v,source),'report-metrics'))+
  '<p class="muted atlas-method">'+info+'</p>'+summary+
  ''+
  (!feedbackView&&regular&&pendingRows?'<section class="atlas-pending"><h4>仍在观察的活动</h4>'+pendingRows+'</section>':'')+
  atlasActivityInsights(groups,filter,metric,source,detail,p)+
  '<details class="atlas-calibration"><summary><strong>数据来源与统计口径</strong></summary><p class="muted">同名活动合并；所有展示均遵循当前来源与元素筛选。明确 0 EP 计入，缺失 EP 不计。能量为原始变化，包含上限溢出。至少有 3 次主观反馈才描述倾向；固定值与系统估算不代表真实感受。</p></details></details>';
 modal('个人能量图谱',energyAtlasPeriodMenu(mode,p)+patternEnergyTabs('activity')+controls+
  '<div class="atlas-reading-list" aria-label="活动能量分布">'+(feedbackView?'<p class="muted">按主观反馈的恢复、持平与消耗次数归类，至少3次才描述倾向；单一方向达到75%为主导，其余为变化不定。不预测未来。</p>'+(feedbackCards||'<p class="muted">当前周期与筛选下暂无活动能量记录。</p>'):cards)+'</div>'+more+
  energyBackMarkup(),'atlas-report-sheet');
}
function atlasHistoryChart(samples){
 const rows=samples.slice(0,30).reverse(),max=Math.max(1,...rows.map(l=>Math.abs(l.energy))),step=280/Math.max(1,rows.length),w=Math.min(22,step*.62),average=rows.reduce((s,l)=>s+l.energy,0)/Math.max(1,rows.length);
 if(!rows.length)return '';
 return '<svg class="atlas-history-chart" viewBox="0 0 320 150" role="img" aria-label="最近'+rows.length+'次能量变化">'+[-1,0,1].map(k=>'<line x1="30" x2="310" y1="'+(68-k*48)+'" y2="'+(68-k*48)+'" stroke="currentColor" opacity="'+(k===0?.3:.09)+'"/><text x="24" y="'+(71-k*48)+'" text-anchor="end" font-size="9" fill="currentColor">'+jf(k*max)+'</text>').join('')+'<line x1="30" x2="310" y1="'+(68-average/max*48)+'" y2="'+(68-average/max*48)+'" stroke="#78916e" stroke-dasharray="4 3"/>'+rows.map((l,i)=>{const x=30+step*(i+.5),h=Math.abs(l.energy)/max*48;return '<rect x="'+(x-w/2)+'" y="'+(l.energy>=0?68-h:68)+'" width="'+w+'" height="'+Math.max(1,h)+'" rx="2" fill="'+(l.energy>=0?'#78916e':'#bd826c')+'"><title>'+esc(l.day+' · '+reviewEnergyText(l.energy))+'</title></rect>'+((rows.length<=8||i===0||i===rows.length-1)?'<text x="'+x+'" y="140" text-anchor="middle" font-size="9" fill="currentColor">'+esc(l.day.slice(5))+'</text>':'')}).join('')+'</svg><small>最近 '+rows.length+' 次 · 虚线为图中样本平均</small>';
}
function patternGroupRows(rows){
 const scale=Math.max(1,...rows.map(r=>Math.abs(r.average??0)));
 return rows.map(r=>'<div class="pattern-row"><div class="pattern-row-head"><div><strong>'+esc(r.label)+'</strong><small>'+esc(r.detail)+'</small></div><small>'+r.count+' 次'+(r.count>0&&r.count<patternMinimum?' · 样本少':'')+'</small><strong class="'+(r.average>0?'ep-positive':r.average<0?'ep-negative':'')+'">'+reviewEnergyText(r.average)+'</strong></div>'+(r.average===null?'':'<div class="review-energy-track" aria-hidden="true"><i style="left:'+(r.average<0?50-Math.abs(r.average)/scale*50:50)+'%;width:'+Math.abs(r.average)/scale*50+'%;background:'+(r.average<0?'#bd826c':'#78916e')+'"></i></div>')+'</div>').join('');
}
function patternObservationText(s){
 if(s.count<patternMinimum)return '已有 '+s.count+' 次记录，样本不足，继续观察。';
 const n=Math.max(s.recovery,s.neutral,s.drain),label=s.recovery===n?'恢复':s.drain===n?'消耗':'持平';
 return (n>s.count/2?'记录中较多出现'+label+'（'+n+'/'+s.count+' 次）。':'记录的变化方向较分散。')+' 仅描述已记录样本。';
}
function patternSampleRow(l,back=null){
 const time=l.timeKind==='range'&&Number.isFinite(l.start)&&Number.isFinite(l.end)?journeyMinute(l.start)+'–'+journeyMinute(l.end):l.timeKind==='point'&&Number.isFinite(l.at)?journeyMinute(l.at):'';
 return '<div class="atlas-sample"><div class="flex between"><strong>'+esc(l.day)+(time?' · '+esc(time):'')+'</strong><strong class="'+(l.energy>0?'ep-positive':l.energy<0?'ep-negative':'')+'">'+reviewEnergyText(l.energy)+'</strong></div><small>'+esc(l.kind)+' · '+esc(atlasSources.find(x=>x[0]===l.source)[1])+' · '+(l.minutes>0?jf(l.minutes)+' 分钟':'未记录时长')+'</small>'+(l.note?'<p>'+esc(l.note)+'</p>':'')+(back?recordTraceOriginal(l.ref,back):'')+'</div>';
}
// Activity portrait reuses the investment ledger; feedback and time are separate denominators.
function activityPortraitData(name,from,to,element='all'){
 const key=reflectInvestmentKey(name),match=r=>reflectInvestmentKey(r.name)===key&&(element==='all'||String(r.cat)===String(element));
 const rows=reflectActivityRows(from,to,true,true).rows.filter(r=>match(r));
 const timed=rows.filter(r=>r.minutes>0),activityDays=new Set(rows.filter(r=>r.source!=='energy_event'||r.minutes>0).map(r=>r.day));
 const feedback=reviewEnergySamples(from,to).filter(r=>r.source==='subjective'&&match(r));
 const feedbackDays=new Set(feedback.map(r=>r.day)),days=new Set([...activityDays,...feedbackDays]);
 const weekdays=Array(7).fill(0);for(const d of activityDays){const w=(new Date(d+'T12:00:00').getDay()+6)%7;weekdays[w]++}
 return {minutes:timed.reduce((n,r)=>n+r.minutes,0),timedCount:timed.length,activityDays:activityDays.size,feedbackDays:feedbackDays.size,recordDays:days.size,weekdays,first:[...days].sort()[0]||null,last:[...days].sort().at(-1)||null,rows:timed,feedback};
}
function activityPortraitMarkup(name,from,to,element,back){
 const p=activityPortraitData(name,from,to,element),max=Math.max(1,...p.weekdays),labels=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const chart=p.activityDays?'<div class="activity-portrait-week" role="img" aria-label="'+esc(labels.map((n,i)=>n+' '+p.weekdays[i]+' 天').join(' · '))+'" style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:12px 0 6px">'+labels.map((n,i)=>'<div style="display:grid;gap:4px;text-align:center"><small>'+p.weekdays[i]+'</small><div style="height:36px;display:flex;align-items:end;justify-content:center"><i style="display:block;width:65%;height:'+100*p.weekdays[i]/max+'%;background:var(--green);opacity:.65;border-radius:3px"></i></div><small>'+n+'</small></div>').join('')+'</div>':'<p class="muted">暂无独立活动记录，能量时间点不计入活动频率。</p>';
 const detail=p.rows.length?'<details class="atlas-calibration" data-trace-detail="portrait-investment"><summary><strong>投入记录</strong><span>'+p.timedCount+' 条</span></summary>'+recordTraceRowsMarkup(p.rows.map(r=>({...r,label:({task:'任务',focus:'专注',journey:'长期旅程',activity:'行为',energy_event:'能量事件'})[r.source]||'活动',value:reviewActivityDuration(r.minutes)})),back)+'</details>':'';
 return '<section class="journal-card"><h3>活动画像 · 投入与频率</h3><div class="reflect-summary"><div><small>已记录投入</small><strong>'+(p.timedCount?reviewActivityDuration(p.minutes):'未记录')+'</strong></div><div><small>活动记录日</small><strong>'+p.activityDays+' 天</strong></div><div><small>主观反馈日</small><strong>'+p.feedbackDays+' 天</strong></div></div>'+chart+'<small>按选定周期统计；活动记录日和反馈日可能重叠，不相加。未记录不代表没有活动。仅合并规范化后同名的记录，不推断同义词。</small>'+detail+'</section>';
}
function energyAtlasDetail(mode='month',filter='all',metric='average',source='subjective',index=0){
 if(!validAtlasPeriod(mode)||!['all','recovery','drain','neutral','small'].includes(filter)||!atlasMetrics.some(x=>x[0]===metric)||!atlasSources.some(x=>x[0]===source)||!Number.isInteger(index)||index<0)return;
 const p=atlasPeriod(mode),g=reviewEnergyAtlas(p.from,p.to,source,energyNavState.element)[index];if(!g)return;
 const key=normalizeTaskName(g.name),element=energyNavState.element,back=()=>{energyNavState.element=element;const groups=reviewEnergyAtlas(p.from,p.to,source,element),i=groups.findIndex(x=>normalizeTaskName(x.name)===key);if(i>=0)energyAtlasDetail(mode,filter,metric,source,i);else energyAtlas(mode,filter,metric,source)};
 const footer='<button class="ghost full" onclick="'+(recordTraceActive()?'closeModal()':"energyAtlas('"+mode+"','"+filter+"','"+metric+"','"+source+"')")+'">返回个人能量图谱 ›</button>';
 activityPortraitDetail(g,p,element,source,back,footer);
}
function activityPortraitDetail(g,p,element,source,back,footer='',title='活动能量档案',leading=''){
 const rows=g.samples.slice().sort((a,b)=>b.day.localeCompare(a.day)||(b.at??b.time??0)-(a.at??a.time??0)),a=patternActivityAnalysis(rows,[],false),st=a.stats;
 const tone=v=>v>0?'ep-positive':v<0?'ep-negative':'',pct=n=>jf(n/g.count*100)+'%';
 const identity='<div class="pattern-identity"><h3>'+esc(g.name)+'</h3><small>'+esc(atlasElementLabel(g))+' · '+reportDateRange(p)+' · '+esc(atlasSources.find(x=>x[0]===source)[1])+'</small></div>';
 const profile=atlasFeedbackProfile(g);
 const summary=source==='subjective'?'<section class="journal-card atlas-findings"><div class="flex between"><h3>'+profile.label+'</h3><small>'+profile.count+' 次 · '+profile.confidence+'</small></div>'+atlasFeedbackDistribution(g,profile)+'<p class="muted">'+(profile.direction==='small'?'样本不足，暂不判断规律。':'典型变化（中位数） '+reviewEnergyText(profile.median)+' · 中间50%样本 '+reviewEnergyText(profile.q1)+' 至 '+reviewEnergyText(profile.q3))+'</p><small>仅描述已记录的主观反馈，不代表未来效果。</small></section>':'<div class="reflect-summary atlas-summary"><div><small>单次平均能量变化</small><strong class="'+tone(g.average)+'">'+reviewEnergyText(g.average)+'</strong></div><div><small>记录次数</small><strong>'+g.count+' 次</strong></div></div>';
 const recent=rows.slice(0,3),older=rows.slice(recent.length);
 const records=patternSection('最近记录',recent.map(l=>patternSampleRow(l,back)).join(''));
 const extra='<div class="pattern-mini-stats"><span>累计 <strong>'+reviewEnergyText(g.total)+'</strong></span>'+(source==='subjective'?'':'<span>恢复占比 <strong>'+pct(g.recovery)+'</strong></span>') +'</div>';
 const history='<div class="journal-card"><h3>历次能量变化</h3>'+atlasHistoryChart(rows)+'</div>';
 const stability='<div class="journal-card"><h3>变化与稳定性</h3><div class="pattern-three pattern-values">'+(source==='subjective'?[['最低',st.min],['最高',st.max]]:[['最低',st.min],['中位数',st.median],['最高',st.max]]).map(([n,v])=>'<div><small>'+n+'</small><strong class="'+tone(v)+'">'+reviewEnergyText(v)+'</strong></div>').join('')+'</div><p class="muted">'+patternObservationText(st)+'</p></div>';
 const timing='<div class="journal-card"><div class="flex between"><h3>不同时段的能量变化</h3><small>'+a.timedCount+'/'+g.count+' 次</small></div>'+patternGroupRows(a.slots)+'<small>按真实开始时间或手动时间点归类；'+(g.count-a.timedCount)+' 次没有明确钟点。</small></div>';
 const archive=older.length?'<details class="atlas-calibration" data-trace-detail="activity-energy-older"><summary><strong>其余活动记录</strong><span>'+older.length+' 条</span></summary>'+older.map(l=>patternSampleRow(l,back)).join('')+'</details>':'';
 const sources='<details class="atlas-calibration" data-trace-detail="activity-energy-sources"><summary><strong>数据来源与口径</strong><span>'+g.count+' 次</span></summary><p class="muted">'+atlasSources.slice(1).map(([k,n])=>n+' '+g.sources[k]+' 次').join(' · ')+'</p><small>系统估算与固定值不代表真实感受；可用图谱主观反馈筛选。明确时长样本 '+g.timedCount+' 次（'+jf(g.timedMinutes)+' 分钟）。至少3次才参与排名；子组样本少于3次不做规律判断。关联不等于因果。</small></details>';
 const more='<details class="journal-card atlas-more" data-trace-detail="activity-energy-more"><summary><strong>更多统计</strong><span class="atlas-reading-arrow" aria-hidden="true"></span></summary>'+archive+extra+history+stability+timing+sources+'</details>';
 modal(title,identity+leading+summary+activityPortraitMarkup(g.name,p.from,p.to,element,back)+records+more+footer,'activity-pattern-sheet');
}

function reviewDailyEnergyLabel(d,today=date()){
 const saved=state.rhythm.days[d.day],confirmed=d.known&&Number.isFinite(saved?.checkedAt)&&date(saved.checkedAt)===d.day;
 const initial=confirmed?'起始 '+jf(d.initial)+' EP':'起始未确认';
 const remaining=d.known&&d.entries>0&&d.day<today?'剩余 '+jf(d.raw)+' EP':d.day===today&&d.known&&d.entries>0?'今日尚未结束':'剩余未记录';
 return !d.known&&!d.entries?'能量未记录':initial+' · '+remaining;
}
function reviewDailyTrend(r,compact=true,metric='minutes'){
 const rows=r.daily,max=Math.max(1,...rows.map(d=>d.minutes||0)),bar='<div class="review-daily-bars" role="img" aria-label="每日已记录投入时长，缺失不视为零">'+rows.map(d=>'<div class="review-daily-bar" title="'+esc(d.day+' · '+(d.minutes===null?'未记录时长':jf(d.minutes)+' 分钟'))+'"><i class="'+(d.minutes===null?'missing':'')+'" style="height:'+(d.minutes===null?0:Math.max(3,d.minutes/max*100))+'%"></i></div>').join('')+'</div><div class="review-daily-labels"><small>'+r.p.from.slice(5)+'</small><small>'+r.p.to.slice(5)+'</small></div>';
 return '<div class="journal-card"><h3>每日趋势</h3><small>已记录投入 · '+rows.filter(d=>d.minutes!==null).length+'/'+r.days+' 天有时长</small>'+(rows.some(d=>d.minutes!==null)?bar:'<p class="muted">本期暂无明确时长记录。</p>')+'<small>空白表示没有时长记录，不代表没有行动。</small>'+'<details class="garden-archive"><summary>逐日记录</summary>'+rows.slice().reverse().map(d=>'<div class="statline"><span>'+esc(d.day)+'</span><div class="reflect-day"><strong>'+(d.minutes===null?'时长未记录':jf(d.minutes/60)+' h')+'</strong><small>'+reviewDailyEnergyLabel(d)+'</small></div></div>'+(compact&&d.minutes!==null?recordTraceButton(()=>recordTraceInvestment(r.mode,'minutes',null,d.day),()=>reviewDailyReport(r.mode,metric),'查看当日投入'):'' )).join('')+'</details></div>';
}
function journeyRhythmData(p){
 const count=jord(p.to)-jord(p.from)+1,rows=Array.from({length:Math.max(0,count)},(_,i)=>{const d=journeyBoundaryStats(jfrom(jord(p.from)+i)),before=journeyRestBefore(d.day),after=journeyRestBefore(jfrom(jord(d.day)+1));return {...d,rest:before?.minutes??null,restBands:[before&&[Math.max(0,before.start),before.end],after&&[Math.max(0,after.start+1440),Math.min(1440,after.end+1440)]].filter(x=>x&&x[1]>x[0])}}),complete=rows.filter(d=>d.minutes!==null),avg=key=>complete.length?Math.round(complete.reduce((s,d)=>s+d[key],0)/complete.length):null,rest=rows.filter(d=>d.rest!==null),restTotal=rest.length?rest.reduce((s,d)=>s+d.rest,0):null;
 return {rows,count,complete:complete.length,start:avg('start'),end:avg('end'),minutes:avg('minutes'),restCount:rest.length,restTotal,restAverage:rest.length?Math.round(restTotal/rest.length):null};
}
/* Assign each completed inter-journey rest interval once, to the next opening date. */
function journeyRestBefore(day){
 const previous=journeyBoundaryStats(jfrom(jord(day)-1)),current=journeyBoundaryStats(day);
 if(previous.minutes===null||current.start===null)return null;
 const start=previous.end-1440,end=current.start,minutes=end-start;
 return minutes>=0&&minutes<=2880?{start,end,minutes}:null;
}
function journeyRhythmChart(data){
 const complete=data.rows.filter(d=>d.minutes!==null),lo=0,hi=Math.max(1440,Math.ceil(Math.max(1440,...complete.map(d=>d.end))/360)*360),range=hi-lo;
 const pos=n=>100*(n-lo)/range,marks=Array.from({length:(hi-lo)/360+1},(_,i)=>lo+i*360);
 const axis='<div class="journey-rhythm-axis"><div></div><div class="journey-rhythm-axis-track">'+marks.map(n=>'<span style="left:'+pos(n)+'%">'+journeyClockLabel(n)+'</span>').join('')+'</div><div></div></div>';
 const rows=data.rows.map(d=>{
 const label=d.day.slice(5).replace('-','.'),valid=d.minutes!==null;
 const desc=valid?d.wake+' — '+journeyEndLabel(d.end):d.wake?'未结束':'未记录',wide=valid&&d.minutes/range>=.48;
 const restBands=d.restBands.map(([start,end])=>'<div class="journey-rhythm-rest-band" style="left:'+pos(start)+'%;width:'+100*(end-start)/range+'%" aria-hidden="true"></div>').join('');
 const band=valid?'<div class="journey-rhythm-band'+(wide?'':' narrow')+'" style="left:'+pos(d.start)+'%;width:'+100*d.minutes/range+'%">'+(wide?'<span>'+esc(d.wake)+'</span><span>'+esc(journeyEndLabel(d.end))+'</span>':'')+'</div>':'';
 return '<div class="journey-rhythm-row" aria-label="'+esc(label+' '+desc+' '+journeySpanLabel(d.minutes))+'"><time>'+esc(label)+'</time><div class="journey-rhythm-track">'+restBands+band+(!valid||!wide?'<span class="journey-rhythm-track-label">'+esc(desc)+'</span>':'')+'</div><strong>'+journeySpanLabel(d.minutes)+'</strong></div>';
 }).join('');
 return '<div class="journey-rhythm-chart">'+axis+rows+'</div><div class="journey-rhythm-legend"><span><i class="journey-legend-active"></i>旅程</span><span><i class="journey-legend-rest"></i>旅程间隔</span></div>';
}
function journeyRhythmDetails(data){
 return '<details class="journey-rhythm-details"><summary>每日旅程明细</summary><div class="journey-rhythm-table-wrap"><table class="journey-rhythm-table"><thead><tr><th scope="col">日期</th><th scope="col">开启</th><th scope="col">结束</th><th scope="col">旅程时长</th></tr></thead><tbody>'+data.rows.slice().reverse().map(d=>'<tr><td>'+esc(d.day.slice(5).replace('-','.'))+'</td><td>'+esc(d.wake||'—')+'</td><td><span class="journey-rhythm-end">'+esc(d.sleep||'—')+'<small class="journey-next-day">'+(d.next?'次日':'')+'</small></span></td><td>'+journeySpanLabel(d.minutes)+'</td></tr>').join('')+'</tbody></table></div></details>';
}
function journeyRhythmMarkup(p,mode){
 const d=journeyRhythmData(p),avgEnd=d.end===null?'—':journeyClockLabel(d.end)+(d.end>=1440?'<small class="journey-next-day">次日</small>':'');
 const chart=d.complete||d.rows.some(r=>r.wake)?journeyRhythmChart(d):'<p class="muted">本期暂无旅程时间记录。</p>';
 return '<section class="journal-card journey-rhythm"><div class="journey-rhythm-heading"><h3>旅程节律</h3><small>'+d.complete+' / '+d.count+' 天完整记录</small></div><div class="journey-rhythm-summary"><div><small>平均开启</small><strong>'+journeyClockLabel(d.start)+'</strong></div><div><small>平均结束</small><strong>'+avgEnd+'</strong></div><div><small>日均旅程</small><strong>'+journeySpanLabel(d.minutes)+'</strong></div><div class="journey-rest-metric"><small>日均旅程间隔</small><strong>'+journeySpanLabel(d.restAverage)+'</strong></div></div>'+(mode==='month'||mode==='lastmonth'?'<details class="journey-rhythm-details"><summary>查看节律图</summary>'+chart+'</details>':chart)+'<div class="journey-rest-total"><span>累计旅程间隔 <small>'+d.restCount+' 次完整记录</small></span><strong>'+journeySpanLabel(d.restTotal)+'</strong></div>'+journeyRhythmDetails(d)+'<small class="journey-rhythm-note">旅程间隔为前一日结束至当日开启的时间跨度，归入开启日；缺失边界不推算。不等同于实际休息或睡眠。</small></section>';
}
/* V0.29.0: recorded active days, independent of time, XP and rewards. */
function vitalityGoals(raw=state.elementVitalityGoals){
 return Array.from({length:7},(_,i)=>Array.isArray(raw)&&Number.isInteger(raw[i])&&raw[i]>=1&&raw[i]<=7?raw[i]:0);
}
function vitalityData(p,today=date(),activityRows=null){
 const from=jord(p.from),to=Math.min(jord(p.to),jord(today)),rows=Array.from({length:7},(_,cat)=>({cat,days:new Set()}));
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<from)return {days:[],rows:rows.map(r=>({cat:r.cat,days:[],active:0})),recordDays:0};
 const end=jfrom(to),observed=new Set();
 function add(day,cat){if(!reflectIn(day,p.from,end)||reflectCat(cat)===7)return;rows[cat].days.add(day);observed.add(day)}
 const activities=activityRows||reflectActivityRows(p.from,end).rows;
 for(const r of activities)add(r.day,r.cat);
 // Timed classified energy events are already included in reflectActivityRows. Point events are feedback, not an element activity.
 const days=Array.from({length:to-from+1},(_,i)=>jfrom(from+i));
 return {days,recordDays:observed.size,rows:rows.map(r=>({cat:r.cat,days:[...r.days].sort(),active:r.days.size}))};
}
function vitalitySaveGoals(values){
 if(!Array.isArray(values)||values.length!==7||values.some(v=>!Number.isInteger(v)||v<0||v>7))return false;
 const old=state.elementVitalityGoals;
 state.elementVitalityGoals=values.slice();
 if(save())return true;
 if(old===undefined)delete state.elementVitalityGoals;else state.elementVitalityGoals=old;
 return false;
}
function vitalityMarkup(p,mode,activityRows=null){
 const v=vitalityData(p,date(),activityRows),week=mode==='week'||mode==='lastweek',goals=vitalityGoals(),labels='一二三四五六日';
 const heading='<div class="vitality-heading"><h3>七元素活跃度</h3><small>'+v.recordDays+' / '+v.days.length+' 天有归属活动</small></div>';
 const weekDays=Array.from({length:7},(_,i)=>jfrom(jord(p.from)+i));
 const body=week?'<div class="vitality-grid"><span></span>'+weekDays.map((d,i)=>'<small class="vitality-day">'+labels[i]+'</small>').join('')+'<small>天数</small>'+v.rows.map(r=>'<span class="vitality-name" title="'+esc(reflectName(r.cat))+'">'+esc(reflectName(r.cat).split(' · ')[0])+'</span>'+weekDays.map(d=>{const future=!v.days.includes(d),active=r.days.includes(d),label=d+' '+(future?'尚未到来':active?'有活动记录':'未记录');return '<span class="vitality-cell'+(future?' future':active?' active':'')+'" style="--vitality-color:'+reflectColors[r.cat]+'" title="'+label+'" aria-label="'+label+'" role="img"></span>'}).join('')+'<strong class="vitality-count">'+r.active+'</strong>').join('')+'</div>':'<div class="vitality-month">'+v.rows.map(r=>'<div class="vitality-month-row"><span>'+esc(reflectName(r.cat))+'</span><span class="vitality-track"><i style="width:'+100*r.active/Math.max(1,v.days.length)+'%;background:'+reflectColors[r.cat]+'"></i></span><strong>'+r.active+' 天</strong></div>').join('')+'</div>';
 const goalRows=mode==='week'?v.rows.filter(r=>goals[r.cat]>0).map(r=>'<div class="vitality-goal-row"><span>'+esc(reflectName(r.cat).split(' · ')[0])+'</span><span class="vitality-track"><i style="width:'+Math.min(100,100*r.active/goals[r.cat])+'%;background:'+reflectColors[r.cat]+'"></i></span><strong>'+r.active+' / '+goals[r.cat]+' 天</strong></div>').join(''):'';
 const goalForm=mode==='week'?'<div class="vitality-goals"><div class="vitality-heading"><strong>本周频率目标</strong></div>'+goalRows+'<details class="vitality-edit"><summary>'+(goalRows?'调整频率目标':'设置频率目标')+'</summary><form id="vitality-goals-form"><small class="muted">每周希望开展活动的天数；0 表示不设置。可优先选择木、火、土。</small>'+goals.map((g,i)=>'<label class="vitality-goal-input"><span>'+esc(reflectName(i))+'</span><select name="goal'+i+'" aria-label="'+esc(reflectName(i))+'每周目标">'+Array.from({length:8},(_,n)=>'<option value="'+n+'"'+(g===n?' selected':'')+'>'+(n===0?'不设置':n+' 天')+'</option>').join('')+'</select></label>').join('')+'<button type="submit" class="primary full">保存目标</button></form></details></div>':'';
 return '<section class="journal-card vitality-section">'+heading+body+(week?'<div class="vitality-legend"><span><i class="vitality-cell active" style="--vitality-color:'+reflectColors[1]+'"></i> 有记录</span><span><i class="vitality-cell"></i> 未记录</span>'+(mode==='week'?'<span><i class="vitality-cell future"></i> 尚未到来</span>':'')+'</div>':'')+goalForm+'<small class="muted vitality-note">同一元素每天最多计 1 天；未记录不等于没有活动。只统计已归属活动，不影响奖励。'+(mode==='week'?'目标仅按当前设置显示。':'')+'</small></section>';
}
function vitalityBind(mode,metric){
 const form=el('vitality-goals-form');if(!form)return;
 form.onsubmit=e=>{e.preventDefault();const values=Array.from({length:7},(_,i)=>Number(form.elements['goal'+i].value));if(vitalitySaveGoals(values)){periodReview(mode,metric,'effort');toast('频率目标已保存。')}else toast('未能保存频率目标。')};
}

function reviewInvestmentGroups(rows,byProject=true){
 const groups=new Map();
 for(const r of rows){
  if(!(Number.isFinite(r.amount)&&r.amount>=0))continue;
  const project=byProject&&r.projectId&&r.projectName,name=String(project?r.projectName:r.name||'未命名活动').trim()||'未命名活动',key=project?'project:'+r.projectId:!byProject&&r.taskId?'child:'+r.taskId:reflectInvestmentKey(name);
  const g=groups.get(key)||{key,name,records:[],amount:0,...(project?{projectId:r.projectId}:{})};
  g.records.push(r);
  g.amount+=r.amount;
  groups.set(key,g);
 }
 return [...groups.values()].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'zh-CN'));
}
function investmentActivityPortrait(name,cat,period){
 const element=String(cat),back=()=>investmentActivityPortrait(name,cat,period);
 const g=reviewEnergyAtlas(period.from,period.to,'subjective',element).find(x=>reflectInvestmentKey(x.name)===reflectInvestmentKey(name));
 if(g){activityPortraitDetail(g,period,element,'subjective',back,'','活动画像');return}
 const identity='<div class="pattern-identity"><h3>'+esc(name)+'</h3><small>'+esc(reflectName(cat))+' · '+reportDateRange(period)+'</small></div>';
 modal('活动画像',identity+activityPortraitMarkup(name,period.from,period.to,element,back)+'<section class="journal-card"><h3>能量反馈</h3><p class="muted">本期该元素下暂无同名活动的主观反馈。没有反馈不代表能量持平，也不影响投入统计。</p><small>未归属或其他元素的反馈不自动合并到此元素。</small></section>','activity-pattern-sheet');
}
// Reclassify the original ledger rows, never the derived report totals or reward receipts.
function reviewReclassifyRows(spec,scope='period'){
 if(!spec||!Number.isInteger(spec.cat)||spec.cat<0||spec.cat>7||!normalizeTaskName(spec.name))return [];
 const name=normalizeTaskName(spec.name),inScope=l=>scope==='all'||reflectIn(l.date,spec.from,spec.to);
 const candidates=state.log.filter(l=>['task','focus'].includes(l.type)&&reviewRecordCat(l)===spec.cat&&validPlanDay(l.date)&&l.date<=date()&&inScope(l)&&(!spec.taskId||l.taskId===spec.taskId));
 // A completed task may hide its linked focus in the deduplicated report. Move both together.
 const seeds=candidates.filter(l=>normalizeTaskName(l.type==='focus'?focusRecordTitle(l):l.text)===name),selected=new Set(seeds),keys=new Set(seeds.filter(l=>l.taskId).map(l=>l.taskId+':'+l.date));
 return candidates.filter(l=>selected.has(l)||l.taskId&&keys.has(l.taskId+':'+l.date));
}
function reviewReclassifyFutureTasks(spec){
 const key=normalizeTaskName(spec.name);return state.tasks.filter(t=>!isTaskGroup(t)&&(!done(t)||recurring(t))&&(spec.cat===7||t.cat===spec.cat)&&normalizeTaskName(t.name)===key&&(!spec.taskId||t.id===spec.taskId));
}
function reviewReclassifyActivity(spec,target,scope='period',future=true){
 if(!spec||!Number.isInteger(target)||target<0||target>6||target===spec.cat||!['period','all'].includes(scope))return false;
 const rows=reviewReclassifyRows(spec,scope),tasks=future?reviewReclassifyFutureTasks(spec):[];
 if(!rows.length||rows.some(l=>!Number.isSafeInteger(l.xp??0)||(l.xp??0)<0))return false;
 if(focusLocked()&&tasks.some(t=>t.id===state.timer.task)){toast('请先结束此任务的专注。');return false}
 const settled=rows.filter(l=>reflectCat(l.cat)<7),xp=settled.reduce((n,l)=>n+(l.xp||0),0),old=state.attr[spec.cat],next=state.attr[target];
 if(!Number.isSafeInteger(xp)||(settled.length&&(!Number.isSafeInteger(old)||old<xp))||!Number.isSafeInteger(next+xp)){toast('元素经验余额不匹配，未调整记录。');return false}
 const before=JSON.stringify(state);
 for(const l of rows){if(reflectCat(l.cat)===7)l.reviewElement=target;else l.cat=target}
 if(settled.length){state.attr[spec.cat]-=xp;state.attr[target]+=xp}
 if(future){
  const remembered=rememberedTaskMatch(spec.name),sample=tasks[0]||state.tasks.find(t=>normalizeTaskName(t.name)===normalizeTaskName(spec.name)),type=remembered?.rewardType||(sample?rewardType(sample)[0]:activityTypes().some(r=>r[0]===rows[0].activityType)?rows[0].activityType:rewardType({name:spec.name,cat:target})[0]);
  for(const t of tasks){t.cat=target;if(taskParent(t))t.inheritParentCat=false;t.matchUpdatedAt=Date.now();if(state.timer.task===t.id&&!focusLocked())state.timer.cat=target}
  if(!rememberTaskMatch(spec.name,target,type)){restoreStateSnapshot(before);return false}
 }
 return saveStateOrRollback(before);
}
function reviewReclassifyForm(spec){
 const initial=reviewReclassifyRows(spec);
 if(!initial.length){toast('没有可调整的任务或专注记录。');return}
 modal('调整所属元素','<p>'+esc(spec.name)+' · '+esc(reflectName(spec.cat))+'</p><form id="review-reclassify"><label class="field">调整至<select name="target" required><option value="">请选择元素</option>'+state.cats.map((name,i)=>i===spec.cat?'':'<option value="'+i+'">'+esc(name)+'</option>').join('')+'</select></label><label class="field">历史范围<select name="scope"><option value="period">本期 · '+esc(spec.from)+' 至 '+esc(spec.to)+'</option><option value="all">全部历史</option></select></label><div id="review-reclassify-summary" class="card"></div><label class="flex"><input type="checkbox" name="future" '+(spec.cat===7?'':'checked')+'> 同步修正未来同名任务与匹配</label><small class="muted">不改变活动类型与原始时长、能量、随记。已有结算元素的经验按原规则转移；原结算元素不明的旧记录仅修正活动归属，经验流水保持原样。</small><button class="primary full" type="submit">确认调整</button></form>');
 const f=el('review-reclassify'),update=()=>{const rows=reviewReclassifyRows(spec,f.elements.scope.value||'period'),xp=rows.filter(l=>reflectCat(l.cat)<7).reduce((n,l)=>n+(l.xp||0),0),unknown=rows.filter(l=>reflectCat(l.cat)===7).length;el('review-reclassify-summary').textContent=rows.length+' 条关联记录'+(xp?' · 转移 '+xp+' XP':'')+(unknown?' · '+unknown+' 条仅修正活动归属':'')};
 f.elements.scope.onchange=update;update();
 f.onsubmit=e=>{e.preventDefault();const target=f.elements.target.value;if(target===''||!reviewReclassifyActivity(spec,Number(target),f.elements.scope.value,!!f.elements.future.checked))return;closeModal();render();toast('所属元素已调整')};
}
function reviewReclassifyEntry(g,cat,period,back,nested,metric){
 if(metric==='xp'&&cat===7&&g.records.some(r=>state.log.some(l=>l.id===r.ref?.id&&['task','focus'].includes(l.type)&&reviewRecordCat(l)<7&&reflectCat(l.cat)===7)))return '<small class="muted">活动归属已修正，原经验元素无法确认，保留原流水。</small>';
 if(!period||cat<0||cat>7||metric==='xp'&&cat===7||!g.records.some(r=>['task','focus'].includes(r.source)||['task','focus'].includes(r.ref?.type)))return '';
 const spec={name:g.name,cat,from:period.from,to:period.to,...(nested&&g.records[0].taskId?{taskId:g.records[0].taskId}:{})};
 return recordTraceButton(()=>reviewReclassifyForm(spec),back,'调整所属元素');
}
function reviewInvestmentMarkup(cat,rows,metric,back,period){
 const groups=reviewInvestmentGroups(rows);
 if(!groups.length)return '';
 const total=groups.reduce((sum,g)=>sum+g.amount,0),shareLabel={minutes:'时长',xp:'经验',tasks:'任务数'}[metric];
 const renderGroup=(g,denominator=total,prefix=String(cat),nested=false)=>{
  const share=denominator?jf(g.amount/denominator*100):'0',value=metric==='minutes'?reviewActivityDuration(g.amount):jf(g.amount)+(metric==='xp'?' XP':' 次');
  const children=g.projectId?reviewInvestmentGroups(g.records,false):[],count=g.projectId?'<small>'+children.length+' 项子任务</small>':metric==='tasks'?'':'<small>'+g.records.length+(metric==='xp'?' 笔':' 次')+'</small>';
  return '<details class="review-activity-group" data-trace-detail="'+esc(prefix+':'+g.key)+'"><summary>'+
   '<span class="review-activity-group-name"><strong>'+esc(g.name)+'</strong>'+count+'</span>'+
   '<strong class="review-activity-group-duration">'+value+'</strong>'+
   '<small class="review-activity-group-share" aria-label="占'+(nested?'本项目':'本元素')+shareLabel+' '+share+'%">'+share+'%</small>'+
   '<span class="review-activity-group-arrow" aria-hidden="true"></span><span class="review-activity-share-track" data-element="'+cat+'" aria-hidden="true"><i style="width:'+(denominator?g.amount/denominator*100:0)+'%"></i></span></summary>'+
   (g.projectId?'<div class="review-activity-groups review-project-children">'+children.map(child=>renderGroup(child,g.amount,prefix+':'+g.key,true)).join('')+'</div>':recordTraceRowsMarkup(g.records,back)+(period&&metric!=='xp'&&g.records.length>0?recordTraceButton(()=>investmentActivityPortrait(g.name,cat,period),back,'查看活动画像'):'')+reviewReclassifyEntry(g,cat,period,back,nested,metric))+'</details>';
 };
 const groupsMarkup=groups.map(g=>renderGroup(g)).join('');
 return '<div class="review-activity-groups" data-review-activity-element="'+cat+'">'+groupsMarkup+'</div>';
}
function reviewActivityDuration(minutes){
 const h=Math.floor(minutes/60),m=minutes-h*60;return h?h+'h'+(m?' '+jf(m)+'m':''):jf(m)+'m';
}
let reviewNavigationMode='week',reviewNavigationElement=null;
// Growth attributes are shortcuts to the existing effort report, not a new report.
function reviewFromAttribute(cat){
 if(!Number.isInteger(cat)||cat<0||cat>6)return false;
 periodReview(reviewNavigationMode,'xp','effort',cat);
 el('modal').querySelector?.('details[data-review-element="'+cat+'"]>summary')?.scrollIntoView?.({block:'nearest'});
 return true;
}
function periodReview(mode='week',metric='minutes',tab='overview',focusElement=null){
 if(!Number.isInteger(focusElement)||focusElement<0||focusElement>7)focusElement=null;
 const focused=focusElement!==null,arg=focused?',reviewNavigationElement':'';
 if(mode==='choose-month'||mode==='choose-year'){const old=reviewNavigationMode;return reportPeriodPicker(mode.slice(7),old,next=>periodReview(next,metric,tab,focusElement),()=>periodReview(old,metric,tab,focusElement))}
 if(!['overview','effort','rhythm','review'].includes(tab))tab='overview';
 if(!reflectMetrics.some(x=>x[0]===metric))metric='minutes';
 const r=reviewData(mode,date(),false),p=r.p,c=r.current,prev=r.prior,total=c.values.reduce((s,v)=>s+v[metric],0),validCompare=r.days===r.previousDays&&(prev.totalMinutes>0||prev.totalTasks>0||prev.totalXP>0),compare=(a,b,u)=>validCompare?'<small class="report-delta">'+reviewDelta(a,b,u)+'</small>':'';
 reviewNavigationMode=r.mode;reviewNavigationElement=focusElement;
 const go=t=>"periodReview('"+r.mode+"','"+metric+"','"+t+"'"+arg+")";
 let body='';
 if(tab==='overview'){
 const summary='<div class="reflect-summary review-overview review-main-summary report-top-summary"><div><small>已记录投入</small><strong>'+jf(c.totalMinutes/60)+' h</strong>'+compare(c.totalMinutes/60,prev.totalMinutes/60,' h')+'</div><div><small>完成任务</small><strong>'+c.totalTasks+' 项</strong>'+compare(c.totalTasks,prev.totalTasks,' 项')+'</div><div><small>专注时长</small><strong>'+jf(r.focusMinutes/60)+' h</strong>'+compare(r.focusMinutes/60,r.priorFocusMinutes/60,' h')+'</div></div>';
 const comparison='<p class="report-comparison">'+(validCompare?'较同期 '+reportDateRange(r.previous):r.days!==r.previousDays?'周期天数不同，暂不比较总量':'对照期无可比较记录')+'</p>';
 const observations=livingReviewObservations(r),insightBody=deepReviewInsightMarkup(r,observations,()=>periodReview(r.mode,metric,tab)),insights=insightBody?'<section class="review-insights"><div class="review-insights-heading"><h3>生活发现</h3><small>'+esc(r.p.label)+'观察</small></div>'+insightBody+'</section>':'';
 const kind=reviewPeriodKind(r.mode),note=kind==='year'?null:deepReviewGet(kind,p.from);
 const sorted=c.values.filter(v=>v.minutes>0).slice().sort((a,b)=>b.minutes-a.minutes),share=c.totalMinutes?'<div class="review-share-track">'+c.values.filter(v=>v.minutes>0).map(v=>'<i data-element="'+v.cat+'" style="width:'+v.minutes/c.totalMinutes*100+'%"></i>').join('')+'</div><small>主要投入：'+sorted.slice(0,3).map(v=>esc(reflectName(v.cat))).join(' · ')+'</small>':'<small>暂无明确时长记录。</small>';
 const entry=(label,hint,target)=>'<button type="button" class="ghost review-tab-entry" onclick="'+go(target)+'"><strong>'+label+'</strong><small>'+hint+'</small><span aria-hidden="true">›</span></button>';
 const imprintEntry=imprintEntryMarkup(r.mode,'review',metric);
 const portraitEntry=kind==='year'?'<div class="life-portrait-entry">'+recordTraceButton(()=>yearlyLifePortrait(p.from.slice(0,4)),()=>periodReview(r.mode,metric,tab),'年度生命图谱')+'</div>':kind==='month'?'<div class="life-portrait-entry">'+recordTraceButton(()=>monthlyLifePortrait(p.from),()=>periodReview(r.mode,metric,tab),'月度生命图谱')+'</div>':'';
 body='<section class="review-summary-card">'+summary+comparison+'</section>'+insights+portraitEntry+'<section class="journal-card"><h3>七境投入</h3>'+share+entry('查看投入与活跃度','','effort')+'</section>'+imprintEntry+entry(kind==='year'?'复盘档案':'本期复盘',kind==='year'?'查看周、月复盘':note?.saved?'已保存':note?.updated?'草稿':'尚未完成','review');
 }else if(tab==='effort'){
 const elementActivities=Array.from({length:8},()=>[]);
 if(elementActivities)for(const row of recordTraceInvestmentRows(p.from,p.to,metric,r.activityRows))elementActivities[row.cat].push(row);
 const back=()=>periodReview(r.mode,metric,'effort',focused?reviewNavigationElement:null);
 const visible=c.values.filter(v=>v.cat===focusElement||v[metric]>0||validCompare&&prev.values[v.cat][metric]>0||metric==='minutes'&&elementActivities?.[v.cat]?.length>0),zeros=c.values.filter(v=>v.cat<7&&!visible.includes(v)),unit=metric==='minutes'?' h':metric==='xp'?' XP':' 项';
 const elementRows=visible.map(v=>{
  const summary='<span><i data-element="'+v.cat+'"></i>'+esc(reflectName(v.cat))+'</span><strong>'+reflectMetricValue(v[metric],metric)+'</strong><small>'+(total?reviewRingShare(v[metric]/total*100):'—')+'</small>'+(validCompare?'<small>'+reviewDelta(metric==='minutes'?v[metric]/60:v[metric],metric==='minutes'?prev.values[v.cat][metric]/60:prev.values[v.cat][metric],unit)+'</small>':'');
  const detail=reviewInvestmentMarkup(v.cat,elementActivities[v.cat],metric,back,p)||'<p class="muted review-element-empty">本期暂无该元素的活动记录。</p>';
  return '<details data-review-element="'+v.cat+'" data-trace-detail="effort-element-'+v.cat+'" data-review-name="'+esc(reflectName(v.cat))+'" data-review-value="'+esc(reflectMetricValue(v[metric],metric))+'" data-review-share="'+esc(total?reviewRingShare(v[metric]/total*100):'—')+'"'+(v.cat===focusElement?' open':'')+'><summary class="review-element-line" onclick="event.preventDefault();reviewElementSelect(this,'+v.cat+')">'+summary+'</summary>'+detail+'</details>';
 }).join('');
 const bars='<div class="journal-card review-elements '+(validCompare?'has-comparison':'no-comparison')+'"'+(focused?' data-element-shortcut="true"':'')+'><h3>七境投入</h3>'+reportSegments(reflectMetrics,metric,v=>"periodReview('"+r.mode+"','"+v+"','effort'"+arg+")",'report-metrics')+reviewRingStyles+elementDonut(c.values,metric,({minutes:'已记录投入',xp:'获得经验',tasks:'完成任务'})[metric],reflectMetricValue(total,metric),'review-element',true)+(total?'':'<p class="muted">暂无该指标记录。</p>')+(validCompare?'<div class="review-element-column-labels"><span>元素</span><span>本期</span><span>占比</span><span>较同期</span></div>':'')+elementRows+((metric==='minutes'&&zeros.length)?'<div class="element-zero-list"><small>暂无'+(metric==='minutes'?'投入':metric==='xp'?'经验':'任务')+'记录的元素</small><div>'+zeros.map(v=>'<span>'+esc(reflectName(v.cat))+'</span>').join('')+'</div></div>':'')+'<small>'+(elementActivities&&total?({minutes:'活动占比按所属元素内的已记录时长计算。',xp:'活动占比按所属元素内获得的经验计算。',tasks:'活动占比按所属元素内已完成的任务数计算。'})[metric]:'占比仅基于已记录数据，不代表全天或生活平衡。')+'</small></div>';
 const daily='<button type="button" class="ghost review-tab-entry" onclick="recordTraceInvoke('+recordTraceRegister(()=>reviewDailyReport(r.mode,metric),back,'返回投入')+')"><strong>每日趋势与逐日记录</strong><small>'+r.recordDays+' 天有记录</small><span aria-hidden="true">›</span></button>';
 body=bars+(metric==='minutes'?vitalityMarkup(p,r.mode,r.activityRows):'')+daily;
 }else if(tab==='rhythm'){
 body=journeyRhythmMarkup(p,r.mode)+'<button class="ghost review-tab-entry full" onclick="energyReportForReview(\''+r.mode+'\',\''+metric+'\')"><strong>查看本期能量节律</strong><span aria-hidden="true">›</span></button>';
 }else{
 body=(reviewPeriodKind(r.mode)==='year'?'<p class="muted">年度统计为只读，复盘仍按周、月保存。</p>':deepReviewPanel(r)+deepReviewMonthlyMarkup(r))+'<button class="ghost full" onclick="deepReviewArchive()">查看复盘档案 ›</button>';
 }
 const notes='<details class="journal-card atlas-calibration"><summary><strong>数据来源与统计口径</strong></summary><p class="muted">时长为已记录投入，不等于全天时间；任务与关联专注、旅程与专注按现有规则去重，有起止时间的能量事件计入投入，未归属七境的事件单列；行为联动不重复计时。同名同元素且能唯一匹配的重叠时段合并，不能唯一匹配时保留，不同活动各自计入投入，合计可能包含重叠时间；标记为仅补充能量反馈的事件不重复累计投入、旅程或行为。'+(c.missing?'本期 '+c.missing+' 条活动没有正时长。':'')+' 能量仅依据已保存流水与预算，不填补缺失日期。报告不改变任何奖励、任务或历史记录。</p></details>';
 modal('旅程复盘',reportReviewDate(r,metric,tab,focused)+reportSegments([['overview','总览'],['effort','投入'],['rhythm','节律'],['review','复盘']],tab,go,'review-main-tabs')+body+ (tab==='review'?'':notes),'review-report-sheet');
 if(tab==='effort'&&focused)reviewElementSync(el('modal').querySelector?.('.review-elements'));
 if(tab==='review'&&reviewPeriodKind(r.mode)!=='year')deepReviewBind();if(tab==='effort'&&metric==='minutes')vitalityBind(r.mode,metric);
}

/* V0.17.1: one editable review per calendar period, including drafts. */
const deepReviewFields=[['memory','最值得记住的事情','收获、快乐、经历，或值得珍藏的瞬间。'],['feeling','感受与发现','这一段时间过得怎么样？什么滋养了我，什么让我疲惫？'],['change','想做出的改变','想保持什么、减少什么，或者尝试什么？']];
function reviewDailyReport(mode='week',metric='minutes'){
 const r=reviewData(mode,date(),false);if(!reflectMetrics.some(x=>x[0]===metric))metric='minutes';
 modal('每日趋势与逐日记录','<p class="report-date-range">'+reportDateRange(r.p)+'</p>'+reviewDailyTrend(r,true,metric)+'<button class="ghost full" onclick="'+(recordTraceActive()?'closeModal()':"periodReview('"+r.mode+"','"+metric+"','effort')")+'">返回投入</button>','review-report-sheet');
}

function deepReviewKey(kind,start){return kind+':'+start}
function deepReviewValid(kind,start){return Number.isFinite(jord(start))&&((kind==='week'&&bweek(start)===start)||(kind==='month'&&start.endsWith('-01')))}
function deepReviewBounds(kind,start,today=date()){
 if(!deepReviewValid(kind,start)||start>today)return null;
 const end=kind==='week'?jfrom(jord(start)+6):jfrom(jord(start.slice(0,7)+'-28')+4).slice(0,7)+'-01';
 const last=kind==='week'?end:jfrom(jord(end)-1);
 return {from:start,to:last>today?today:last,end:last};
}
function deepReviewMigrate(s){
 if(s.periodReviews===undefined)return s;
 const map=new Map();
 for(const n of Array.isArray(s.periodReviews)?s.periodReviews:[]){
  if(!n||!deepReviewValid(n.kind,n.start))continue;
  const v={kind:n.kind,start:n.start,memory:jtxt(n.memory,3000),feeling:jtxt(n.feeling,3000),change:jtxt(n.change,3000),saved:n.saved===true,updated:Number.isFinite(n.updated)?n.updated:0};
  const k=deepReviewKey(v.kind,v.start),old=map.get(k);
  if(!old||v.updated>=old.updated)map.set(k,v);
 }
 s.periodReviews=[...map.values()];return s;
}
function deepReviewGet(kind,start){return (state.periodReviews||[]).find(n=>n.kind===kind&&n.start===start)}
function deepReviewTitle(kind,start){return (kind==='week'?'周复盘':'月复盘')+' · '+start+(kind==='week'?' — '+jfrom(jord(start)+6):'')}
function deepReviewMarkdown(n){return deepReviewFields.map(([k,label])=>'## '+label+'\n\n'+(n[k]||'未填写')).join('\n\n')}
function deepReviewPut(kind,start,values,finalize=false){
 if(!deepReviewBounds(kind,start))return false;
 let old=deepReviewGet(kind,start),v={kind,start,memory:jtxt(values.memory,3000),feeling:jtxt(values.feeling,3000),change:jtxt(values.change,3000),saved:finalize||old?.saved===true,updated:Date.now()};
 if(!old&&!deepReviewFields.some(([k])=>v[k].trim()))return !finalize;
 if(finalize&&!deepReviewFields.some(([k])=>v[k].trim()))return false;
 if(old&&!finalize&&deepReviewFields.every(([k])=>old[k]===v[k])&&!storageIssue)return true;
 if(!Array.isArray(state.periodReviews))state.periodReviews=[];
 if(old)Object.assign(old,v);else state.periodReviews.push(v);
 return save();
}
function deepReviewPrior(kind,start){
 const prior=kind==='week'?jfrom(jord(start)-7):jfrom(jord(start)-1).slice(0,7)+'-01';
 return deepReviewGet(kind,prior);
}
function deepReviewPriorMarkup(kind,start){
 const n=deepReviewPrior(kind,start);
 return '<details class="journal-card atlas-calibration"><summary><strong>'+(kind==='week'?'上周':'上月')+'想做出的改变</strong></summary>'+(n?.change.trim()?'<p class="deep-review-text">'+esc(n.change)+'</p><small>来自'+(n.saved?'已保存复盘':'草稿')+' · '+esc(n.start)+'，仅供回顾，不自动添加任务。</small>':'<p class="muted">上一周期还没有记录改变。</p>')+'</details>';
}
/* Living mirror: observations, not scores. Only compare recorded values. */
function livingActivityRows(p){
 return reflectActivityRows(p.from,p.to,true,true).rows;
}
function livingActivitySummary(rows,cat){
 const rs=rows.filter(r=>r.cat===cat&&r.minutes>0);
 return {minutes:rs.reduce((n,r)=>n+r.minutes,0),days:[...new Set(rs.map(r=>r.day))].sort()};
}
function livingActivityChanges(current,prior,cat){
 const group=rows=>{const m=new Map();for(const r of rows){if(r.cat!==cat||r.minutes<=0)continue;const name=String(r.name||'未命名活动').trim()||'未命名活动',key=normalizeTaskName(name);const g=m.get(key)||{name,minutes:0};g.minutes+=r.minutes;m.set(key,g)}return m};
 const now=group(current),before=group(prior);
 return [...now].filter(([k])=>before.has(k)).map(([k,v])=>({name:v.name,now:v.minutes,before:before.get(k).minutes})).filter(v=>v.now!==v.before).sort((a,b)=>Math.abs(b.now-b.before)-Math.abs(a.now-a.before)).slice(0,3);
}
function livingObservation(kind,title,body,evidence,note){
 return {kind,title,body,evidence,note};
}
function livingSourceRows(rows,label){
 return rows.map(r=>({name:r.name,day:r.day,label:label+' · '+reflectName(r.cat),value:livingMinutes(r.minutes),ref:r.ref}));
}
function livingMinutes(n){return jf(n)+' 分钟'}
function livingResonance(p,today=date()){
 // Retrospective 30-day window ending at the selected period; never look ahead.
 const end=jfrom(Math.min(jord(p.to),jord(today)-1)),from=jfrom(jord(end)-29),byDay=new Map();
 for(const r of livingActivityRows({from,to:end})){
  if(r.cat>=7||!Number.isFinite(r.minutes)||r.minutes<=0)continue;
  if(!byDay.has(r.day))byDay.set(r.day,Array(7).fill(null));
  const a=byDay.get(r.day);a[r.cat]=(a[r.cat]||0)+r.minutes;
 }
 // Preselect same-element-pair comparisons only within days recording both.
 // Weekday/weekend split reduces one obvious source of confounding.
 const candidates=[];
 for(let a=0;a<7;a++)for(let b=a+1;b<7;b++)for(const weekend of [false,true]){
  const pairs=[...byDay].filter(([day,v])=>v[a]!==null&&v[b]!==null&&([0,6].includes(new Date(day+'T12:00:00').getDay())===weekend)).map(([day,v])=>({day,x:v[a],y:v[b]})).sort((u,v)=>u.x-v.x||u.day.localeCompare(v.day));
  if(pairs.length<10)continue;
  const mid=Math.floor(pairs.length/2),lo=pairs.slice(0,mid),hi=pairs.slice(mid);
  if(lo[lo.length-1].x>=hi[0].x)continue;
  const low=patternMean(lo.map(v=>v.y)),high=patternMean(hi.map(v=>v.y)),delta=high-low;
  if(Math.abs(delta)<15||Math.abs(delta)/Math.max(low,high)<.25)continue;
  candidates.push({a,b,weekend,lo,hi,low,high,delta,from,end});
 }
 // At most one exploratory example; no inference of causality or generality.
 return candidates.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||b.lo.length+b.hi.length-a.lo.length-a.hi.length||a.a-b.a||a.b-b.b)[0]||null;
}
function livingEnergySourceChanges(r){
 if(r.days!==r.previousDays)return [];
 const now=reviewEnergyAtlas(r.p.from,r.p.to,'all'),prior=new Map(reviewEnergyAtlas(r.previous.from,r.previous.to,'all').map(g=>[normalizeTaskName(g.name),g]));
 return ['recovery','drain'].flatMap(direction=>{
  const changes=now.flatMap(g=>{
   const key=normalizeTaskName(g.name),previous=prior.get(key);
   if(!previous)return []; // No recorded comparison is not a zero.
   const a=atlasDirectionTotals(previous,direction),b=atlasDirectionTotals(g,direction),before=Math.abs(a.total),current=Math.abs(b.total),delta=epRound(current-before);
   return Math.abs(delta)>=1?[{key,name:g.name,direction,before,current,delta,beforeCount:a.count,currentCount:b.count}]:[];
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.key.localeCompare(b.key));
  return changes.slice(0,1);
 });
}
function livingEnergyDirectionLabel(v){return (v.direction==='recovery'?'恢复':'消耗')+(v.delta>0?'增加':v.delta<0?'减少':'持平')}
function livingReviewObservations(r,today=date()){
 const current=r.activityRows||livingActivityRows(r.p),prior=r.previousRows||livingActivityRows(r.previous),out=[];
 const compare=r.days===r.previousDays&&current.some(x=>x.minutes>0)&&prior.some(x=>x.minutes>0);
 if(compare){
  const cats=Array.from({length:7},(_,cat)=>({cat,now:livingActivitySummary(current,cat),before:livingActivitySummary(prior,cat)})).filter(x=>x.now.minutes>0&&x.before.minutes>0);
  const changes=cats.filter(x=>Math.abs(x.now.minutes-x.before.minutes)>=30).sort((a,b)=>Math.abs(b.now.minutes-b.before.minutes)-Math.abs(a.now.minutes-a.before.minutes));
  if(changes.length){
   const x=changes[0],delta=x.now.minutes-x.before.minutes,y=changes.find(v=>(v.now.minutes-v.before.minutes)*delta<0),show=[x,...(y?[y]:[])];
   const label=v=>reflectName(v.cat)+'记录'+(v.now.minutes>v.before.minutes?'增加':'减少');
   out.push(livingObservation('生活结构',show.map(label).join('，'),show.map(v=>{const acts=livingActivityChanges(current,prior,v.cat);return reflectName(v.cat)+'记录时长比前一同期'+(v.now.minutes>v.before.minutes?'多':'少')+livingMinutes(Math.abs(v.now.minutes-v.before.minutes))+(acts.length?'（如 '+acts[0].name+' '+(acts[0].now>acts[0].before?'增加':'减少')+livingMinutes(Math.abs(acts[0].now-acts[0].before))+'）':'')}).join('；')+'。',show.flatMap(v=>[reflectName(v.cat)+'：'+livingMinutes(v.before.minutes)+' → '+livingMinutes(v.now.minutes),...livingActivityChanges(current,prior,v.cat).map(a=>a.name+'：'+livingMinutes(a.before)+' → '+livingMinutes(a.now)),...v.now.days.map(day=>day+' · '+reflectName(v.cat)+' '+livingMinutes(current.filter(a=>a.cat===v.cat&&a.day===day).reduce((n,a)=>n+a.minutes,0)))]),'本期变化 · 等长日历周期，仅比较两期均有正时长的元素；不代表真实总投入或相互挤压。'));
   out.at(-1).visual={type:'structure',items:show.map(v=>({cat:v.cat,delta:v.now.minutes-v.before.minutes,activity:livingActivityChanges(current,prior,v.cat)[0]||null}))};
   const selected=r=>r.minutes>0&&show.some(v=>v.cat===r.cat);
   out.at(-1).sourceRows=[...livingSourceRows(current.filter(selected),'本期'),...livingSourceRows(prior.filter(selected),'前期')];
  }
  const frequency=rows=>{const m=new Map();for(const r of rows){if(r.cat>=7||r.minutes<=0)continue;const name=String(r.name||'未命名活动'),key=JSON.stringify([r.cat,normalizeTaskName(name)]),g=m.get(key)||{name,cat:r.cat,days:new Set()};g.days.add(r.day);m.set(key,g)}return m};
  const now=frequency(current),before=frequency(prior),freq=[...now].filter(([k,v])=>before.has(k)&&v.days.size>before.get(k).days.size).map(([k,v])=>({key:k,name:v.name,now:[...v.days].sort(),before:[...before.get(k).days].sort()})).sort((a,b)=>(b.now.length-b.before.length)-(a.now.length-a.before.length))[0];
  if(freq){
   out.push(livingObservation('自然生长',freq.name+'在记录中出现得更频繁','本期有 '+freq.now.length+' 天记录了这项活动，前一同期为 '+freq.before.length+' 天。',[...freq.now.map(d=>'本期 · '+d),...freq.before.map(d=>'前期 · '+d)],'本期变化 · 没有记录不等于没有活动；不是经验或成长评分。'));
   out.at(-1).visual={type:'frequency',name:freq.name,before:freq.before.length,now:freq.now.length,days:r.days};
   const selected=r=>r.minutes>0&&JSON.stringify([r.cat,normalizeTaskName(String(r.name||'未命名活动'))])===freq.key;
   out.at(-1).sourceRows=[...livingSourceRows(current.filter(selected),'本期'),...livingSourceRows(prior.filter(selected),'前期')];
  }
 }
 const energyChanges=livingEnergySourceChanges(r);
 if(energyChanges.length){
  const label=v=>v.name+' · '+livingEnergyDirectionLabel(v);
  out.push(livingObservation('能量节律',energyChanges.map(label).join('，'),energyChanges.map(v=>label(v)+'：'+jf(v.before)+' → '+jf(v.current)+' EP').join('；')+'。',[],'只比较两期均有能量记录的同名活动，分别累计恢复与消耗；含固定值、估算和主观反馈，不代表真实疲劳或恢复效果。'));
  out.at(-1).visual={type:'energy-source',items:energyChanges};
 }
 const z=livingResonance(r.p,today);
 if(z){
  const a=reflectName(z.a),b=reflectName(z.b),dayType=z.weekend?'周末':'周一至周五';
  out.push(livingObservation('元素共鸣',a+'与'+b+'的记录时长呈'+(z.delta>0?'同向':'反向')+'变化','近30天的'+dayType+'中，在两种元素都留有正时长记录的日期，'+a+'记录较多的一组，'+b+'平均为 '+livingMinutes(z.high)+'；较少组为 '+livingMinutes(z.low)+'。',[z.from+' — '+z.end,'较多组 · '+z.hi.length+' 天',...z.hi.map(v=>v.day+' · '+a+' '+livingMinutes(v.x)+' / '+b+' '+livingMinutes(v.y)),'较少组 · '+z.lo.length+' 天',...z.lo.map(v=>v.day+' · '+a+' '+livingMinutes(v.x)+' / '+b+' '+livingMinutes(v.y))],'探索性关联 · 每组至少5天，仅比较双侧有记录日；多组筛选、记录偏差与其他因素均可能影响结果，不代表因果。'));
  out.at(-1).visual={type:'resonance',a:z.a,b:z.b,low:z.low,high:z.high,lowDays:z.lo.length,highDays:z.hi.length,dayType};
  const rs=livingActivityRows({from:z.from,to:z.end}).filter(r=>r.minutes>0&&(r.cat===z.a||r.cat===z.b));
  const inGroup=group=>rs.filter(r=>group.some(v=>v.day===r.day));
  out.at(-1).sourceRows=[...livingSourceRows(inGroup(z.hi),'较多组'),...livingSourceRows(inGroup(z.lo),'较少组')];
 }
 if(!out.some(o=>o.kind==='自然生长')){
  const js=(state.journeys||[]).filter(j=>j.records.some(n=>reflectIn(n.day,r.p.from,r.p.to)&&Number(n.quantity)>0));
  if(js.length)out.push(livingObservation('自然生长','有 '+js.length+' 项长期旅程留下进展','本期记录了实际完成量，不以经验值衡量成长。',js.flatMap(j=>j.records.filter(n=>reflectIn(n.day,r.p.from,r.p.to)&&Number(n.quantity)>0).map(n=>n.day+' · '+j.name+' · '+jf(n.quantity))),'本期事实 · 仅展示已记录的进展。'));
  if(js.length)out.at(-1).visual={type:'journeys',count:js.length,names:js.slice(0,2).map(j=>j.name)};
  if(js.length)out.at(-1).sourceRows=js.flatMap(j=>j.records.filter(n=>reflectIn(n.day,r.p.from,r.p.to)&&Number(n.quantity)>0).map(n=>({
   name:j.name,day:n.day,label:'长期旅程',value:jf(n.quantity)+' '+j.unit,
   ref:n.focusId?(state.log.some(l=>l.type==='focus'&&l.id===n.focusId&&l.date===n.day)?recordTraceRef('focus',n.focusId):null):recordTraceRef('journey',n.id,j.id)
  })));
 }
 return out.slice(0,4);
}
// Visual summaries consume the same typed facts as their expanded explanations.
function livingInsightBars(items,max,unit,extra=''){
 const denom=Math.max(1,max);
 return '<div class="living-chart-bars '+extra+'">'+items.map((v,i)=>'<div class="living-chart-row"><small>'+esc(v.label)+'</small><span class="living-chart-track" aria-hidden="true"><i class="'+(i===0?'prior':'current')+'" style="width:'+Math.max(0,Math.min(100,v.value/denom*100))+'%"></i></span><strong>'+jf(v.value)+' <small>'+unit+'</small></strong></div>').join('')+'</div>';
}
function livingInsightVisual(o,selectElement=null){
 const v=o.visual;
 if(!v)return '<strong class="living-visual-name">'+esc(o.title)+'</strong>';
 if(v.type==='structure'){
  return '<div class="living-structure-grid">'+v.items.map(x=>{
   const start=selectElement?'<button type="button" class="living-structure-tile" data-element="'+x.cat+'" aria-label="'+esc('查看'+reflectName(x.cat)+'生活结构详情')+'" onclick="recordTraceInvoke('+selectElement(x.cat)+')">':'<div class="living-structure-tile" data-element="'+x.cat+'">';
   return start+'<div class="living-structure-label"><span>'+esc(reflectName(x.cat))+' · '+(x.delta>0?'增加':'减少')+'</span>'+(selectElement?'<span class="living-chevron" aria-hidden="true"></span>':'')+'</div><strong class="living-visual-number">'+reviewDelta(x.delta,0)+' <small>min</small></strong>'+(x.activity?'<small class="living-activity-note">'+esc(x.activity.name)+' '+reviewDelta(x.activity.now,x.activity.before,' min')+'</small>':'')+(selectElement?'</button>':'</div>');
  }).join('')+'</div>';
 }
 if(v.type==='frequency'){
  return '<div class="living-frequency-head"><div class="living-growth-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-8M12 13C5 13 3 9 3 4c6 0 9 3 9 9ZM12 15c0-6 3-9 9-9 0 5-3 9-9 9Z"/></svg></div><div class="living-frequency-name"><strong class="living-visual-name">'+esc(v.name)+'</strong><small>记录更频繁</small></div><span class="living-growth-count"><span>'+v.before+'</span><span aria-hidden="true">→</span><strong>'+v.now+'</strong><small>天</small></span></div>'+livingInsightBars([{label:'前期',value:v.before},{label:'本期',value:v.now}],v.days,'天','living-frequency-bars');
 }
 if(v.type==='energy-source'){
  return '<div class="living-energy-source-list">'+v.items.map(x=>{
   const label=livingEnergyDirectionLabel(x),icon=x.direction==='recovery'?'<path d="M13 3l-4 8h6l-4 10"/>':'<path d="M8 12h3"/>';
   const start=selectElement?'<button type="button" class="living-energy-source-row '+x.direction+'" aria-label="'+esc(x.name+' · '+label+' · 查看活动能量档案')+'" onclick="recordTraceInvoke('+selectElement(x.key,x.direction)+')">':'<div class="living-energy-source-row '+x.direction+'">';
   return start+'<span class="living-energy-source-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="18" height="12" rx="2"/><path d="M23 10v4"/>'+icon+'</svg></span><span class="living-energy-source-copy"><strong>'+esc(x.name)+'</strong><small>'+label+' · '+jf(x.before)+' → '+jf(x.current)+' EP</small></span><strong class="living-energy-source-delta">'+reviewDelta(x.delta,0)+' <small>EP</small></strong>'+(selectElement?'<span class="living-chevron" aria-hidden="true"></span></button>':'</div>');
  }).join('')+'</div>';
 }
 if(v.type==='resonance'){
  return '<div class="living-resonance-head"><strong class="living-visual-name">'+esc(reflectName(v.a))+' · '+esc(reflectName(v.b))+'</strong><small>'+esc(v.dayType)+' · 记录关联</small></div><small>按'+esc(reflectName(v.a))+'投入分组，比较'+esc(reflectName(v.b))+'平均时长</small>'+livingInsightBars([{label:'较少组',value:v.low},{label:'较多组',value:v.high}],Math.max(v.low,v.high),'min')+'<small>两组分别 '+v.lowDays+' / '+v.highDays+' 天 · 非因果</small>';
 }
 if(v.type==='journeys'){
  return '<div class="living-journey-visual"><div><strong class="living-visual-name">长期旅程留下进展</strong><small>'+esc(v.names.join(' · '))+(v.count>v.names.length?' 等':'')+'</small></div><strong class="living-visual-number">'+v.count+' <small>项</small></strong></div>';
 }
 return '<strong class="living-visual-name">'+esc(o.title)+'</strong>';
}
// Open a focused detail sheet rather than expanding all evidence into the overview.
function livingDetailPeriod(r){
 const anchor=r.mode.startsWith('last')?addPlanDays(r.p.to,1):r.p.to;
 return reviewData(r.mode,anchor,false);
}
function livingDetailDuration(n){return n>0?reviewActivityDuration(n):'未记录'}
function livingDetailDelta(n){return n===0?'0m':(n>0?'+':'−')+reviewActivityDuration(Math.abs(n))}
function livingStructureData(r,cat){
 const current=r.activityRows||livingActivityRows(r.p),prior=r.previousRows||livingActivityRows(r.previous);
 const now=livingActivitySummary(current,cat).minutes,before=livingActivitySummary(prior,cat).minutes,comparable=r.days===r.previousDays&&now>0&&before>0;
 return {now,before,comparable,activities:comparable?livingActivityChanges(current,prior,cat):[],sources:[...livingSourceRows(current.filter(x=>x.cat===cat&&x.minutes>0),'本期'),...livingSourceRows(prior.filter(x=>x.cat===cat&&x.minutes>0),'前期')]};
}
function livingStructureDetail(r,cat){
 if(!Number.isInteger(cat)||cat<0||cat>=7)return;
 const data=livingDetailPeriod(r),v=livingStructureData(data,cat),title=reflectName(cat)+' · 生活结构',back=()=>livingStructureDetail(r,cat);
 const max=Math.max(1,v.now,v.before),row=(label,n,p,cls)=>'<div class="living-detail-bar"><div class="living-detail-bar-head"><small>'+label+' · '+esc(reportDateRange(p))+'</small><strong>'+esc(livingDetailDuration(n))+'</strong></div><span class="living-chart-track" aria-hidden="true">'+(n>0?'<i class="'+cls+'" style="width:'+n/max*100+'%"></i>':'')+'</span></div>';
 const chart='<section class="journal-card living-element-detail" data-element="'+cat+'">'+row('前期',v.before,data.previous,'prior')+row('本期',v.now,data.p,'current')+'</section>';
 const activities=v.activities.length?'<section class="journal-card living-activity-detail"><h3>主要活动变化</h3><div class="living-detail-table"><div class="living-detail-table-head"><small>活动</small><small>前期</small><small>本期</small><small>变化</small></div>'+v.activities.map(x=>'<div class="living-detail-table-row"><strong>'+esc(x.name)+'</strong><span>'+esc(livingDetailDuration(x.before))+'</span><span>'+esc(livingDetailDuration(x.now))+'</span><strong>'+esc(livingDetailDelta(x.now-x.before))+'</strong></div>').join('')+'</div></section>':'';
 const sources=()=>recordTraceRows(title+' · 依据记录',livingStructureData(livingDetailPeriod(r),cat).sources,sources);
 const entry=v.sources.length?recordTraceButton(sources,back,'查看依据记录'):'';
 const note=v.comparable?'仅比较两期均有正时长记录的元素，不代表真实总投入或相互挤压。':'两期记录不足或周期不等长，暂不比较投入变化。';
 modal(title,chart+activities+entry+'<p class="living-detail-note">'+esc(note)+'</p>','journal-sheet');
}
function livingEnergySourceDetail(r,key,direction,period='current'){
 const data=livingDetailPeriod(r),p=period==='prior'?data.previous:data.p,other=period==='prior'?data.p:data.previous,find=p=>reviewEnergyAtlas(p.from,p.to,'all').find(g=>normalizeTaskName(g.name)===key),g=find(p),otherGroup=find(other);
 if(!g){modal('活动能量档案','<p class="muted">该活动在选定周期已无能量记录，请返回总览。</p>','journal-sheet');return}
 const back=()=>livingEnergySourceDetail(r,key,direction,period),otherPeriod=period==='prior'?'current':'prior';
 const label=direction==='recovery'?'累计恢复':'累计消耗',value=Math.abs(atlasDirectionTotals(g,direction).total);
 const comparison='<section class="journal-card living-energy-detail-comparison"><div class="flex between"><span>'+label+' · '+(period==='prior'?'前期':'本期')+'</span><strong>'+jf(value)+' EP</strong></div>'+(otherGroup?recordTraceButton(()=>livingEnergySourceDetail(r,key,direction,otherPeriod),back,'查看'+(otherPeriod==='prior'?'前期':'本期')+'活动记录（'+jf(Math.abs(atlasDirectionTotals(otherGroup,direction).total))+' EP）'):'')+'<small>含全部已记录能量来源；累计变化不代表主观疲劳程度。</small></section>';
 activityPortraitDetail(g,p,'all','all',back,'','活动能量档案',comparison);
}
function livingOtherDetail(r,o){
 const data=livingDetailPeriod(r),current=livingReviewObservations(data).find(x=>x.kind===o.kind&&x.title===o.title);
 if(!current){modal(o.kind,'<p class="muted">原观察已变化，请返回总览查看最新发现。</p>','journal-sheet');return}
 const back=()=>livingOtherDetail(r,o),sources=()=>{
  const updated=livingReviewObservations(livingDetailPeriod(r)).find(x=>x.kind===o.kind&&x.title===o.title);
  recordTraceRows(o.kind+' · 依据记录',updated?.sourceRows||[],sources);
 };
 const entry=current.sourceRows?.length?recordTraceButton(sources,back,'查看依据记录'):'';
 modal(o.kind,'<p class="report-date-range">'+esc(current.visual?.type==='resonance'?current.evidence[0]:reportDateRange(data.p))+'</p><section class="journal-card living-observation-detail"><h3>'+esc(current.title)+'</h3><p>'+esc(current.body)+'</p></section>'+entry+'<p class="living-detail-note">'+esc(current.note)+'</p>','journal-sheet');
}
function deepReviewInsightMarkup(r,rows=livingReviewObservations(r),back=()=>periodReview(r.mode)){
 if(!rows.length)return '';
 const heading=(o,arrow)=>'<div class="living-observation-heading"><small>'+esc(o.kind)+'</small>'+(arrow?'<span class="living-chevron" aria-hidden="true"></span>':'')+'</div>';
 const block=o=>{
  if(o.visual?.type==='structure')return '<section class="living-observation living-observation-visual living-structure-panel">'+heading(o,false)+livingInsightVisual(o,cat=>recordTraceRegister(()=>livingStructureDetail(r,cat),back,'返回旅程复盘'))+'</section>';
  if(o.visual?.type==='energy-source')return '<section class="living-observation living-observation-visual living-structure-panel">'+heading(o,false)+livingInsightVisual(o,(key,direction)=>recordTraceRegister(()=>livingEnergySourceDetail(r,key,direction),back,'返回旅程复盘'))+'</section>';

  const n=recordTraceRegister(()=>livingOtherDetail(r,o),back,'返回旅程复盘');
  return '<button type="button" class="living-observation living-observation-visual living-observation-entry" aria-label="'+esc(o.kind+' · '+o.title+' · 查看详情')+'" onclick="recordTraceInvoke('+n+')">'+heading(o,true)+livingInsightVisual(o)+'</button>';
 };
 return '<div class="deep-review-insights">'+rows.map(block).join('')+'</div>';
}
// A calendar-month portrait is a read-only projection, not a saved or inferred life story.
function portraitRecordedDays(from,to){
 const days=new Set(),add=day=>{if(validPlanDay(day)&&reflectIn(day,from,to))days.add(day)};
 for(const l of state.log)if(['task','focus','energy_event','behavior_activity','behavior','energy_calibration'].includes(l.type))add(l.date);
 for(const j of state.journeys||[])for(const r of journeyRecords(j))if(r.minutes>0||r.quantity>0)add(r.day);
 for(const b of state.behaviors||[])for(const e of b.entries||[])if(Number.isFinite(e.count)&&e.count>0)add(e.day);
 return days;
}
function monthlyLifePortraitData(start,today=date()){
 const p=deepReviewBounds('month',start,today);if(!p)return null;
 const recorded=portraitRecordedDays(p.from,p.to);

 const notes=lifeEntries().filter(e=>!e.review&&reflectIn(e.day,p.from,p.to)),imprints=imprintIndex(notes,p).ranked.slice(0,6);
 const journeys=(state.journeys||[]).map(j=>{const records=journeyRecords(j).filter(n=>reflectIn(n.day,p.from,p.to)&&(n.minutes>0||n.quantity>0));return {name:j.name,id:j.id,goalLabel:journeyGoalLabel(j),unit:j.unit,minutes:records.reduce((n,r)=>n+reflectMinutes(r.minutes),0),quantity:records.reduce((n,r)=>n+Math.max(0,Number(r.quantity)||0),0),days:new Set(records.map(r=>r.day)).size}}).filter(j=>j.days>0).sort((a,b)=>b.days-a.days||a.name.localeCompare(b.name,'zh-CN'));
 const recordDays=new Set([...recorded,...notes.map(n=>n.day)]);
 const review=deepReviewGet('month',start);
 return {p,recordDays:recordDays.size,notes,treasured:notes.filter(n=>lifeTreasureHas(n)),imprints,journeys,review:review?.saved?review:null};
}
function portraitWordCloud(terms,notes,back){
 const layout=imprintCloudLayout(terms);
 if(!layout.length)return '<p class="muted">暂无可提取的手记关键词。</p>';
 const minY=Math.min(...layout.map(w=>w.y-w.height/2)),maxY=Math.max(...layout.map(w=>w.y+w.height/2)),height=Math.max(104,Math.ceil(maxY-minY+24)),top=(minY+maxY-height)/2;
 return '<div class="imprint-cloud"><svg class="imprint-cloud-svg" viewBox="0 '+top+' 320 '+height+'" role="group" aria-label="心灵印记关键词云">'+layout.map(w=>{
 const id=recordTraceRegister(()=>portraitTermNotes(w.term,notes,back),back);
 return '<g class="imprint-word" data-imprint-tone="'+imprintTone(w.term)+'" role="button" tabindex="0" aria-label="'+esc(w.term+' · '+w.count+' 篇手记')+'" onclick="recordTraceInvoke('+id+')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.dispatchEvent(new MouseEvent(\'click\',{bubbles:true}));}"><rect x="'+(w.x-w.width/2)+'" y="'+(w.y-w.height/2)+'" width="'+w.width+'" height="'+w.height+'" fill="transparent"/><text x="'+w.x+'" y="'+w.y+'" text-anchor="middle" dominant-baseline="central" font-size="'+w.size+'" font-weight="550" fill="currentColor">'+esc(w.term)+'</text></g>'}).join('')+'</svg></div><small>点击词语，重温相关手记。</small>';
}
function portraitTermNotes(term,notes,back){
 const rows=notes.filter(n=>imprintEntryTerms(n).has(term));
 const reopen=()=>portraitTermNotes(term,notes,back);
 modal('心灵印记 · '+term,'<div class="journal-list">'+lifePortraitMemoryGroups(rows,e=>lifeCard(e,term,reopen),{journal:true})+'</div>','journal-sheet');
}
function lifePortraitSwitchToYear(start){
 if(recordTraceStack.at(-1)?.backLabel==='返回年度生命图谱')recordTraceStack.pop();
 yearlyLifePortrait(start.slice(0,4));
}
function lifePortraitTabs(mode,start){
 const year=start.slice(0,4),month=year===date().slice(0,4)?date().slice(0,7)+'-01':year+'-12-01';
 return reportSegments([['month','月度'],['year','年度']],mode,v=>v===mode?'void(0)':v==='year'?imprintAction('lifePortraitSwitchToYear',start):imprintAction('monthlyLifePortrait',month),'life-portrait-tabs');
}
function lifePortraitSummary(items,status=''){
 return '<div class="life-portrait-summary" style="--portrait-columns:'+items.length+'">'+items.map(([label,n,unit])=>'<div><small>'+esc(label)+'</small><strong>'+esc(jf(n))+' <small>'+esc(unit)+'</small></strong></div>').join('')+'</div>'+(status?'<small class="life-portrait-status">'+esc(status)+'</small>':'');
}
function lifePortraitIcon(key){
 const shapes={imprints:'<path d="M12 3a7 7 0 0 0-7 7v3m14 0v-3a7 7 0 0 0-7-7M8 13v-3a4 4 0 0 1 8 0v4c0 3-1 6-3 7m-2-1c2-2 2-5 2-8v-2a1 1 0 0 0-2 0v3c0 3-1 5-3 7M5 16l-1 3"/>',growth:'<path d="M12 21v-9M12 14C5 14 3 10 3 5c6 0 9 3 9 9Zm0-2c0-5 3-8 9-8 0 5-3 8-9 8Z"/>',reflection:'<path d="M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3"/>',bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>'};
 return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes[key]+'</svg>';
}
function lifePortraitDetail(mode,start,view){
 const annual=mode==='year',r=annual?yearlyLifePortraitData(start):monthlyLifePortraitData(start);if(!r)return;
 const reopen=()=>lifePortraitDetail(mode,start,view),period=annual?start+'年':start.slice(0,4)+'年'+Number(start.slice(5,7))+'月',prefix=annual?'年度':'月度';
 let title='',body='';
 if(view==='imprints'){title=prefix+'心灵印记';body=portraitWordCloud(r.imprints,r.notes,reopen)}
 else if(view==='growth'){title=prefix+'成长足迹';body=r.journeys.length?r.journeys.map(j=>'<div class="statline"><span>'+esc(j.name)+'</span><small>'+esc(j.goalLabel||'')+' · '+j.days+' 天有进展</small><strong>'+esc(j.quantity>0?jf(j.quantity)+' '+j.unit:reviewActivityDuration(j.minutes))+'</strong></div>').join(''):'<p class="muted">暂无已记录的长期旅程进展。</p>'}
 else if(view==='reflection'&&!annual){title='写给这个月的自己';body=r.review?deepReviewFields.filter(([k])=>r.review[k].trim()).map(([k,label])=>'<strong>'+esc(label)+'</strong><p class="deep-review-text">'+esc(r.review[k])+'</p>').join(''):'<p class="muted">尚未保存月度复盘。</p>'}
 else return;
 modal(title,'<div class="life-portrait-detail"><small class="life-portrait-detail-period">'+esc(period)+'</small>'+body+'</div>','life-portrait-sheet');
}
function lifePortraitTile(mode,start,view,title,sub,back){
 const id=recordTraceRegister(()=>lifePortraitDetail(mode,start,view),back,mode==='year'?'返回年度生命图谱':'返回月度生命图谱');
 return '<button type="button" class="life-portrait-tile" data-portrait-view="'+view+'" onclick="recordTraceInvoke('+id+')">'+lifePortraitIcon(view)+'<span class="life-portrait-tile-label"><strong>'+esc(title)+'</strong><span aria-hidden="true">›</span></span><small>'+esc(sub)+'</small></button>';
}
function monthlyLifePortrait(start=date().slice(0,7)+'-01'){
 const r=monthlyLifePortraitData(start);if(!r)return;
 const p=r.p,back=()=>monthlyLifePortrait(start),month=start.slice(0,7),prev=jfrom(jord(start)-1).slice(0,7)+'-01',next=jfrom(jord(p.end)+1);
 const section=(title,body)=>'<section class="life-portrait-section"><h3>'+title+'</h3>'+body+'</section>';
 const empty=label=>'<p class="muted">'+label+'</p>';
 const nav='<div class="life-portrait-nav"><button class="ghost" aria-label="上个月" onclick="'+imprintAction('monthlyLifePortrait',prev)+'">‹</button><label class="life-portrait-month-picker"><span aria-hidden="true">'+esc(month.slice(0,4)+'年'+Number(month.slice(5))+'月')+'</span><input type="month" aria-label="选择月份" value="'+esc(month)+'" max="'+date().slice(0,7)+'" onchange="if(this.value)monthlyLifePortrait(this.value+\'-01\')"></label><button class="ghost" aria-label="下个月" '+(next>date()?'disabled ':'')+'onclick="'+imprintAction('monthlyLifePortrait',next)+'">›</button></div>';
 const cover=lifePortraitSummary([['留下记录',r.recordDays,'天'],['珍藏瞬间',r.treasured.length,'个']],p.to<p.end?'本月进行中':'');
 const unselected=r.notes.filter(n=>!lifeTreasureHas(n)&&recordTraceExists(lifeTreasureRef(n)));
 const memoryRow=(n,preview=false)=>{
  const ref=imprintSource(n),available=recordTraceExists(ref),body='<span class="life-memory-heading">'+esc(n.title||'手记')+'</span><span class="life-memory-note">'+esc(preview?Array.from(n.note).slice(0,120).join('')+(Array.from(n.note).length>120?'…':''):n.note)+'</span>';
  const content=available?'<button type="button" class="ghost life-memory-open" aria-label="'+esc('查看原记录 · '+(n.title||'手记'))+'" onclick="recordTraceInvoke('+recordTraceRegister(()=>recordTraceView(ref),back)+')">'+body+'</button>':'<div class="life-memory-open">'+body+'<small>原记录不可定位</small></div>';
  return '<div class="life-memory-row">'+content+lifeTreasureButton(n,start)+'</div>';
 };
 const memories=section('珍藏的瞬间',r.treasured.length?lifePortraitMemoryGroups(r.treasured,n=>memoryRow(n)):empty(r.notes.length?'还没有珍藏的瞬间。你可以从手记中选择。':'当月暂无手记。'))+(unselected.length?'<details class="life-portrait-section atlas-calibration" data-trace-detail="monthly-life-choose"><summary><strong>从本月手记中珍藏</strong><span>'+unselected.length+' 条</span></summary>'+lifePortraitMemoryGroups(unselected,n=>memoryRow(n,true))+'</details>':'');
 const tiles='<div class="life-portrait-tiles">'+lifePortraitTile('month',start,'imprints','心灵印记',r.imprints.length?'查看关键词':'暂无关键词',back)+lifePortraitTile('month',start,'growth','成长足迹',r.journeys.length?r.journeys.length+' 项旅程有进展':'暂无旅程进展',back)+'</div>';
 const reflection=lifePortraitTile('month',start,'reflection','写给这个月的自己',r.review?'已保存月度复盘':'尚未保存月度复盘',back);
 modal('月度生命图谱',lifePortraitTabs('month',start)+nav+'<article class="life-portrait-book">'+cover+memories+tiles+reflection+'</article>','life-portrait-sheet');
}
// Yearly portrait indexes calendar months in one pass.
function yearlyLifePortraitData(year,today=date()){
 year=String(year);if(!/^\d{4}$/.test(year)||Number(year)<1000||year>today.slice(0,4))return null;
 const from=year+'-01-01',end=year+'-12-31',to=end>today?today:end,p={from,to,end};
 const notes=lifeEntries().filter(e=>!e.review&&reflectIn(e.day,from,to));
 const months=Array.from({length:12},(_,i)=>({start:year+'-'+String(i+1).padStart(2,'0')+'-01',days:new Set(),notes:0,treasures:0,review:false}));
 const at=day=>months[Number(day.slice(5,7))-1];
 for(const day of portraitRecordedDays(from,to))at(day).days.add(day);
 for(const n of notes){const m=at(n.day);m.days.add(n.day);m.notes++;if(lifeTreasureHas(n))m.treasures++}
 for(const m of months)m.review=m.start<=to&&deepReviewGet('month',m.start)?.saved===true;
 const journeys=(state.journeys||[]).map(j=>{const records=journeyRecords(j).filter(n=>reflectIn(n.day,from,to)&&(n.minutes>0||n.quantity>0));return {name:j.name,goalLabel:journeyGoalLabel(j),unit:j.unit,minutes:records.reduce((n,r)=>n+reflectMinutes(r.minutes),0),quantity:records.reduce((n,r)=>n+Math.max(0,Number(r.quantity)||0),0),days:new Set(records.map(r=>r.day)).size}}).filter(j=>j.days>0);
 const imprints=imprintIndex(notes,p).ranked.slice(0,8);
 return {year,p,months:months.map(m=>({...m,days:m.days.size,future:m.start>to})),recordDays:months.reduce((n,m)=>n+m.days.size,0),notes,journeys,imprints};
}
function yearlyLifePortrait(year=date().slice(0,4)){
 const r=yearlyLifePortraitData(year);if(!r)return;year=r.year;
 const back=()=>yearlyLifePortrait(year),current=date().slice(0,4),section=(title,body)=>'<section class="life-portrait-section"><h3>'+title+'</h3>'+body+'</section>';
 const nav='<div class="life-portrait-nav"><button class="ghost" aria-label="上一年" '+(Number(year)<=1000?'disabled ':'')+'onclick="'+imprintAction('yearlyLifePortrait',String(Number(year)-1))+'">‹</button><input type="number" min="1000" max="'+current+'" step="1" aria-label="选择年份" value="'+year+'" onchange="yearlyLifePortrait(this.value)" class="life-portrait-year-input"><button class="ghost" aria-label="下一年" '+(year===current?'disabled ':'')+'onclick="'+imprintAction('yearlyLifePortrait',String(Number(year)+1))+'">›</button></div>';
 const cover=lifePortraitSummary([['记录天数',r.recordDays,'天'],['人生手记',r.notes.length,'条'],['珍藏瞬间',r.months.reduce((n,m)=>n+m.treasures,0),'个']],year===current?'本年进行中':'');
 const chapters=section('十二个月的生活篇章','<div class="life-year-months">'+r.months.map((m,i)=>{const title=(i+1)+'月',status=m.future?'尚未到来':m.days?m.days+' 天有记录':m.review?'已保存复盘':'暂无记录',sub=m.future?'':m.treasures?m.treasures+' 个珍藏':m.notes?m.notes+' 条手记':'',id=m.future?null:recordTraceRegister(()=>monthlyLifePortrait(m.start),back,'返回年度生命图谱');return '<button type="button" class="life-year-month" data-recorded="'+!!(m.days||m.review)+'" '+(m.future?'disabled ':'onclick="recordTraceInvoke('+id+')" ')+'aria-label="'+esc(title+' · '+status)+'"><strong>'+title+'</strong><small>'+(!m.future&&!m.days&&!m.review?'—':status)+'</small>'+(sub?'<small class="life-year-month-sub">'+(m.treasures?lifePortraitIcon('bookmark'):'')+esc(sub)+'</small>':'')+'</button>'}).join('')+'</div>');
 const tiles=section('这一年的沉淀','<div class="life-portrait-tiles">'+lifePortraitTile('year',year,'imprints','年度印记',r.imprints.length?'查看关键词':'暂无关键词',back)+lifePortraitTile('year',year,'growth','成长足迹',r.journeys.length?r.journeys.length+' 项旅程有进展':'暂无旅程进展',back)+'</div>');
 modal('年度生命图谱',lifePortraitTabs('year',year+'-01-01')+nav+'<article class="life-portrait-book">'+cover+chapters+tiles+'</article>','life-portrait-sheet');
}
function deepReviewMonthlyMarkup(r){
 if(reviewPeriodKind(r.mode)!=='month')return '';
 const rows=(state.periodReviews||[]).filter(n=>n.kind==='week'&&n.saved&&n.start<=r.p.to&&jfrom(jord(n.start)+6)>=r.p.from).sort((a,b)=>a.start.localeCompare(b.start));
 return '<div class="journal-card"><h3>本月关联周复盘</h3>'+(rows.length?rows.map(n=>'<details class="garden-archive"><summary>'+esc(deepReviewTitle(n.kind,n.start))+'</summary>'+deepReviewFields.filter(([k])=>n[k].trim()).map(([k,label])=>'<strong>'+label+'</strong><p class="deep-review-text">'+esc(n[k])+'</p>').join('')+'<button class="ghost full" onclick="deepReviewEditor(\'week\',\''+n.start+'\')">查看或编辑 ›</button></details>').join(''):'<p class="muted">暂无与本月重叠的已保存周复盘。</p>')+'<small>跨月的一周以完整周复盘显示，不拆分或重复写入。</small></div>';
}
function deepReviewFormMarkup(kind,start){
 const n=deepReviewGet(kind,start)||{},k=kind==='week'?'本周':'本月',next=kind==='week'?'下周':'下月';
 const label=(key,l)=>key==='change'?next+l:k+l;
 return '<div class="journal-card"><h3>我的复盘</h3><form id="deep-review-form" data-kind="'+kind+'" data-start="'+start+'">'+deepReviewFields.map(([key,l,placeholder])=>'<label class="field">'+label(key,l)+'<textarea name="'+key+'" maxlength="3000" rows="4" placeholder="'+esc(placeholder)+'" oninput="deepReviewInput(this.form)">'+esc(n[key]||'')+'</textarea></label>').join('')+'<p id="deep-review-status" role="status" class="muted">'+(n.saved?'已保存 · 修改会自动保存':n.updated?'草稿已保存':'输入后自动保存草稿')+'</p><button type="button" class="ghost full" onclick="deepReviewTask(this.form)">将改变转为待办 ›</button><button class="primary full" type="submit">保存本期复盘</button></form></div>';
}
function deepReviewPanel(r){const kind=reviewPeriodKind(r.mode),start=r.p.from;return deepReviewPriorMarkup(kind,start)+deepReviewFormMarkup(kind,start)}
function deepReviewRead(form){return Object.fromEntries(deepReviewFields.map(([k])=>[k,form.elements[k].value]))}
function deepReviewInput(form,finalize=false){
 const values=deepReviewRead(form),ok=deepReviewPut(form.dataset.kind,form.dataset.start,values,finalize),n=deepReviewGet(form.dataset.kind,form.dataset.start);
 el('deep-review-status').textContent=ok?(n?.saved?'已保存 · 可继续编辑':n?'草稿已保存':'输入后自动保存草稿'):'未保存，请检查内容或存档警告';
 return ok;
}
function deepReviewBind(){const f=el('deep-review-form');if(!f)return;f.onsubmit=e=>{e.preventDefault();if(deepReviewInput(e.target,true))toast('本期复盘已保存至人生手记。')}}
function deepReviewEditor(kind,start){if(!deepReviewBounds(kind,start))return;modal(deepReviewTitle(kind,start),deepReviewPriorMarkup(kind,start)+deepReviewFormMarkup(kind,start)+'<button class="ghost full" onclick="deepReviewArchive()">返回复盘档案</button>'+(deepReviewGet(kind,start)?'<button class="danger full" onclick="deepReviewDelete(\''+kind+'\',\''+start+'\')">删除本期复盘</button>':''),'journal-sheet');deepReviewBind()}
function deepReviewDelete(kind,start){if(!confirm('删除这份复盘及草稿？不影响任务或其他手记。'))return;state.periodReviews=(state.periodReviews||[]).filter(n=>n.kind!==kind||n.start!==start);if(save())deepReviewArchive()}
function deepReviewArchive(filter='all'){
 filter=['all','week','month'].includes(filter)?filter:'all';
 const rows=(state.periodReviews||[]).filter(n=>filter==='all'||n.kind===filter).sort((a,b)=>b.start.localeCompare(a.start)||b.kind.localeCompare(a.kind));
 modal('复盘档案',reflectTabs([['all','全部'],['week','周复盘'],['month','月复盘']],filter,v=>"deepReviewArchive('"+v+"')")+'<p class="muted">每个周期一份记录；草稿也可继续编辑。旧版随笔形式的复盘仍保留在人生手记。</p>'+(rows.length?rows.map(n=>'<div class="journal-card"><strong>'+esc(deepReviewTitle(n.kind,n.start))+'</strong><p class="muted">'+(n.saved?'已保存':'草稿')+'</p><p class="deep-review-text">'+esc(Array.from(n.memory||n.feeling||n.change||'尚未填写').slice(0,120).join(''))+'</p><button class="ghost full" onclick="deepReviewEditor(\''+n.kind+'\',\''+n.start+'\')">查看或编辑 ›</button></div>').join(''):'<div class="empty">尚无独立复盘。</div>')+'<button class="ghost full" onclick="periodReview(\'week\',\'minutes\',\'review\')">返回旅程复盘</button>','journal-sheet');
}
function deepReviewTask(form){
 const field=form.elements.change,value=field.value,selection=value.slice(field.selectionStart||0,field.selectionEnd||0).trim(),name=(selection||value.split(/\r?\n/).find(s=>s.trim())||'').trim().slice(0,100);
 if(!name){toast('请先填写想做出的改变。');return}
 if(!deepReviewInput(form))return;
 taskForm(undefined,{...quickTaskDraft(name,null),planInbox:true,tags:[]});
}

/* Read-only rhythm and focus reports: shared segmented controls, flat sections. */
const energyNavState={activity:['week','all','gross','all'],element:'all',rhythm:30,innerDays:90,mode:'week',tab:'activity',context:null};
// Personal atlas shares natural and custom periods with journey review.
function energyAtlasPeriodMenu(mode,p){
 // An older explicit invoker can retain its date bounds until the user chooses a natural period.
 const legacy=validReviewPeriod(mode)?null:atlasPeriods.find(x=>x[0]===mode);
 return reportPeriodToolbar(mode,p,'energySelectPeriod(this.value)','',legacy);
}
function energyBackMarkup(){const c=energyNavState.context;return c?'<button class="ghost full" onclick="energyBackToReview()" data-return-review="'+c.mode+'">返回旅程复盘 ›</button>':''}
function energyBackToReview(){const c=energyNavState.context;if(!c)return;if(recordTraceActive())return closeModal();energyNavState.context=null;periodReview(c.mode,c.metric,'rhythm')}
function energySelectPeriod(mode){if(mode==='choose-month'||mode==='choose-year')return reportPeriodPicker(mode.slice(7),energyNavState.mode,energySelectPeriod,()=>energyTabOpen(energyNavState.tab));if(!validAtlasPeriod(mode))return;energyNavState.mode=mode;return energyTabOpen(energyNavState.tab)}
function atlasSelectElement(value){energyNavState.element=/^[0-7]$/.test(value)?value:'all';energyAtlas(...energyNavState.activity)}
function atlasElementSelect(){return '<label class="atlas-source-label">元素筛选<select onchange="atlasSelectElement(this.value)">'+[['all','全部元素'],...Array.from({length:8},(_,i)=>[String(i),reflectName(i)])].map(([v,n])=>'<option value="'+v+'" '+(energyNavState.element===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'}
function energyTabOpen(tab){const mode=energyNavState.mode;if(tab==='activity')return energyAtlas(mode,...energyNavState.activity.slice(1));if(tab==='season')return innerRhythmReport(energyNavState.innerDays,false,mode);if(tab==='rhythm')return rhythmPatternReport(energyNavState.rhythm,energyNavState.context,mode)}
function patternEnergyTabs(tab){return reportSegments([['activity','能量收支'],['rhythm','星期规律'],['season','四季规律']],tab,v=>"energyTabOpen('"+v+"')",'energy-main-tabs')}
function patternFocusTabs(tab){return reportSegments([['tasks','任务记录'],['history','专注记录'],['investment','投入统计'],['patterns','专注规律']],tab,v=>v==='tasks'?'taskArchive()':v==='history'?'focusArchive()':v==='investment'?'focusInvestmentReport()':'focusPatternReport()','focus-main-tabs')}
function patternSection(title,body,meta=''){return '<section class="journal-card pattern-section"><div class="flex between"><h3>'+title+'</h3>'+(meta?'<small>'+meta+'</small>':'')+'</div>'+body+'</section>'}
function patternSummary(items){return '<div class="reflect-summary atlas-summary pattern-report-summary">'+items.map(([label,value,unit])=>'<div><small>'+label+'</small><strong>'+value+'</strong><small>'+unit+'</small></div>').join('')+'</div>'}
function patternValue(v,unit=''){return Number.isFinite(v)?jf(v)+unit:'—'}
function patternLegend(){return '<div class="pattern-legend"><span><i style="background:#8da584"></i>起始能量</span><span><i style="background:#bd9457"></i>记录剩余</span></div>'}
const rhythmWeekdayNames=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function patternRhythmChart(rows,trend=false,label='每周能量节律',grouped=false){
 const values=rows.flatMap(r=>[r.initial,r.end]).filter(Number.isFinite);if(!values.length)return '<p class="muted">暂无有效样本。</p>';
 const daily=rows.some(row=>row.weekday),wide=(daily||grouped)&&rows.length>14,height=daily?165:151;
 const width=wide?68+(grouped?64:26)*rows.length:324;
 const min=Math.min(0,...values),max=Math.max(1,...values),left=34,right=width-(wide?34:8),step=(right-left)/rows.length,y=v=>12+(max-v)/(max-min)*110,x=i=>left+(i+.5)*step,zero=y(0),colors=['#8da584','#bd9457'],keys=['initial','end'];
 let grid=[min,0,max].filter((v,i,a)=>a.indexOf(v)===i).map(v=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="currentColor" opacity=".12"/><text x="28" y="'+(y(v)+3)+'" text-anchor="end" font-size="9" fill="currentColor">'+jf(v)+'</text>'+(wide?'<text x="'+(right+6)+'" y="'+(y(v)+3)+'" font-size="9" fill="currentColor">'+jf(v)+'</text>':'')).join('');
 let marks=keys.map((key,k)=>{if(trend){let parts=[],seg=[];rows.forEach((r,i)=>{if(r[key]===null){if(seg.length)parts.push(seg);seg=[]}else seg.push([x(i),y(r[key])])});if(seg.length)parts.push(seg);return parts.map(a=>'<polyline points="'+a.map(p=>p.join(',')).join(' ')+'" stroke="'+colors[k]+'" stroke-width="2" fill="none"/>'+a.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="2.5" fill="'+colors[k]+'"/>').join('')).join('')}
 return rows.map((r,i)=>{const v=r[key];if(v===null)return '';const w=Math.min(13,step*.32),yy=y(v),dayLabel=r.weekday?r.label+' '+r.weekday:r.label;return '<rect x="'+(x(i)+(k?1:-w-1))+'" y="'+Math.min(yy,zero)+'" width="'+w+'" height="'+Math.max(1,Math.abs(yy-zero))+'" rx="2" fill="'+colors[k]+'"><title>'+esc(dayLabel+' · '+(k?'记录剩余':'起始能量')+' '+jf(v)+' EP · '+r[key+'Count']+' 天')+'</title></rect>'}).join('')}).join('');
 const axisText=(i,y,size,value,extra='')=>'<text x="'+x(i)+'" y="'+y+'" font-size="'+size+'" text-anchor="middle" fill="currentColor"'+extra+'>'+esc(value)+'</text>';
 const showDate=i=>wide||rows.length<=7||i===rows.length-1||(i%2===0&&i<rows.length-2);
 const labels=rows.map((r,i)=>{
  const value=showDate(i)?axisText(i,daily?155:142,trend||rows.length>7?8:10,r.label):'';
  return daily?axisText(i,139,11,r.weekday,' class="rhythm-axis-weekday"')+value:value;
 }).join('');
 const chart='<svg class="pattern-report-chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+(trend?'周度能量趋势，缺失不连线':esc(label+'，无记录留空'))+'">'+grid+marks+labels+'</svg>';
 return (wide?'<div class="rhythm-chart-scroll" dir="rtl" tabindex="0" role="region" aria-label="'+(grouped?esc(label):'近30天逐日能量')+'，可左右滑动" style="--rhythm-chart-width:'+width+'px">'+chart+'</div><p class="muted rhythm-chart-hint">左右滑动查看全部日期</p>':chart)+patternLegend();
}
function patternSimpleRows(rows,metric='average',unit=' min',color='#8da584'){
 const max=Math.max(1,...rows.map(r=>Math.abs(r[metric]??0))),signed=rows.some(r=>r[metric]<0);
 return rows.map(r=>{const v=r[metric],n=r.count;return '<div class="pattern-row"><div class="pattern-row-head"><div><strong>'+esc(r.label)+'</strong>'+(r.detail?'<small>'+esc(r.detail)+'</small>':'')+'</div><small>'+n+(r.unit||' 次')+(n>0&&n<patternMinimum?' · 样本少':'')+'</small><strong>'+patternValue(v,unit)+'</strong></div>'+(v===null?'':signed?'<div class="review-energy-track"><i style="left:'+(v<0?50-Math.abs(v)/max*50:50)+'%;width:'+Math.abs(v)/max*50+'%;background:'+color+'"></i></div>':'<div class="pattern-positive-track"><i style="width:'+Math.max(0,v/max*100)+'%;background:'+color+'"></i></div>')+'</div>'}).join('');
}
function rhythmDetailsTable(rows,daily,groupLabel='星期'){
 const cell=(value,count)=>value===null?'<td class="muted">暂无记录</td>':
  '<td><strong>'+patternValue(value,' EP')+'</strong>'+(daily?'':'<small>'+count+' 天有记录</small>')+'</td>';
 const body=rows.map(x=>'<tr><th scope="row">'+esc(daily?reportDateText(x.day)+' '+x.weekday:x.label)+'</th>'+cell(x.initial,x.initialCount)+cell(x.end,x.endCount)+'</tr>').join('');
 const labels=daily?['日期','起始能量','记录剩余']:[groupLabel,'平均起始','平均记录剩余'];
 return '<details class="atlas-calibration"><summary><strong>数据明细</strong></summary>'+
  '<table class="rhythm-weekday-table"><thead><tr>'+labels.map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></details>';
}
function rhythmWeekdayInsight(weekdays){
 const ranked=weekdays.filter(x=>x.endCount>=patternMinimum).sort((a,b)=>a.end-b.end);
 const low=ranked[0],next=ranked[1];
 return low&&next&&low.end<next.end?'<p class="rhythm-weekday-note">在各有至少 '+patternMinimum+' 天剩余记录的星期中，<strong>'+low.label+'平均剩余最低</strong>，为 '+patternValue(low.end,' EP')+'（'+low.endCount+' 天有记录）。</p>':'';
}
function innerRhythmChart(groups,flow=false){
 const series=flow?[{key:'recovery',count:'activityCount',label:'平均恢复',color:'#8da584',sign:1},{key:'drain',count:'activityCount',label:'平均消耗',color:'#bd826c',sign:-1}]:[{key:'initial',count:'initialCount',label:'平均起始',color:'#8da584',sign:1},{key:'end',count:'endCount',label:'平均记录剩余',color:'#bd9457',sign:1}];
 const value=(g,k)=>g[k.count]>=patternMinimum&&Number.isFinite(g[k.key])?g[k.key]*k.sign:null;
 const values=groups.flatMap(g=>series.map(k=>value(g,k))).filter(Number.isFinite);
 if(!values.length)return '<p class="muted">样本不足，暂无可绘制数据。</p>';
 const min=Math.min(0,...values),max=Math.max(1,...values),left=34,right=310,top=22,bottom=140,step=(right-left)/groups.length,y=v=>top+(max-v)/(max-min)*(bottom-top),zero=y(0);
 const grid=[min,0,max].filter((v,i,a)=>a.indexOf(v)===i).map(v=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="currentColor" opacity="'+(v===0?.3:.1)+'"/><text x="28" y="'+(y(v)+3)+'" text-anchor="end" font-size="9" fill="currentColor">'+jf(v)+'</text>').join('');
 const bars=groups.map((g,i)=>{const x=left+(i+.5)*step;return series.map((k,j)=>{const v=value(g,k);if(v===null)return '';const w=20,cx=x+(j?12:-12),yy=y(v),color=flow?k.color:(g.color||({春:'#7e9d73',夏:'#d64354',秋:'#b78060',冬:'#849cae'}[g.label])||'#849cae'),opacity=flow||j===0?1:.42;return '<rect x="'+(cx-w/2)+'" y="'+Math.min(yy,zero)+'" width="'+w+'" height="'+Math.max(1,Math.abs(yy-zero))+'" rx="3" fill="'+color+'" fill-opacity="'+opacity+'"><title>'+esc(g.label+' · '+k.label+' '+jf(v)+' EP · '+g[k.count]+' 天')+'</title></rect><text x="'+cx+'" y="'+(v<0?yy+12:yy-5)+'" font-size="10" text-anchor="middle" fill="currentColor">'+esc(jf(v))+'</text>'}).join('')+'<text x="'+x+'" y="166" text-anchor="middle" font-size="12" fill="currentColor">'+esc(g.label)+'</text>'}).join('');
 return '<svg class="pattern-report-chart" viewBox="0 0 324 178" role="img" aria-label="'+(flow?'四季能量收支':'四季能量状态')+'，样本不足留空">'+grid+bars+'</svg><div class="pattern-legend">'+series.map((k,j)=>'<span><i style="background:'+(flow?k.color:'#849cae')+';opacity:'+(flow||j===0?1:.42)+'"></i>'+k.label+'</span>').join('')+'</div>';
}
// History overrides are independent of period records and today's theme.
const seasonHistoryLabels=['冬季','春季','夏季','秋季'];
function seasonHistoryApply(days,mode,today=date()){
 if(!state.rhythm.cycle.enabled||!Array.isArray(days)||!days.length||!['auto','0','1','2','3','unknown','excluded'].includes(mode)||days.some(d=>!validPlanDay(d)||d>=today))return false;
 const previous=state.rhythm.seasonOverrides,next={...(previous||{})};
 for(const day of new Set(days)){if(mode==='auto')delete next[day];else next[day]=mode;}
 state.rhythm.seasonOverrides=next;
 if(save())return true;
 if(previous===undefined)delete state.rhythm.seasonOverrides;else state.rhythm.seasonOverrides=previous;
 return false;
}
function seasonHistoryMonth(month,today=date()){
 const current=today.slice(0,7);
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')||month>current||!validPlanDay(month+'-01'))month=current;
 const year=Number(month.slice(0,4)),m=Number(month.slice(5)),first=month+'-01',offset=(new Date(first+'T12:00:00').getDay()+6)%7;
 const nextMonth=addPlanDays(first,32).slice(0,7),next=nextMonth+'-01',length=jord(next)-jord(first),previous=addPlanDays(first,-1).slice(0,7);
 const cells=Array.from({length:Math.ceil((offset+length)/7)*7},(_,i)=>{
  const n=i-offset+1;if(n<1||n>length)return null;
  const day=month+'-'+String(n).padStart(2,'0');
  if(day>=today)return {day,n,disabled:true};
  const override=patternSeasonOverride(day),phase=patternInnerPhase(day,today),auto=patternInnerPhase(day,today,state.rhythm,true);
  return {day,n,override,phase,auto,key:override==='excluded'?'excluded':phase?String(phase.i):'unknown'};
 });
 return {month,year,m,previous,next:nextMonth<=current?nextMonth:'',cells};
}
function seasonHistoryReport(days=90,filter='all',fromReport=false,month='',mode='excluded'){
 days=[30,60,90].includes(days)?days:90;
 const cal=seasonHistoryMonth(month),rows=cal.cells.filter(r=>r&&!r.disabled);
 const actions=[['excluded','排除出四季统计'],['unknown','标记未确认'],['1','改为春季'],['2','改为夏季'],['3','改为秋季'],['0','改为冬季'],['auto','恢复自动推算']];
 if(!actions.some(([v])=>v===mode))mode='excluded';
 const tile=r=>{
  if(!r)return '<span class="season-history-empty" aria-hidden="true"></span>';
  if(r.disabled)return '<span class="season-history-disabled" aria-label="'+esc(r.day+' 不可修改')+'">'+r.n+'</span>';
  const label=r.key==='excluded'?'已排除':r.key==='unknown'?'未确认':seasonHistoryLabels[Number(r.key)],source=r.override!=='auto'?'手动修订'+(r.auto?' · 原推算 '+seasonHistoryLabels[r.auto.i]:''):r.phase?.ongoing?'经期进行中':r.phase?.estimated?'日期估算':r.phase?'实际经期':'无法归类';
  return '<label class="season-history-date" data-season="'+r.key+'" style="--day-color:'+(r.phase?seasonInfo[r.phase.i][3]:'var(--muted)')+'" title="'+esc(label+' · '+source)+'"><input type="checkbox" name="day" value="'+esc(r.day)+'" aria-label="'+esc(r.day+' '+label+' '+source)+'"><span class="season-history-tile"><span class="season-history-day">'+r.n+'</span>'+(r.phase?'<span class="season-history-symbol" aria-hidden="true">'+esc(seasonInfo[r.phase.i][0])+'</span>':'')+(r.override!=='auto'&&r.key!=='excluded'?'<i aria-hidden="true"></i>':'')+'</span></label>';
 };
 const legend=[1,2,3,0].map(i=>'<span><span class="season-history-legend-symbol" aria-hidden="true">'+esc(seasonInfo[i][0])+'</span>'+seasonHistoryLabels[i].slice(0,1)+'</span>').join('')+'<span><i class="season-history-unknown"></i>未确认</span><span><i class="season-history-excluded"></i>已排除</span>';
 const nav='<div class="season-history-nav"><button type="button" class="ghost" id="season-history-prev" aria-label="上个月">‹</button><strong>'+cal.year+'年'+cal.m+'月</strong><button type="button" class="ghost" id="season-history-next" aria-label="下个月" '+(cal.next?'':'disabled')+'>›</button></div>';
 const calendar='<div class="season-history-month"><div class="season-history-grid">'+['一','二','三','四','五','六','日'].map(w=>'<span class="season-history-weekday">'+w+'</span>').join('')+cal.cells.map(tile).join('')+'</div></div><div class="season-history-legend">'+legend+'</div>';
 const form='<form id="season-history-form" class="season-history-form">'+nav+calendar+'<div class="flex between"><small id="season-history-count" aria-live="polite">已选 0 天</small><button class="ghost" type="button" id="season-history-clear" disabled>取消选择</button></div><label class="field">批量处理<select name="mode">'+actions.map(([v,l])=>'<option value="'+v+'" '+(v===mode?'selected':'')+'>'+l+'</option>').join('')+'</select></label><button id="season-history-save" class="primary full" type="submit" disabled>保存修改</button></form>';
 const cycleMode=fromReport==='cycle';
 if(cycleMode)seasonCycleArchiveMonth=cal.month;
 const periods=cycleMode?'<div class="flex between"><small>经期记录</small><button class="ghost" type="button" onclick="rhythmPeriodAddForm()">＋ 补录经期</button></div><details class="atlas-calibration"><summary><strong>本月经期起止记录</strong></summary>'+rhythmCycleJournal(cal.month)+'</details>':'';
 modal(cycleMode?'四季月历':'四季历史管理',form+'<p class="muted">点击历史日期多选，切换月份清空选择。仅修改四季分析归属，原始记录不变。</p>'+periods+'<button class="ghost full" type="button" onclick="'+(fromReport===true?'innerRhythmReport(energyNavState.innerDays)':'closeModal()')+'">'+(fromReport===true?'返回':'关闭')+'</button>','journal-sheet');
 const f=el('season-history-form'),inputs=()=>Array.from(f.querySelectorAll('input[name="day"]'));
 const refresh=()=>{const n=inputs().filter(x=>x.checked).length;el('season-history-count').textContent='已选 '+n+' 天';el('season-history-save').disabled=n===0;el('season-history-clear').disabled=n===0;};
 const open=m=>seasonHistoryReport(days,filter,fromReport,m,f.elements.mode.value);
 el('season-history-prev').onclick=()=>open(cal.previous);
 el('season-history-next').onclick=()=>{if(cal.next)open(cal.next);};
 el('season-history-clear').onclick=()=>{inputs().forEach(x=>x.checked=false);refresh();};
 f.onchange=e=>{if(e.target.name==='day')refresh();};
 f.onsubmit=e=>{e.preventDefault();const data=new FormData(f),selected=data.getAll('day').filter(d=>rows.some(r=>r.day===d)),mode=String(data.get('mode'));if(!selected.length){toast('请选择需要处理的日期');return;}if(seasonHistoryApply(selected,mode)){seasonHistoryReport(days,filter,fromReport,cal.month,mode);toast('已修改 '+new Set(selected).size+' 天四季归属');}};
}
function innerRhythmReport(days=90,standalone=false,mode=null){
 if(!standalone){if(!mode){energyNavState.context=null;mode=([30,60,90].includes(days)?days:90)+'days'}energyNavState.mode=mode;energyNavState.tab='season'}
 const r=patternInnerRhythm(days,date(),standalone?null:atlasPeriod(mode));if(standalone)energyNavState.innerDays=r.days;
 const labels=['平均起始','平均记录剩余','平均活动消耗','平均活动恢复'],metrics=['initial','end','drain','recovery'],counts=['initialCount','endCount','activityCount','activityCount'];
 const groups=r.groups.map(g=>({...g,label:['冬','春','夏','秋'][g.i],color:seasonInfo[g.i][3]}));
 const ordered=[1,2,3,0].map(i=>groups[i]);
 const head=standalone?reportSegments([30,60,90].map(n=>[String(n),'近'+n+'天']),String(r.days),v=>'innerRhythmReport('+v+',true)','report-periods')+'<p class="report-date-range">'+reportDateRange(r.p)+'</p>':energyAtlasPeriodMenu(mode,r.p)+patternEnergyTabs('season');
 const chart=innerRhythmChart(ordered),flow=innerRhythmChart(ordered,true);
 const ongoing=ordered.find(g=>g.i===0)?.ongoing||0,ongoingNote=ongoing?'<p class="muted">本次经期进行中：'+ongoing+' 天暂归冬季，确认结束后自动更新。</p>':'';
 const details=ordered.map(g=>{
  const hasSamples=counts.some(n=>g[n]>=patternMinimum);
  const meta=g.days+' 天归类'+(g.estimated?' · '+g.estimated+' 天暂定或估算':'')+(g.manual?' · '+g.manual+' 天手动修订':'')+(g.ongoing?' · '+g.ongoing+' 天经期进行中':'');
  const values=metrics.map((k,i)=>'<div class="season-detail-metric"><span>'+labels[i]+'</span><strong>'+(g[counts[i]]<patternMinimum?'—':patternValue(g[k],' EP'))+'</strong><small>'+g[counts[i]]+' 天有效'+(g[counts[i]]>0&&g[counts[i]]<patternMinimum?' · 样本不足':'')+'</small></div>').join('');
  return '<section class="season-detail" style="--season-detail-color:'+g.color+';--season-detail-text:'+seasonThemeRow(g.i)[6]+'"><div class="season-detail-heading"><strong>'+esc(g.label)+'季</strong>'+(!hasSamples?'<small>样本不足</small>':'')+'</div><p class="season-detail-meta">'+esc(meta)+'</p>'+(counts.every(n=>g[n]===0)?'<p class="season-detail-empty">暂无有效能量记录</p>':'<div class="season-detail-grid">'+values+'</div>')+'</section>';
 }).join('');
 const note='<p class="muted">已结束经期以实际起止记录为准；当前经期进行中按内在四季暂归冬季，确认结束后自动重新归类。其他阶段是日期估算，非生理检测。已知完整周期按相邻开始日计算长度，当前周期使用设置长度。历史经期缺少结束记录、当前经期超过确认宽限或超出周期的日期不强行归类。各指标至少 '+patternMinimum+' 天有效样本才显示均值；今日不计入剩余、消耗或恢复。手动归属优先于历史推算，排除及未确认日期不参与四季均值。账面能量不代表生理测量，差异不等于因果。'+(r.excluded?' 有 '+r.excluded+' 天已手动排除。':'')+(r.unknown?' 有 '+r.unknown+' 天能量记录无法归类。':'')+'</p>';
 modal(standalone?'四季能量规律':'个人能量图谱',head+patternSection(standalone?'四季能量对比':'四季能量规律', ongoingNote+'<h4>四季能量状态</h4>'+chart+'<h4>四季能量收支</h4>'+flow+'<details class="atlas-calibration"><summary><strong>数据明细</strong></summary><div class="season-detail-list">'+details+'</div></details><details class="atlas-calibration"><summary><strong>统计口径</strong></summary>'+note+'</details>','EP')+(standalone?'':energyBackMarkup()),'atlas-report-sheet');
}
function rhythmDisplayGroups(r){
 if(r.days<=90)return null;
 const groups=new Map(),annual=r.days>365*5,monthly=r.days>365&&!annual,stride=annual?Math.max(1,Math.ceil(r.days/(365*60))):1;
 for(const d of r.rows){
  const key=annual?String(Math.floor(Number(d.day.slice(0,4))/stride)*stride):monthly?d.day.slice(0,7):bweek(d.day);
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(d);
 }
 const unit=annual?(stride===1?'年':stride+'年'):monthly?'月':'周';
 return {label:'按'+unit+'汇总能量节律',unit,rows:[...groups.values()].map(rs=>({label:annual?rs[0].day.slice(0,4)+(stride>1?'–'+rs.at(-1).day.slice(0,4):''):monthly?rs[0].day.slice(0,7):rs[0].day.slice(5),initial:patternMean(rs.map(d=>d.initialValue)),end:patternMean(rs.map(d=>d.endValue)),initialCount:rs.filter(d=>d.initialValue!==null).length,endCount:rs.filter(d=>d.endValue!==null).length}))};
}
function rhythmLedgerMarkup(r,days,mode,limit=60){
 const rows=r.rows.slice().reverse().filter(d=>d.known||d.entries),shown=rows.slice(0,limit);
 const body=shown.map(d=>'<div class="statline"><span>'+esc(d.day)+'</span><div class="reflect-day"><strong>'+(d.known?jf(d.initial)+(d.entries?' → '+jf(d.raw):'')+' EP':'预算未记录')+'</strong><small>'+(d.activityEntries?'恢复 +'+jf(d.recovery)+' · 消耗 −'+jf(d.drain)+(d.neutral?' · 持平 '+d.neutral+' 次':''):'暂无活动能量记录')+(d.calibration?' · 校准 '+epText(d.calibration):'')+'</small></div></div>').join('');
 return '<details class="journal-card atlas-calibration" data-trace-detail="rhythm-ledger" '+(limit>60?'open':'')+'><summary><strong>账面能量与原始流水</strong><span>'+rows.length+' 天</span></summary>'+body+(rows.length>limit?'<button class="ghost full" onclick="rhythmPatternReport('+days+',energyNavState.context,\''+mode+'\','+(limit+60)+')">查看更多记录 ›</button>':'')+'</details>';
}
function atlasWeekdayFlows(p){
 const rows=Array.from({length:7},(_,i)=>({label:rhythmWeekdayNames[(i+1)%7],recovery:0,drain:0,count:0,days:new Set()}));
 for(const v of reviewEnergySamples(p.from,p.to)){
  const r=rows[(new Date(v.day+'T12:00:00').getDay()+6)%7];if(!r)continue;
  r.count++;r.days.add(v.day);if(v.energy>0)r.recovery+=v.energy;else if(v.energy<0)r.drain-=v.energy;
 }
 return rows.map(r=>({...r,days:r.days.size,recovery:epRound(r.recovery),drain:epRound(r.drain)}));
}
function atlasWeekdayFlowMarkup(p){
 const rows=atlasWeekdayFlows(p),max=Math.max(1,...rows.flatMap(r=>[r.recovery,r.drain]));
 const bars=rows.map((r,i)=>{const x=24+i*43,up=r.recovery/max*52,down=r.drain/max*52;
  return '<g><title>'+esc(r.label+' · '+r.days+' 天有记录 · '+(r.count?'恢复 '+reviewEnergyText(r.recovery)+' · 消耗 '+reviewEnergyText(-r.drain):'无记录'))+'</title>'+(r.count?'<rect x="'+(x-9)+'" y="'+(68-up)+'" width="18" height="'+up+'" rx="3" fill="#8da584"/><rect x="'+(x-9)+'" y="68" width="18" height="'+down+'" rx="3" fill="#bd826c"/><text x="'+x+'" y="'+(64-up)+'" text-anchor="middle" font-size="9" fill="currentColor">'+jf(r.recovery)+'</text><text x="'+x+'" y="'+(80+down)+'" text-anchor="middle" font-size="9" fill="currentColor">'+jf(r.drain)+'</text>':'<text x="'+x+'" y="62" text-anchor="middle" fill="currentColor" opacity=".5" font-size="10">—</text>')+'<text x="'+x+'" y="145" text-anchor="middle" font-size="10" fill="currentColor">'+r.label+'</text></g>';
 }).join('');
 return rows.some(r=>r.count)?'<svg class="pattern-report-chart" viewBox="0 0 324 154" role="img" aria-label="按星期累计恢复和消耗，缺失留空"><line x1="8" x2="316" y1="68" y2="68" stroke="currentColor" opacity=".2"/>'+bars+'</svg><div class="pattern-legend"><span><i style="background:#8da584"></i>恢复</span><span><i style="background:#bd826c"></i>消耗</span></div><small>按所选周期的星期累计 EP；不同星期记录天数可能不同，空白不代表零消耗。</small><details class="atlas-calibration"><summary><strong>数据明细</strong></summary>'+rows.map(r=>'<div class="statline"><span>'+r.label+' · '+r.days+' 天</span><strong>'+(r.count?reviewEnergyText(r.recovery)+' / '+reviewEnergyText(-r.drain):'—')+'</strong></div>').join('')+'</details>':'<p class="muted">暂无活动能量记录。</p>';
}
function rhythmPatternReport(days=30,context=null,mode=null,ledgerLimit=60){
 energyNavState.tab='rhythm';
 if(!mode){energyNavState.context=context;mode=context?context.mode:(rhythmPeriods.includes(days)?days:30)+'days'}
 energyNavState.mode=mode;
 const r=patternRhythm(days,date(),atlasPeriod(mode),false);if(rhythmPeriods.includes(r.days))energyNavState.rhythm=r.days;
 const head=energyAtlasPeriodMenu(mode,r.p)+patternEnergyTabs('rhythm')+energyTrendInsightMarkup(r.rows);
 const rows=r.rows.map(({day,initialValue,endValue})=>({day,label:Number(day.slice(5,7))+'/'+Number(day.slice(8)),weekday:rhythmWeekdayNames[new Date(day+'T12:00:00').getDay()],initial:initialValue,end:endValue,initialCount:Number(initialValue!==null),endCount:Number(endValue!==null)}));
 const grouped=rhythmDisplayGroups(r),displayRows=grouped?.rows||rows,title=grouped?.label||'逐日能量节律';
 const rhythm=r.count?patternRhythmChart(displayRows,false,title,!!grouped)+rhythmDetailsTable(displayRows,!grouped,grouped?'周期':'星期')+(grouped?'<small>长周期自动汇总，保留完整日期范围；每组均值仅使用有效记录。</small>':''):'<p class="muted">这个周期暂无可用的能量记录。</p>';
 const weekdays=r.weekdays.map((row,i)=>({...row,label:rhythmWeekdayNames[(i+1)%7]}));
 const weekdaySummary=r.days>=28&&r.count?'<details class="atlas-calibration"><summary><strong>按星期汇总</strong></summary>'+patternRhythmChart(weekdays)+rhythmWeekdayInsight(r.weekdays)+rhythmDetailsTable(weekdays,false)+'</details>':'';

 const trend=grouped?'':patternRhythmChart(r.weeks,true)+'<small>自然周均值，缺失不连线；首尾周可能不完整。</small>';
 const more='<details class="journal-card atlas-more"><summary><strong>更多统计</strong><span class="atlas-reading-arrow" aria-hidden="true"></span></summary>'+weekdaySummary+

  (grouped?'':'<details class="atlas-calibration"><summary><strong>近期节律变化</strong></summary>'+trend+'</details>')+
  '<details class="atlas-calibration"><summary><strong>数据来源与统计口径</strong></summary><p>逐日图仅显示主动确认的起始及已结束日的有效剩余；默认预算不计入起始均值。活动恢复与消耗依据实际流水累计，不包含校准。记录剩余为账面流水推算，不代表睡前感受，今日未结束不纳入。明确持平计入有效反馈，缺失不计入。不同日期上限可能不同；关联不等于因果。</p></details></details>';
 const ledger=rhythmLedgerMarkup(r,days,mode,ledgerLimit);
 const back=energyBackMarkup();
 const flow=patternSection('星期能量收支',atlasWeekdayFlowMarkup(r.p),'EP');
 modal('个人能量图谱',head+flow+'<details class="journal-card atlas-calibration"><summary><strong>'+esc(title)+'</strong></summary>'+rhythm+'</details>'+ledger+atlasCalibrationMarkup(r.p,()=>rhythmPatternReport(days,energyNavState.context,mode))+more+back,'atlas-report-sheet');
}
let focusPatternFilters={cat:'all',subject:'all',tag:'all'},focusPatternFiltersOpen=false;
function focusPatternFilterChange(key,value,days,tab,metric){if(!['cat','subject','tag'].includes(key))return;focusPatternFilters={...focusPatternFilters,[key]:value};focusPatternReport(days,tab,metric)}
function focusPatternReset(days,tab,metric){focusPatternFilters={cat:'all',subject:'all',tag:'all'};focusPatternReport(days,tab,metric)}
function focusPatternToggleFilters(days,tab,metric){focusPatternFiltersOpen=!focusPatternFiltersOpen;focusPatternReport(days,tab,metric)}
function focusPatternToolbar(r,days,tab,metric){
 const count=Object.values(focusPatternFilters).filter(v=>v!=='all').length;
 return '<div class="focus-pattern-toolbar"><div class="focus-pattern-period"><select aria-label="统计周期" onchange="focusPatternReport(Number(this.value),\''+tab+'\',\''+metric+'\')">'+[7,30,90].map(n=>'<option value="'+n+'" '+(n===days?'selected':'')+'>近'+n+'天</option>').join('')+'</select><small>'+reportDateRange(r.p)+'</small></div><button type="button" class="ghost focus-pattern-filter-toggle" aria-expanded="'+focusPatternFiltersOpen+'" aria-controls="focus-pattern-filters" onclick="focusPatternToggleFilters('+days+',\''+tab+'\',\''+metric+'\')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="var(--paper)"/><circle cx="16" cy="12" r="2" fill="var(--paper)"/><circle cx="10" cy="18" r="2" fill="var(--paper)"/></svg>筛选'+(count?' · '+count:'')+'</button></div>';
}
function focusPatternOverview(r){
 const hours=r.minutes>=60,amount=hours?jf(r.minutes/60):jf(r.minutes);
 return '<div class="focus-pattern-overview"><div class="focus-pattern-primary"><small>累计专注</small><div><strong>'+amount+'</strong><span>'+(hours?'小时':'分钟')+'</span></div></div><div class="focus-pattern-secondary"><div><small>专注次数</small><div><strong>'+r.count+'</strong><span>次</span></div></div></div>'+(r.count<patternMinimum?'<small class="focus-pattern-note">'+(r.count?'正在积累样本 · 暂未形成明确规律':'当前筛选下暂无专注记录')+'</small>':'')+'</div>';
}
function focusPatternSlotChart(rows,metric){
 const count=metric==='count',values=rows.map(r=>r[metric]).filter(Number.isFinite),peak=Math.max(0,...values),rough=Math.max(1,peak/5),power=10**Math.floor(Math.log10(rough)),step=count?Math.max(1,Math.ceil(rough/power)*power):Math.max(1,[1,2,5,10].find(n=>n*power>=rough)*power),max=Math.max(step*2,Math.ceil(peak/step)*step),base=152,top=23,left=30,right=322,w=(right-left)/rows.length,x=i=>left+(i+.5)*w,y=v=>base-v/max*(base-top);
 const grid=Array.from({length:Math.round(max/step)+1},(_,i)=>i*step).map(v=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="currentColor" opacity="'+(v===0?.22:.09)+'"/><text x="'+(left-6)+'" y="'+(y(v)+3)+'" text-anchor="end" font-size="10" fill="currentColor" opacity=".6">'+jf(v)+'</text>').join('');
 const bars=rows.map((r,i)=>{const v=r[metric],cx=x(i),valid=Number.isFinite(v)&&v>0,label=v===null?'—':jf(v),h=valid?base-y(v):0;return (valid?'<rect x="'+(cx-17)+'" y="'+y(v)+'" width="34" height="'+h+'" rx="3" fill="#8da584"><title>'+esc(r.label+' · '+label+(count?' 次':' min')+' · '+r.count+' 次记录')+'</title></rect>':'')+'<text x="'+cx+'" y="'+(valid?y(v)-7:base-8)+'" text-anchor="middle" font-size="12" font-weight="'+(valid?'600':'400')+'" opacity="'+(valid?1:.45)+'" fill="currentColor">'+label+'</text><text x="'+cx+'" y="172" text-anchor="middle" font-size="12" fill="currentColor">'+esc(r.label)+'</text><text x="'+cx+'" y="188" text-anchor="middle" font-size="9" fill="currentColor" opacity=".6">'+r.count+'次记录</text>'}).join('');
 return '<svg class="focus-slot-chart" viewBox="0 0 330 196" role="img" aria-label="专注时段'+(count?'次数':'单次平均时长')+'柱状图"><text x="8" y="11" font-size="10" fill="currentColor" opacity=".6">'+(count?'次':'min')+'</text>'+grid+bars+'</svg>';
}
function focusPatternSlotObservation(r,metric){
 const rows=r.slots.filter(s=>s.count>0),reliable=rows.filter(s=>s.count>=patternMinimum);
 if(!rows.length)return '暂无具有明确开始时间的专注记录。';
 if(reliable.length<2)return '当前可比较样本较少，暂不判断最佳专注时段。';
 return '仅展示已记录时段，不代表专注效率。';
}
function focusPatternFilterMarkup(r,days,tab,metric){
 const select=(key,label,options)=>'<label><span>'+label+'</span><select aria-label="'+label+'" onchange="focusPatternFilterChange(\''+key+'\',this.value,'+days+',\''+tab+'\',\''+metric+'\')">'+[['all','全部'],...options].map(([v,n])=>'<option value="'+esc(v)+'" '+(focusPatternFilters[key]===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>';
 return '<div id="focus-pattern-filters" '+(focusPatternFiltersOpen?'':'hidden')+'><div class="pattern-filter-grid">'+select('cat','七元素',Array.from({length:8},(_,i)=>[String(i),reflectName(i)]))+select('subject','专注对象',r.subjectOptions)+select('tag','标签',r.tagOptions.map(t=>[t,t]))+'</div>'+ (Object.values(focusPatternFilters).some(x=>x!=='all')?'<div class="flex between"><small>已筛选 '+r.count+'/'+r.allCount+' 次</small><button class="ghost" onclick="focusPatternReset('+days+',\''+tab+'\',\''+metric+'\')">清除筛选</button></div>':'')+'</div>';
}
function focusPatternMood(r){
 const colors=['#78916e','#b4c2a6','#c3ad85','#a799bf'];
 return r.feedbackCount?'<div class="review-share-track">'+r.moods.map((m,i)=>'<i style="width:'+m.count/r.feedbackCount*100+'%;background:'+colors[i]+'"></i>').join('')+'</div><div class="pattern-four">'+r.moods.map((m,i)=>'<div><small style="color:'+colors[i]+'">'+m.label+'</small><strong>'+m.count+'次</strong></div>').join('')+'</div><small>另有 '+(r.count-r.feedbackCount)+' 次没有填写体验，不纳入比例。</small>':'<p class="muted">暂无主动填写的体验反馈。</p>';
}
function focusPatternReport(days=30,tab='time',metric='count'){
 days=[7,30,90].includes(days)?days:30;tab=['time','duration','context'].includes(tab)?tab:'time';metric=['average','count'].includes(metric)?metric:'count';
 const r=patternFocus(days,focusPatternFilters,date(),tab);
 // Clear only selectors that no longer exist in a new period, keeping categories.
 let changed=false;for(const [key,options] of [['subject',r.subjectOptions.map(x=>x[0])],['tag',r.tagOptions]])if(focusPatternFilters[key]!=='all'&&!options.includes(focusPatternFilters[key])){focusPatternFilters={...focusPatternFilters,[key]:'all'};changed=true}
 if(changed)return focusPatternReport(days,tab,metric);
 const filters={...focusPatternFilters},trace=recordTraceButton(()=>recordTraceFocus(days,tab,metric,filters),()=>{focusPatternFilters={...filters};focusPatternReport(days,tab,metric)},'查看本期样本记录');
 const nav=patternFocusTabs('patterns')+focusPatternToolbar(r,days,tab,metric);
 const stats=focusPatternOverview(r);
 const tabs='<div class="focus-pattern-tabs" role="group" aria-label="分析维度">'+[['time','时段'],['duration','时长'],['context','体验']].map(([key,label])=>'<button type="button" class="'+(key===tab?'active':'')+'" aria-pressed="'+(key===tab)+'" onclick="focusPatternReport('+days+',\''+key+'\',\''+metric+'\')">'+label+'</button>').join('')+'</div>';
 const pct=(n,d)=>d?jf(n/d*100)+'%':'—';let body='';
 if(tab==='time'){

 body='<section class="journal-card pattern-section focus-slot-section"><div class="flex between"><h3>专注时段分布</h3></div>'+focusPatternSlotChart(r.slots,metric)+'<small class="focus-slot-coverage">'+r.timedCount+'/'+r.count+' 次专注具有明确开始时间</small></section>';
 body=body.replace('</section>','<small class="muted">'+esc(focusPatternSlotObservation(r,metric))+'</small></section>');

 }else if(tab==='duration'){

 body=patternSection('单次专注时长分布',patternSimpleRows(r.buckets,'count',' 次')+'<small>含补录；记录时长不等于专注效率。</small>');
 body+=patternSection('计划时长与目标达成',patternSummary([['目标达成',pct(r.achieved,r.plannedCount),r.plannedCount+'次有目标'],['提前结束',r.early,'次'],['超时专注',r.over,'次']])+(r.plannedCount?'<small>仅统计有明确目标的计时记录。</small>':'<small>暂无明确计划时长的计时记录。</small>'));
 }else{
 body=patternSection('专注体验',focusPatternMood(r),r.feedbackCount+' 次主动反馈');
 }
 modal('活动档案',nav+focusPatternFilterMarkup(r,days,tab,metric)+stats+tabs+body+'<div class="trace-report-entry">'+trace+'</div><details class="journal-card atlas-calibration"><summary><strong>数据来源与统计口径</strong></summary><p>只分析有效专注记录，不以未记录时段为零。时段按实际开始时间分类，不拆分跨时段专注；不明确的时间、计划及反馈分别排除。至少3次有效样本才进行组间观察，关联不等于因果。</p></details>','focus-pattern-sheet');
}



function behaviorAssociationOverview(r,name){
 const metric=r.metrics.find(m=>m.key==='end');
 const rows=[['occurred','有「'+name+'」记录的日子'],['absent','确认未进行的日子']].map(([key,label])=>{
  const days=r.rows.filter(row=>row.day<r.p.to&&row.status===key).length,group=metric[key];
  const value=group.average===null?'<strong class="muted">暂无剩余记录</strong>':group.count<patternMinimum?'<strong class="muted">样本不足</strong>':'<strong>'+patternValue(group.average,' EP')+'</strong>';
  return '<div><small>'+esc(label)+'</small>'+value+'<small>'+days+' 天 · '+group.count+' 天有剩余记录</small></div>';
 }).join('');
 const comparison=metric.ready?'平均差值（有记录组减对照组）'+reviewEnergyText(metric.difference):'每组至少 '+patternMinimum+' 天有剩余记录时可比较差值。';
 return patternSection('行为日与对照日','<small>平均记录剩余能量</small><div class="reflect-summary association-overview">'+rows+'</div><small class="association-note">'+comparison+'</small><p class="association-note">剩余能量按当日能量流水计算，今天不参与对照。</p>');
}
function behaviorAssociationSource(b,e){
 if(!e.linked)return recordTraceRef('behavior',e.id,b.id);
 const [type,id,child]=String(e.id||'').split(':');
 if(type==='journey'&&child){
  const r=jproject(id)?.records.find(x=>x.id===child&&x.day===e.day);
  if(!r)return null;
  if(!r.focusId)return recordTraceRef('journey',child,id);
  return state.log.some(l=>l.type==='focus'&&l.id===r.focusId&&l.date===e.day)?recordTraceRef('focus',r.focusId):null;
 }
 if(!child&&['task','focus','energy_event'].includes(type)&&state.log.some(l=>l.type===type&&l.id===id&&l.date===e.day))return recordTraceRef(type,id);
 return null;
}
function behaviorAssociationSourceRow(b,e,energy=null){
 return {name:e.title||b.name,day:e.day,label:e.linked?'联动记录':'手动记录',value:energy===null?e.count+' 次 · '+jf(e.minutes)+' 分钟':reviewEnergyText(energy),ref:behaviorAssociationSource(b,e)};
}
function behaviorAssociationFeedback(r,records=''){
 const f=r.feedback;
 return patternSection('实际能量反馈',f.count?'<div class="association-feedback"><div><strong>'+f.recovery+' / '+f.neutral+' / '+f.drain+'</strong><small>恢复 / 持平 / 消耗</small></div></div><small class="association-note">手动 '+f.manual+' 条 · 联动 '+f.linked+' 条'+(f.count<patternMinimum?' · 样本较少':'')+'</small>'+records:'<small class="muted">暂无实际能量反馈</small>',f.count+' 条');
}

function behaviorAssociationReport(id,days=30,trendDays=7){
 const b=behaviorById(id);if(!b)return;if(behaviorActiveRule(b).metric==='measurement'){behaviorHistory(id,trendDays,'trend',days);return}
 const r=patternBehaviorAssociation(b,days,date(),null,'report'),t=r.totals,colors={occurred:'var(--green)',absent:'#aab5bd',unknown:'var(--line)',outside:'transparent'},labels=Object.fromEntries(behaviorAssociationStatuses);
 const nav=behaviorAnalysisTabs(id,'association',trendDays,r.days)+reportSegments([['30','近30天'],['60','近60天'],['90','近90天']],String(r.days),v=>"behaviorAssociationReport('"+id+"',"+v+","+trendDays+")",'report-periods')+'<p class="report-date-range">'+reportDateRange(r.p)+'</p>';
 const legend='<div class="association-legend association-coverage-values">'+behaviorAssociationStatuses.filter(([k])=>k!=='outside'||t.outside).map(([k,n])=>'<span><strong>'+t[k]+'<small> 天</small></strong><small><i class="association-status-'+k+'" style="background:'+colors[k]+'"></i>'+n+'</small></span>').join('')+'</div>';
 const back=()=>behaviorAssociationReport(id,r.days,trendDays);
 const showFeedback=()=>{
  const rows=patternBehaviorAssociation(b,r.days,date(),null,'report').feedbackSamples.map(s=>behaviorAssociationSourceRow(b,s.entry,s.energy));
  recordTraceRows('实际能量反馈依据',rows,showFeedback);
 };
 const feedbackLink=r.feedback.count?recordTraceButton(showFeedback,back,'查看反馈记录'):'';
 const openDay=day=>{
  const entries=blEntries(b,day,day).filter(e=>Number.isFinite(e.count)&&e.count>0);
  recordTraceRows(day+' · 行为记录',entries.map(e=>behaviorAssociationSourceRow(b,e)),()=>openDay(day));
 };
 const detail='<details class="atlas-calibration" data-trace-detail="behavior-association-days"><summary><strong>逐日样本明细</strong><span>'+r.days+' 天</span></summary><div class="association-day-list">'+r.rows.slice().reverse().map(row=>'<div class="statline"><small>'+esc(row.day)+'</small><span class="association-day-label"><i class="association-status-'+row.status+'" style="background:'+colors[row.status]+'"></i>'+labels[row.status]+'</span><small>'+(row.status==='occurred'?row.manual+'手动 · '+row.linked+'联动':row.status==='absent'?'周记录已确认':'')+'</small></div>'+(row.status==='occurred'?'<div class="association-day-source">'+recordTraceButton(()=>openDay(row.day),back,'查看当日记录')+'</div>':'')).join('')+'</div></details>';
 const coverage='<div class="journal-card pattern-section"><div class="flex between"><h3>样本覆盖</h3><small>'+r.comparable+' 天可对照</small></div>'+legend+detail+'</div>';
 const sources='<details class="atlas-calibration" data-trace-detail="behavior-association-sources"><summary><strong>数据来源与统计口径</strong></summary><p>实际反馈只计明确的主观值（含0 EP），不以估算代替，同一原记录最多计一次；已确认周采用冻结记录。只有完整确认且总量可核对的历史周，才将无记录日期视为确认未进行，其他日期保持未知；创建前不纳入。当天尚未结束，不参与日级对照。记录剩余为账面值，不等同完整日末；不同日期能量上限和其他活动可能不同，差值不代表因果。联动反馈须能定位日期一致的原始记录。</p></details>';
 const more='<details class="journal-card atlas-more" data-trace-detail="behavior-association-more"><summary><strong>样本与统计口径</strong><span class="atlas-reading-arrow" aria-hidden="true"></span></summary>'+coverage+sources+'</details>';
 modal('行为分析',nav+behaviorAssociationFeedback(r,feedbackLink)+behaviorAssociationOverview(r,b.name)+more,'behavior-association-sheet');
}

/* Reward ledger: a read-only view of recorded coin and XP settlements. */
const rewardLedgerPeriods=[['today','今日'],['week','本周'],['lastweek','上周'],['month','本月']];
const rewardLedgerMetrics=[['coins','金币'],['xp','XP']];
const rewardLedgerFilters=[['all','全部'],['gain','获得'],['spend','消耗']];
function rewardLedgerPeriod(mode,today=date()){return mode==='today'?{from:today,to:today,label:'今日'}:reflectPeriod(mode,today)}
function rewardLedgerData(mode='today',today=date(),logs=state.log){
 const p=rewardLedgerPeriod(mode,today),rows=[],values=Array.from({length:8},(_,cat)=>({cat,coins:0,xp:0}));let income=0,expense=0,xp=0,xpLoss=0;
 for(const l of logs){if(!reflectIn(l.date,p.from,p.to))continue;const coins=Number.isFinite(l.coins)?l.coins:0,x=Number.isFinite(l.xp)?l.xp:0;if(!coins&&!x)continue;const cat=reflectCat(l.cat);rows.push({log:l,coins,xp:x,cat});income+=Math.max(0,coins);expense+=Math.max(0,-coins);xp+=Math.max(0,x);xpLoss+=Math.max(0,-x);values[cat].coins+=Math.max(0,coins);values[cat].xp+=Math.max(0,x)}
 rows.sort((a,b)=>b.log.date.localeCompare(a.log.date)||(Number(b.log.time)||0)-(Number(a.log.time)||0));return {p,rows,values,income,expense,xp,xpLoss};
}
function rewardLedgerSigned(n){return (n>0?'+':n<0?'−':'')+jf(Math.abs(n))}
function rewardLedgerDonut(r,metric){
 const total=metric==='coins'?r.income:r.xp,values=r.values.filter(v=>v[metric]>0),label=metric==='coins'?'获得金币':'获得经验';
 if(!total)return '<p class="journal-empty">该周期暂无'+label+'记录。</p>';
 return '<div class="reward-ledger-chart">'+elementDonut(values,metric,label,jf(total),'reward-ledger')+elementShareLegend(values,metric,jf)+'</div>';
}
function rewardLedgerRow(r){
 const coin=r.coins?'<span class="'+(r.coins<0?'reward-ledger-negative':'reward-ledger-coin')+'">'+rewardLedgerSigned(r.coins)+' '+resourceIcon('coin')+'</span>':'<span class="reward-ledger-none">—</span>',xp=r.xp?'<span class="'+(r.xp<0?'reward-ledger-negative':'reward-ledger-xp')+'">'+rewardLedgerSigned(r.xp)+' XP</span>':'<span class="reward-ledger-none">—</span>';
 return '<div class="reward-ledger-row"><span>'+esc(r.log.text||'未命名记录')+'</span>'+coin+xp+'</div>';
}
function rewardLedger(mode='today',metric='coins',filter='all'){
 if(!rewardLedgerPeriods.some(x=>x[0]===mode))mode='today';if(!rewardLedgerMetrics.some(x=>x[0]===metric))metric='coins';if(!rewardLedgerFilters.some(x=>x[0]===filter))filter='all';
 const r=rewardLedgerData(mode),call=(p,m,f)=>"rewardLedger('"+p+"','"+m+"','"+f+"')",rows=r.rows.filter(x=>filter==='all'||(filter==='gain'?(x.coins>0||x.xp>0):(x.coins<0||x.xp<0))),groups=new Map();
 for(const row of rows){const d=row.log.date;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(row)}
 const summary='<div class="reflect-summary reward-ledger-summary"><div><small>获得金币</small><strong class="reward-ledger-coin">+'+jf(r.income)+'</strong></div><div><small>消耗金币</small><strong class="reward-ledger-negative">'+(r.expense?'−':'')+jf(r.expense)+'</strong></div><div><small>获得经验</small><strong class="reward-ledger-xp">+'+jf(r.xp)+'</strong></div></div>'+(r.xpLoss?'<p class="muted">经验减少 '+jf(r.xpLoss)+' XP</p>':'');
 const chart='<section class="journal-card reward-ledger-source"><div class="reward-ledger-heading"><h3>奖励来源</h3>'+reportSegments(rewardLedgerMetrics,metric,m=>call(mode,m,filter),'reward-ledger-metrics')+'</div>'+rewardLedgerDonut(r,metric)+'</section>';
 const details='<div class="reward-ledger-heading reward-ledger-detail-heading"><h3>收支明细</h3><div class="reward-ledger-filters" role="group" aria-label="收支筛选">'+rewardLedgerFilters.map(([v,n])=>'<button type="button" aria-pressed="'+(v===filter)+'" class="'+(v===filter?'active':'')+'" onclick="'+call(mode,metric,v)+'">'+n+'</button>').join('')+'</div></div><div class="journal-list reward-ledger-list">'+[...groups].map(([day,items])=>'<section class="journal-group"><div class="journal-day"><time datetime="'+esc(day)+'">'+esc(journalDateLabel(day))+'</time></div><div class="journal-card reward-ledger-day">'+items.map(rewardLedgerRow).join('')+'</div></section>').join('')+(!rows.length?'<p class="journal-empty">该周期暂无符合筛选条件的奖励记录。</p>':'')+'</div>';
 modal('奖励流水','<div class="reward-ledger">'+reportSegments(rewardLedgerPeriods,mode,p=>call(p,metric,filter),'report-periods')+'<p class="report-date-range">'+(mode==='today'?esc(journalDateLabel(r.p.from)):esc(reportDateRange(r.p)))+'</p>'+summary+chart+details+'<p class="muted reward-ledger-note">仅统计已记录的金币和 XP 变动；未标记元素的奖励归入未归属。</p></div>','journal-sheet');
}

function focusInvestmentDuration(m){return m<60?jf(m)+' min':jf(m/60)+' h'}
function focusInvestmentChart(r){
 const max=Math.max(1,...r.buckets.flatMap(x=>[x.current||0,x.previous||0])),step=280/r.buckets.length,w=Math.min(14,step*.3);
 const grid=[0,.5,1].map(v=>'<line x1="30" x2="310" y1="'+(110-v*90)+'" y2="'+(110-v*90)+'" stroke="currentColor" opacity=".12"/><text x="26" y="'+(113-v*90)+'" text-anchor="end" font-size="9" fill="currentColor">'+jf(max*v)+'</text>').join('');
 const marks=r.buckets.map((x,i)=>{const cx=30+(i+.5)*step;return ['previous','current'].map((key,k)=>{const v=x[key];if(v===null||!v)return '';const h=v/max*90;return '<rect class="focus-investment-'+key+'" x="'+(cx+(k?1:-w-1))+'" y="'+(110-h)+'" width="'+w+'" height="'+h+'" rx="2"><title>'+esc(x.label+' · '+(key==='current'?'本期':'上期同期')+' '+v+' min')+'</title></rect>'}).join('')+'<text x="'+cx+'" y="127" text-anchor="middle" font-size="10" fill="currentColor">'+esc(x.label)+'</text>'}).join('');
 return '<svg class="focus-investment-chart" viewBox="0 0 320 137" role="img" aria-label="专注时长同期对比，单位分钟">'+grid+marks+'</svg>';
}
function focusInvestmentReport(mode='week'){
 const r=focusInvestmentStats(mode),week=r.mode==='week',label=week?'本周':'本月',prior=week?'上周':'上月',delta=r.currentMinutes-r.previousMinutes,change=delta===0?'与上期同期持平':(delta>0?'较上期同期增加 ':'较上期同期减少 ')+focusInvestmentDuration(Math.abs(delta))+(r.previousMinutes>0?'（'+jf(Math.abs(delta)/r.previousMinutes*100)+'%）':''),extra=r.matched<r.elapsed?'<small>上月较短，趋势仅比较前 '+r.matched+' 天；本月完整累计 '+focusInvestmentDuration(r.minutes)+'。</small>':'';
 const summary='<div class="focus-investment-summary"><div><small>'+label+(r.matched<r.elapsed?'同期':'')+'</small><strong>'+focusInvestmentDuration(r.currentMinutes)+'</strong><small>'+reportDateRange(r.current)+'</small></div><div><small>'+prior+'同期</small><strong>'+focusInvestmentDuration(r.previousMinutes)+'</strong><small>'+reportDateRange(r.previous)+'</small></div></div>';
 const trend='<section class="journal-card pattern-section"><div class="flex between"><h3>专注趋势</h3>'+reportSegments([['week','周'],['month','月']],r.mode,v=>"focusInvestmentReport('"+v+"')",'focus-investment-period')+'</div>'+summary+focusInvestmentChart(r)+'<div class="focus-investment-legend"><span><i class="focus-investment-current"></i>'+label+'</span><span><i class="focus-investment-previous"></i>'+prior+'同期</span></div><p class="muted">'+(r.currentMinutes||r.previousMinutes?change:'两期均无专注记录')+'</p>'+extra+'</section>';
 const elements='<section class="journal-card pattern-section"><h3>'+label+'专注元素分布</h3>'+(r.minutes?'<div class="review-share-track" role="img" aria-label="专注元素分布">'+r.elements.filter(v=>v.minutes>0).map(v=>'<i data-element="'+v.cat+'" style="width:'+100*v.minutes/r.minutes+'%"></i>').join('')+'</div><details class="atlas-calibration"><summary><strong>元素明细</strong></summary>'+elementShareLegend(r.elements,'minutes',focusInvestmentDuration)+'</details>':'<p class="muted">暂无专注记录。</p>')+'</section>';
 modal('活动档案',patternFocusTabs('investment')+trend+elements+'<p class="muted">仅统计已记录的计时及补录专注，不重复计入任务完成时长。无记录不代表没有投入。</p>','focus-pattern-sheet');
}


/* Optional, local world encounters. No activity, energy, or reward ledger entries. */
const timeMailEnvelope='<svg width="35" height="35" viewBox="0 0 40 40" fill="none" aria-hidden="true"><g transform="rotate(-9 19 23)" stroke="#93714c" stroke-width="1.4" stroke-linejoin="round"><rect x="3" y="12" width="31" height="21" rx="3" fill="#f5e6c9"/><path d="M4 31l12-11h5l12 11" fill="#fff8e6"/><path d="M4 14l13 10q2 1 4 0l12-10" fill="#fff8e6"/></g><path fill="#b28a4c" d="M31 1q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7M22 3q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3"/></svg>';
const timeMailStamp='<svg viewBox="0 0 110 68" width="102" height="63" aria-hidden="true"><g transform="rotate(8 75 34)"><rect x="50" y="4" width="53" height="59" rx="1" stroke="#b3a78a" stroke-width="1.5" stroke-dasharray="2 3" fill="#fffdf4"/><path fill="#dae3e2" d="M54 8h45v51H54z"/><circle cx="84" cy="21" r="7" fill="#e9ad70"/><path d="M54 43q14-25 26-9t19 0v25H54z" fill="#92b4b4"/><path d="M54 46q10 8 26-6t19-8v27H54z" fill="#567b7e"/><path d="M54 52q15 1 22-2t23-1v10H54z" fill="#fbf1dc"/><path d="M60 21l4 2 4-3m-1-4 2 1 3-2" stroke="#577b7b" fill="none"/></g><g stroke="#9d8f73" fill="none" opacity=".7" stroke-width="1.1"><circle cx="39" cy="42" r="19"/><circle cx="39" cy="42" r="16"/><path d="M3 39q9-6 18-2t19 0 23 0m-60 8q9-6 18-2t19 0 23 0m-60 8q9-6 18-2t19 0 23 0"/></g></svg>';
// Calendar anniversaries are calculated from the original journal date.
function timeMailDays(day){
 const days=new Map();
 if(!validPlanDay(day))return days;
 const d=Number(day.slice(-2)),last=d===monthLength(day);
 for(const months of [3,6,9,12,24,36]){
  const first=planningMonthShift(day,-months),end=monthLength(first);
  // Clamp each original date forward: e.g. Nov 28, 29 and 30 all arrive on Feb 28.
  for(let n=d;n<=end&&(last||n===d);n++)days.set(first.slice(0,8)+String(n).padStart(2,'0'),months);
 }
 return days;
}
function timeMailRows(day=date(),entries=null){
 const days=timeMailDays(day);
 if(!days.size)return [];
 if(!state.lifeTreasureRefs?.length&&!state.lifeNotes?.some(n=>days.has(n.day))&&
    ![...days.keys()].some(d=>state.rhythm.days[d]?.journeyNote))return [];
 const treasures=new Set(lifeTreasureClean(state.lifeTreasureRefs).map(imprintRecordKey)),seen=new Set(),rows=[];
 for(const e of entries||lifeEntries(null,null,days)){
  if(!days.has(e.day))continue;
  const ref=lifeTreasureRef(e),key=imprintRecordKey(ref);
  if(!key||seen.has(key)||!(ref.type==='personal'||ref.type==='daily'||treasures.has(key)))continue;
  seen.add(key);
  const months=days.get(e.day);
  rows.push({entry:e,ref,key,months,label:months<12?months+' 个月前':months/12+' 年前'});
 }
 return rows;
}
let timeMailSkippedDay='';
function timeMailSkip(day=date()){
 timeMailSkippedDay=day;
 try{localStorage.setItem(KEY+'-time-mail-skip',day)}catch{} // Session fallback if storage is unavailable.
 render();
}
function timeMailbox(day=date()){
 const echo=worldEchoMarkup(day);
 if(timeMailSkippedDay===day)return echo;
 try{if(localStorage.getItem(KEY+'-time-mail-skip')===day)return echo}catch{}
 const rows=timeMailRows(day);if(!rows.length)return echo;
 const summary=rows.length===1?rows[0].label+'寄给你的手记':'有 '+rows.length+' 封过去的手记';
 const letter='<aside class="world-echo time-mail" aria-label="时光来信">'+timeMailEnvelope+'<div class="echo-copy"><strong>时光来信</strong><small>'+summary+'</small></div>'+
  '<button type="button" class="ghost" aria-label="今天略过时光来信" onclick="timeMailSkip()">略过</button><button type="button" class="ghost mail-go" onclick="timeMailOpen()">拆开 ›</button></aside>';
 return echo?'<div class="home-mailbox">'+letter+echo+'</div>':letter;
}
// Replies belong to a source, not the day's journal. Keep the original text, tags and metrics intact.
function timeMailRepliesValid(value){
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return Object.entries(value).every(([key,rows])=>{
  let ref;try{ref=JSON.parse(key)}catch{return false}
  const clean=lifeTreasureClean([ref])[0];
  return !!clean&&imprintRecordKey(clean)===key&&Array.isArray(rows)&&rows.every(r=>
   r&&validPlanDay(r.day)&&typeof r.text==='string'&&r.text.trim()&&r.text.length<=2000);
 });
}
function timeMailReplies(e){
 const key=imprintRecordKey(lifeTreasureRef(e));
 return key&&state.timeMailReplies?.[key]||[];
}
function timeMailThread(e,compact=false){
 const rows=timeMailReplies(e);
 if(!rows.length)return '';
 const body=rows.map(r=>'<div class="mail-comment"><small>'+esc(journalDateLabel(r.day))+' · 回信</small><p>'+esc(r.text)+'</p></div>').join('');
 return compact?'<details class="mail-thread"><summary>回信 · '+rows.length+'</summary>'+body+'</details>':'<div class="mail-thread">'+body+'</div>';
}
function timeMailPruneReplies(){
 if(!state.timeMailReplies)return;
 for(const key of Object.keys(state.timeMailReplies)){
  const ref=JSON.parse(key);
  if(!recordTraceExists(ref)||!String(imprintRecordNote(state,ref)).trim())delete state.timeMailReplies[key];
 }
}
function timeMailSaveReply(ref,value){
 const key=imprintRecordKey(ref),text=typeof value==='string'?value.trim():'';
 if(!key||!text||text.length>2000||!recordTraceExists(ref)||!imprintRecordEntry(ref))return false;
 const before=JSON.stringify(state);
 state.timeMailReplies??={};
 (state.timeMailReplies[key]??=[]).push({day:date(),text});
 return saveStateOrRollback(before);
}
function timeMailReplyForm(ref){
 const e=imprintRecordEntry(ref);
 if(!e){recordTraceBack();return}
 modal('写回信','<form id="mail-reply"><small class="muted">'+esc(journalDateLabel(e.day))+' · '+esc(e.title||'手记')+'</small>'+
  '<label class="field">想对那时的自己说些什么？<textarea name="reply" rows="5" maxlength="2000" required></textarea></label>'+
  '<p class="muted">回信会留在原手记下方。</p><button type="submit" class="primary full">保存回信</button></form>','journal-sheet');
 const form=el('mail-reply');
 form.onsubmit=ev=>{
  ev.preventDefault();
  if(form!==el('mail-reply'))return;
  const text=form.elements.reply.value.trim();
  if(!text){toast('写点什么再保存吧。');return}
  if(!timeMailSaveReply(ref,text)){toast('回信未保存，请检查原记录和存档。');return}
  recordTraceBack();toast('回信已附在原手记下方。');
 };
}

function timeMailOpen(index=0,preferredKey=''){
 const day=date(),rows=timeMailRows(day);
 if(!rows.length){closeModal();render();return}
 const found=preferredKey?rows.findIndex(r=>r.key===preferredKey):-1;
 const i=found>=0?found:Math.max(0,Math.min(index,rows.length-1));
 const {entry:e,ref,key,label}=rows[i];
 const back=()=>{render();timeMailOpen(i,key)};
 const original=recordTraceRegister(()=>recordTraceView(ref),back,'返回来信');
 const reply=recordTraceRegister(()=>timeMailReplyForm(ref),back,'返回来信');
 const pager=rows.length<2?'':'<div class="mail-pager"><button type="button" class="ghost" onclick="timeMailOpen('+((i+rows.length-1)%rows.length)+')">上一封</button><small>'+(i+1)+' / '+rows.length+'</small><button type="button" class="ghost" onclick="timeMailOpen('+((i+1)%rows.length)+')">下一封</button></div>';
 const paper='<section class="mail-paper"><header><div><b>'+label+'的你</b><small>'+esc(journalDateLabel(e.day))+' · '+esc(lifeSourceLabel(e))+'</small></div>'+timeMailStamp+'</header>'+
  '<h3>'+esc(e.title||'手记')+'</h3><div class="mail-note">'+esc(e.note)+'</div></section>';
 const actions='<div class="mail-actions"><button type="button" class="ghost" onclick="recordTraceInvoke('+original+')">查看原文 ›</button><button type="button" class="primary" onclick="recordTraceInvoke('+reply+')">写回信</button></div>';
 modal('时光来信',paper+timeMailThread(e)+pager+actions,'journal-sheet');
}

function worldEchoState(s=state){const v=s.worldEcho;return {last:Number.isSafeInteger(v?.last)&&v.last>=0?v.last:-1}}
function worldEchoPlan(day=date(),s=state){
 const n=jord(day)-jord('2026-12-15');if(!Number.isFinite(n)||n<0)return null;
 const cycle=Math.floor(n/14),phase=n%14,offset=2+(cycle*7%6);
 if(phase<offset||phase>offset+4||worldEchoState(s).last>=cycle)return null;
 return {cycle,kind:cycle%3===1?'memory':cycle%3===2?'seed':'letter'};
}
function worldEchoMarkup(day=date()){
 const e=worldEchoPlan(day);if(!e)return '';
 return '<aside class="world-echo" aria-label="世界的回响"><span class="echo-mark" aria-hidden="true">✧</span><div class="echo-copy"><strong>一份回响</strong><small>有空时，再拆开它。</small></div><button type="button" class="ghost" onclick="worldEchoDismiss()" aria-label="忽略这次回响">略过</button><button type="button" class="ghost" onclick="worldEchoOpen()">打开 ›</button></aside>';
}
function worldEchoMemory(day){
 const cutoff=jord(day)-14,entries=lifeEntries();
 // The same source should not arrive in both envelopes on the same day.
 const arriving=new Set(timeMailRows(day,entries).map(r=>r.entry));
 const rows=entries.filter(e=>!arriving.has(e)&&!e.review&&jord(e.day)<=cutoff&&e.note.trim().length>0);
 if(!rows.length)return null;
 const selected=rows[Math.abs(Math.floor(jord(day)/14))%Math.min(rows.length,30)],chars=Array.from(selected.note.trim());
 return {day:selected.day,title:selected.title,note:chars.slice(0,280).join('')+(chars.length>280?'…':'')};
}
function worldEchoLetter(day){
 const n=jord(day),from=jfrom(n-27),days=new Set(state.log.filter(l=>['task','focus','energy_event'].includes(l.type)&&reflectIn(l.date,from,day)).map(l=>l.date));
 return (days.size?'<p>过去四周，有 '+days.size+' 天留下了行动或感受的记录。它们只是生活的一部分，还有许多未被记录的时刻，也同样属于你。</p>':'<p>有些日子没有留下记录，但它们依然是你走过的路。</p>')+'<p>你不需要把每个清晨都过成一个目标，也不需要让每个夜晚都带着成果。愿你记得，慢下来、发发呆、享受一顿饭，也是生活本来的样子。</p>';
}
function worldEchoRead(day=date(),open=true){
 const e=worldEchoPlan(day);if(!e)return null;
 const old=state.worldEcho,unlocked=state.gardenUnlocked.slice();
 const grant=open&&e.kind==='seed'&&!state.gardenUnlocked.includes(gardenEchoId);
 state.worldEcho={last:e.cycle};if(grant)state.gardenUnlocked.push(gardenEchoId);
 if(!save()){if(old===undefined)delete state.worldEcho;else state.worldEcho=old;state.gardenUnlocked=unlocked;return null}
 return {...e,grant};
}
function worldEchoDismiss(){if(worldEchoRead(date(),false))render()}
function worldEchoOpen(){
 const day=date(),e=worldEchoRead(day);if(!e)return;
 let title='写给此刻的你',body=worldEchoLetter(day);
 if(e.kind==='memory'){
  const m=worldEchoMemory(day);
  if(m){title='时间写下的回信';body='<p>那时的你，曾经这样写过：</p><div class="world-echo-quote"><small>'+esc(m.day)+' · '+esc(m.title||'手记')+'</small><p>'+esc(m.note)+'</p></div><p>不必评判当时的自己，也不必急着回答。只是在今天，再听一听那时的声音。</p>'}
 }
 if(e.grant){title='世界赠予的微光';body='<p>有一枚特别的种子，悄悄落进了你的世界。</p><p>它不需要任何金币或番茄，也不需要完成挑战。你可以在以后新建旅程时选择「'+esc(gardenSpeciesRow(gardenEchoId)[1])+'」，慢慢陪它长大。</p><p>愿你把它留给一件不必证明价值、只因喜欢而做的事。</p>'}
 render();modal('世界的回响','<div class="world-echo-letter"><div class="echo-art" aria-hidden="true">✧</div><small class="echo-eyebrow">ECHOES OF YOUR WORLD</small><h3>'+esc(title)+'</h3>'+body+'<p class="echo-signed">—— 七境</p><p class="echo-foot">无需完成任务，也无需回复。</p><button type="button" class="full" onclick="closeModal()">收下这份心意</button></div>','journal-sheet');
}
