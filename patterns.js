/* V0.19: shared read-only observation helpers. */
'use strict';
const patternMinimum=3;
const patternSlots=[['morning','上午','05:00–12:00'],['afternoon','下午','12:00–18:00'],['evening','晚上','18:00–24:00'],['night','凌晨','00:00–05:00']];
const patternBands=[['low','较低','≤ 1/3 上限'],['middle','中等','1/3–2/3 上限'],['high','较高','> 2/3 上限']];
function patternClock(at,day){return Number.isFinite(at)&&at>0&&date(at)===day?at:null}
function patternActivityTime(l){
 const day=l.date,unknown={start:null,at:null,end:null,kind:'unknown'};
 if(l.type==='energy_event'){const end=patternClock(l.time,day),start=patternClock(energyEventStart(l),day);return end===null?unknown:{start,at:start??end,end,kind:start===null?'point':'range'}}
 if(l.type==='task'){const p=recordedActual(l);if(p&&patternClock(p.start,day)!==null)return {start:p.start,at:p.start,end:p.end,kind:'range'}}
 if(l.type==='focus'&&l.source!=='manual'&&!(Number.isFinite(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes)){const start=patternClock(l.sessionStartedAt,day),end=patternClock(l.sessionEndedAt,day);if(start!==null&&end!==null&&end>=start)return {start,at:start,end,kind:'range'}}
 return unknown;
}
function patternSlot(at){if(!Number.isFinite(at))return null;const h=new Date(at).getHours();return h<5?'night':h<12?'morning':h<18?'afternoon':'evening'}
function patternStats(samples){
 const v=samples.map(s=>s.energy).filter(Number.isFinite).sort((a,b)=>a-b),count=v.length,mid=Math.floor(count/2);
 return {count,average:count?epRound(v.reduce((a,b)=>a+b,0)/count):null,median:count?epRound(count%2?v[mid]:(v[mid-1]+v[mid])/2):null,min:v[0]??null,max:v[count-1]??null,recovery:v.filter(x=>x>0).length,neutral:v.filter(x=>x===0).length,drain:v.filter(x=>x<0).length};
}
function patternLedgerAt(l){
 // A save timestamp is not evidence of when the activity happened.
 if(l.type==='task')return recordedActual(l)?.end??null;
 if(l.type==='focus')return l.source!=='manual'&&!(Number.isFinite(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes)?patternClock(l.sessionEndedAt,l.date):null;
 if(l.type==='energy_event'||l.type==='energy_calibration')return patternClock(l.time,l.date);
 return null;
}
function patternLedgerDay(day,logs=state.log){
 const d=state.rhythm.days[day];if(!d||!Number.isFinite(d.initial)||!Number.isFinite(d.cap)||d.cap<=0)return null;
 const cap=Math.max(1,Math.min(200,d.cap)),initial=epRound(Math.min(cap,Math.max(0,Math.min(cap,d.initial))+(Number(d.adjust)||0))),entries=energyLedgerOrder(day,logs).map(l=>({at:patternLedgerAt(l),energy:l.energy}));
 if(entries.some(e=>patternClock(e.at,day)===null))return null;
 let raw=initial;return {cap,initial,points:entries.map(e=>{raw=epRound(Math.min(cap,raw+e.energy));return {at:e.at,raw}})};
}
function patternBefore(s,ledger){
 if(!ledger||!Number.isFinite(s.start)||s.timeKind!=='range'||ledger.points.some(p=>p.at===s.start))return null;
 let raw=ledger.initial;for(const p of ledger.points){if(p.at>=s.start)break;raw=p.raw}
 return {raw,cap:ledger.cap,band:raw<=ledger.cap/3?'low':raw<=ledger.cap*2/3?'middle':'high'};
}
function patternActivityAnalysis(samples,logs=state.log,includeContext=true){
 const dayLogs=new Map(),ledgers=new Map(),contexts=[],timed=samples.filter(s=>Number.isFinite(s.at));
 if(includeContext)for(const l of logs){if(!dayLogs.has(l.date))dayLogs.set(l.date,[]);dayLogs.get(l.date).push(l)}
 if(includeContext)for(const s of samples){if(!Number.isFinite(s.start)||s.timeKind!=='range')continue;if(!ledgers.has(s.day))ledgers.set(s.day,patternLedgerDay(s.day,dayLogs.get(s.day)||[]));const before=patternBefore(s,ledgers.get(s.day));if(before)contexts.push({...s,before})}
 return {stats:patternStats(samples),timedCount:timed.length,contextCount:contexts.length,slots:patternSlots.map(([key,label,detail])=>({key,label,detail,...patternStats(timed.filter(s=>patternSlot(s.at)===key))})),bands:includeContext?patternBands.map(([key,label,detail])=>({key,label,detail,...patternStats(contexts.filter(s=>s.before.band===key))})):[]};
}

/* V0.19.2/3: period rhythm and focus observation. All functions are read-only. */
function patternPeriod(days,today=date()){return {from:jfrom(jord(today)-days+1),to:today}}
function patternMean(values){const v=values.filter(Number.isFinite);return v.length?epRound(v.reduce((s,x)=>s+x,0)/v.length):null}
const rhythmPeriods=[7,14,30];
function patternRhythmDays(days,today,range=null){
 const p=range||patternPeriod(days,today),byDay=new Map();days=jord(p.to)-jord(p.from)+1;
 for(const l of state.log){if(!reflectIn(l.date,p.from,p.to))continue;if(!byDay.has(l.date))byDay.set(l.date,[]);byDay.get(l.date).push(l)}
 const neutralByDay=reflectLogsByDay(reflectManualNeutralLogs(p.from,p.to));
 const rows=Array.from({length:days},(_,i)=>{const day=jfrom(jord(p.from)+i),logs=byDay.get(day)||[],d=reflectEnergyDay(day,logs,neutralByDay.get(day)?.length||0),saved=state.rhythm.days[day],confirmed=d.known&&Number.isFinite(saved?.checkedAt)&&date(saved.checkedAt)===day,observed=d.known&&d.entries>0;return {...d,confirmed,observed,initialValue:confirmed?d.initial:null,endValue:observed&&day<today?d.raw:null}});
 return {p,rows};
}
function patternRhythm(days=30,today=date(),range=null,includeCross=true){
 days=rhythmPeriods.includes(days)?days:30;
 const {p,rows}=patternRhythmDays(days,today,range);days=rows.length;
 const summary=rs=>({count:rs.filter(r=>r.initialValue!==null||r.endValue!==null).length,initialCount:rs.filter(r=>r.initialValue!==null).length,endCount:rs.filter(r=>r.endValue!==null).length,initial:patternMean(rs.map(r=>r.initialValue)),end:patternMean(rs.map(r=>r.endValue))});
 const weekdays=Array.from({length:7},(_,i)=>({label:'周'+'一二三四五六日'[i],...summary(rows.filter(r=>(new Date(r.day+'T12:00:00').getDay()+6)%7===i))}));
 const weeks=new Map();if(includeCross||days<=90)for(const r of rows){const key=bweek(r.day);if(!weeks.has(key))weeks.set(key,[]);weeks.get(key).push(r)}
 const pairs=[[],[]];if(includeCross)for(let i=1;i<rows.length;i++){const prev=rows[i-1],next=rows[i];if(prev.endValue!==null&&next.initialValue!==null)pairs[prev.low<0?0:1].push(next.initialValue)}
 const cross=includeCross?pairs.map((v,i)=>({label:i?'前一天账面未超支':'前一天曾超支',count:v.length,average:patternMean(v)})):[];
 return {p,days,rows,...summary(rows),weekdays,weeks:[...weeks].map(([day,rs])=>({day,label:rs[0].day.slice(5),...summary(rs)})),cross,difference:cross.length===2&&cross.every(r=>r.count>=patternMinimum)?epRound(cross[0].average-cross[1].average):null};
}
// Historical phase classification uses confirmed bleeding boundaries, never today's phase.
function patternSeasonOverride(day,rhythm=state.rhythm){
 const v=rhythm.seasonOverrides?.[day];return ['0','1','2','3','unknown','excluded'].includes(v)?v:'auto';
}
function patternInnerPhase(day,today=date(),rhythm=state.rhythm,ignoreOverride=false){
 if(!rhythm.cycle?.enabled||!validPlanDay(day)||day>today)return null;
 const v=ignoreOverride||day===today?'auto':patternSeasonOverride(day,rhythm);
 if(v==='unknown'||v==='excluded')return null;
 if(v!=='auto')return {i:Number(v),estimated:false,manual:true};
 return patternInnerAutoPhase(day,today,rhythm);
}
function patternInnerAutoPhase(day,today=date(),rhythm=state.rhythm){
 const c=rhythm.cycle;if(!c?.enabled||day>today)return null;
 const starts=[...new Set([...(rhythm.starts||[]),c.start].filter(validPlanDay))].sort(),start=starts.filter(d=>d<=day).at(-1);
 if(!start)return null;
 const next=starts.find(d=>d>start),end=rhythmPeriodEnd(start,rhythm),elapsed=jord(day)-jord(start)+1;
 if(day===start||end&&day<=end)return {i:0,estimated:false,start};
 if(!end){
  // Only the latest ongoing period can be provisionally included, matching the live season.
  const active=!next&&start===c.start&&rhythmPeriodStatus(c,today,rhythm).key==='active';
  return active?{i:0,estimated:true,ongoing:true,start}:null;
 }
 const length=next?jord(next)-jord(start):Number(c.length),bleed=jord(end)-jord(start)+1;
 if(!Number.isInteger(length)||length<15||length>90||elapsed>length)return null;
 const range=rhythmCycleRanges({length,bleed})?.find(r=>elapsed>=r.from&&elapsed<=r.to);
 return range?{i:range.i,estimated:true,start}:null;
}
function patternInnerRhythm(days=90,today=date(),range=null){
 days=[30,60,90].includes(days)?days:90;
 const {p,rows}=patternRhythmDays(days,today,range);days=rows.length;
 const samples=rows.map(r=>({...r,phase:patternInnerPhase(r.day,today)}));
 const groups=Array.from({length:4},(_,i)=>{
  const rs=samples.filter(r=>r.phase?.i===i),activity=rs.filter(r=>r.activityEntries>0&&r.day<today);
  return {i,days:rs.length,estimated:rs.filter(r=>r.phase.estimated).length,ongoing:rs.filter(r=>r.phase.ongoing).length,manual:rs.filter(r=>r.phase.manual).length,initialCount:rs.filter(r=>r.initialValue!==null).length,endCount:rs.filter(r=>r.endValue!==null).length,activityCount:activity.length,initial:patternMean(rs.map(r=>r.initialValue)),end:patternMean(rs.map(r=>r.endValue)),drain:patternMean(activity.map(r=>r.drain)),recovery:patternMean(activity.map(r=>r.recovery))};
 });
 return {p,days,groups,excluded:samples.filter(r=>r.day<today&&patternSeasonOverride(r.day)==='excluded').length,unknown:samples.filter(r=>!r.phase&&patternSeasonOverride(r.day)!=='excluded'&&(r.initialValue!==null||r.endValue!==null)).length};
}
const focusPatternMoods=['心流','专注','分心','疲惫'];
function patternFocusStats(rows){
 const count=rows.length,minutes=rows.reduce((s,r)=>s+r.minutes,0),planned=rows.filter(r=>r.planned!==null),feedback=rows.filter(r=>focusPatternMoods.includes(r.mood)),moods=focusPatternMoods.map(label=>({label,count:feedback.filter(r=>r.mood===label).length}));
 return {count,minutes,average:count?epRound(minutes/count):null,plannedCount:planned.length,achieved:planned.filter(r=>r.minutes>=r.planned).length,early:planned.filter(r=>r.minutes<r.planned).length,over:planned.filter(r=>r.minutes>r.planned).length,feedbackCount:feedback.length,moods,flow:feedback.length?epRound(moods[0].count/feedback.length*100):null};
}
function patternFocusRows(days=30,today=date()){
 const p=patternPeriod(days,today);
 return state.log.filter(l=>l.type==='focus'&&reflectIn(l.date,p.from,p.to)&&Number.isFinite(l.minutes)&&l.minutes>0).map(l=>{
 const clock=patternActivityTime(l),name=focusRecordTitle(l),cat=reviewRecordCat(l),tags=[...new Set([...String(l.tags||'').split(/[，,]/),...(Array.isArray(l.taskTags)?l.taskTags:[])].map(t=>String(t).trim()).filter(Boolean))];
 // Manual duration-only logs do not establish a planned target or a session time.
 return {id:l.id,day:l.date,name,cat,subject:JSON.stringify([cat,normalizeTaskName(name)]),tags,minutes:l.minutes,mood:l.focusMood,planned:l.source!=='manual'&&Number.isFinite(l.plannedMinutes)&&l.plannedMinutes>0?l.plannedMinutes:null,start:clock.start,at:clock.at,end:clock.end,timeKind:clock.kind};
 });
}
function patternFocus(days=30,filters={},today=date(),view='all'){
 days=[7,30,90].includes(days)?days:30;const p=patternPeriod(days,today),all=patternFocusRows(days,today),subjects=new Map(),tags=new Set();
 for(const r of all){subjects.set(r.subject,r.name+' · '+reflectName(r.cat));for(const t of r.tags)tags.add(t)}
 const rows=all.filter(r=>(!filters.cat||filters.cat==='all'||String(r.cat)===filters.cat)&&(!filters.subject||filters.subject==='all'||r.subject===filters.subject)&&(!filters.tag||filters.tag==='all'||r.tags.includes(filters.tag)));
 const timed=rows.filter(r=>Number.isFinite(r.at)),dayLogs=new Map(),ledgers=new Map(),contexts=[];
 if(view==='all')for(const l of state.log){if(!reflectIn(l.date,p.from,p.to))continue;if(!dayLogs.has(l.date))dayLogs.set(l.date,[]);dayLogs.get(l.date).push(l)}
 if(view==='all')for(const r of timed){if(!ledgers.has(r.day))ledgers.set(r.day,patternLedgerDay(r.day,dayLogs.get(r.day)||[]));const before=patternBefore(r,ledgers.get(r.day));if(before)contexts.push({...r,band:before.band})}
 const plans=view==='all'?[...new Set(rows.filter(r=>r.planned!==null).map(r=>r.planned))].sort((a,b)=>a-b).map(n=>({label:n+' min',...patternFocusStats(rows.filter(r=>r.planned===n))})):[];
 const buckets=view==='all'||view==='duration'?[['15分钟以下',0,15],['15–29分钟',15,30],['30–44分钟',30,45],['45–59分钟',45,60],['60分钟以上',60,Infinity]].map(([label,min,max])=>({label,...patternFocusStats(rows.filter(r=>r.minutes>=min&&r.minutes<max))})):[];
 const objects=view==='all'?[...new Set(rows.map(r=>r.subject))].map(key=>({label:subjects.get(key),...patternFocusStats(rows.filter(r=>r.subject===key))})) .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label)):[];
 return {p,days,rows,allCount:all.length,...patternFocusStats(rows),timedCount:timed.length,contextCount:contexts.length,slots:view==='all'||view==='time'?patternSlots.map(([key,label,detail])=>({key,label,detail,...patternFocusStats(timed.filter(r=>patternSlot(r.at)===key))})):[],bands:view==='all'?patternBands.map(([key,label,detail])=>({key,label,detail,...patternFocusStats(contexts.filter(r=>r.band===key))})):[],plans,buckets,objects,subjectOptions:[...subjects],tagOptions:[...tags].sort()};
}


/* Behavior association foundation: observed presence is not proof of complete recording. */
const behaviorAssociationStatuses=[['occurred','有行为记录'],['absent','确认未进行'],['unknown','情况未知'],['outside','观察开始前']];
function patternBehaviorCoverage(b,days=30,today=date(),entries=blEntries(b,undefined,today)){
 days=[7,30,60,90].includes(days)?days:30;
 const p=patternPeriod(days,today),byDay=new Map(),byWeek=new Map(),complete=new Map();
 for(const e of entries){if(!validPlanDay(e.day)||e.day>today||!Number.isFinite(e.count)||e.count<=0)continue;if(!byDay.has(e.day))byDay.set(e.day,[]);byDay.get(e.day).push(e);const w=bweek(e.day);if(!byWeek.has(w))byWeek.set(w,[]);byWeek.get(w).push(e)}
 for(const r of b.reviews||[]){
  const end=jfrom(jord(r.week)+6),metric=r.metric,rule=behaviorRule(b,r.week);
  // The saved complete-week confirmation is historical evidence, even after later rule changes.
  // Reconcile the saved review against the entire week, not just the requested period.
  if(!validPlanDay(r.week)||r.week!==bweek(r.week)||r.week<b.created||end>=today||!rule||!['baseline','improved','maintained','worse','stable','observe'].includes(r.status)||!['count','minutes','quantity'].includes(metric)||!Number.isFinite(r.value)||!Array.isArray(r.linked))continue;
  const actual=behaviorSum(b,r.week,end,metric,byWeek.get(r.week)||[]);
  if(Math.abs(actual-r.value)<.011)complete.set(r.week,true);
 }
 const rows=Array.from({length:days},(_,i)=>{
  const day=jfrom(jord(p.from)+i),records=byDay.get(day)||[],confirmed=complete.has(bweek(day)),status=day<b.created?'outside':records.length?'occurred':confirmed&&day<today?'absent':'unknown';
  return {day,status,confirmed:day>=b.created&&confirmed,recordCount:records.length,count:records.reduce((n,e)=>n+e.count,0),manual:records.filter(e=>!e.linked).length,linked:records.filter(e=>e.linked).length};
 });
 const totals=Object.fromEntries(behaviorAssociationStatuses.map(([key])=>[key,rows.filter(r=>r.status===key).length]));
 return {p,days,rows,totals,eligible:days-totals.outside,comparable:rows.filter(r=>r.day<today&&(r.status==='occurred'||r.status==='absent')).length};
}


/* V0.30.0: observational comparisons; no imputed zero or causal claims. */
const associationMetrics=[
 ['initial','当日起始能量',' EP'],['end','当日记录剩余',' EP'],
 ['focus','当日专注时长',' 分钟'],['nextInitial','次日起始能量',' EP']
];
function patternAssociationGroup(values){
 const xs=values.filter(Number.isFinite),n=xs.length;
 return {count:n,average:n?patternMean(xs):null};
}
function patternBehaviorAssociation(b,days=30,today=date(),coverage=null,view='all'){
 const r=coverage||patternBehaviorCoverage(b,days,today),rhythm=view==='all'?patternRhythm(r.days,today,r.p):patternRhythmDays(r.days,today,r.p),energy=new Map(rhythm.rows.map(x=>[x.day,x])),focus=new Map();
 if(view==='all')for(const l of state.log)if(l.type==='focus'&&reflectIn(l.date,r.p.from,r.p.to)&&Number.isFinite(l.minutes)&&l.minutes>0)focus.set(l.date,(focus.get(l.date)||0)+l.minutes);
 const rows=r.rows.filter(x=>x.day<today&&(x.status==='occurred'||x.status==='absent')).map(x=>{
  const e=energy.get(x.day),next=energy.get(jfrom(jord(x.day)+1));
  return {...x,initial:e?.initialValue??null,end:e?.endValue??null,focus:focus.get(x.day)??null,nextInitial:next?.initialValue??null};
 });
 const metrics=associationMetrics.filter(([key])=>view==='all'||key==='end').map(([key,label,unit])=>{
  const occurred=patternAssociationGroup(rows.filter(x=>x.status==='occurred').map(x=>x[key]));
  const absent=patternAssociationGroup(rows.filter(x=>x.status==='absent').map(x=>x[key]));
  const ready=occurred.count>=patternMinimum&&absent.count>=patternMinimum;
  return {key,label,unit,occurred,absent,ready,difference:ready?epRound(occurred.average-absent.average):null};
 });
 // Manual feedback is already the explicit subjective value, including zero.
 // For linked records only use a matching source ID, date, and subjective sample.
 const samples=[],seen=new Set(),entries=blEntries(b,r.p.from,r.p.to),logs=new Map(state.log.filter(l=>l.id).map(l=>[l.id,l]));
 for(const e of entries){
  if(!reflectIn(e.day,r.p.from,r.p.to)||e.day<b.created||!Number.isFinite(e.count)||e.count<=0)continue;
  if(!e.linked){
   if(Number.isFinite(e.energy)){const key='manual:'+e.id;if(!seen.has(key)){seen.add(key);samples.push({energy:e.energy,kind:'manual',entry:e})}}
  }else{
   const m=/^(task|focus|energy_event):([^:]+)$/.exec(e.id||'');if(!m)continue;
   const l=logs.get(m[2]);if(!l||l.type!==m[1]||l.date!==e.day||!Number.isFinite(l.energy)||reviewSampleSource(l)!=='subjective')continue;
   const key='source:'+l.id;if(!seen.has(key)){seen.add(key);samples.push({energy:l.energy,kind:'linked',entry:e})}
  }
 }
 const feedback={...patternStats(samples),manual:samples.filter(x=>x.kind==='manual').length,linked:samples.filter(x=>x.kind==='linked').length};
 return {...r,metrics,feedback,feedbackSamples:samples};
}


/* Focus investment statistics: actual focus logs only, equal elapsed calendar days. */
function focusInvestmentRows(from,to){
 return state.log.filter(l=>l.type==='focus'&&reflectIn(l.date,from,to)&&Number.isFinite(l.minutes)&&l.minutes>0);
}
function focusInvestmentTotal(from,to){return focusInvestmentRows(from,to).reduce((n,l)=>n+l.minutes,0)}
function focusInvestmentStats(mode='week',today=date()){
 mode=mode==='month'?'month':'week';const n=jord(today),start=mode==='week'?jord(bweek(today)):jord(today.slice(0,7)+'-01'),previousEnd=start-1,previousStart=mode==='week'?start-7:jord(jfrom(previousEnd).slice(0,7)+'-01'),elapsed=n-start+1,matched=Math.min(elapsed,previousEnd-previousStart+1),end=start+matched-1,priorEnd=previousStart+matched-1;
 const current={from:jfrom(start),to:jfrom(end)},previous={from:jfrom(previousStart),to:jfrom(priorEnd)},allCurrent=focusInvestmentRows(jfrom(start),today),currentRows=allCurrent.filter(l=>l.date<=current.to),priorRows=focusInvestmentRows(previous.from,previous.to),sum=rows=>rows.reduce((n,l)=>n+l.minutes,0),byDay=rows=>{const map=new Map();for(const l of rows)map.set(l.date,(map.get(l.date)||0)+l.minutes);return map},a=byDay(currentRows),b=byDay(priorRows),span=mode==='week'?1:7,count=mode==='week'?7:5;
 const buckets=Array.from({length:count},(_,i)=>{const lo=i*span,hi=Math.min(lo+span,matched),label=mode==='week'?'一二三四五六日'[i]:((lo+1)+'–'+Math.min(lo+span,31)+'日');if(lo>=matched)return {label,current:null,previous:null};let x=0,y=0;for(let j=lo;j<hi;j++){x+=a.get(jfrom(start+j))||0;y+=b.get(jfrom(previousStart+j))||0}return {label,current:x,previous:y}});
 const minutes=sum(allCurrent),elements=Array.from({length:8},(_,cat)=>({cat,minutes:sum(allCurrent.filter(l=>reviewRecordCat(l)===cat))})).filter(r=>r.cat<7||r.minutes>0);
 return {mode,current,previous,elapsed,matched,minutes,currentMinutes:sum(currentRows),previousMinutes:sum(priorRows),buckets,elements};
}
