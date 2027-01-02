/* Life Quest V0.5: rolling journeys and focus notes. Local data only. */
'use strict';
const JDAY=86400000;
const jnum=(n,d=0)=>Number.isFinite(Number(n))?Number(n):d;
const jround=n=>Math.round(n*100)/100;
const jclamp=(n,a,b)=>Math.min(b,Math.max(a,jnum(n,a)));
const jdate=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const jord=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return NaN;const v=Date.parse(d+'T00:00:00Z');return Number.isFinite(v)&&new Date(v).toISOString().slice(0,10)===d?v/JDAY:NaN};
const jfrom=n=>new Date(n*JDAY).toISOString().slice(0,10);
const jid=x=>typeof x==='string'&&/^[a-z0-9]{1,80}$/.test(x);
const jtxt=(x,n=1000)=>String(x??'').slice(0,n);
function journeyDefault(name=''){return {id:uid(),name,cat:4,unit:'小节',total:0,baseline:0,start:date(),target:'',unitMinutes:45,sessionMinutes:45,frequency:3,weekdays:[],cap:2,level:null,records:[],plant:'sunflower',gardenSince:date(),paused:false}}
function journeyMigrate(s){
 if(!Array.isArray(s.journeys))s.journeys=[];
 const seen=new Set();
 s.journeys=s.journeys.filter(p=>p&&typeof p==='object').slice(0,200).map(p=>{
  let id=jid(p.id)&&!seen.has(p.id)?p.id:uid();seen.add(id);
  let total=jclamp(p.total,0,100000),baseline=jclamp(p.baseline,0,total),ids=new Set();
  let records=(Array.isArray(p.records)?p.records:[]).filter(r=>r&&typeof r==='object'&&Number.isFinite(jord(r.day))).map(r=>{
   let rid=jid(r.id)&&!ids.has(r.id)?r.id:uid();ids.add(rid);
   return {id:rid,day:r.day,minutes:jclamp(r.minutes,0,jid(r.focusId)?Number.MAX_SAFE_INTEGER:1440),quantity:jclamp(r.quantity,0,100000),note:jtxt(r.note,10000),focusId:jid(r.focusId)?r.focusId:'',...(Number.isFinite(r.energy)?{energy:r.energy}:{}),rewarded:!!r.rewarded,activityType:typeof r.activityType==='string'?r.activityType:''};
  });
  return {id,name:jtxt(p.name||'未命名旅程',100),cat:Math.round(jclamp(p.cat,0,6)),unit:jtxt(p.unit||'小节',30),total,baseline,start:Number.isFinite(jord(p.start))?p.start:date(),target:Number.isFinite(jord(p.target))?p.target:'',unitMinutes:jclamp(p.unitMinutes,1,1440),sessionMinutes:Math.round(jclamp(p.sessionMinutes,1,180)),frequency:Math.round(jclamp(p.frequency,1,7)),weekdays:Array.isArray(p.weekdays)?[...new Set(p.weekdays.filter(d=>Number.isInteger(d)&&d>=0&&d<=6))]:[],cap:jclamp(p.cap,.1,100000),level:p.level===undefined?-2:journeyEnergyLevel(p.level),records,...(journeyDailyTarget(p)?{dailyMinutes:journeyDailyTarget(p)}:{}),...gardenFields(p),...journeyGoalFields({...p,start:Number.isFinite(jord(p.start))?p.start:date()})};
 });
 let logIds=new Set();
 for(const l of s.log||[]){if(!l||l.type!=='focus')continue;if(!jid(l.id)||logIds.has(l.id))l.id=uid();logIds.add(l.id);l.note=jtxt(l.note,10000);l.tags=jtxt(l.tags,300);l.focusMood=jtxt(l.focusMood,20);l.journeyId=jid(l.journeyId)?l.journeyId:'';l.notePending=!!l.notePending;}
 if(s.timer){s.timer.journeyId=jid(s.timer.journeyId)?s.timer.journeyId:'';s.timer.noteDraft=jtxt(s.timer.noteDraft,10000)}
 s.journeyModel=1;return s;
}
function jproject(id){return state.journeys.find(p=>p.id===id)}

/* Time goals use the same original records as quantity projects, never a second ledger. */
function journeyGoalType(p){return ['cumulative','ongoing'].includes(p?.goalType)?p.goalType:'complete'}
function journeyTimeGoal(p){return journeyGoalType(p)!=='complete'}
function journeyOngoing(p){return journeyGoalType(p)==='ongoing'}
function journeyGoalPeriod(p){return p?.goalPeriod==='week'?'week':'day'}
function journeyGoalMinutes(p){return Math.round(jclamp(p?.goalMinutes||120,1,journeyGoalPeriod(p)==='week'?10080:1440))}
function journeyGoalSince(p){return Number.isFinite(jord(p?.goalSince))?Math.max(jord(p.start),jord(p.goalSince)):jord(p.start)}
function journeyGoalFields(p){
 const type=journeyGoalType(p);
 if(type==='complete')return {};
 if(type==='cumulative'){const min=journeyLinkUnit(p)==='minute';return {goalType:type,unit:min?'分钟':'小时',unitMinutes:min?1:60,cap:min?180:3}}
 return {goalType:type,unit:'分钟',unitMinutes:1,total:0,baseline:0,target:'',goalPeriod:journeyGoalPeriod(p),goalMinutes:journeyGoalMinutes(p),goalSince:jfrom(journeyGoalSince(p))};
}
function journeyCanRecord(p,day=date()){return !!p&&!p.paused&&validPlanDay(day)&&day>=p.start&&(journeyOngoing(p)||p.total>0&&!gardenComplete(p))}
function journeyTimeQuantity(p,minutes){return journeyOngoing(p)?0:journeyLinkUnit(p)==='hour'?minutes/60:minutes}
function journeyHasHistory(p){return p.baseline>0||p.records.length>0||state.log.some(l=>l.linkedJourneyId===p.id||l.journeyId===p.id)||(state.behaviors||[]).some(b=>b.entries.some(e=>e.linkedJourneyId===p.id))}
function journeyGrowthDays(p,day=date(),logs=state?.log||[]){return new Set(journeyRecords(p,logs).filter(r=>r.day>=p.start&&r.day<=day&&r.minutes>0).map(r=>r.day)).size}
function journeyPeriodStats(p,today=date()){
 const now=jord(today),since=journeyGoalSince(p),period=journeyGoalPeriod(p),target=journeyGoalMinutes(p),step=period==='week'?7:1,week=now-(new Date(now*JDAY).getUTCDay()+6)%7,anchor=period==='week'?week:now,records=journeyRecords(p).filter(r=>r.day>=p.start&&r.day<=today),days=new Map();
 for(const r of records)if(r.minutes>0){const n=jord(r.day);days.set(n,(days.get(n)||0)+r.minutes)}
 const bucket=(from,to,scope)=>{let minutes=0,recorded=0;for(let n=Math.max(from,scope);n<=Math.min(to,now);n++){if(days.has(n)){recorded++;minutes+=days.get(n)}}return {from:jfrom(from),to:jfrom(to),minutes,recorded,met:minutes>=target}};
 const rows=[];for(let i=(period==='week'?3:6);i>=0;i--){const from=anchor-i*step,to=from+step-1;if(to<since)continue;rows.push({...bucket(from,to,since),current:i===0,partial:from<since})}
 const current=rows.find(r=>r.current)||{from:jfrom(anchor),to:jfrom(anchor+step-1),minutes:0,recorded:0,met:false,current:true,partial:true};
 const finished=rows.filter(r=>!r.current&&!r.partial),known=finished.filter(r=>r.recorded>0),met=known.filter(r=>r.met).length;
 return {period,target,current,rows,met,known:known.length,unknown:finished.length-known.length,rate:known.length?Math.round(met/known.length*100):null,weekMinutes:bucket(week,week+6,jord(p.start)).minutes,totalMinutes:records.reduce((a,r)=>a+r.minutes,0)};
}
function journeyGoalLabel(p){return journeyOngoing(p)?'持续型':journeyGoalType(p)==='cumulative'?'累计型':'完成型'}


/* Live links use the original task, energy, and manual behavior records. */
function journeyLinkProject(id,day=date(),old=''){const p=jid(id)?jproject(id):null;return p&&validPlanDay(day)&&day>=p.start&&(journeyCanRecord(p,day)||id===old)?p:null}
function journeyCompletionLinkDefault(t,day=date(),draft=correctionDraft(t)){
 const template=t.linkedJourneyId||'',hasDraft=typeof draft.linkedJourneyId==='string',tracked=typeof draft.journeyTemplateId==='string';
 // A newer template edit wins; old unlinked drafts must not mask an active preset.
 if(hasDraft&&(tracked?draft.journeyTemplateId===template:!!draft.linkedJourneyId||!template))return journeyLinkProject(draft.linkedJourneyId,day,draft.linkedJourneyId)?.id||'';
 return journeyLinkProject(template,day,taskFocusJourneyHistory(t.id,template,day)?template:'')?.id||'';
}
function journeyLinkUnit(p){if(journeyOngoing(p))return 'minute';const u=String(p?.unit||'').trim().toLowerCase();return ['分钟','min','mins','minute','minutes'].includes(u)?'minute':['小时','h','hr','hours','hour'].includes(u)?'hour':'quantity'}
function journeyEventDefault(name,day=date()){const key=blEnergyName(name);if(!key)return '';const l=state.log.filter(l=>l.type==='energy_event'&&typeof l.linkedJourneyId==='string'&&blEnergyName(l.text)===key).sort((a,b)=>(b.recordedAt??b.time??0)-(a.recordedAt??a.time??0))[0];return journeyLinkProject(l?.linkedJourneyId,day)?.id||''}
function journeyEventSync(input){const f=input?.form,e=f?.elements?.linkedJourneyId;if(!e||f.dataset?.editing==='1'||f.dataset?.journeyTouched==='1')return;const id=journeyEventDefault(input.value,f.dataset?.day||date());if(e.value!==id&&f.elements.linkedJourneyQuantity)f.elements.linkedJourneyQuantity.value='';e.value=id;energyEventRefreshJourney(f)}
function journeyLinkSpec(id,quantity,day,old='',mode=null){if(!id)return {linkedJourneyId:'',linkedJourneyQuantity:null,linkedJourneyMode:''};const p=journeyLinkProject(id,day,old);if(!p)return null;const unit=mode&&id===old&&['minute','hour','quantity'].includes(mode)?mode:journeyLinkUnit(p),q=quantity==null||quantity===''?0:Number(quantity);if(!Number.isFinite(q)||q<0||q>100000)return null;return {linkedJourneyId:p.id,linkedJourneyQuantity:unit==='quantity'?jround(q):null,linkedJourneyMode:unit}}
function journeyLinkOverlap(id,day,start,end,exclude=''){
 if(!id||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;
 return state.log.some(l=>{if(l.id===exclude||l.date!==day||l.energyFeedbackOnly)return false;let a,b;if(l.type==='energy_event'&&l.linkedJourneyId===id){a=energyEventStart(l);b=l.time}else if(l.type==='task'&&l.linkedJourneyId===id){const p=recordedActual(l);a=p?.start;b=p?.end}else if(l.type==='focus'&&l.journeyId===id&&l.source!=='manual'&&!(Number.isFinite(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes)){a=l.sessionStartedAt;b=l.sessionEndedAt}return Number.isFinite(a)&&Number.isFinite(b)&&start<b&&a<end});
}
function journeyLinkConfirmOverlap(id,day,start,end,exclude=''){return !journeyLinkOverlap(id,day,start,end,exclude)||confirm('该时间段与同一旅程的另一条活动记录重叠。若是同一次活动，请取消并修改原记录；若确实是独立记录，可确认继续。')}
// Snapshot task-to-journey attribution separately from direct journey focus and rewards.
function taskFocusJourneyId(task,day=date()){return task?journeyLinkProject(task.linkedJourneyId,day)?.id||'':''}
function taskFocusJourneyHistory(taskId,id,day){return !!id&&state.log.some(l=>l.type==='focus'&&l.taskId===taskId&&l.taskJourneyId===id&&l.date===day)}
// Use the confirmed same-day total for untimed records; exact ranges can prove independent time.
function journeyTaskFocusAttribution(logs){
 const groups=new Map(),focus=new Map(),rest=new Map(),key=l=>l.taskId+':'+l.date,mins=l=>Math.max(0,Number(l.minutes)||0);
 for(const l of logs)if(l.type==='focus'&&l.taskId&&jid(l.taskJourneyId)&&!l.journeyId&&jid(l.id)&&mins(l)>0){const k=key(l);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(l)}
 const tasks=new Map(),allFocus=new Map();
 for(const l of logs)if(l.taskId&&groups.has(key(l))){const k=key(l);if(l.type==='task'&&!tasks.has(k))tasks.set(k,l);if(l.type==='focus')allFocus.set(k,(allFocus.get(k)||0)+mins(l))}
 const union=ranges=>{let out=[];for(const r of ranges.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])){const last=out.at(-1);if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else out.push(r.slice())}return out};
 const length=ranges=>ranges.reduce((n,r)=>n+r[1]-r[0],0);
 for(const [k,rows] of groups){const task=tasks.get(k),range=task?reflectInvestmentRange(task):null,original=task?(mins(task)||allFocus.get(k)||0):0;
  let exact=[],unknown=0,budget=task&&!range&&mins(task)>0?original:Infinity;
  // Reliable intervals have priority. Paused or manually entered focus can only use
  // the remaining inclusive task duration, not invent another independent interval.
  const ordered=rows.slice().sort((a,b)=>(a.time||0)-(b.time||0)||a.id.localeCompare(b.id)),untimed=[];
  for(const l of ordered){const r=reflectInvestmentRange(l);if(!r){untimed.push(l);continue}const next=union([...exact,r]),effective=length(next)-length(exact);exact=next;const credited=Math.min(budget,effective);focus.set(l,credited);budget-=credited}
  const timedOverlap=range?length(union(exact.map(r=>[Math.max(r[0],range[0]),Math.min(r[1],range[1])]).filter(r=>r[1]>r[0]))):length(exact);
  if(range)budget=Math.max(0,original-timedOverlap);
  for(const l of untimed){const credited=Math.min(budget,mins(l));focus.set(l,credited);budget-=credited;unknown+=credited}
  if(task)rest.set(task,Math.max(0,original-timedOverlap-unknown));
 }
 return {focus,rest};
}
// Scope the shared report attribution to this journey. Do not suppress an event
// using a same-name activity credited to another journey, or an uncertain interval.
function journeyEnergyCredits(p,eligible,logs,attribution,own){
 const events=eligible.filter(l=>l.type==='energy_event');
 if(!events.length)return new Map();
 const direct=new Map(own.filter(r=>r.focusId).map(r=>[r.focusId,r]));
 const base=eligible.filter(l=>l.type==='task'||l.type==='focus');
 const group=l=>l.taskId+':'+l.date;
 const foreign=new Set(logs.filter(l=>l.taskId&&((l.type==='task'&&l.linkedJourneyId!==p.id)||(l.type==='focus'&&l.taskJourneyId!==p.id))).map(group));
 const scoped=base.filter(l=>{
  if(!l.taskId||!foreign.has(group(l)))return true;
  // If ownership is split between journeys, use only fully credited intervals.
  const credited=l.type==='task'?attribution.rest.get(l):attribution.focus.get(l);
  return credited===undefined||credited===l.minutes;
 });
 for(const l of logs)if(l.type==='focus'&&direct.get(l.id)?.day===l.date&&direct.get(l.id)?.minutes===l.minutes&&!scoped.includes(l))scoped.push(l);
 const days=events.map(l=>l.date).sort(),rows=reflectActivityRows(days[0],days.at(-1),false,false,null,[...scoped,...events]).rows;
 return new Map(rows.filter(r=>r.source==='energy_event').map(r=>[r.sortId,r.minutes]));
}
function journeyRecords(p,logs=state?.log||[]){
 if(!Array.isArray(logs))logs=state?.log||[];
 const own=journeyTimeGoal(p)?(p.records||[]).map(r=>({...r,quantity:journeyTimeQuantity(p,r.minutes)})):(p.records||[]),seen=new Set(),rows=[];
 let remaining=Math.max(0,p.total-p.baseline-own.reduce((sum,r)=>sum+r.quantity,0));
 const attribution=journeyTaskFocusAttribution(logs),linked=logs.filter(l=>['task','energy_event'].includes(l.type)&&!l.energyFeedbackOnly&&l.linkedJourneyId===p.id&&jid(l.id)||l.type==='focus'&&l.taskJourneyId===p.id&&attribution.focus.has(l));
 // Auto-linked behavior activity already has a task, focus, or energy source.
 for(const b of state.behaviors||[])for(const e of b.entries){
  if(e.linkedJourneyId===p.id&&jid(e.id))linked.push({...e,id:'behavior:'+b.id+':'+e.id,sourceId:e.id,behaviorId:b.id,type:'behavior',date:e.day});
 }
 const today=date(),eligible=linked.filter(l=>validPlanDay(l.date)&&l.date>=p.start&&l.date<=today).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||0)-(b.time||0)||a.id.localeCompare(b.id));
 const energyCredits=journeyEnergyCredits(p,eligible,logs,attribution,own);
 for(const l of eligible){if(seen.has(l.id))continue;seen.add(l.id);let minutes=l.type==='energy_event'?energyEventDuration(l)||0:Math.max(0,Number(l.minutes)||0);if(l.type==='task'&&!minutes&&l.taskId)minutes=logs.filter(f=>f.type==='focus'&&f.taskId===l.taskId&&f.date===l.date).reduce((sum,f)=>sum+Math.max(0,Number(f.minutes)||0),0);
 if(l.type==='energy_event'&&!minutes)continue;
 const originalMinutes=minutes;if(l.type==='task'&&attribution.rest.has(l))minutes=attribution.rest.get(l);if(l.type==='focus')minutes=attribution.focus.get(l)||0;if(l.type==='energy_event'&&energyCredits.has(l.id))minutes=energyCredits.get(l.id);
 const quantityMinutes=l.type==='energy_event'?minutes:originalMinutes;
 const q=l.type==='focus'?0:l.linkedJourneyMode==='minute'?quantityMinutes:l.linkedJourneyMode==='hour'?quantityMinutes/60:Math.max(0,Number(l.linkedJourneyQuantity)||0);
 const quantity=journeyTimeGoal(p)?journeyTimeQuantity(p,minutes):Math.min(remaining,l.linkedJourneyMode==='hour'?q:jround(q));remaining=Math.max(0,remaining-quantity);if(!minutes&&!quantity)continue;
 rows.push({id:l.id,sourceId:l.type==='behavior'?l.sourceId:l.id,sourceType:l.type,day:l.date,minutes,quantity,note:l.type==='energy_event'?energyEventNote(l.energyNote):l.note||'',focusId:l.type==='focus'?l.id:'',energy:l.energy,rewarded:false,activityType:l.activityType||'',...(l.type==='behavior'?{behaviorId:l.behaviorId}:{})});
 }return own.concat(rows)
}
function journeyDailyMinutes(p,day=date()){return journeyRecords(p).filter(r=>r.day===day).reduce((sum,r)=>sum+r.minutes,0)}
function journeyDailyTarget(p){return Number.isInteger(p.dailyMinutes)&&p.dailyMinutes>0&&p.dailyMinutes<=1440?p.dailyMinutes:0}
function journeyDailyMarkup(p){const target=journeyDailyTarget(p);if(!target)return '';const minutes=journeyDailyMinutes(p);return '<div class="journey-fact journey-daily-target"><span>今日投入目标</span><strong>'+jf(minutes)+' / '+target+' 分钟</strong></div><div class="bar" role="progressbar" aria-label="今日投入目标" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.min(100,Math.round(minutes/target*100))+'"><span style="width:'+Math.min(100,minutes/target*100)+'%"></span></div>'}

function jdone(p,logs=state?.log||[]){return jround(p.baseline+journeyRecords(p,logs).reduce((a,r)=>a+r.quantity,0))}
function jweekdays(p){if(p.weekdays.length)return p.weekdays;return Array.from({length:p.frequency},(_,i)=>(1+Math.floor(i*7/p.frequency))%7)}
function jallowed(p,n){return jweekdays(p).includes(new Date(n*JDAY).getUTCDay())}
function jslots(p,from,to){if(!Number.isFinite(to)||to<from)return 0;let days=to-from+1,w=Math.floor(days/7),n=w*jweekdays(p).length;for(let k=0;k<days%7;k++)if(jallowed(p,from+w*7+k))n++;return n}
// Project age is not evidence of a stable pace: actual samples must span a week.
function journeyPaceEvidence(records,qualifies){
 const dates=[...new Set(records.filter(qualifies).map(r=>jord(r.day)).filter(Number.isFinite))].sort((a,b)=>a-b),span=dates.length?dates.at(-1)-dates[0]+1:0;
 return {count:dates.length,span,stage:span>=28&&dates.length>=7?'established':span>=7&&dates.length>=3?'initial':'insufficient'};
}
function journeyPaceBasis(evidence,days){
 return (evidence.stage==='initial'?'初步估算 · ':'')+'近 '+days+' 天实际节奏（含休息日）';
}
function journeyRemainingLabel(f,today=date()){
 if(!f.finish)return '暂无法预测';
 if(f.remaining===0)return f.finish;
 const days=Math.max(1,jord(f.finish)-jord(today)+1);
 return days<7?'约 '+days+' 天':'约 '+jf(Math.round(days/7*10)/10)+' 周';
}
function journeyWeeklyAdvice(p,f){
 if(!f.observed||f.remaining<=0||f.needWeekly===null||f.needWeekly<=0||!p.target||jord(p.target)<jord(date()))return '';
 const gap=f.needWeekly-f.pace;
 return '<p class="muted journey-estimate">'+(gap>0.005?'每周建议增加约 '+jf(gap)+' '+esc(p.unit)+' 投入。':'近期投入达到目标所需节奏。')+'</p>';
}
function journeyCumulativeForecast(p,today=date()){
 const now=jord(today),start=jord(p.start),end=jord(p.target),records=journeyRecords(p).filter(r=>r.day>=p.start&&r.day<=today),minutes=records.reduce((a,r)=>a+r.minutes,0),perUnit=journeyLinkUnit(p)==='hour'?60:1,done=jround(p.baseline+minutes/perUnit),remaining=Math.max(0,jround(p.total-done)),days=Math.min(28,Math.max(1,now-start+1)),recent=records.filter(r=>jord(r.day)>=now-days+1),evidence=journeyPaceEvidence(recent,r=>r.minutes>0),observed=evidence.stage!=='insufficient',pace=observed?recent.reduce((a,r)=>a+r.minutes,0)/perUnit/days*7:0,from=Math.max(now,start),left=Number.isFinite(end)?end-from+1:null;
 const finish=remaining===0?(records.filter(r=>r.minutes>0).map(r=>r.day).sort().pop()||today):pace>0&&remaining*7/pace<36500?jfrom(from+Math.max(0,Math.ceil(remaining*7/pace)-1)):'';
 return {done,remaining,minutes,perUnit,remainingMinutes:remaining*perUnit,evidence,observed,pace,finish,finishKind:remaining===0?'已完成':observed?journeyPaceBasis(evidence,days):'等待更多实际记录',next:Math.min(remaining,p.sessionMinutes/perUnit),nextDay:jfrom(from),cap:p.sessionMinutes/perUnit,slots:left||0,required:left>0?remaining/left:0,needWeekly:left>0?remaining*7/left:null,infeasible:false};
}
function jforecast(p,today=date()){
 if(journeyGoalType(p)==='cumulative')return journeyCumulativeForecast(p,today);
 if(journeyOngoing(p)){const s=journeyPeriodStats(p,today);return {minutes:s.totalMinutes,done:s.current.minutes,remaining:Math.max(0,s.target-s.current.minutes),next:p.sessionMinutes,perUnit:1,finish:'',finishKind:'持续投入，无固定完成日期'}}
 let now=jord(today),start=jord(p.start),from=Math.max(now+(journeyRecords(p).some(r=>r.day===today)?1:0),start),end=jord(p.target),remaining=Math.max(0,jround(p.total-jdone(p))),records=journeyRecords(p).filter(r=>jord(r.day)>=start&&jord(r.day)<=now),minutes=records.reduce((a,r)=>a+r.minutes,0);
 let unitQty=records.reduce((a,r)=>a+r.quantity,0),perUnit=journeyTimeGoal(p)?(journeyLinkUnit(p)==='hour'?60:1):unitQty>0&&minutes>0?minutes/unitQty:p.unitMinutes;
 let cap=Math.floor(Math.min(p.cap,p.sessionMinutes/perUnit)*100)/100,days=Math.min(28,Math.max(1,now-start+1)),recent=records.filter(r=>jord(r.day)>=now-days+1),recentQty=recent.reduce((a,r)=>a+r.quantity,0),evidence=journeyPaceEvidence(recent,r=>r.minutes>0||r.quantity>0),observed=evidence.stage!=='insufficient',pace=observed?recentQty/days*7:cap*jweekdays(p).length,slots=jslots(p,from,end),required=slots?remaining/slots:remaining===0?0:Infinity;
 let next=remaining===0?0:Math.min(remaining,cap,Number.isFinite(end)&&slots?Math.ceil(required*100)/100:cap);
 let nextDay=from;while(!jallowed(p,nextDay))nextDay++;
 let finish='',finishKind=observed?journeyPaceBasis(evidence,days):'按设定计划估算';
 if(!p.total){finishKind='请先设置目标总量'}else if(remaining===0){finish=records.filter(r=>r.quantity>0).map(r=>r.day).sort().pop()||today;finishKind='已完成'}else if(pace>0&&observed){let n=Math.ceil(remaining/(pace/7));if(n<36500)finish=jfrom(from+n-1)}else if(pace>0&&cap>0){let count=Math.ceil(remaining/cap),n=nextDay;if(count<=36500){let weeks=Math.floor((count-1)/jweekdays(p).length);n+=weeks*7;count-=weeks*jweekdays(p).length;while(count>1){n++;if(jallowed(p,n))count--}finish=jfrom(n)}}
 let needWeekly=Number.isFinite(end)&&end>=from?remaining*7/(end-from+1):null;
 return {remaining,done:jdone(p),perUnit,minutes,remainingMinutes:remaining*perUnit,pace,evidence,observed,finish,finishKind,slots,required,next,nextDay:jfrom(nextDay),cap,needWeekly,infeasible:remaining>0&&Number.isFinite(end)&&(slots===0||required>cap+1e-8)};
}
function journeyPlan(p,f){if(!p.total||f.remaining<=0||f.cap<=0)return '';let n=jord(f.nextDay),end=jord(p.target),remaining=f.remaining,rows=[];while(remaining>0&&rows.length<7){if(jallowed(p,n)){let slots=jslots(p,n,end),q=Math.min(remaining,f.cap,slots?Math.ceil(remaining/slots*100)/100:f.cap);if(q<=0)break;rows.push('<div class="statline"><span>'+jfrom(n)+'</span><strong>'+jf(q)+' '+esc(p.unit)+' · '+jf(q*f.perUnit)+' 分</strong></div>');remaining=jround(remaining-q)}n++}return '<details class="journey-plan"><summary>查看接下来 '+rows.length+' 次计划</summary>'+rows.join('')+'<p class="muted">实际记录后自动重排；尚未占用 Google 日历时段。</p></details>'}
const jf=n=>Number.isFinite(n)?Number(n.toFixed(2)).toString():'—';
const journeyFoldKey='lifequest-journey-fold-v1';
let journeyFoldPrefs=null;
function journeyFoldPreferences(){
 if(journeyFoldPrefs===null){journeyFoldPrefs=new Map();try{let raw=JSON.parse(localStorage.getItem(journeyFoldKey)||'[]');if(Array.isArray(raw))for(const entry of raw.slice(0,200)){if(Array.isArray(entry)&&jid(entry[0])&&typeof entry[1]==='boolean')journeyFoldPrefs.set(entry[0],entry[1])}}catch{}}
 return journeyFoldPrefs;
}
function journeyDefaultOpen(items){let latest='',chosen=items[0]?.id||'';for(const p of items){for(const r of journeyRecords(p)){if(r.day<=date()&&r.day>latest&&(r.minutes>0||r.quantity>0)){latest=r.day;chosen=p.id}}}return chosen}
function journeyFoldOpen(p,defaultId){let prefs=journeyFoldPreferences();return prefs.has(p.id)?prefs.get(p.id):p.id===defaultId}
function journeySaveFolds(){let prefs=journeyFoldPreferences(),ids=new Set(state.journeys.map(p=>p.id));for(const id of prefs.keys())if(!ids.has(id))prefs.delete(id);try{localStorage.setItem(journeyFoldKey,JSON.stringify([...prefs]))}catch{}}
function journeyFoldLabel(root){let button=root?.querySelector('[data-journey-fold-all]'),cards=[...(root?.querySelectorAll('[data-journey-fold]')||[])];if(button){const label=cards.some(c=>c.open)?'全部折叠':'全部展开';button.textContent=label;button.setAttribute?.('aria-label',label);button.setAttribute?.('title',label)}}
function journeyFoldChanged(node){if(!node.isConnected||node.dataset.foldOpen===String(node.open))return;node.dataset.foldOpen=String(node.open);journeyFoldPreferences().set(node.dataset.journeyFold,node.open);journeySaveFolds();journeyFoldLabel(node.closest('.journey-page'))}
function journeyFoldAll(button){let root=button.closest('.journey-page'),cards=[...root.querySelectorAll('[data-journey-fold]')],open=!cards.some(c=>c.open),prefs=journeyFoldPreferences();for(const c of cards){c.open=open;c.dataset.foldOpen=String(open);prefs.set(c.dataset.journeyFold,open)}journeySaveFolds();journeyFoldLabel(root)}
function journeyRecordTotals(rows){
 return {rows,days:new Set(rows.map(r=>r.day)).size,minutes:rows.reduce((sum,r)=>sum+reflectMinutes(r.minutes),0),quantity:jround(rows.reduce((sum,r)=>sum+(Number(r.quantity)||0),0))};
}
function journeyWeek(p,today=date(),records=journeyRecords(p)){
 const from=bweek(today),rows=records.filter(r=>reflectIn(r.day,from,today)&&r.day>=p.start&&(r.minutes>0||r.quantity>0));
 return {from,to:today,...journeyRecordTotals(rows)};
}
function journeyWeekDuration(minutes){
 const hours=Math.floor(minutes/60),rest=jround(minutes%60);
 return hours?hours+' 小时'+(rest?' '+jf(rest)+' 分钟':''):jf(minutes)+' 分钟';
}
function journeyWeekTotals(p,w){
 const quantity=journeyLinkUnit(p)==='quantity'&&w.quantity>0;
 const main=quantity?jf(w.quantity)+' '+p.unit:journeyWeekDuration(w.minutes);
 const secondary=quantity?(w.minutes>0?journeyWeekDuration(w.minutes):''):'有记录 '+w.days+' 天';
 return '<strong>'+esc(main)+'</strong>'+(secondary?' <span>· '+esc(secondary)+'</span>':'');
}
function journeyLinkedTasks(p){return (state.tasks||[]).filter(t=>t.linkedJourneyId===p.id&&!isTaskGroup(t)&&(!done(t)||recurring(t)))}
function journeyLinkedTaskMarkup(p){
 const tasks=journeyLinkedTasks(p);if(!tasks.length)return '';
 return '<details class="journey-plan journey-linked-tasks"><summary>关联任务 · '+tasks.length+' 项</summary>'+tasks.map(t=>'<div class="statline"><strong>'+esc(t.name)+'</strong><small>'+esc(repeatLabel(t))+'</small></div>').join('')+'<p class="muted">完成时保留关联并填写实际投入，才计入旅程进度。</p></details>';
}
function journeyWeekMarkup(p){
 const w=journeyWeek(p),linked=journeyLinkedTasks(p).length;
 if(!w.rows.length)return '<div class="journey-week-line"><small>本周暂无记录'+(linked?' · 关联 '+linked+' 项任务':'')+'</small>'+(linked?'<button class="ghost journey-week-open" type="button" onclick="event.preventDefault();event.stopPropagation();journeyHistory(&quot;'+esc(p.id)+'&quot;,&quot;all&quot;)">查看关联 <span aria-hidden="true">›</span></button>':'')+'</div>';
 return '<div class="journey-week-line"><small>本周 '+journeyWeekTotals(p,w)+'</small><button class="ghost journey-week-open" type="button" aria-label="'+esc(p.name+' · 查看本周记录')+'" onclick="event.preventDefault();event.stopPropagation();journeyHistory(&quot;'+esc(p.id)+'&quot;,&quot;week&quot;)">查看记录 <span aria-hidden="true">›</span></button></div>';
}
function journeyCompactRecordLink(p){
 const w=journeyWeek(p),linked=journeyLinkedTasks(p).length;
 if(!w.rows.length&&!linked)return '';
 const scope=w.rows.length?'week':'all',label=w.rows.length?'查看记录':'查看关联';
 return '<button class="ghost journey-compact-record" type="button" aria-label="'+esc(p.name+' · '+label)+'" onclick="event.preventDefault();event.stopPropagation();journeyHistory(&quot;'+esc(p.id)+'&quot;,&quot;'+scope+'&quot;)">'+label+' <span aria-hidden="true">›</span></button>';
}
function journeyProjectSummary(p,f,percent){
 const g=gardenState(p),icon=gardenStageVisual(p.plant,g.stageIndex),progress=journeyOngoing(p)?(f.period==='week'?'本周 ':'今日 ')+jf(f.current.minutes)+' / '+f.target+' 分钟':p.total?jf(f.done)+' / '+jf(p.total)+' '+esc(p.unit):'等待设置总量';
 const attention=['dry','wilted','dormant'].includes(g.health)?'<span class="journey-seed-health seed-'+g.health+'">'+esc(g.label)+'</span>':'';
 return '<summary class="journey-fold-summary"><div class="journey-fold-row"><span class="journey-fold-icon" aria-hidden="true">'+icon+'</span><div class="journey-fold-copy"><h3>'+esc(p.name)+'</h3><small>'+esc(state.cats[p.cat])+' · '+progress+'</small><div class="journey-fold-progress"><div class="bar" role="progressbar" aria-label="项目进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'"><span style="width:'+percent+'%"></span></div><strong class="journey-fold-percent">'+jf(percent)+'%</strong></div></div><svg class="journey-fold-chevron" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 4 4 4-4"/></svg></div><div class="journey-seed-summary"><small>'+esc(g.species)+' · <strong>'+esc(g.stage)+'</strong></small>'+attention+journeyCompactRecordLink(p)+'</div></summary>';
}

function journeyPeriodChart(s){
 const max=Math.max(s.target,...s.rows.map(r=>r.minutes),1),day=s.period==='day';
 const bars=s.rows.map(r=>{const label=day?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(r.from+'T12:00:00').getDay()]:r.from.slice(5).replace('-','.')+'–'+r.to.slice(5).replace('-','.');const value=r.recorded?jf(r.minutes):'—';return '<div class="journey-chart-item '+(r.current?'current':'')+'"><small>'+esc(value)+'</small><div class="journey-chart-track"><span class="journey-chart-target" style="bottom:'+s.target/max*100+'%"></span><span class="journey-chart-fill '+(r.met?'met':!r.recorded?'unknown':'')+'" style="height:'+Math.max(2,r.minutes/max*100)+'%" title="'+esc(r.from+' '+value+' 分钟')+'"></span></div><small>'+esc(label)+'</small></div>'}).join('');
 return '<div class="journey-stat-chart"><div class="journey-chart-heading"><strong>近'+(day?'7日':'4周')+'投入</strong><small>目标 '+s.target+' min</small></div><div class="journey-period-chart '+(day?'daily':'weekly')+'">'+bars+'</div><small class="journey-chart-legend">已达标 '+s.met+' · 未达标 '+(s.known-s.met)+' · 未记录 '+s.unknown+'（完整周期）</small></div>';
}
function journeyCumulativeSeries(p,today=date()){
 const end=jord(today),from=Math.max(jord(p.start),end-29),records=journeyRecords(p).filter(r=>r.day>=p.start&&r.day<=today),daily=new Map();for(const r of records){const n=jord(r.day);daily.set(n,(daily.get(n)||0)+r.minutes)}
 let sum=records.filter(r=>jord(r.day)<from).reduce((n,r)=>n+r.minutes,0),rows=[];for(let n=from;n<=end;n++){sum+=daily.get(n)||0;rows.push({day:jfrom(n),hours:sum/60})}return rows;
}
function journeyCumulativeChart(p){
 const rows=journeyCumulativeSeries(p);if(!rows.length||!rows.some(r=>r.hours>0))return '<div class="journey-stat-chart"><div class="journey-chart-heading"><strong>积累轨迹</strong><small>近30日</small></div><p class="muted">有实际投入后显示累计曲线。</p></div>';
 const max=Math.max(1,...rows.map(r=>r.hours)),x=i=>32+i*274/Math.max(1,rows.length-1),y=v=>108-v/max*88,pts=rows.map((r,i)=>[x(i),y(r.hours)]),line=pts.map((a,i)=>i?'H'+a[0]+'V'+a[1]:'M'+a[0]+' '+a[1]).join(' '),last=pts[pts.length-1],grid=[0,.5,1].map(v=>'<line x1="32" x2="306" y1="'+y(v*max)+'" y2="'+y(v*max)+'" stroke="var(--line)" stroke-dasharray="3 3"/><text x="27" y="'+(y(v*max)+3)+'" text-anchor="end">'+jf(v*max)+'h</text>').join('');
 return '<div class="journey-stat-chart"><div class="journey-chart-heading"><strong>积累轨迹</strong><small>近30日 · 实际投入</small></div><svg class="journey-cumulative-chart" viewBox="0 0 320 130" role="img" aria-label="近30日累计实际投入 '+jf(rows[rows.length-1].hours)+' 小时">'+grid+'<path d="'+line+' V108 H32 Z" fill="var(--green)" opacity=".09"/><path d="'+line+'" fill="none" stroke="var(--green)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="'+last[0]+'" cy="'+last[1]+'" r="3" fill="var(--green)"/><text x="32" y="125">'+esc(rows[0].day.slice(5))+'</text><text x="306" y="125" text-anchor="end">'+esc(rows[rows.length-1].day.slice(5))+'</text></svg></div>';
}
function journeyCumulativeDetails(p,f){
 const records=journeyRecords(p).filter(r=>r.day>=p.start&&r.day<=date()&&r.minutes>0),days=new Set(records.map(r=>r.day)).size,unit=esc(p.unit),deadline=p.target?jord(p.target)-jord(date()):null;
 const metric=(n,v)=>'<div class="journey-metric"><small>'+n+'</small><strong class="journey-hours">'+v+'</strong></div>';
 const timing=p.target?'<div class="journey-facts"><div class="journey-fact"><span>截止日期</span><strong>'+esc(p.target)+'</strong></div>'+(f.remaining>0?'<div class="journey-fact"><span>'+(deadline<0?'已超过截止日期':'剩余天数')+'</span><strong>'+Math.abs(deadline)+' 天</strong></div>'+(f.needWeekly!==null?'<div class="journey-fact"><span>建议投入</span><strong>每周 '+jf(f.needWeekly)+' '+unit+'</strong></div>':''):'')+'</div>':'';
 return '<div class="journey-metrics">'+metric('实际投入',jf(f.minutes/60)+' <span>h</span>')+metric('距离目标',jf(f.remaining)+' <span>'+unit+'</span>')+'</div>'+(p.baseline?'<small class="muted">初始进度 '+jf(p.baseline)+' '+unit+'，不计入实际投入。</small>':'')+journeyCumulativeChart(p)+'<div class="journey-metrics journey-cumulative-counts">'+metric('本周投入',jf(journeyWeek(p).minutes/60)+' <span>h</span>')+metric('投入天数',days+' <span>天</span>')+metric('投入次数',records.length+' <span>次</span>')+'</div>'+timing+(f.remaining>0&&!p.paused?'<div class="journey-facts"><div class="journey-fact"><span>预计剩余</span><strong>'+esc(journeyRemainingLabel(f))+'</strong><small class="journey-estimate">'+esc(f.finishKind)+'</small></div>'+(f.observed?'<div class="journey-fact"><span>实际节奏</span><strong>每周 '+jf(f.pace)+' '+unit+'</strong></div>':'')+'</div>'+journeyWeeklyAdvice(p,f):'')+(f.remaining<=0?'<p class="journey-done">✓ 旅程已完成</p>':p.paused?'<p class="garden-rest-note">旅程暂时休养，历史投入保留。</p>':'<div class="journey-actions"><button class="primary" onclick="journeyStart(\''+p.id+'\')">开始专注</button><button onclick="journeyRecordForm(\''+p.id+'\')">记录投入</button></div>');
}
function journeyCumulativeCard(p,defaultId){
 const f=jforecast(p),percent=p.total?Math.min(100,f.done/p.total*100):0,open=!p.paused&&journeyFoldOpen(p,defaultId),foldable=!p.paused&&!gardenComplete(p),footer='<div class="journey-fold-footer"><button class="ghost full journey-history" onclick="journeyHistory(\''+p.id+'\')">投入记录与笔记 ›</button><button class="ghost journey-fold-settings" onclick="journeyForm(\''+p.id+'\')">设置 ›</button></div>'+gardenPauseButton(p),body=gardenCard(p)+journeyCumulativeDetails(p,f)+footer;
 return foldable?'<details class="card journey-card journey-fold-card" data-element="'+p.cat+'" data-journey-fold="'+esc(p.id)+'" data-fold-open="'+open+'" '+(open?'open':'')+' ontoggle="journeyFoldChanged(this)">'+journeyProjectSummary(p,f,percent)+'<div class="journey-fold-body">'+journeyWeekMarkup(p)+body+'</div></details>':'<article class="card journey-card" data-element="'+p.cat+'"><h3>'+esc(p.name)+'</h3><p>'+jf(f.done)+' / '+jf(p.total)+' '+esc(p.unit)+'</p><div class="bar"><span style="width:'+percent+'%"></span></div>'+body+'</article>';
}
function journeyOngoingCard(p,defaultId){
 const s=journeyPeriodStats(p),label=s.period==='week'?'本周':'今日',percent=Math.min(100,s.current.minutes/s.target*100),open=!p.paused&&journeyFoldOpen(p,defaultId),foldable=!p.paused;
 const metric=(name,value)=>'<div class="journey-metric"><small>'+name+'</small><strong class="journey-hours">'+value+'</strong></div>';
 const rows=s.rows.map(r=>'<div class="journey-period-row"><span>'+esc(r.from.slice(5)+(s.period==='week'?'–'+r.to.slice(5):''))+(r.current?' · 当前':'')+'</span><div class="bar"><span style="width:'+Math.min(100,r.minutes/s.target*100)+'%"></span></div><strong>'+(!r.recorded?'未记录':jf(r.minutes)+' 分')+'</strong><small>'+(r.met?'已达标':r.current?'进行中':r.partial?'起始周期':r.recorded?'记录未达标':'未知')+'</small></div>').join('');
 const body=gardenCard(p)+journeyPeriodChart(s)+'<div class="journey-metrics">'+metric('累计投入',jf(s.totalMinutes/60)+' <span>h</span>')+metric('本周期还需',jf(Math.max(0,s.target-s.current.minutes))+' <span>min</span>')+'</div><div class="journey-facts"><div class="journey-fact"><span>当前目标</span><strong>'+label+' '+s.target+' 分钟</strong></div><div class="journey-fact"><span>近'+(s.period==='week'?'4周':'7日')+'有记录周期达标率</span><strong>'+(s.rate===null?'暂无样本':s.rate+'% · '+s.met+'/'+s.known)+'</strong></div><div class="journey-fact"><span>未记录的完整周期</span><strong>'+s.unknown+'</strong></div></div><details class="journey-plan journey-period-details"><summary>查看周期投入与达标记录</summary>'+rows+'<p class="muted">按当前目标自 '+jfrom(journeyGoalSince(p))+' 起统计。当前周期与不足一整周的起始周期不计入历史达标率；没有记录的周期单列为未知。</p></details>'+(p.paused?'<p class="garden-rest-note">旅程暂时休养，历史记录仍保留。</p>':'<div class="journey-actions"><button class="primary" onclick="journeyStart(\''+p.id+'\')">开始专注</button><button onclick="journeyRecordForm(\''+p.id+'\')">记录投入</button></div>');
 const footer='<div class="journey-fold-footer"><button class="ghost full journey-history" onclick="journeyHistory(\''+p.id+'\')">投入记录与笔记 ›</button><button class="ghost journey-fold-settings" onclick="journeyForm(\''+p.id+'\')" aria-label="设置旅程">设置 ›</button></div>'+gardenPauseButton(p);
 return foldable?'<details class="card journey-card journey-fold-card" data-element="'+(Number.isInteger(p.cat)&&p.cat>=0&&p.cat<7?p.cat:6)+'" data-journey-fold="'+esc(p.id)+'" data-fold-open="'+open+'" '+(open?'open':'')+' ontoggle="journeyFoldChanged(this)">'+journeyProjectSummary(p,s,percent)+'<div class="journey-fold-body">'+journeyWeekMarkup(p)+body+footer+'</div></details>':'<article class="card journey-card" data-element="'+(Number.isInteger(p.cat)&&p.cat>=0&&p.cat<7?p.cat:6)+'"><h3>'+esc(p.name)+'</h3>'+journeyWeekMarkup(p)+body+footer+'</article>';
}

const journeyTypeFilters=[['all','全部'],['complete','完成型'],['cumulative','累计型'],['ongoing','持续型']];
let journeyTypeFilter='all';
const journeyViewKey='lifequest-journey-view-v1';
let journeyViewPreference=null,journeyNourishOnly=false,journeyFootprintSelected='',journeyFootprintWeekStart='',journeyFootprintExpanded=false;
function journeyDisplayMode(){
 if(journeyViewPreference===null){try{journeyViewPreference=localStorage.getItem(journeyViewKey)==='progress'?'progress':'growth'}catch{journeyViewPreference='growth'}}
 return journeyViewPreference;
}
function journeySetDisplayMode(mode){
 if(!['growth','progress'].includes(mode))return;
 journeyViewPreference=mode;try{localStorage.setItem(journeyViewKey,mode)}catch{}render();
}
function journeyNeedsNourish(p){return !p.paused&&['dry','wilted','dormant'].includes(gardenState(p).health)}
function journeyToggleNourish(){journeyNourishOnly=!journeyNourishOnly;if(journeyNourishOnly)journeyTypeFilter='all';render()}
function journeyOpenGrowth(id){
 const p=jproject(id);if(!p||p.paused||gardenComplete(p))return;
 journeyFoldPreferences().set(id,true);journeySaveFolds();journeySetDisplayMode('growth');
}
function journeySmallIcon(kind){
 const path={growth:'M12 20v-8m0 4C5 16 3 12 3 6c6 0 9 3 9 8m0-2c0-5 4-8 9-8 0 6-3 10-9 10',progress:'M4 5h16M4 12h11M4 19h7',drop:'M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z'}[kind];
 return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
}
function journeyFootprintSources(today=date(),projects=state.journeys){
 return projects.map(p=>({p,records:journeyRecords(p).filter(r=>Number.isFinite(jord(r.day))&&r.day>=p.start&&r.day<=today&&(r.minutes>0||r.quantity>0))}));
}
function journeyFootprintBounds(today=date(),sources=journeyFootprintSources(today)){
 const current=bweek(today);let earliest=current;
 for(const {records} of sources)for(const r of records)if(r.day<earliest)earliest=r.day;
 return {first:bweek(earliest),current};
}
function journeyFootprintWeek(today=date(),bounds=journeyFootprintBounds(today)){
 const requested=journeyFootprintWeekStart;
 return requested&&requested<bounds.current?(requested<bounds.first?bounds.first:requested):bounds.current;
}
function journeyFootprintStatus(p,row,day,weekMinutes,quantityToDay,today){
 const amount=row.quantity>0?'+'+jf(row.quantity)+' '+p.unit:'+'+journeyWeekDuration(row.minutes);
 if(journeyOngoing(p)){
  if(jord(day)<journeyGoalSince(p))return {status:'advance',value:amount,detail:'有所推进 · 当时目标未保存',historical:'unknown'};
  const weekly=journeyGoalPeriod(p)==='week',target=journeyGoalMinutes(p),actual=weekly?weekMinutes:row.minutes,met=actual>=target;
  return {status:met?'done':'partial',value:(weekly?'+'+jf(row.minutes)+' · 周':'')+jf(actual)+' / '+jf(target)+' min',detail:(weekly?'截至当日周目标：':'当日目标：')+jf(actual)+' / '+jf(target)+' 分钟'+(met?' · 已达标':' · 部分达成')};
 }
 if(!p.total)return {status:'advance',value:amount,detail:'有所推进 · 尚未设定总量'};
 // Total and baseline can be edited; old configurations were never stored.
 const achieved=jround(p.baseline+quantityToDay),currentGoal=jf(achieved)+' / '+jf(p.total)+' '+p.unit;
 return {status:day===today&&achieved>=p.total?'done':'advance',value:row.quantity>0?'+'+jf(row.quantity)+' · '+currentGoal:amount+' · '+currentGoal,detail:(day===today?'累计进度：':'按当前设置回算：')+currentGoal+(day===today&&achieved>=p.total?' · 已达标':' · 有所推进'),historical:day===today?'':'recalculated'};
}
function journeyFootprints(today=date(),projects=state.journeys,week=bweek(today),sources=journeyFootprintSources(today,projects)){
 const start=jord(bweek(week)),end=jord(today),days=Array.from({length:7},(_,i)=>({day:jfrom(start+i),future:start+i>end,projects:[]}));
 for(const {p,records} of sources){
  const daily=new Map();
  for(const r of records){
   const row=daily.get(r.day)||{id:p.id,name:p.name,unit:p.unit,minutes:0,quantity:0,timeGoal:journeyTimeGoal(p)};
   row.minutes+=Math.max(0,jnum(r.minutes));row.quantity+=Math.max(0,jnum(r.quantity));daily.set(r.day,row);
  }
  let quantityToDay=0,weekMinutes=0;
  for(const [day,row] of [...daily].sort(([a],[b])=>a.localeCompare(b))){
   const n=jord(day);if(n>start+6)break;
   quantityToDay+=row.quantity;
   if(n<start)continue;
   if(n>=journeyGoalSince(p))weekMinutes+=row.minutes;
   days[n-start].projects.push({...row,...journeyFootprintStatus(p,row,day,weekMinutes,quantityToDay,today)});
  }
 }
 return days;
}
function journeyShiftFootprint(direction){
 if(![-1,0,1].includes(direction))return;
 const today=date(),bounds=journeyFootprintBounds(today),current=journeyFootprintWeek(today,bounds),target=direction===0?bounds.current:jfrom(jclamp(jord(current)+direction*7,jord(bounds.first),jord(bounds.current)));
 journeyFootprintWeekStart=target===bounds.current?'':target;journeyFootprintSelected='';journeyFootprintExpanded=false;render();
}
function journeySelectFootprint(day){
 const today=date(),week=journeyFootprintWeek(today),n=jord(day);
 if(!Number.isFinite(n)||n<jord(week)||n>jord(week)+6||day>today)return;
 journeyFootprintSelected=day===journeyFootprintSelected?'':day;journeyFootprintExpanded=false;render();
}
function journeyToggleFootprintDetails(){journeyFootprintExpanded=!journeyFootprintExpanded;render()}
function journeyFootprintStatusIcon(status){
 const mark=status==='done'?'<path d="M8 12l3 3 5-6" stroke-width="1.6"/>':status==='partial'?'<path d="M12 6a6 6 0 0 1 0 12Z" fill="currentColor" stroke="none" opacity=".65"/>':'<path d="M7.5 12H16m-3.5-3.5L16 12l-3.5 3.5"/>';
 const label={done:'已达标',partial:'部分达成',advance:'有所推进'}[status];
 return '<svg class="footprint-status-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="'+label+'"><circle cx="12" cy="12" r="9"/>'+mark+'</svg>';
}
function journeyFootprintHistory(id,day){
 const p=jproject(id);if(!p||!validPlanDay(day)||day<p.start||day>date())return;
 return journeyHistory(id,'week',bweek(day),day);
}
function journeyFootprintMarkup(){
 const today=date(),sources=journeyFootprintSources(today),bounds=journeyFootprintBounds(today,sources),week=journeyFootprintWeek(today,bounds);
 const days=journeyFootprints(today,state.journeys,week,sources),selected=days.find(d=>d.day===journeyFootprintSelected&&!d.future);
 const cells=days.map((d,i)=>'<button type="button" class="journey-footprint-day'+(d.projects.length?' has-trace':'')+'" '+(d.future?'disabled ':'')+'aria-pressed="'+(selected===d)+'" '+(d.day===today?'aria-current="date" ':'')+'aria-label="'+esc(d.day+' · '+(d.future?'尚未到来':d.projects.length?d.projects.length+' 个项目有记录':'暂无旅程记录'))+'" onclick="journeySelectFootprint(\''+d.day+'\')"><small>'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]+'</small><span class="journey-footprint-mark">'+(d.projects.length?journeySmallIcon('growth'):'<span aria-hidden="true">·</span>')+'</span></button>').join('');
 const details=selected?'<div class="journey-footprint-detail"><div class="journey-footprint-head"><small>'+esc(reportDateText(selected.day))+'</small><small>'+selected.projects.length+' 项推进 · '+selected.projects.filter(r=>r.status==='done').length+' 项达标</small><button type="button" class="ghost footprint-close" onclick="journeySelectFootprint(\''+selected.day+'\')" aria-label="收起足迹">×</button></div>'+(selected.projects.length?selected.projects.slice(0,journeyFootprintExpanded?undefined:3).map(r=>'<button type="button" class="ghost journey-footprint-record footprint-'+r.status+'" onclick="journeyFootprintHistory(\''+esc(r.id)+'\',\''+selected.day+'\')" title="'+esc(r.name+' · '+r.detail)+'" aria-label="'+esc(r.name+' · '+r.detail+' · 查看当日记录')+'">'+journeyFootprintStatusIcon(r.status)+'<span class="footprint-project-name">'+esc(r.name)+'</span><strong>'+esc(r.value)+'</strong></button>').join(''):'<small class="muted">这一天没有旅程记录</small>')+(selected.projects.length>3?'<button type="button" class="ghost footprint-more" aria-expanded="'+journeyFootprintExpanded+'" onclick="journeyToggleFootprintDetails()">'+(journeyFootprintExpanded?'收起':'查看全部 '+selected.projects.length+' 项')+'</button>':'')+(selected.projects.some(r=>r.historical)?'<small class="footprint-history-note">'+(selected.projects.some(r=>r.historical==='unknown')?'旧周期目标未保存，仅显示推进。':'')+(selected.projects.some(r=>r.historical==='recalculated')?'累计进度按当前设置回算。':'')+'</small>':'')+'</div>':'';
 const label=week===bounds.current?'本周足迹':jord(bounds.current)-jord(week)===7?'上周足迹':'旅程足迹';
 const fmt=day=>day.slice(5).replace('-','.'),end=days[6].day,range=week.slice(0,4)!==today.slice(0,4)||end.slice(0,4)!==today.slice(0,4)?week+' — '+end:fmt(week)+' — '+fmt(end);
 return '<section class="journey-footprints" aria-label="旅程足迹"><div class="journey-footprint-head"><h2>'+label+'</h2><div class="footprint-week-nav"><button type="button" class="ghost footprint-week-arrow" aria-label="上一周" '+(week===bounds.first?'disabled ':'')+'onclick="journeyShiftFootprint(-1)">‹</button><button type="button" class="ghost footprint-week-range" aria-label="'+esc(range+' · 返回本周')+'" onclick="journeyShiftFootprint(0)">'+esc(range)+'</button><button type="button" class="ghost footprint-week-arrow" aria-label="下一周" '+(week===bounds.current?'disabled ':'')+'onclick="journeyShiftFootprint(1)">›</button></div></div><div class="journey-footprint-week">'+cells+'</div>'+details+'</section>';
}
function journeyProgressData(p){
 if(journeyOngoing(p)){
  const s=journeyPeriodStats(p),remaining=Math.max(0,jround(s.target-s.current.minutes)),label=s.period==='week'?'本周':'今日';
  return {percent:Math.min(100,s.current.minutes/s.target*100),remaining:remaining?'距离'+label+'目标还差 '+jf(remaining)+' 分钟':label+'目标已达成'};
 }
 if(!p.total)return {percent:0,remaining:'等待设置目标总量'};
 const f=jforecast(p);
 return {percent:jclamp(f.done/p.total*100,0,100),remaining:f.remaining>0?(journeyGoalType(p)==='cumulative'?'距离累计目标还差 ':'距离结项还剩 ')+jf(f.remaining)+' '+p.unit:'目标已达成'};
}
function journeyProgressRow(p){
 const d=journeyProgressData(p),g=gardenState(p),needs=journeyNeedsNourish(p);
 return '<button type="button" class="journey-progress-row" data-element="'+p.cat+'" onclick="journeyOpenGrowth(\''+esc(p.id)+'\')" aria-label="'+esc(p.name+' · '+d.remaining+(needs?' · '+g.label:'')+' · 查看成长详情')+'"><span class="journey-progress-row-head"><strong>'+esc(p.name)+'</strong><span>'+jf(d.percent)+'%</span></span><span class="journey-progress-track" role="progressbar" aria-label="项目进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+d.percent+'"><i style="width:'+d.percent+'%"></i></span><span class="journey-progress-meta"><span>'+esc(d.remaining)+'</span>'+(needs?'<span class="journey-attention">'+journeySmallIcon('drop')+esc(g.label)+'</span>':'')+'</span></button>';
}
function journeyViewControls(mode,nourishCount,showFold,hasOpen){
 return '<div class="journey-view-controls"><div class="journey-view-switch" role="group" aria-label="旅程展示视图">'+[['growth','成长'],['progress','进度']].map(([id,label])=>'<button class="ghost" type="button" aria-pressed="'+(id===mode)+'" onclick="journeySetDisplayMode(\''+id+'\')" aria-label="'+label+'视图">'+journeySmallIcon(id)+label+'</button>').join('')+'</div>'+(nourishCount?'<button class="ghost journey-nourish-filter journey-attention" type="button" aria-pressed="'+journeyNourishOnly+'" onclick="journeyToggleNourish()">'+journeySmallIcon('drop')+nourishCount+' 待滋养</button>':'')+(showFold?'<button type="button" class="ghost journey-fold-all" data-journey-fold-all aria-label="'+(hasOpen?'全部折叠':'全部展开')+'" title="'+(hasOpen?'全部折叠':'全部展开')+'" onclick="journeyFoldAll(this)">'+(hasOpen?'全部折叠':'全部展开')+'</button>':'')+'</div>';
}

function journeySetTypeFilter(type){
 if(!journeyTypeFilters.some(([id])=>id===type)||type===journeyTypeFilter&&!journeyNourishOnly)return;
 journeyTypeFilter=type;journeyNourishOnly=false;render();
}
function journeyTypeFilterMarkup(){
 return '<div class="journey-type-tabs" role="group" aria-label="旅程类型筛选">'+journeyTypeFilters.map(([id,label])=>'<button type="button" aria-pressed="'+(journeyTypeFilter===id)+'" onclick="journeySetTypeFilter(\''+id+'\')">'+label+'</button>').join('')+'</div>';
}
function journeyView(){
 const all=state.journeys,active=all.filter(p=>!p.paused&&!gardenComplete(p)),nourishCount=active.filter(journeyNeedsNourish).length,mode=journeyDisplayMode();
 if(!nourishCount)journeyNourishOnly=false;
 const items=all.filter(p=>(journeyTypeFilter==='all'||journeyGoalType(p)===journeyTypeFilter)&&(!journeyNourishOnly||journeyNeedsNourish(p))),visibleActive=items.filter(p=>!p.paused&&!gardenComplete(p)),defaultId=journeyDefaultOpen(active),hasOpen=visibleActive.some(p=>journeyFoldOpen(p,defaultId));
 return '<section class="journey-page">'+primaryPageHeading('JOURNEY','我的旅程','<div class="reward-header-tabs journey-header-tabs"><button type="button" onclick="gardenDex()">生物图鉴 <span>'+state.gardenCollection.length+'/'+gardenVisibleSpecies().length+'</span></button><button type="button" onclick="gardenShop()">种子商店</button></div>','journey-title-row')+journeyFootprintMarkup()+'<div class="journey-heading journey-list-heading"><h2>长期项目</h2><small>'+active.length+' 个进行中</small><button type="button" class="ghost journey-add" onclick="journeyForm()" aria-label="新建旅程" title="新建旅程"><span aria-hidden="true">＋</span></button></div>'+journeyViewControls(mode,nourishCount,mode==='growth'&&active.length>1&&visibleActive.length,hasOpen)+journeyTypeFilterMarkup()+(journeyTypeFilter!=='all'&&!items.length?'<div class="empty journey-type-empty">暂无'+journeyTypeFilters.find(([id])=>id===journeyTypeFilter)[1]+'旅程</div>':gardenSection(items,p=>{
 if(mode==='progress'&&!p.paused&&!gardenComplete(p))return journeyProgressRow(p);
 if(journeyOngoing(p))return journeyOngoingCard(p,defaultId);
 if(journeyGoalType(p)==='cumulative')return journeyCumulativeCard(p,defaultId);
 let f=jforecast(p),percent=p.total?Math.min(100,f.done/p.total*100):0;
 let complete=p.total&&f.remaining===0,foldable=!p.paused&&!gardenComplete(p),open=foldable&&journeyFoldOpen(p,defaultId);
 return (foldable?'<details class="card journey-card journey-fold-card" data-element="'+(Number.isInteger(p.cat)&&p.cat>=0&&p.cat<7?p.cat:6)+'" data-journey-fold="'+esc(p.id)+'" data-fold-open="'+open+'" '+(open?'open':'')+' ontoggle="journeyFoldChanged(this)">'+journeyProjectSummary(p,f,percent)+'<div class="journey-fold-body">':'<article class="card journey-card" data-element="'+(Number.isInteger(p.cat)&&p.cat>=0&&p.cat<7?p.cat:6)+'"><div class="flex between journey-card-head"><div class="grow"><h3>'+esc(p.name)+'</h3><p>'+esc(state.cats[p.cat])+' · '+(p.total?jf(f.done)+' / '+jf(p.total)+' '+esc(p.unit):'等待设置总量')+'</p></div><button class="ghost" onclick="journeyForm(\''+p.id+'\')">设置 ›</button></div>')+(foldable?journeyWeekMarkup(p):'')+gardenCard(p)+journeyDailyMarkup(p)+
 (foldable?'':'<div class="journey-progress"><div class="bar"><span style="width:'+percent+'%"></span></div><div class="journey-progress-caption"><strong>'+jf(percent)+'%</strong><small>已记录 '+jf(f.minutes/60)+' h</small></div></div>'+journeyWeekMarkup(p))+
 (p.paused&&!complete?'<p class="garden-rest-note">计划暂时休眠，恢复后继续按实际进度预测。</p>':p.total?'<div class="journey-metrics">'+(foldable?'<div class="journey-metric"><small>已记录</small><strong class="journey-hours">'+jf(f.minutes/60)+' <span>h</span></strong></div>':'')+'<div class="journey-metric"><small>剩余耗时</small><strong class="journey-hours">'+jf(f.remainingMinutes/60)+' <span>h</span></strong></div><div class="journey-metric"><small>'+(complete?'完成日期':'预计剩余')+'</small><strong class="journey-date">'+esc(journeyRemainingLabel(f))+'</strong><small class="journey-estimate">'+esc(f.finishKind)+'</small></div></div>'+
 '<div class="journey-facts"><div class="journey-fact"><span>目标日期</span><strong class="journey-date-inline">'+esc(p.target||'未设定')+'</strong></div><div class="journey-fact"><span>'+(f.observed?'实际节奏':'计划节奏')+'</span><strong>每周 '+jf(f.pace)+' '+esc(p.unit)+'</strong></div>'+(f.needWeekly===null?'':'<div class="journey-fact"><span>达标所需</span><strong>每周 '+jf(f.needWeekly)+' '+esc(p.unit)+'</strong></div>')+'</div>'+
 (complete?'<p class="journey-done">✓ 旅程已完成</p>':'<div class="journey-next"><div class="journey-next-head"><strong>下一次投入</strong><time>'+esc(f.nextDay)+'</time></div><p><strong>'+jf(f.next)+' '+esc(p.unit)+'</strong><span>约 '+jf(f.next*f.perUnit)+' 分钟</span></p></div>')+
 journeyWeeklyAdvice(p,f)+(f.infeasible?'<p class="journey-warning">现有频率与舒适上限无法按期完成。可增加投入机会或延后目标；不会自动超量。</p>':'')+
 (complete?'':'<div class="journey-actions"><button class="primary" onclick="journeyStart(\''+p.id+'\')" '+(f.next<=0?'disabled':'')+'>开始专注</button><button onclick="journeyRecordForm(\''+p.id+'\')">记录进度</button></div>'+journeyPlan(p,f)):'<p class="journey-unset">请先设置项目总量和已完成量。</p>')+
 (foldable?'<div class="journey-fold-footer"><button class="ghost full journey-history" onclick="journeyHistory(\''+p.id+'\')">投入记录与笔记 ›</button><button class="ghost journey-fold-settings" onclick="journeyForm(\''+p.id+'\')" aria-label="设置旅程">设置 ›</button></div>':'<button class="ghost full journey-history" onclick="journeyHistory(\''+p.id+'\')">投入记录与笔记 ›</button>')+gardenPauseButton(p)+(foldable?'</div></details>':'</article>');
 }))+ '<button class="ghost full journey-archive" onclick="focusArchive()">专注档案与想法记录 ›</button></section>';
}
function journeyDateField(label,name,value,required=false){return '<label class="field">'+esc(label)+'<span class="journey-date-control"><span class="journey-date-value" aria-hidden="true" data-empty="'+(!value)+'">'+esc(value||'无')+'</span><input type="date" name="'+esc(name)+'" aria-label="'+esc(label)+'" value="'+esc(value||'')+'" '+(required?'required':'')+' oninput="syncJourneyDateControl(this)" onchange="syncJourneyDateControl(this)"><button type="button" class="journey-date-open" aria-label="选择'+esc(label)+'" onclick="journeyDatePickerOpen(event,this.previousElementSibling)"></button></span></label>'}
function syncJourneyDateControl(input){let display=input.previousElementSibling;if(display){display.textContent=input.value||'无';display.dataset.empty=String(!input.value)}if(input.form)refreshJourneyDates(input.form,input.form.elements.goalType?.value||'complete')}

function journeySettingsDates(p,mode){
 return '<div class="journey-settings-dates" data-journey-date-mode="'+mode+'">'+journeyDateField('开始日期','start',p.start,true)+'<div class="journey-date-span" aria-hidden="true"><small data-journey-span>'+journeyDateSpanLabel(p.start,p.target)+'</small><svg viewBox="0 0 50 12" width="50" height="12"><path d="M2 6h45m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div data-goal-modes="complete cumulative" '+(mode==='ongoing'?'hidden':'')+'>'+journeyDateField('截止日期','target',p.target)+'</div><div class="journey-range-calendar" data-journey-calendar hidden></div></div>';
}
function journeyDateSpanLabel(start,end){const n=planRangeDays(start,end);return n===null?'':n<0?'日期有误':n+' 天'}
function refreshJourneyDates(form,mode){const root=form.querySelector?.('[data-journey-date-mode]');if(!root)return;root.dataset.journeyDateMode=mode;const start=form.elements.start,target=form.elements.target;if(target&&start)target.min=start.value;for(const input of [start,target])if(input)input.tabIndex=mode==='ongoing'?0:-1;const cal=root.querySelector?.('[data-journey-calendar]');if(cal&&mode==='ongoing')cal.hidden=true;const span=root.querySelector('[data-journey-span]');if(span)span.textContent=journeyDateSpanLabel(start?.value,target?.value)}
function clearJourneyTarget(form){const t=form.elements.target;if(t){t.value='';syncJourneyDateControl(t)}}
function journeyPreferenceSummary(form){const root=form.querySelector?.('[data-journey-preference-summary]'),e=form.elements;if(root&&e?.sessionMinutes&&e?.level)root.textContent=e.sessionMinutes.value+' 分钟 · '+(e.level.selectedOptions?.[0]?.textContent||'不预设')}
function journeyCompactPlantField(p,existing,season){if(existing)return gardenPlantField(p,true,season);const choice=gardenSeedChoices(season)[0];return '<details class="journey-seed-fold"><summary>关联种子 <small data-journey-seed-caption>'+esc(choice?.[1]||'选择种子')+'</small></summary>'+gardenPlantField(p,false,season)+'</details>'}
function journeyDatePickerOpen(event,input){const form=input.form,root=form?.querySelector?.('[data-journey-date-mode]');if(!root||root.dataset.journeyDateMode==='ongoing')return;event.preventDefault();const cal=root.querySelector?.('[data-journey-calendar]');if(!cal)return;const value=validPlanDay(input.value)?input.value:form.elements.start.value||date();cal.dataset.month=value.slice(0,7);cal.dataset.pick=input.name;cal.hidden=false;journeyCalendarRender(form)}
function journeyCalendarRender(form){const root=form.querySelector('[data-journey-calendar]');if(!root)return;const a=form.elements.start.value,b=form.elements.target.value,month=root.dataset.month,first=jord(month+'-01');if(!Number.isFinite(first))return;const march=new Date(first*JDAY),offset=(march.getUTCDay()+6)%7,last=new Date(Date.UTC(march.getUTCFullYear(),march.getUTCMonth()+1,0)).getUTCDate(),pick=root.dataset.pick||'start';
 root.innerHTML='<div class="journey-calendar-mode"><button type="button" class="'+(pick==='start'?'active':'')+'" onclick="journeyCalendarMode(this.form,\'start\')">开始日期</button><button type="button" class="'+(pick==='target'?'active':'')+'" onclick="journeyCalendarMode(this.form,\'target\')">截止日期</button></div><div class="journey-calendar-nav"><button type="button" aria-label="上个月" onclick="journeyCalendarMove(this.form,-1)">‹</button><strong>'+march.getUTCFullYear()+' 年 '+(march.getUTCMonth()+1)+' 月</strong><button type="button" aria-label="下个月" onclick="journeyCalendarMove(this.form,1)">›</button></div><div class="journey-calendar-grid">'+['一','二','三','四','五','六','日'].map(d=>'<small>'+d+'</small>').join('')+'<span></span>'.repeat(offset)+Array.from({length:last},(_,i)=>{const d=jfrom(first+i),selected=d===a||d===b,range=b&&d>a&&d<b;return '<button type="button" aria-label="'+d+'" class="'+(selected?'selected':range?'range':'')+'" '+(pick==='target'&&d<a?'disabled':'')+' onclick="journeyCalendarPick(this.form,\''+d+'\')">'+(i+1)+'</button>'}).join('')+'</div><div class="journey-calendar-footer"><button type="button" class="ghost" onclick="clearJourneyTarget(this.form);journeyCalendarRender(this.form)">清除截止日期</button><button type="button" class="primary" onclick="this.closest(\'[data-journey-calendar]\').hidden=true">确定</button></div>'}
function journeyCalendarMode(form,pick){const cal=form.querySelector('[data-journey-calendar]');cal.dataset.pick=pick;journeyCalendarRender(form)}
function journeyCalendarMove(form,n){const cal=form.querySelector('[data-journey-calendar]'),d=new Date(jord(cal.dataset.month+'-01')*JDAY);d.setUTCMonth(d.getUTCMonth()+n);cal.dataset.month=d.toISOString().slice(0,7);journeyCalendarRender(form)}
function journeyCalendarPick(form,day){if(!validPlanDay(day))return;const cal=form.querySelector('[data-journey-calendar]'),a=form.elements.start,b=form.elements.target;if(cal.dataset.pick==='start'){a.value=day;syncJourneyDateControl(a);if(b.value&&b.value<day)clearJourneyTarget(form);cal.dataset.pick='target'}else if(day>=a.value){b.value=day;syncJourneyDateControl(b)}journeyCalendarRender(form)}
function journeyGoalChoice(p,locked){
 const modes=[['complete','完成型','学完教材、读完一本书'],['cumulative','累计型','累计阅读100小时、运动50小时'],['ongoing','持续型','每天阅读2小时、每周运动5小时']];
 return '<fieldset class="journey-goal-picker"><legend>目标类型</legend>'+modes.map(([v,label,desc])=>'<label class="journey-goal-option"><input type="radio" name="goalType" value="'+v+'" '+(journeyGoalType(p)===v?'checked ':'')+(locked&&journeyGoalType(p)!==v?'disabled ':'')+' onchange="journeyGoalFormChanged(this.form)"><span><strong>'+label+'</strong><small>'+desc+'</small></span></label>').join('')+'</fieldset>'+(locked?'<small class="muted journey-goal-lock-note">已有历史记录，目标类型不可修改；可新建其他类型的旅程。</small>':'');
}
function journeyGoalFormChanged(form){
 if(!form?.querySelectorAll||!form.elements?.goalType)return;
 const mode=form.elements.goalType.value||'complete';refreshJourneyDates(form,mode);
 for(const node of form.querySelectorAll('[data-goal-modes]')){
  const active=node.dataset.goalModes.split(' ').includes(mode);node.hidden=!active;
  for(const input of node.querySelectorAll('input,select'))input.disabled=!active;
 }
 const period=form.elements.goalPeriod,minutes=form.elements.goalMinutes;if(period&&minutes){minutes.max=period.value==='week'?10080:1440;const caption=form.querySelector('[data-goal-period-label]');if(caption)caption.textContent='目标（分钟）'}
}
function journeyGoalSettings(p,data,locked=false,today=date()){
 const mode=['complete','cumulative','ongoing'].includes(data.goalType)?data.goalType:journeyGoalType(p);
 if(locked&&mode!==journeyGoalType(p))return null;
 if(mode==='ongoing'){
  const period=data.goalPeriod==='week'?'week':'day',minutes=Number(data.goalMinutes),changed=!journeyOngoing(p)||period!==journeyGoalPeriod(p)||minutes!==journeyGoalMinutes(p);
  if(!Number.isInteger(minutes)||minutes<1||minutes>(period==='week'?10080:1440))return null;
  return {goalType:mode,goalPeriod:period,goalMinutes:minutes,goalSince:changed?(journeyOngoing(p)?today:data.start):(p.goalSince||p.start),unit:'分钟',total:0,baseline:0,unitMinutes:1,target:'',frequency:7,weekdays:[],cap:180,dailyMinutes:0};
 }
 const cumulative=mode==='cumulative',unit=cumulative?data.cumulativeUnit:String(data.unit||'').trim(),total=Number(cumulative?data.cumulativeTotal:data.total),baseline=Number(cumulative?data.cumulativeBaseline:data.baseline),unitMinutes=cumulative?(unit==='小时'?60:1):Number(data.unitMinutes),cap=cumulative?(unit==='小时'?3:180):Number(data.cap),frequency=cumulative?7:Number(data.frequency),dailyMinutes=cumulative?0:Number(data.dailyMinutes||0);
 if(!unit||cumulative&&!['小时','分钟'].includes(unit)||locked&&cumulative&&unit!==p.unit||!Number.isFinite(total)||total<=0||total>100000||!Number.isFinite(baseline)||baseline<0||baseline>total||!Number.isFinite(unitMinutes)||unitMinutes<1||unitMinutes>1440||!Number.isFinite(cap)||cap<.1||cap>100000||!Number.isInteger(frequency)||frequency<1||frequency>7||!Number.isInteger(dailyMinutes)||dailyMinutes<0||dailyMinutes>1440)return null;
 if(!cumulative&&baseline+journeyRecords(p).reduce((sum,r)=>sum+r.quantity,0)>total+1e-8)return null;
 if(data.target&&(!validPlanDay(data.target)||data.target<data.start))return null;
 return {goalType:mode,unit,total,baseline,unitMinutes,target:data.target||'',frequency,weekdays:cumulative?[]:data.weekdays||[],cap,dailyMinutes};
}
function journeyEnergyLevel(value){return typeof value==='number'&&[-3,-2,-1,0,1,2].includes(value)?value:typeof value==='string'&&/^(?:-3|-2|-1|0|1|2)$/.test(value)?Number(value):null}
function journeyEnergySelect(p,name='journeyFeeling',label='本次能量感受（选填）',change=''){const level=journeyEnergyLevel(p?.level);return '<label class="field">'+esc(label)+'<select name="'+esc(name)+'"'+(change?' onchange="'+esc(change)+'"':'')+'><option value="" '+(level===null?'selected':'')+'>'+(name==='level'?'不预设':'不记录')+'</option>'+completionFeelings.map(([v,text])=>'<option value="'+v+'" '+(v===level?'selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>'}
function journeyEnergyChoice(p,value){return value===undefined?journeyEnergyLevel(p?.level):journeyEnergyLevel(value)}
function journeyEnergyFields(p,value,minutes){const level=journeyEnergyChoice(p,value);return level===null?{}:{energy:journeyFocusEnergy(level,minutes),energyModel:1,energyFeedbackLevel:level,...(value===undefined?{energySource:'estimate'}:{})}}
function journeyEndEnergy(t){const p=jproject(t.journeyId);return p&&!t.task?journeyEnergySelect(p):''}
function journeyForm(id){
 let p=id?jproject(id):journeyDefault('');if(!p)return;let seedSeason=gardenSeedSeason(),locked=!!id&&journeyHasHistory(p),mode=journeyGoalType(p);
 const group=(modes,html)=>'<div data-goal-modes="'+modes+'"'+(modes.split(' ').includes(mode)?'':' hidden')+'>'+html+'</div>';
 const complete=group('complete','<div class="fieldgrid">'+field('计量单位','unit',p.unit,'text','maxlength="30"')+field('目标总量','total',p.total||'','number','min="0.1" max="100000" step="0.01"')+field('初始完成量','baseline',p.baseline,'number','min="0" max="100000" step="0.01"')+'</div>');
 const completeEstimate=field('每单位预计分钟','unitMinutes',p.unitMinutes,'number','min="1" max="1440" step="0.1"');
 const cumulative=group('cumulative','<div class="fieldgrid"><label class="field">累计单位<select name="cumulativeUnit"><option value="小时" '+(journeyLinkUnit(p)!=='minute'?'selected':'')+'>小时</option><option value="分钟" '+(journeyLinkUnit(p)==='minute'?'selected':'')+'>分钟</option></select></label>'+field('累计目标','cumulativeTotal',mode==='cumulative'?p.total:'','number','min="0.01" max="100000" step="0.01"')+field('初始完成量','cumulativeBaseline',mode==='cumulative'?p.baseline:0,'number','min="0" max="100000" step="0.01"')+'</div><p class="muted">按实际时长累计，无需填写每次完成量。已有记录的累计型旅程不可更换单位。</p>');
 const ongoing=group('ongoing','<div class="fieldgrid"><label class="field">目标周期<select name="goalPeriod" onchange="journeyGoalFormChanged(this.form)"><option value="day" '+(journeyGoalPeriod(p)==='day'?'selected':'')+'>每日</option><option value="week" '+(journeyGoalPeriod(p)==='week'?'selected':'')+'>每周</option></select></label><label class="field"><span data-goal-period-label>目标（分钟）</span><input name="goalMinutes" type="number" min="1" max="'+(journeyGoalPeriod(p)==='week'?10080:1440)+'" step="1" required value="'+(mode==='ongoing'?journeyGoalMinutes(p):journeyDailyTarget(p)||120)+'"></label></div><p class="muted">不设总量和完成日期。修改周期或目标后，从当天重新观察达标率，原投入记录保留。</p>');
 const daily=group('complete','<label class="field">每日投入目标（分钟，选填）<input name="dailyMinutes" type="number" min="0" max="1440" step="1" value="'+(journeyDailyTarget(p)||'')+'" placeholder="不设置"></label>');
 const weekdays=group('complete','<label class="field">指定活动日（可选，优先于频率）</label><div class="weekday-grid" role="group" aria-label="指定活动日">'+[1,2,3,4,5,6,0].map(d=>'<label><input type="checkbox" name="weekday" value="'+d+'" '+(p.weekdays.includes(d)?'checked':'')+'><span>周'+['日','一','二','三','四','五','六'][d]+'</span></label>').join('')+'</div><p class="muted journey-form-help">未指定星期时按每周次数均匀分配；预测优先采用近28天真实速度（至少7天跨度、2次记录），不足时按计划估算。时长上限与单位量上限同时生效。</p>');
 modal(id?'旅程设置':'新建旅程','<form id="jform">'+'<div class="journey-basic-fields">'+field('项目名称','name',p.name,'text','maxlength="100"')+'<label class="field">元素<select name="cat">'+opts(p.cat)+'</select></label></div>'+journeyGoalChoice(p,locked)+'<section class="journey-form-section journey-target-area">'+complete+cumulative+ongoing+journeySettingsDates(p,mode)+'</section>'+journeyCompactPlantField(p,!!id,seedSeason)+'<details class="journey-preferences"><summary>专注与能量 <small data-journey-preference-summary></small></summary><div class="journey-compact-fields">'+field('单次专注时长（分钟）','sessionMinutes',p.sessionMinutes,'number','min="1" max="180" step="1"')+journeyEnergySelect(p,'level','默认能量感受')+'</div></details>'+group('complete','<details class="journey-form-advanced"><summary><strong>更多设置</strong></summary><div class="fieldgrid">'+completeEstimate+field('每周投入次数','frequency',p.frequency,'number','min="1" max="7" step="1"')+field('单次计划量上限','cap',p.cap,'number','min="0.1" max="100000" step="0.01"')+'</div>'+daily+weekdays+'</details>')+'<button class="primary full" aria-label="保存旅程">保存</button></form>');
 const form=el('jform');journeyGoalFormChanged(form);journeyPreferenceSummary(form);
 form.addEventListener?.('input',()=>journeyPreferenceSummary(form));form.addEventListener?.('change',()=>{const caption=form.querySelector('[data-journey-seed-caption]');if(caption)caption.textContent=form.querySelector('.seed-option input:checked')?.nextElementSibling?.querySelector('strong')?.textContent||'选择种子'});
 form.addEventListener?.('invalid',event=>{const fold=event.target.closest?.('details');if(fold)fold.open=true},true);
 form.onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),data=Object.fromEntries(f.entries());data.weekdays=f.getAll('weekday').map(Number);const goal=journeyGoalSettings(p,data,locked),name=String(data.name||'').trim(),cat=Number(data.cat),sessionMinutes=Number(data.sessionMinutes),level=journeyEnergyLevel(data.level),plant=id?p.plant:data.plant;
 if(!goal||!name||!validPlanDay(data.start)||!Number.isInteger(cat)||cat<0||cat>6||!Number.isInteger(sessionMinutes)||sessionMinutes<1||sessionMinutes>180||data.level!==''&&level===null){toast('请检查目标类型、目标数值及日期。');return}
 if(locked&&data.start!==p.start&&journeyRecords(p).some(r=>r.day<data.start)){toast('开始日期不能排除已有投入记录。');return}
 if(!id&&!gardenSeedChoices(seedSeason).some(row=>row[0]===plant)){toast('请选择本季开放或已解锁的种子。');return}
 const before=JSON.stringify(state);
 if(id&&journeyOngoing(p)&&(goal.goalPeriod!==journeyGoalPeriod(p)||goal.goalMinutes!==journeyGoalMinutes(p)))gardenHabitRebase(p);
 Object.assign(p,{name,cat,start:data.start,sessionMinutes,level,plant,seedSeason:gardenSpeciesRow(plant)[3],...goal});
 if(!p.dailyMinutes)delete p.dailyMinutes;if(!journeyOngoing(p)){delete p.goalPeriod;delete p.goalMinutes;delete p.goalSince}if(journeyGoalType(p)==='complete')delete p.goalType;
 if(!id){p.gardenSince=date();if(journeyOngoing(p))p.habitGarden={bank:0,harvested:0,since:'',planted:date(),version:2};state.journeys.push(p);}if(!saveStateOrRollback(before)){p=id?jproject(id):journeyDefault('');return}closeModal();if(!id)switchPage('journey');else render()};
}

function journeyStart(id){
 let p=jproject(id);if(!journeyCanRecord(p))return;
 if(focusLocked()){toast('请先结束当前专注。');return}
 // Forecasts inform planning, not the user's selected focus duration.
 let m=p.sessionMinutes;
 if(!Number.isInteger(m)||m<1||m>180)return;
 state.timer.journeyId=p.id;state.timer.task='';state.timer.cat=p.cat;state.timer.duration=m;state.timer.remaining=m*60;state.timer.noteDraft='';save();switchPage('focus');toast('已设置专注计时，点击开始。');
}

function journeyRecordForm(id){let p=jproject(id);if(!p||p.paused||!p.total&&!journeyOngoing(p))return;let f=jforecast(p),timeGoal=journeyTimeGoal(p);modal('手动记录投入','<form id="jrform">'+field('投入日期','day',date(),'date','max="'+date()+'" min="'+p.start+'"')+field('实际时长（分钟）','minutes',timeGoal?p.sessionMinutes:Math.max(1,Math.ceil(f.next*f.perUnit)),'number','min="1" max="1440" step="1"')+(timeGoal?'':field('实际完成量（'+esc(p.unit)+'）','quantity',f.next,'number','min="0" max="'+f.remaining+'" step="0.01"'))+'<label class="field">想法与内容<textarea name="note" rows="4" maxlength="10000" style="width:100%"></textarea></label><p class="muted">手动记录只统计实际投入时长与进度，不补发金币、经验或 EP；已在七境记录的同一次活动请勿重复录入。</p><button class="primary full">保存</button></form>');el('jrform').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);if(!journeyAddManual(p,{day:f.get('day'),minutes:Number(f.get('minutes')),quantity:Number(f.get('quantity')||0),note:f.get('note')}))return;imprintAfterSave('journey',jproject(id).records.at(-1).id,()=>{closeModal();render();toast('投入记录已更新。')},id)}}
function journeyAddManual(p,v){p=jproject(p?.id);if(!p)return false;const q=journeyTimeGoal(p)?0:v.quantity,m=v.minutes,d=v.day;if(p.paused||!Number.isFinite(q)||q<0||!journeyTimeGoal(p)&&q>p.total-jdone(p)+1e-8||!Number.isInteger(m)||m<1||m>1440||!validPlanDay(d)||d<p.start||d>date())return false;if(journeyRecords(p).some(r=>r.day===d&&r.minutes===m)&&!confirm('该旅程已有同日、同时长的记录。确认这是另一次独立活动？'))return false;const before=JSON.stringify(state);p.records.push({id:uid(),day:d,minutes:m,quantity:q,note:jtxt(v.note,10000),focusId:'',energy:0,rewarded:false,activityType:rewardType({name:p.name,cat:p.cat,energyLevel:p.level,rewardMode:'auto'})[0]});return saveStateOrRollback(before)}

// History views only read the existing deduplicated investment records.
function journeyHistoryRecords(p,records=journeyRecords(p),today=date()){
 return records.filter(r=>validPlanDay(r.day)&&r.day>=p.start&&r.day<=today);
}
function journeyHistoryWeek(p,weekStart='',selectedDay='',today=date(),records=journeyRecords(p)){
 const latest=bweek(today),earliest=validPlanDay(p.start)?[bweek(p.start),latest].sort()[0]:latest;
 const from=validPlanDay(weekStart)?[earliest,[bweek(weekStart),latest].sort()[0]].sort()[1]:latest,to=addPlanDays(from,6);
 const week=journeyWeek(p,to<today?to:today,records),rows=week.rows;
 const days=Array.from({length:7},(_,i)=>{const day=addPlanDays(from,i);return {day,...journeyRecordTotals(rows.filter(r=>r.day===day)),enabled:day<=today&&day>=p.start}});
 const active=days.find(d=>d.enabled&&d.day===selectedDay)||days.slice().reverse().find(d=>d.rows.length)||days.slice().reverse().find(d=>d.enabled)||days.find(d=>d.day===today)||days[0];
 return {...week,from,to,earliest,latest,day:active.day,calendarDays:days};
}
function journeyHistoryArg(id,scope,week='',day=''){
 return esc('journeyHistory('+[id,scope,week,day].map(x=>JSON.stringify(x)).join(',')+')');
}
function journeyHistoryWeekMarkup(p,w){
 const quantity=journeyLinkUnit(p)==='quantity'&&w.quantity>0,metric=d=>quantity?d.quantity:d.minutes,max=Math.max(1,...w.calendarDays.map(metric));
 const nav=(offset,label,glyph,disabled)=>'<button type="button" class="ghost" aria-label="'+label+'" '+(disabled?'disabled':'onclick="'+journeyHistoryArg(p.id,'week',addPlanDays(w.from,offset))+'"')+'>'+glyph+'</button>';
 const period='<div class="journey-history-nav">'+nav(-7,'上一周','‹',w.from<=w.earliest)+'<span>'+esc(reportDateRange(w))+'</span>'+nav(7,'下一周','›',w.from>=w.latest)+'</div>';
 const days=w.calendarDays.map((d,i)=>{
  const selected=d.day===w.day,v=metric(d),value=v>0?jf(v)+(quantity?'':'m'):'—',desc=quantity?jf(d.quantity)+' '+p.unit:journeyWeekDuration(d.minutes);
  return '<button type="button" class="journey-history-day'+(selected?' active':'')+(d.enabled?'':' unavailable')+(d.rows.length?'':' empty')+'" aria-pressed="'+selected+'" aria-label="'+esc(reportDateText(d.day)+' · '+(d.rows.length?desc:'无记录'))+'" '+(d.enabled?'onclick="'+journeyHistoryArg(p.id,'week',w.from,d.day)+'"':'disabled')+'><small>'+['MON','TUE','WED','THU','FRI','SAT','SUN'][i]+'</small><span class="journey-history-day-number">'+Number(d.day.slice(8))+'</span><span class="journey-history-bar" aria-hidden="true"><span style="height:'+Math.max(v>0?8:3,v/max*100)+'%"></span></span><span class="journey-history-day-value">'+esc(value)+'</span></button>';
 }).join('');
 const d=w.calendarDays.find(x=>x.day===w.day),back=()=>journeyHistory(p.id,'week',w.from,w.day),detail=d.rows.length?d.rows.map(r=>journeyWeekRecordCard(p,r,back)).join(''):'<p class="journal-empty">当日暂无投入</p>';
 return period+(w.rows.length?'<div class="journey-week-totals">'+journeyWeekTotals(p,w)+(journeyLinkUnit(p)==='quantity'?'<small>有记录 '+w.days+' 天</small>':'')+'</div>':'<p class="journal-empty">本周暂无记录。</p>')+'<div class="journey-history-matrix" role="group" aria-label="每周投入">'+days+'</div><section class="journey-history-day-detail"><div class="journey-history-detail-head"><strong>'+esc(reportDateText(d.day))+'</strong><small>'+esc(d.rows.length?journeyWeekDuration(d.minutes)+(quantity&&d.quantity?' · '+jf(d.quantity)+' '+p.unit:''):'')+'</small></div><div class="journey-record-week">'+detail+'</div></section>';
}
function journeyHistoryActivities(p,rows=journeyHistoryRecords(p)){
 const groups=new Map();
 for(const r of rows){const title=journeyRecordIdentity(p,r).title,key=reflectInvestmentKey(title);if(!groups.has(key))groups.set(key,{key,title,rows:[]});groups.get(key).rows.push(r)}
 return [...groups.values()].map(g=>({key:g.key,title:g.title,...journeyRecordTotals(g.rows)})).sort((a,b)=>b.minutes-a.minutes||b.quantity-a.quantity||a.title.localeCompare(b.title));
}
function journeyHistoryActivityCards(p,rows){
 if(!rows.length)return '<p class="journal-empty">暂无投入记录。</p>';
 const total=journeyRecordTotals(rows),quantity=journeyLinkUnit(p)==='quantity'&&total.quantity>0,metric=g=>quantity?g.quantity:g.minutes,denominator=metric(total)||1;
 const cards=journeyHistoryActivities(p,rows).map(g=>{
  const value=quantity?jf(g.quantity)+' '+p.unit:journeyWeekDuration(g.minutes),extra=quantity&&g.minutes>0?journeyWeekDuration(g.minutes):'';
  const action=recordTraceRegister(()=>journeyHistoryActivity(p.id,g.title),()=>journeyHistory(p.id,'all'),'返回全部记录');
  return '<button type="button" class="journey-history-activity" aria-label="'+esc(g.title+' · '+value+' · '+g.rows.length+' 次投入，查看记录')+'" onclick="recordTraceInvoke('+action+')"><span class="journey-history-activity-name">'+esc(g.title)+'</span><strong class="journey-history-activity-value">'+esc(value)+'</strong>'+(extra?'<small>'+esc(extra)+'</small>':'')+'<span class="journey-history-activity-track" aria-hidden="true"><span style="width:'+Math.min(100,metric(g)/denominator*100)+'%"></span></span><span class="journey-history-activity-foot"><small>'+g.rows.length+' 次投入</small><span aria-hidden="true">›</span></span></button>';
 }).join('');
 return '<div class="journey-week-totals"><span>累计投入 </span>'+journeyWeekTotals(p,total)+'</div><div class="journey-history-activity-grid">'+cards+'</div>';
}
function journeyHistoryActivity(id,title){
 const p=jproject(id);if(!p)return;
 const group=journeyHistoryActivities(p).find(g=>g.key===reflectInvestmentKey(title)),back=()=>journeyHistoryActivity(id,title);
 const detail=group?'<div class="journey-week-totals">'+journeyWeekTotals(p,group)+' · '+group.rows.length+' 次投入</div><div class="journal-list journey-record-week">'+journalGroups(group.rows,r=>r.day,r=>journeyWeekRecordCard(p,r,back,'返回活动记录'))+'</div>':'<p class="journal-empty">暂无投入记录。</p>';
 modal(title+' · 投入记录',detail+'<button class="ghost full" type="button" onclick="closeModal()">返回全部记录</button>','journey-history-sheet');
}
function journeyHistory(id,scope='all',weekStart='',selectedDay=''){
 const p=jproject(id);if(!p)return;
 const weekly=scope==='week',records=journeyRecords(p),w=weekly?journeyHistoryWeek(p,weekStart,selectedDay,date(),records):null,all=weekly?[]:journeyHistoryRecords(p,records);
 const action=target=>journeyHistoryArg(id,target);
 modal(p.name+(weekly?' · '+(w.from===w.latest?'本周':'历史周')+'记录':' · 投入记录'),
  reportSegments([['week','本周'],['all','全部']],weekly?'week':'all',action,'report-periods')+
  (weekly?journeyHistoryWeekMarkup(p,w):journeyHistoryActivityCards(p,all))+
  journeyLinkedTaskMarkup(p)+
  '<button class="ghost full" type="button" onclick="closeModal()">返回旅程</button>','journey-history-sheet');
}

function journeyEditRecord(id,rid){let p=jproject(id),r=p?.records.find(x=>x.id===rid);if(!r||r.focusId)return;modal('编辑手动记录','<form id="jedit">'+field('实际分钟','minutes',r.minutes,'number','min="1" max="1440" step="1"')+(journeyTimeGoal(p)?'':field('实际完成量','quantity',r.quantity,'number','min="0" max="'+jround(p.total-jdone(p)+r.quantity)+'" step="0.01"'))+'<label class="field">想法<textarea name="note" rows="5" maxlength="10000" style="width:100%">'+esc(r.note)+'</textarea></label>'+editActionBar('journeyDeleteRecord(\''+id+'\',\''+rid+'\')','删除手动记录')+'</form>');el('jedit').onsubmit=e=>{e.preventDefault();const current=jproject(id),record=current?.records.find(x=>x.id===rid);if(!record||record.focusId)return;let f=new FormData(e.target),q=journeyTimeGoal(current)?0:+f.get('quantity'),minutes=+f.get('minutes');if(!Number.isFinite(q)||q<0||!journeyTimeGoal(current)&&q>current.total-jdone(current)+record.quantity+1e-8||!Number.isInteger(minutes)||minutes<1||minutes>1440)return;const before=JSON.stringify(state);Object.assign(record,{minutes,quantity:q,note:jtxt(f.get('note'),10000)});if(!saveStateOrRollback(before))return;imprintAfterSave('journey',rid,()=>{closeModal();render()},id)}}
function journeyDeleteRecord(id,rid){let p=jproject(id),r=p?.records.find(x=>x.id===rid);if(!r||r.focusId||!confirm('删除此手动记录？'))return false;const before=JSON.stringify(state);p.records=p.records.filter(x=>x!==r);if(!saveStateOrRollback(before))return false;closeModal();render();return true}
function journeyFocusPanel(){let t=state.timer,draft=t.noteDraft||'';return '<div class="focus-notes"><details class="focus-note-fold"><summary><span>'+journalIcon('pencil')+' 专注随手记</span><small><span data-focus-note-status>'+(draft?'已有草稿':'选填')+'</span><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 2 4 4-4 4"/></svg></small></summary><textarea aria-label="专注随手记" rows="3" maxlength="10000" oninput="focusDraft(this.value);this.closest('+"\'details\'"+').querySelector('+"\'[data-focus-note-status]\'"+').textContent=this.value.trim()?'+"\'已有草稿\'"+':'+"\'选填\'"+'" placeholder="记录想法、灵感或下一步行动">'+esc(draft)+'</textarea><small class="focus-note-autosave">自动保存</small></details></div>'}
function journeyFocusPending(){let pending=state.log.filter(l=>l.type==='focus'&&l.notePending);return (pending.length?'<button class="focus-pending" onclick="focusNoteForm(\''+pending[0].id+'\')">补充最近的专注记录 <span>'+pending.length+' 待填写 ›</span></button>':'')}
function focusDraft(v){state.timer.noteDraft=jtxt(v,10000);save()}
function journeyTimerFinished(l,t,m,feeling){
 l.focusTitle=jproject(t.journeyId)?.name||state.tasks.find(x=>x.id===t.task)?.name||'自由专注';l.cat=t.cat;l.activityType=rewardType(state.tasks.find(x=>x.id===t.task)||timerRewardTask(t))[0];l.taskTags=cleanTags(state.tasks.find(x=>x.id===t.task)?.tags);l.sessionStartedAt=t.sessionStartedAt||null;l.sessionEndedAt=t.sessionEndedAt||Date.now();t.sessionStartedAt=null;t.sessionEndedAt=null;l.journeyId=t.journeyId||'';l.note=jtxt(t.noteDraft,10000);l.tags='';l.focusMood='';l.notePending=true;
 const task=state.tasks.find(x=>x.id===t.task);if(task&&!l.journeyId)l.taskJourneyId=typeof t.taskJourneyId==='string'?t.taskJourneyId:taskFocusJourneyId(task,l.date);delete t.taskJourneyId;
 let p=jproject(l.journeyId);
 if(p){l.text='专注 '+m+' 分钟 · '+p.name;const ep=t.task?{}:journeyEnergyFields(p,feeling,m);if(Number.isFinite(ep.energy)&&l.date===date()&&!state.rhythm.days[l.date])state.rhythm.days[l.date]=dayRecord();Object.assign(l,ep);if(!p.records.some(r=>r.focusId===l.id))p.records.push({id:uid(),day:l.date,minutes:m,quantity:0,note:'',focusId:l.id,...(Number.isFinite(ep.energy)?{energy:ep.energy}:{}),rewarded:true,activityType:l.activityType});}
 t.noteDraft='';t.journeyId='';
}
function focusResultHeader(l){
 let title=focusRecordTitle(l),time=focusRecordTime(l),meta=[journalDateLabel(l.date),time,state.cats[reviewRecordCat(l)]||'',l.journeyId?'旅程':''].filter(Boolean).join(' · '),detail=[l.focusEndReason&&Object.hasOwn(focusEndReasons,l.focusEndReason)?focusEndReasons[l.focusEndReason]:'',Number.isSafeInteger(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes?'原计时 '+l.focusCountedMinutes+' 分钟':''].filter(Boolean).join(' · '),coins=Number(l.coins)||0,xp=Number(l.xp)||0,tomatoes=(Number(l.tomatoHalfUnits)||0)/2;
 return '<div class="focus-record-heading focus-result-summary"><small>'+(l.focusEndReason?'本轮专注已结束':'本轮专注已记录')+'</small><div class="focus-end-number">'+esc(l.minutes??0)+' <span>min</span></div><h3>'+(Number.isInteger(l.cat)?timelineGlyph(l.cat):'')+esc(title)+'</h3><div class="focus-result-meta">'+esc(meta)+'</div>'+(detail?'<div class="focus-result-meta">'+esc(detail)+'</div>':'')+'</div><div class="focus-result-rewards"><div><small>金币</small><strong class="coin">+'+coins+'</strong></div><div><small>经验</small><strong class="focus-result-xp">+'+xp+' XP</strong></div><div><small>番茄</small><strong class="focus-result-tomato">'+tomatoIcon()+' '+tomatoes+'</strong></div>'+(Number.isFinite(l.energy)||l.poisonEarned?'<div class="focus-result-extra">'+(Number.isFinite(l.energy)?journalEnergy(l):'')+(l.poisonEarned?'<span>'+poisonIcon()+' 毒番茄 +'+esc(l.poisonEarned)+'</span>':'')+'</div>':'')+'</div>';
}
function focusMoodPick(button){let form=button.form;if(!form)return;let field=form.elements.mood,value=button.dataset.mood;field.value=field.value===value?'':value;form.querySelectorAll('[data-mood]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mood===field.value)))}
function focusMoodOptions(l){let moods=['心流','专注','分心','疲惫'],current=moods.includes(l.focusMood)?l.focusMood:'';return '<fieldset class="focus-mood"><legend>专注状态 <small>· 选填</small></legend><input type="hidden" name="mood" value="'+esc(current)+'"><div class="focus-mood-options">'+moods.map(v=>'<button type="button" data-mood="'+v+'" aria-pressed="'+(current===v)+'" onclick="focusMoodPick(this)">'+v+'</button>').join('')+'</div></fieldset>'}
function focusTaskCompletionTarget(l){if(!l?.notePending||l.source==='manual'||l.date!==date()||l.journeyId||!l.taskId)return null;let t=state.tasks.find(x=>x.id===l.taskId);return t&&!t.calendarKey&&!t.reminderKey&&!done(t)&&scheduledToday(t)?t:null}
function focusTaskCompletionOption(l){return !recordTraceActive()&&focusTaskCompletionTarget(l)?'<button class="ghost full focus-complete-task" type="submit" name="completeTask" value="1">保存并完成任务 ›</button>':''}
function focusResultForm(l,p,r,max){let id=l.id,tags=libraryTagNames(l.tags);return focusResultHeader(l)+'<form id="fnform" class="focus-record-form">'+(p&&r&&!journeyTimeGoal(p)?field('实际完成量（'+esc(p.unit)+'）','quantity',r.quantity,'number','min="0" max="'+max+'" step="0.01"'):'')+focusMoodOptions(l)+'<label class="field focus-note-label">此刻的想法 <small>· 选填</small><textarea name="note" rows="3" maxlength="10000" style="width:100%;font:inherit;padding:12px" placeholder="记录收获、灵感或下一步行动…" oninput="saveFocusDraft(\''+id+'\',this.value)">'+esc(l.note||'')+'</textarea></label><p class="muted">本次奖励已结算，修改想法与标签不影响奖励。</p>'+tagEditor(l,'focus')+'<div class="focus-result-actions"><button class="primary full" type="submit">保存记录</button>'+focusTaskCompletionOption(l)+(l.notePending?'<div class="focus-result-secondary"><button class="ghost" type="button" onclick="closeModal()">稍后填写</button><button class="ghost" type="button" onclick="skipFocusNote(\''+id+'\')">跳过本次笔记</button></div>':'')+'</div>'+focusRevisionEntry(l)+'</form>'}
/* Revise the original focus settlement, without creating another activity. */
function focusRevisionRecord(id){return state.log.find(l=>l.type==='focus'&&l.id===id&&jid(id))}
function focusRevisionPlan(l,minutes,remove=false,reestimate=false){
 if(!l||!Number.isSafeInteger(l.minutes)||l.minutes<1||!remove&&(!Number.isSafeInteger(minutes)||minutes<1||minutes>Math.max(1440,l.minutes)))return null;
 const old=l.minutes,m=remove?0:minutes,oldCoins=l.coins,oldXP=l.xp,oldTomato=l.tomatoHalfUnits??0,oldPoison=l.poisonEarned??0;
 if(![oldCoins,oldXP,oldTomato,oldPoison].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 const reward=remove?{coins:0,xp:0}:m===old||!receiptValid(l.rewardReceipt)?{coins:oldCoins,xp:oldXP}:receiptAmount(l.rewardReceipt,m);
 const tomato=remove?0:m===old?oldTomato:Object.hasOwn(l,'tomatoHalfUnits')?tomatoUnits(m):0,poison=remove?0:oldPoison;
 const c=reward.coins-oldCoins,x=reward.xp-oldXP,t=tomato-oldTomato,q=poison-oldPoison;
 const groupedFeedback=l.taskSessionFeedbackId===l.id&&state.log.some(f=>f!==l&&f.taskSessionFeedbackId===l.id);
 const canEstimate=!groupedFeedback&&l.energyModel===1&&journeyEnergyLevel(l.energyFeedbackLevel)!==null&&Number.isFinite(l.energy);
 const energy=remove?null:reestimate&&canEstimate?journeyFocusEnergy(l.energyFeedbackLevel,m):l.energy;
 const cat=correctionCat(l),sums=[state.coins+c,state.xp+x,state.focusMinutes+m-old,state.tomatoHalfUnits+t,state.poisonTomatoes+q,...(x&&cat!==null?[(state.attr[cat]||0)+x]:[])];
 const allowed=correctionAllowed(l,c,x)&&sums.every(v=>Number.isSafeInteger(v)&&v>=0);
 return {old,minutes:m,coins:reward.coins,xp:reward.xp,tomato,poison,c,x,t,q,energy,canEstimate,allowed,remove};
}
function focusRevisionApply(id,minutes,remove=false,reestimate=false){
 const l=focusRevisionRecord(id),v=focusRevisionPlan(l,minutes,remove,reestimate);if(!v?.allowed)return false;
 const before=JSON.stringify(state),title=focusRecordTitle(l),changed=v.minutes!==v.old;
 applyCorrectionDelta(l,v.c,v.x);state.focusMinutes+=v.minutes-v.old;state.tomatoHalfUnits+=v.t;state.poisonTomatoes+=v.q;
 if(remove){state.log=state.log.filter(x=>x!==l);for(const p of state.journeys)p.records=p.records.filter(r=>r.focusId!==id)}
 else {
  if(changed){if(Number.isFinite(l.sessionStartedAt)&&Number.isFinite(l.sessionEndedAt)&&!l.focusOriginalSession)l.focusOriginalSession={start:l.sessionStartedAt,end:l.sessionEndedAt,minutes:v.old};l.sessionStartedAt=null;l.sessionEndedAt=null;l.minutes=v.minutes;l.focusTitle=title;l.text='专注 '+v.minutes+' 分钟 · '+title}
  l.coins=v.coins;l.xp=v.xp;if(Object.hasOwn(l,'tomatoHalfUnits'))l.tomatoHalfUnits=v.tomato;
  if(Number.isFinite(v.energy))l.energy=v.energy;if(l.taskSessionFeedbackId===l.id&&!state.log.some(f=>f!==l&&f.taskSessionFeedbackId===l.id))l.taskSessionFeedbackMinutes=v.minutes;
  for(const p of state.journeys)for(const r of p.records)if(r.focusId===id){r.minutes=v.minutes;if(Number.isFinite(v.energy))r.energy=v.energy}
  l.editedAt=Date.now();
 }
 if(!save()){state=JSON.parse(before);return false}return true;
}
function focusRevisionEntry(l){return !l.notePending&&jid(l.id)&&Number.isSafeInteger(l.minutes)&&l.minutes>0?'<button type="button" class="ghost full focus-revision-entry" onclick="focusRevisionForm(\''+l.id+'\')">修订专注时长 / 删除记录 ›</button>':''}
function focusRevisionEffects(l,v){
 if(!v)return '<p class="muted">请输入有效的实际专注时长。</p>';
 const delta=(label,n,unit)=>'<div class="statline"><span>'+label+'</span><strong>'+epText(n)+' '+unit+'</strong></div>';
 return '<div class="statline"><span>实际时长</span><strong>'+v.old+' → '+v.minutes+' min</strong></div>'+delta('金币差额',v.c,'金币')+delta('经验差额',v.x,'XP')+delta('普通番茄差额',v.t/2,'颗')+(v.q?delta('毒番茄差额',v.q,'颗'):'')+(Number.isFinite(l.energy)?'<div class="statline"><span>本次能量</span><strong>'+reviewEnergyText(l.energy)+(v.remove?' → 移除':v.energy!==l.energy?' → '+reviewEnergyText(v.energy):' · 保留')+'</strong></div>':'')+(!v.allowed?'<p class="focus-revision-warning">当前余额或累计记录不足，无法安全修订。</p>':'');
}
function focusRevisionPreview(id,form){const l=focusRevisionRecord(id);if(!l||!form?.elements)return;const v=focusRevisionPlan(l,Number(form.elements.minutes.value),false,!!form.elements.reestimate?.checked);el('focus-revision-effects').innerHTML=focusRevisionEffects(l,v);el('focus-revision-save').disabled=!v?.allowed}
function focusRevisionForm(id){
 const l=focusRevisionRecord(id);if(!l)return;const v=focusRevisionPlan(l,l.minutes),task=l.taskId&&state.log.find(x=>x.type==='task'&&x.taskId===l.taskId&&x.date===l.date),p=jproject(l.journeyId||l.taskJourneyId);
 if(!v){toast('此旧记录缺少可安全核算的结算数据。');return}
 modal('修订专注记录',focusRecordHeader(l)+'<form id="focus-revision-form">'+field('实际专注时长（分钟）','minutes',l.minutes,'number','min="1" max="'+Math.max(1440,l.minutes)+'" step="1" oninput="focusRevisionPreview(\''+id+'\',this.form)"')+(v.canEstimate?'<label class="energy-feedback-only"><input name="reestimate" type="checkbox" onchange="focusRevisionPreview(\''+id+'\',this.form)"> 按原能量感受与新时长重新计算 EP</label>':'')+'<div id="focus-revision-effects" class="journal-card">'+focusRevisionEffects(l,v)+'</div><p class="muted">'+(receiptValid(l.rewardReceipt)?'按原结算倍率与随机结果计算差额。':'无原结算凭据，修订时保留旧金币和经验。')+' 更改时长后不再使用原起止时间；专注统计及关联旅程时长重新计算。已确认的行为周和已收藏植物保持不变。</p>'+(p?'<div class="statline"><span>关联旅程</span><strong>'+esc(p.name)+'</strong></div>':'')+(task?'<p class="muted">已完成任务的时长、能量及奖励独立保留。</p>':'')+editActionBar('focusRevisionDeleteForm(\''+id+'\')','删除本次专注记录','focus-revision-save',!v.allowed)+'<button class="ghost full" type="button" onclick="focusNoteForm(\''+id+'\')">返回专注记录</button>'+(task&&jid(task.id)?'<button type="button" class="ghost full" onclick="completionDetail(\''+task.id+'\')">查看关联任务记录 ›</button>':'')+'</form>','journal-sheet');
 el('focus-revision-form').onsubmit=e=>{e.preventDefault();const f=e.target.elements;if(focusRevisionApply(id,Number(f.minutes.value),false,!!f.reestimate?.checked)){closeModal();render();toast('专注记录已修订。')}else toast('无法保存修订，请检查时长、余额或存档。')};
}
function focusRevisionDeleteForm(id){
 const l=focusRevisionRecord(id),v=focusRevisionPlan(l,0,true);if(!v)return;
 modal('删除专注记录','<p>确认删除「'+esc(focusRecordTitle(l))+'」 · '+esc(l.date)+'？</p><div class="journal-card">'+focusRevisionEffects(l,v)+'</div><p class="muted">删除后同步移除关联旅程投入及未结算的行为联动，已完成任务、已结算行为周和已收藏植物不变。此操作不可撤销。</p><button class="danger full" '+(!v.allowed?'disabled':'')+' onclick="focusRevisionDelete(\''+id+'\')">确认删除</button><button class="ghost full" onclick="focusRevisionForm(\''+id+'\')">取消</button>','journal-sheet');
}
function focusRevisionDelete(id){if(!confirm('确定删除本次专注记录？'))return false;if(!focusRevisionApply(id,0,true)){toast('余额或存档不足，未删除。');return false}closeModal();render();toast('专注记录已删除。');return true}
function focusNoteForm(id){
 let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(!l)return;let p=jproject(l.journeyId),r=p?.records.find(x=>x.focusId===id),max=p&&r?Math.max(0,jround(p.total-jdone(p)+r.quantity)):0;
 if(l.source==='manual'){modal('专注记录',focusRecordHeader(l)+'<form id="fnform" class="focus-record-form">'+(p&&r&&!journeyTimeGoal(p)?field('实际完成量（'+esc(p.unit)+'）','quantity',r.quantity,'number','min="0" max="'+max+'" step="0.01"'):'')+'<label class="field">此刻的想法<textarea name="note" rows="6" maxlength="10000" style="width:100%;font:inherit;padding:9px" oninput="saveFocusDraft(\''+id+'\',this.value)">'+esc(l.note||'')+'</textarea></label><label class="field">专注状态<select name="mood">'+['','心流','专注','分心','疲惫'].map(v=>'<option value="'+v+'" '+(l.focusMood===v?'selected':'')+'>'+(v||'不记录')+'</option>').join('')+'</select></label><p class="muted">奖励已结算，修改想法与标签不影响奖励。</p>'+tagEditor(l,'focus')+'<button class="primary full">保存记录</button>'+(l.notePending?'<div class="journal-actions focus-record-actions"><button class="journal-action journal-action-primary" type="button" onclick="closeModal()">稍后填写</button><button class="journal-action" type="button" onclick="skipFocusNote(\''+id+'\')">跳过本次笔记</button></div>':'')+focusRevisionEntry(l)+'</form>','journal-sheet');}else modal('专注记录',focusResultForm(l,p,r,max),'focus-result-sheet');
 el('fnform').onsubmit=e=>{e.preventDefault();let tags=tagEditorValue(e.target,'focus');if(!tags){let toggle=e.target.querySelector?.('.task-tag-toggle');if(toggle?.getAttribute('aria-expanded')==='false')toggleTaskTagEditor(toggle);return;}let f=new FormData(e.target);if(p&&r&&!journeyTimeGoal(p)){let q=+f.get('quantity');if(!Number.isFinite(q)||q<0||q>max+1e-8)return;r.quantity=q}l.note=jtxt(f.get('note'),10000);rememberTags(tags,l.tags);l.tags=tags.join('，');l.focusMood=jtxt(f.get('mood'),20);let task=e.submitter?.name==='completeTask'?focusTaskCompletionTarget(l):null;l.notePending=false;if(!save())return;imprintAfterSave('focus',id,()=>{closeModal();render();if(task){taskCompletionForm(task.id);return}toast('专注记录已保存。')})};
}
function skipFocusNote(id){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(l){l.notePending=false;save();closeModal();render()}}function saveFocusDraft(id,v){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(l){l.note=jtxt(v,10000);save()}}
let focusQuery='',focusArchiveTag='',focusArchiveLimit=200;
function focusArchiveSelectTag(tag){
 const n=libraryTagNames([tag])[0]||'';
 focusArchiveTag=taskTagKey(focusArchiveTag)===taskTagKey(n)?'':n;
 focusQuery='';focusArchiveLimit=200;focusArchive();
}
function focusArchiveClearTag(){focusArchiveTag='';focusQuery='';focusArchiveLimit=200;focusArchive()}
function focusArchiveMore(){focusArchiveLimit+=200;focusArchive()}
function focusArchive(){
 const q=focusQuery.toLowerCase(),key=taskTagKey(focusArchiveTag),ls=state.log.filter(l=>l.type==='focus'&&(!key||libraryTagNames(l.tags).some(n=>taskTagKey(n)===key))&&[l.text,focusRecordTitle(l),l.note,l.tags,l.date,state.cats[reviewRecordCat(l)],jproject(l.journeyId)?.name].some(x=>String(x||'').toLowerCase().includes(q))),minutes=ls.reduce((sum,l)=>sum+(Number.isFinite(l.minutes)?l.minutes:0),0);
 const active=key?'<div class="focus-active-filter"><button type="button" class="focus-active-tag" onclick="focusArchiveClearTag()" aria-label="取消标签筛选">#'+esc(focusArchiveTag)+' <span aria-hidden="true">×</span></button><button type="button" class="ghost" onclick="focusArchiveClearTag()">清除筛选</button></div>':'';
 modal('活动档案',patternFocusTabs('history')+journalSearch('fnsearch',focusQuery,'搜索日期、想法、标签、项目')+active+'<div class="journal-toolbar focus-archive-toolbar"><small>'+ls.length+' 次 · '+(minutes<60?jf(minutes)+' min':jf(minutes/60)+' h')+'</small><button class="journal-action" onclick="exportFocusNotes()">'+journalIcon('export')+'<span>导出全部 Markdown 笔记</span></button></div><div class="journal-list activity-archive-groups">'+lifePortraitMemoryGroups(ls.slice(0,focusArchiveLimit),focusJournalCard,{journal:true,dayOf:l=>l.date})+'</div>'+(!ls.length?'<p class="journal-empty">没有匹配的记录。</p>':'')+(ls.length>focusArchiveLimit?'<button type="button" class="ghost full focus-archive-more" onclick="focusArchiveMore()">加载更多 · 已显示 '+focusArchiveLimit+'/'+ls.length+' 条</button>':''),'focus-history-sheet');
 el('fnsearch').onsubmit=e=>{e.preventDefault();focusQuery=jtxt(new FormData(e.target).get('q'),200);focusArchiveLimit=200;focusArchive()};
}
function focusNoteTask(id){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(!l||!l.note)return;let name=l.note.trim().split('\n')[0].slice(0,100);if(!name)return;if(!confirm('将笔记第一行转为待办？'))return;state.tasks.push({id:uid(),name,cat:Number.isInteger(l.cat)?l.cat:1,repeat:'once',coins:10,xp:10,rewardMode:'auto',energyMode:'auto',energy:0,minutes:null,energyLevel:-1,smartEstimate:true,done:''});save();closeModal();switchPage('tasks');toast('已添加待办，可编辑。')}
function exportJourneyBackup(){let v=localStorage.getItem(KEY+'-pre-v05');if(!v)return;let u=URL.createObjectURL(new Blob([v],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='lifequest-before-v05.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function exportFocusNotes(){let body='# 七境专注笔记\n\n'+state.log.filter(l=>l.type==='focus'&&l.note).map(l=>'## '+l.date+' · '+l.text+'\n\n'+(l.tags?'标签：'+l.tags+'\n\n':'')+l.note+'\n\n').join('');let u=URL.createObjectURL(new Blob([body],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='lifequest-focus-notes-'+date()+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
