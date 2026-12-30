/* Daily observation: local-only records, explicit weekly review, positive encouragement only. */
'use strict';
const behaviorDirs=[['observe','仅观察'],['increase','希望增加'],['reduce','希望减少']];
const behaviorMetrics=[['count','次数'],['minutes','时长'],['quantity','累计量'],['measurement','测量值']];
function bnum(v,min,max,integer=false){let n=Number(v);if(!Number.isFinite(n))return min;n=Math.max(min,Math.min(max,n));return integer?Math.round(n):Math.round(n*100)/100}
function bweek(day=date()){let n=jord(day);return jfrom(n-(new Date(n*JDAY).getUTCDay()+6)%7)}
function bnext(day){return jfrom(jord(bweek(day))+7)}
function bfirst(day){return day===bweek(day)?day:bnext(day)}
function brule(x={},from=date()){return {from:Number.isFinite(jord(x.from))?bweek(x.from):bfirst(from),direction:x.metric==='measurement'?'observe':behaviorDirs.some(r=>r[0]===x.direction)?x.direction:'observe',metric:behaviorMetrics.some(r=>r[0]===x.metric)?x.metric:'count',target:x.target===null||x.target===''||x.target===undefined?null:bnum(x.target,0,100000),reward:bnum(x.reward,0,100000,true),goalReward:bnum(x.goalReward??x.reward,0,100000,true),xp:bnum(x.xp,0,100000,true),penalty:bnum(x.penalty,0,100000,true),maintain:x.maintain===true}}
function behaviorDailyReferenceValid(n){return Number.isInteger(n)&&n>=1&&n<=10000}
function bdefault(){let d=date();return {id:uid(),name:'',icon:'◉',cat:3,unit:'个',created:d,resumeFrom:bfirst(d),archived:false,entries:[],reviews:[],rules:[brule({reward:2,goalReward:3},d)]}}
function behaviorMigrate(s){
 let seen=new Set();s.behaviors=(Array.isArray(s.behaviors)?s.behaviors:[]).filter(b=>b&&typeof b==='object').map(b=>{
 let id=jid(b.id)&&!seen.has(b.id)?b.id:uid();seen.add(id);let created=Number.isFinite(jord(b.created))?b.created:date(),ids=new Set(),weeks=new Set();
 let entries=(Array.isArray(b.entries)?b.entries:[]).filter(e=>e&&Number.isFinite(jord(e.day))&&jid(e.id)&&!ids.has(e.id)&&(ids.add(e.id),true)).map(e=>({id:e.id,day:e.day,time:Number.isFinite(e.time)?e.time:null,count:bnum(e.count,1,10000,true),minutes:bnum(e.minutes,0,1440,true),quantity:bnum(e.quantity,0,100000),...(Number.isFinite(e.measurement)&&e.measurement>=0?{measurement:bnum(e.measurement,0,100000)}:{}),note:jtxt(e.note,1000),energy:e.energy===null||e.energy===undefined?null:bnum(e.energy,-200,200),logId:jid(e.logId)?e.logId:'',...behaviorJourneyFields(e)}));
 let reviews=(Array.isArray(b.reviews)?b.reviews:[]).filter(r=>r&&Number.isFinite(jord(r.week))&&r.week===bweek(r.week)&&!weeks.has(r.week)&&(weeks.add(r.week),true)).map(r=>({week:r.week,status:['baseline','improved','maintained','worse','stable','observe','skipped'].includes(r.status)?r.status:'skipped',value:bnum(r.value,0,Number.MAX_SAFE_INTEGER),previous:r.previous==null?null:bnum(r.previous,0,Number.MAX_SAFE_INTEGER),metric:behaviorMetrics.some(m=>m[0]===r.metric)?r.metric:'count',coins:bnum(r.coins,-100000,100000,true),xp:bnum(r.xp,0,100000,true),logId:jid(r.logId)?r.logId:''}));
 let rules=(Array.isArray(b.rules)?b.rules:[]).filter(r=>r&&Number.isFinite(jord(r.from))).map(r=>brule(r,created)).sort((a,b)=>a.from.localeCompare(b.from));if(!rules.length)rules=[brule({},created)];
 return blMigrate({id,name:jtxt(b.name||'未命名行为',100),icon:jtxt(b.icon||'◉',12),cat:bnum(b.cat,0,6,true),unit:jtxt(b.unit||'个',20),created,resumeFrom:Number.isFinite(jord(b.resumeFrom))?bweek(b.resumeFrom):bfirst(created),archived:b.archived===true,entries,reviews,rules,...(behaviorDailyReferenceValid(b.dailyReference)?{dailyReference:b.dailyReference}:{})},b);
 });return s;
}
function behaviorById(id){return state.behaviors.find(b=>b.id===id)}
function behaviorRule(b,week=bweek()){return b.rules.filter(r=>r.from<=week).sort((a,b)=>b.from.localeCompare(a.from))[0]||null}
function behaviorRuleForDay(b,day){return behaviorRule(b,bweek(day))||b.rules[0]||behaviorActiveRule(b)}
function behaviorMeasurements(entries,from,to){return entries.filter(e=>!e.linked&&Number.isFinite(e.measurement)&&e.measurement>=0&&(!from||e.day>=from)&&(!to||e.day<=to)).slice().sort((a,z)=>a.day.localeCompare(z.day)||(a.time??0)-(z.time??0))}
function behaviorSum(b,from,to,metric,entries=blEntries(b,from,to)){
 if(metric==='measurement')return behaviorMeasurements(entries,from,to).at(-1)?.measurement??null;
 return jround(entries.filter(e=>e.day>=from&&e.day<=to).reduce((sum,e)=>sum+(Number(e[metric])||0),0))
}
function behaviorReview(b,week){return b.reviews.find(r=>r.week===week)}
function behaviorPreview(b,week=jfrom(jord(bweek())-7),today=date()){
 let rule=behaviorRule(b,week),priorWeek=jfrom(jord(week)-7),prior=behaviorReview(b,priorWeek),existing=behaviorReview(b,week);
 if(existing)return existing;
 if(!rule||rule.metric==='measurement'||behaviorActiveRule(b).metric==='measurement'||week<(b.resumeFrom||bfirst(b.created))||week>=bweek(today)||week!==jfrom(jord(bweek(today))-7))return null;
 let value=behaviorSum(b,week,jfrom(jord(week)+6),rule.metric),previous=priorWeek>=(b.resumeFrom||bfirst(b.created))&&prior&&prior.status!=='skipped'&&prior.metric===rule.metric&&behaviorRule(b,priorWeek)?.direction===rule.direction?prior.value:null;
 let status='baseline',coins=0,xp=0;
 if(rule.direction==='observe')status='observe';
 else if(previous!==null){let better=rule.direction==='reduce'?value<previous:value>previous,within=rule.target!==null&&(rule.direction==='reduce'?value<=rule.target:value>=rule.target);
 if(better){status='improved';coins=within?(rule.goalReward??rule.reward):rule.reward}
 else if(within){status='maintained';coins=rule.goalReward??rule.reward}
 else if(value===previous)status='stable';
 else status='worse'}
 return {week,status,value,previous,metric:rule.metric,coins,xp,logId:''};
}
const behaviorStatus={baseline:'观察中',improved:'有所改善',maintained:'保持达标',worse:'反向努力',stable:'保持稳定',observe:'仅观察',skipped:'记录不完整 · 跳过'};
function behaviorStatusText(b,r){
 return behaviorStatus[r.status]||'观察中';
}
// New settlements never deduct coins or award XP. Old reviews and ledger entries remain unchanged.

function settleBehavior(id,week,complete,today=date()){
 let b=behaviorById(id);if(!b||b.archived||behaviorReview(b,week))return false;let r=behaviorPreview(b,week,today);if(!r)return false;
 const before=JSON.stringify(state);
 if(!complete)r={...r,status:'skipped',coins:0,xp:0};r={...r,coins:bnum(r.coins,0,100000,true),xp:0};if(r.coins||r.xp){gain(r.coins,r.xp,b.cat);log('行为周度结算 · '+b.name,r.coins,r.xp,'behavior_week');let l=state.log[0];l.cat=b.cat;l.behaviorId=b.id;l.behaviorWeek=week;r.logId=l.id}
 r.linked=blFreeze(b,week);b.reviews.push(r);return saveStateOrRollback(before);
}
function behaviorJourneyFields(entry){
 const mode=entry.linkedJourneyMode;
 if(!jid(entry.linkedJourneyId)||!['minute','hour','quantity'].includes(mode))return {};
 return {linkedJourneyId:entry.linkedJourneyId,linkedJourneyMode:mode,linkedJourneyQuantity:mode==='quantity'?bnum(entry.linkedJourneyQuantity,0,100000):null};
}
function behaviorAdd(id,data={}){return behaviorSaveEntry(id,'',data)}
function behaviorSaveEntry(id,eid,data){
 const b=behaviorById(id),old=eid?b?.entries.find(e=>e.id===eid):null,day=old?.day||data.day||date();
 if(!b||eid&&!old||!old&&b.archived||!validPlanDay(day)||day<b.created||day>date()||behaviorReview(b,bweek(day)))return false;
 let count=Number(data.count??1),minutes=Number(data.minutes??0),quantity=Number(data.quantity??0),energy=data.energy==null||data.energy===''?null:Number(data.energy);
 let metric=behaviorRecordMetric(b,day);
 if(metric!=='measurement'&&data.measurement!=null)return false;
 if(metric==='measurement'){
  const raw=data.measurement,n=Number(raw);
  if(raw==null||String(raw).trim()===''||!Number.isFinite(n)||n<0||n>100000||data.linkedJourneyId||old?.linkedJourneyId)return false;
  const before=JSON.stringify(state),entry={...(old||{}),id:old?.id||uid(),day,time:old?old.time:day===date()?Date.now():null,count:1,minutes:0,quantity:old?.quantity??0,measurement:bnum(n,0,100000),note:jtxt(data.note,1000),energy:null,logId:''};
  if(old?.logId)return false; // A historical activity is not silently rewritten as a measurement.
  if(old)b.entries[b.entries.indexOf(old)]=entry;else b.entries.push(entry);
  return saveStateOrRollback(before);
 }
 if(metric==='minutes'&&minutes<=0||metric==='quantity'&&quantity<=0)return false;
 if(!Number.isInteger(count)||count<1||count>10000||!Number.isInteger(minutes)||minutes<0||minutes>1440||!Number.isFinite(quantity)||quantity<0||quantity>100000||energy!==null&&(!Number.isFinite(energy)||energy<-200||energy>200))return false;
 const destination=data.linkedJourneyId??old?.linkedJourneyId??'',amount=data.linkedJourneyQuantity??old?.linkedJourneyQuantity;
 const link=journeyLinkSpec(destination,amount,day,old?.linkedJourneyId,old?.linkedJourneyMode);
 if(!link)return false;
 if(destination){
  if(link.linkedJourneyMode==='quantity'){
   if(amount==null||amount===''||(!minutes&&!link.linkedJourneyQuantity))return false;
  }else if(!minutes)return false;
 }
 if(destination&&minutes&&(destination!==old?.linkedJourneyId||minutes!==old?.minutes)){
  const same=journeyRecords(jproject(destination)).some(r=>r.day===day&&r.minutes===minutes&&!(r.sourceType==='behavior'&&r.behaviorId===id&&r.sourceId===eid));
  if(same&&!confirm('该旅程已有同日、同时长的记录。确认这是另一次独立活动？'))return false;
 }
 const before=JSON.stringify(state);
 const e={id:old?.id||uid(),day,time:old?old.time:day===date()?Date.now():null,count,minutes,quantity:jround(quantity),note:jtxt(data.note,1000),energy:energy===null?null:epRound(energy),logId:'',...behaviorJourneyFields(link)};
 let l=state.log.find(x=>x.id===old?.logId&&x.type==='behavior_activity'&&x.behaviorEntryId===eid&&x.behaviorId===id);
 if(e.energy!==null&&e.energy!==0){
  if(day===date()&&!state.rhythm.days[day])state.rhythm.days[day]=dayRecord();
  if(!l){log('实际活动 · '+b.name,0,0,'behavior_activity',e.time,day);l=state.log[0];Object.assign(l,{cat:b.cat,behaviorId:id,behaviorEntryId:e.id})}
  Object.assign(l,{energy:e.energy,minutes,note:e.note});e.logId=l.id;
 }else if(l)state.log=state.log.filter(x=>x!==l);
 if(old)b.entries[b.entries.indexOf(old)]=e;else b.entries.push(e);
 if(save())return true;
 state=JSON.parse(before);return false;
}
function behaviorRemove(id,eid){
 const b=behaviorById(id),e=b?.entries.find(x=>x.id===eid);
 if(!e||behaviorReview(b,bweek(e.day)))return false;
 const before=JSON.stringify(state);
 b.entries=b.entries.filter(x=>x!==e);
 if(e.logId)state.log=state.log.filter(l=>l.id!==e.logId||l.type!=='behavior_activity'||l.behaviorId!==id||l.behaviorEntryId!==eid);
 if(save())return true;
 state=JSON.parse(before);return false;
}
function behaviorUnit(b,m){return m==='count'?'次':m==='minutes'?'分钟':b.unit}
function behaviorValue(b,n,m){return n==null?'—':jf(n)+' '+esc(behaviorUnit(b,m))}
function behaviorDailyReference(b){return behaviorActiveRule(b).metric==='count'&&behaviorDailyReferenceValid(b.dailyReference)?b.dailyReference:null}
function behaviorDailyProgress(b,day=date(),entries=blEntries(b,day,day)){const target=behaviorDailyReference(b);return target===null?'':'今日 '+jf(behaviorSum(b,day,day,'count',entries))+'/'+target+' 次'}
function behaviorActiveRule(b){return behaviorRule(b)||b.rules[0]}

const behaviorColors={increase:'#527A62',reduce:'#B76B70',observe:'#615D55'};
let behaviorExpandedId='';
const behaviorTypeFilters=[['all','全部'],...behaviorDirs];
let behaviorTypeFilter='all';
function behaviorSetTypeFilter(type){
 if(!behaviorTypeFilters.some(([id])=>id===type)||type===behaviorTypeFilter)return;
 behaviorTypeFilter=type;render();
}
function behaviorTypeFilterMarkup(){
 return '<div class="journey-type-tabs behavior-type-tabs" role="group" aria-label="行为类型筛选">'+behaviorTypeFilters.map(([id,label])=>'<button type="button" aria-pressed="'+(behaviorTypeFilter===id)+'" onclick="behaviorSetTypeFilter(\''+id+'\')">'+label+'</button>').join('')+'</div>';
}
function behaviorWeeklySeries(b,today=date(),entries=blEntries(b,undefined,today)){
 let w=jord(bweek(today)),r=behaviorRuleForDay(b,today);
 return [2,1,0].map(offset=>{
  let from=jfrom(w-offset*7),to=offset?jfrom(w-offset*7+6):today,rows=entries.filter(e=>e.day>=from&&e.day<=to),review=behaviorReview(b,from),compatible=behaviorRuleForDay(b,from).metric===r.metric,value=compatible?behaviorSum(b,from,to,r.metric,rows):null,confirmed=!!review&&review.status!=='skipped'&&review.metric===r.metric;
  return {from,to,value:compatible&&(r.metric==='measurement'||rows.length||confirmed)?value:null,current:offset===0,confirmed:compatible&&confirmed};
 });
}
// Compare the same elapsed calendar days this week and last week; daily and measurement comparisons retain their original periods.
function behaviorChangeSummary(b,today=date(),entries=blEntries(b,undefined,today)){
 const rule=behaviorRuleForDay(b,today);
 if(rule.metric==='measurement'){
  const rows=behaviorMeasurements(entries,undefined,today),cur=rows.at(-1),prev=rows.at(-2),period='较上次测量';
  if(!cur||!prev)return {label:'暂无对比',delta:'—',tone:'neutral',period,confirmed:true};
  const diff=jround(cur.measurement-prev.measurement);
  return {label:period,delta:diff===0?'—':(diff>0?'↑ ':'↓ ')+jf(Math.abs(diff))+' '+behaviorUnit(b,rule.metric),tone:'neutral',period,confirmed:true,previous:prev.measurement,current:cur.measurement,percent:prev.measurement?jround(diff/prev.measurement*100):null};
 }
 const daily=behaviorDailyReference(b)!==null,period=daily?'昨日较前日':'本周较上周同期',end=daily?jord(today)-1:jord(today),step=daily?1:7,span=daily?1:jord(today)-jord(bweek(today))+1;
 const sample=offset=>{
  const to=jfrom(end-offset*step),from=jfrom(end-offset*step-span+1),oldRule=behaviorRule(b,bweek(from));
  if(from<b.created||!oldRule||oldRule.metric!==rule.metric||oldRule.direction!==rule.direction)return null;
  const review=behaviorReview(b,bweek(from)),rows=entries.filter(e=>e.day>=from&&e.day<=to),confirmed=!!review&&review.status!=='skipped'&&review.metric===rule.metric;
  if(review?.status==='skipped'||(!rows.length&&!confirmed))return null;
  // A confirmed full-week snapshot can only be used directly for a full week; for a partial prior week verify its daily records reconcile to the frozen total.
  if(!daily&&confirmed&&span<7&&behaviorSum(b,from,jfrom(jord(from)+6),rule.metric,entries)!==review.value)return null;
  return {value:!daily&&confirmed&&span===7?review.value:behaviorSum(b,from,to,rule.metric,rows),confirmed};
 };
 const cur=sample(0),prev=sample(1),older=sample(2),unknown={label:rule.direction==='observe'?'暂无对比':'观察中',delta:'—',tone:'neutral',period,confirmed:false};
 if(!cur||!prev)return unknown;
 const diff=jround(cur.value-prev.value),direction=rule.direction,better=n=>direction==='increase'?n>0:n<0;
 let label=period,tone='neutral';
 // Observational direction is only a qualitative reading of recorded totals, never a reward.
 if(direction!=='observe'){
  if(!diff)label='保持稳定';
  else if(better(diff)){label=older&&older.confirmed&&cur.confirmed&&prev.confirmed&&better(jround(prev.value-older.value))?'持续改善':cur.confirmed&&prev.confirmed?'有所改善':'记录改善';tone='good'}
  else{label=behaviorStatus.worse;tone='space'}
 }
 return {label,delta:diff===0?'—':(diff>0?'↑ ':'↓ ')+jf(Math.abs(diff))+' '+behaviorUnit(b,rule.metric),tone,period,confirmed:cur.confirmed&&prev.confirmed,previous:prev.value,current:cur.value,percent:prev.value?jround(diff/prev.value*100):null};
}
function behaviorChangeMarkup(change){
 const directional=change.current!==undefined&&change.label!==change.period,heading=change.label==='本周较上周同期'?'较上周同期':change.label,context=directional?(change.period.startsWith('昨日')?'昨日 · ':'较同期 · '):'';
 return '<span class="behavior-compact-change behavior-change-'+change.tone+'" title="'+esc(change.period+(change.confirmed?'':' · 已记录数据，未确认完整'))+'"><strong>'+esc(heading)+'</strong><small>'+esc(context+change.delta)+'</small></span>';
}
function behaviorTimestamp(e,now){return Number.isFinite(e.time)&&e.time>0&&e.time<=now&&date(e.time)===e.day?e.time:null}
function behaviorIntervalText(ms){let minutes=Math.floor(Math.max(0,ms)/60000),d=Math.floor(minutes/1440),h=Math.floor(minutes%1440/60),m=minutes%60;return d?d+'天'+(h?h+'小时':''):h?h+'小时'+(m?m+'分钟':''):m?m+'分钟':'不足1分钟'}
function behaviorIntervals(b,now=Date.now(),entries=blEntries(b)){
 let today=date(now),rows=entries.filter(e=>Number.isFinite(jord(e.day))&&e.day<=today&&Number(e.count)>0).map(e=>({day:e.day,time:behaviorTimestamp(e,now)})).sort((a,b)=>a.day.localeCompare(b.day)||(a.time??-1)-(b.time??-1));
 let dayUnknown=new Set(rows.filter(e=>e.time===null).map(e=>e.day)),last=rows[rows.length-1],prior=rows[rows.length-2],exact=e=>e&&!dayUnknown.has(e.day)&&e.time!==null,dayText=n=>n===0?'同一天（仅日期）':jf(n)+'天（仅日期）',pair=(a,z)=>exact(a)&&exact(z)?behaviorIntervalText(z.time-a.time):dayText(jord(z.day)-jord(a.day));
 let since=last?(exact(last)?behaviorIntervalText(now-last.time):dayText(jord(today)-jord(last.day))):'暂无记录',recent=prior?pair(prior,last):'记录不足',average='记录不足';
 if(rows.length>1){let first=rows[0];average=rows.every(exact)?behaviorIntervalText((last.time-first.time)/(rows.length-1)):jf((jord(last.day)-jord(first.day))/(rows.length-1))+'天（按日期估算）'}
 return {since,recent,average};
}
const behaviorActionIcons={delete:'<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',trend:'<path d="M3 3v18h18M6 15l4-4 4 4 6-8"/>',detail:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',link:'<path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L11.6 6M14 11a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.7-1.3"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>'};
function behaviorActionIcon(key){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+behaviorActionIcons[key]+'</svg>'}
function behaviorToggleExpanded(id){
 behaviorExpandedId=behaviorExpandedId===id?'':id;
 document.querySelectorAll('.behavior-compact-card').forEach(card=>{let open=card.dataset.behaviorId===behaviorExpandedId;card.querySelector('.behavior-compact-toggle').setAttribute('aria-expanded',String(open));card.querySelector('.behavior-compact-details').hidden=!open});
}
function behaviorCard(b,embedded=false){
 let r=behaviorActiveRule(b),w=bweek(),p=jfrom(jord(w)-7),entries=blEntries(b,undefined,date()),series=behaviorWeeklySeries(b,date(),entries),current=series[2].value,previous=series[1].value,pending=behaviorPreview(b,p),review=behaviorReview(b,p),open=behaviorExpandedId===b.id,call=fn=>fn+"('"+b.id+"')",action=(key,label,fn,aria=label)=>'<button type="button" class="ghost behavior-compact-action" aria-label="'+aria+'" onclick="'+esc(call(fn))+'">'+behaviorActionIcon(key)+'<span>'+label+'</span></button>',interval=r.direction==='observe'&&r.metric!=='measurement'?behaviorIntervals(b,Date.now(),entries):null,change=behaviorChangeSummary(b,date(),entries);
 let measured=r.metric==='measurement',last=measured?behaviorMeasurements(entries,undefined,date()).at(-1):null; if(measured)current=last?.measurement??null;
 let target=r.direction!=='observe'&&r.target!==null,unit=esc(behaviorUnit(b,r.metric)),value=(current===null?'—':jf(current))+(target?' / '+jf(r.target):'')+' '+unit,daily=behaviorDailyProgress(b,date(),entries);
 return '<article class="behavior-compact-card behavior-'+r.direction+'" data-behavior-id="'+esc(b.id)+'" style="--behavior-color:'+behaviorColors[r.direction]+'"><div class="behavior-compact-head"><button type="button" class="behavior-compact-toggle" aria-expanded="'+open+'" aria-controls="behavior-details-'+esc(b.id)+'" onclick="'+esc(call('behaviorToggleExpanded'))+'"><span class="behavior-compact-icon">'+esc(b.icon)+'</span><span class="behavior-compact-lines"><span class="behavior-compact-copy"><strong>'+esc(b.name)+'</strong><small>'+(daily||((measured?'最新 ':embedded?'本周 ':'')+value))+'</small></span>'+behaviorChangeMarkup(change)+'</span></button><button type="button" class="behavior-compact-add" aria-label="'+esc((r.metric==='count'?'快速记录一次 · ':'记录 · ')+b.name)+'" onclick="'+esc(call(r.metric==='count'?'behaviorQuick':'behaviorRecordForm'))+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div><div class="behavior-compact-details" id="behavior-details-'+esc(b.id)+'" '+(open?'':'hidden')+'><div class="behavior-compact-week">'+(measured?'<span><small>测量日期</small> '+esc(last?.day||'—')+'</span>':'<span><small>本周</small> '+(current===null?'—':behaviorValue(b,current,r.metric))+'</span><span><small>上周合计</small> '+(previous===null?'—':behaviorValue(b,previous,r.metric))+'</span>')+'</div>'+(change.current!==undefined?'<small class="behavior-change-context">'+esc(change.period)+(change.period==='本周较上周同期'?' · 上周同期 '+behaviorValue(b,change.previous,r.metric):'')+(change.percent!==null?' · '+(change.percent>0?'+':'')+jf(change.percent)+'%':'')+' · '+esc(measured?'实际测量':change.confirmed?'已确认':'仅比较已记录数值，完整性待确认')+'</small>':'')+(interval?[['距上次记录',interval.since]].map(([label,v])=>'<div class="behavior-compact-interval"><small>'+label+'</small><span>'+esc(v)+'</span></div>').join(''):'')+(measured?'':pending&&!review?'<button type="button" class="behavior-review-link" onclick="'+esc(call('behaviorReviewForm'))+'">上一周待确认结算 ›</button>':review?'<small>上周：'+esc(behaviorStatusText(b,review))+(review.coins?' · '+epText(review.coins)+' 金币':'')+(review.xp?' · +'+review.xp+' XP':'')+'</small>':'')+'<div class="behavior-compact-meta"><small>'+esc(state.cats[b.cat])+' · '+esc(blLabel(b))+'</small>'+(r.metric==='count'?'<button type="button" class="ghost" onclick="'+esc(call('behaviorRecordForm'))+'">详细记录 ›</button>':'')+'</div><div class="behavior-compact-actions">'+action('trend','趋势','behaviorTrend')+action('detail','明细','behaviorDetails')+(measured?'':action('link','联动','behaviorLinkForm','联动设置'))+action('settings','设置','behaviorForm')+'</div></div></article>';
}
function behaviorArchive(){
 const archived=state.behaviors.filter(b=>b.archived);
 const rows=archived.map(b=>'<div class="behavior-archive-row"><span class="behavior-compact-icon">'+esc(b.icon)+'</span><strong>'+esc(b.name)+'</strong><button type="button" class="ghost" onclick="behaviorHistory(\''+esc(b.id)+'\')">记录</button><button type="button" class="ghost" onclick="behaviorToggleArchive(\''+esc(b.id)+'\')">恢复</button><button type="button" class="ghost behavior-archive-delete" aria-label="删除 '+esc(b.name)+'" onclick="behaviorDelete(\''+esc(b.id)+'\',true)">'+behaviorActionIcon('delete')+'</button></div>').join('');
 modal('已归档行为','<div class="behavior-archive-list">'+(rows||'<p class="muted">暂无归档行为。</p>')+'</div><button type="button" class="ghost full" onclick="closeModal()">关闭</button>','journal-sheet');
}
function behaviorCompactList(embedded=false,standalone=false){
 const active=state.behaviors.filter(b=>!b.archived),archived=state.behaviors.filter(b=>b.archived),visible=behaviorTypeFilter!=='all'?active.filter(b=>behaviorActiveRule(b).direction===behaviorTypeFilter):active,hasDaily=active.some(b=>behaviorDailyReference(b)!==null);
 const empty=behaviorTypeFilter!=='all'&&active.length?'暂无'+behaviorTypeFilters.find(([id])=>id===behaviorTypeFilter)[1]+'的行为。':'还没有观察行为。';
 return (standalone?'':'<div class="behavior-compact-heading"><h2>日常观察</h2><button type="button" class="primary behavior-create" onclick="behaviorForm()">＋ 新建观察</button></div>')+behaviorTypeFilterMarkup()+(embedded?'':'<div class="behavior-compact-label"><small>'+(hasDaily?'记录':'本周记录')+'</small><small>近期变化</small><span></span></div>')+'<div class="behavior-compact-list">'+(visible.map(b=>behaviorCard(b,embedded||hasDaily)).join('')||'<div class="empty">'+empty+'</div>')+'</div><div class="behavior-archive-footer"><button type="button" class="ghost behavior-archive-link" onclick="behaviorArchive()">已归档行为'+(archived.length?' · '+archived.length:'')+' <span aria-hidden="true">›</span></button></div>';
}
function behaviorView(){return '<section class="behavior-page"><div class="behavior-page-top"><div class="subtle">BEHAVIOR TRACKER</div><button type="button" class="ghost" onclick="switchPage(behaviorReturnPage)">‹ 返回'+(behaviorReturnPage==='profile'?'角色':'节律')+'</button></div><div class="behavior-page-heading"><h1>日常观察</h1><button type="button" class="primary behavior-create" onclick="behaviorForm()">＋ 新建观察</button></div>'+behaviorCompactList(false,true)+'</section>'}
function behaviorAnalysisTabs(id,tab,trendDays=7,associationDays=30){
 trendDays=trendDays===30?30:7;associationDays=[30,60,90].includes(associationDays)?associationDays:30;
 const call=(key,target)=>key==='trend'?"behaviorHistory('"+target+"',"+trendDays+",'trend',"+associationDays+")":"behaviorAssociationReport('"+target+"',"+associationDays+","+trendDays+")";
 const options=state.behaviors.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===id?'selected':'')+'>'+esc(x.icon+' '+x.name+(x.archived?'（已归档）':''))+'</option>').join('');
 const change=tab==='trend'?"behaviorHistory(this.value,"+trendDays+",'trend',"+associationDays+")":"behaviorAssociationReport(this.value,"+associationDays+","+trendDays+")";
 return '<div class="behavior-association-select"><select aria-label="观察行为" onchange="'+esc(change)+'">'+options+'</select></div>'+(behaviorById(id)&&behaviorActiveRule(behaviorById(id)).metric==='measurement'?'':'<div class="report-segments behavior-analysis-tabs" style="--report-columns:2" role="group" aria-label="行为分析">'+[['trend','趋势'],['association','关联']].map(([key,label])=>'<button type="button" class="'+(key===tab?'active':'')+'" aria-pressed="'+(key===tab)+'" onclick="'+esc(call(key,id))+'">'+label+'</button>').join('')+'</div>');
}
function behaviorTrend(id){behaviorHistory(id,7,'trend')}
function behaviorDetails(id){behaviorHistory(id,7,'detail')}
function behaviorQuick(id){if(behaviorAdd(id)){render();toast('已记录一次')}else toast('无法记录，请检查行为状态。')}
function behaviorSettingChoices(name,items,selected){return '<div class="behavior-setting-choices">'+items.map(([v,n])=>'<label class="behavior-setting-choice"><input type="radio" name="'+name+'" value="'+v+'" '+(v===selected?'checked ':'')+'required onchange="behaviorFormRefresh(this.form)"><span>'+esc(n)+'</span></label>').join('')+'</div>'}
function behaviorFormRefresh(form){
 const f=form.elements,measured=f.metric.value==='measurement',quantity=f.metric.value==='quantity'||measured,observe=measured||f.direction.value==='observe';
 if(measured)f.direction.value='observe';const direction=form.querySelector('[data-behavior-direction]');if(direction)direction.hidden=measured;
 form.querySelector('[data-behavior-unit]').hidden=!quantity;f.unit.disabled=!quantity;f.unit.required=quantity;
 const daily=form.querySelector('[data-behavior-daily]');if(daily)daily.hidden=f.metric.value!=='count';if(f.dailyReference)f.dailyReference.disabled=f.metric.value!=='count';
 form.querySelector('[data-behavior-goal]').hidden=observe;form.querySelector('[data-behavior-rewards]').hidden=observe;
 for(const name of ['target','reward','goalReward'])if(f[name])f[name].disabled=observe;
 form.querySelector('[data-behavior-target-unit]').textContent=(f.metric.value==='count'?'次':f.metric.value==='minutes'?'分钟':f.unit.value.trim()||'单位')+'/周';
}
function behaviorForm(id){
 let b=id?behaviorById(id):bdefault();if(!b)return;let r=b.rules[b.rules.length-1],quantity=r.metric==='quantity'||r.metric==='measurement',observe=r.direction==='observe'||r.metric==='measurement';
 const numeric=(label,name,value,step='1',disabled=false)=>'<label class="field">'+label+'<input type="number" name="'+name+'" min="0" max="100000" step="'+step+'" value="'+(value??'')+'" '+(name==='target'?'':'required ')+(disabled?'disabled':'')+'></label>';
 modal(id?'行为设置':'新建观察','<form id="behaviorform"><section class="behavior-setting-section"><strong class="behavior-setting-heading">基础信息</strong><div class="behavior-setting-name">'+field('图标','icon',b.icon,'text','maxlength="12"')+field('行为名称','name',b.name,'text','maxlength="100"')+'</div><label class="behavior-setting-inline"><span>归属元素</span><select name="cat">'+opts(b.cat)+'</select></label></section><section class="behavior-setting-section"><strong class="behavior-setting-heading">观察目标</strong><div data-behavior-direction '+(r.metric==='measurement'?'hidden':'')+'><div class="behavior-setting-label">调节方向</div>'+behaviorSettingChoices('direction',behaviorDirs,r.direction)+'</div><div class="behavior-setting-label">比较指标</div>'+behaviorSettingChoices('metric',behaviorMetrics,r.metric)+'<label class="behavior-setting-inline" data-behavior-daily '+(r.metric==='count'?'':'hidden')+'><span>每日参考次数（选填）</span><input name="dailyReference" type="number" inputmode="numeric" min="1" max="10000" step="1" placeholder="不设置" value="'+esc(b.dailyReference??'')+'" '+(r.metric==='count'?'':'disabled')+' aria-label="每日参考次数，仅显示进度，不参与奖惩"></label><label class="behavior-setting-inline" data-behavior-unit '+(quantity?'':'hidden')+'><span>数值单位</span><input name="unit" type="text" maxlength="20" value="'+esc(b.unit)+'" '+(quantity?'required':'disabled')+' oninput="behaviorFormRefresh(this.form)"></label><div class="behavior-setting-inline behavior-setting-target" data-behavior-goal '+(observe?'hidden':'')+'>'+numeric('理想周目标（选填）','target',r.target,'0.01',observe)+'<small data-behavior-target-unit>'+esc(behaviorUnit(b,r.metric))+'/周</small></div></section><section class="behavior-setting-section" data-behavior-rewards '+(observe?'hidden':'')+'><strong class="behavior-setting-heading">正向鼓励</strong><div class="behavior-setting-reward-card"><div class="behavior-setting-reward-grid">'+numeric('改善奖励 · 金币','reward',r.reward,'1',observe)+numeric('达标奖励 · 金币','goalReward',r.goalReward??r.reward,'1',observe)+'</div></div></section><details class="bl-help"><summary>行为规则说明</summary><p>仅观察不结算奖励。首次完整周建立基准；之后每周完整确认后，达标或改善可获得金币（不叠加）。不扣金币，不发放 XP，EP 不参与结算。测量值（如体重、腰围）只比较实际测量，不累计、不奖励。其他规则从下一完整周生效。</p></details><button class="primary full">保存</button>'+(id?'<div class="behavior-setting-lifecycle"><button class="ghost behavior-setting-archive" type="button" onclick="behaviorToggleArchive(\''+esc(id)+'\')"><span>'+(b.archived?'恢复行为':'归档行为')+'</span><small>'+(b.archived?'恢复观察':'保留历史记录')+'</small><span aria-hidden="true">›</span></button><button class="ghost behavior-setting-delete" type="button" onclick="behaviorDelete(\''+esc(id)+'\')"><span>删除行为</span><small>永久删除观察记录</small><span aria-hidden="true">›</span></button></div>':'')+'</form>');
 el('behaviorform').onsubmit=e=>{e.preventDefault();if(id){b=behaviorById(id);if(!b)return}let f=e.target.elements,n=f.name.value.trim(),unit=['quantity','measurement'].includes(f.metric.value)?f.unit.value.trim():b.unit;if(!n||!unit)return;const rawDaily=f.metric.value==='count'?(f.dailyReference?.value||''):'',daily=rawDaily===''?null:Number(rawDaily);if(daily!==null&&!behaviorDailyReferenceValid(daily)){toast('请输入有效的每日参考次数。');return}if(id&&unit!==b.unit){
 const hasHistory=b.entries.length||b.reviews.length||blProjected(b).length;
 // Historical counts and durations have intrinsic units; a new measurement unit cannot relabel them.
 const unitBearing=b.rules.some(x=>['quantity','measurement'].includes(x.metric))||b.reviews.some(x=>['quantity','measurement'].includes(x.metric))||blEntries(b).some(x=>Number(x.quantity)>0||Number.isFinite(x.measurement));
 if(hasHistory&&unitBearing){toast('已有使用原单位的数值记录，请保留原单位或新建观察。');return}
 }let measured=f.metric.value==='measurement',observe=measured||f.direction.value==='observe',next=brule({from:id?bnext(date()):bfirst(date()),direction:f.direction.value,metric:f.metric.value,target:observe?r.target:f.target.value,reward:observe?r.reward:f.reward.value,goalReward:observe?r.goalReward:f.goalReward.value,xp:observe?r.xp:0,penalty:observe?r.penalty:0,maintain:observe?r.maintain:true});let old=b.rules[b.rules.length-1],changed=['direction','metric','target','reward','goalReward','xp','penalty','maintain'].some(k=>next[k]!==old[k]);const before=JSON.stringify(state);
 const convert=id&&measured&&b.rules.every(x=>x.metric==='quantity')&&b.entries.length>0;
 if(convert){
  if(blProjected(b).length||b.entries.some(x=>x.logId||x.linkedJourneyId)||blPeriods(b).some(x=>blEnabled(x.config))){toast('此观察含联动或活动记录，请新建测量值观察，保留历史。');return}
  if(!confirm('确认这些历史累计量实际上都是独立测量值？转换后按最近测量值比较，历史金币和原始记录保留。'))return;
  b.entries=b.entries.map(x=>Number.isFinite(x.quantity)&&x.quantity>0?{...x,measurement:x.quantity}:x);
  b.rules=b.rules.map(x=>({...x,metric:'measurement',direction:'observe',target:null}));
  next={...next,from:bweek(date()),target:null};
 }else if(id&&measured&&b.entries.length===0&&b.reviews.length===0&&blProjected(b).length===0){next={...next,from:bweek(date()),target:null}}
 Object.assign(b,{name:n.slice(0,100),icon:f.icon.value.slice(0,12)||'◉',cat:bnum(f.cat.value,0,6,true),unit});if(daily===null)delete b.dailyReference;else b.dailyReference=daily;if(!id){b.rules=[next];state.behaviors.push(b)}else if(changed){b.rules=b.rules.filter(r=>r.from<next.from);b.rules.push(next)}if(!saveStateOrRollback(before))return;closeModal();render();toast('行为设置已保存。')};
}
function behaviorToggleArchive(id){
 let b=behaviorById(id);if(!b)return false;if(!confirm(b.archived?'恢复该行为？':'归档后停止新的记录与结算，历史保留。'))return false;
 const before=JSON.stringify(state);b.archived=!b.archived;blArchive(b);
 if(!b.archived){b.resumeFrom=bfirst(date());let r=b.rules[b.rules.length-1];b.rules=b.rules.filter(x=>x.from<bfirst(date()));b.rules.push({...r,from:bfirst(date())})}
 if(!saveStateOrRollback(before))return false;
 closeModal();render();return true;
}
// Behavior-only ownership is removed, not independently recorded activities or reward ledger amounts.
function behaviorUnlinkDeleted(owner,id){
 if(!owner)return;
 if(Array.isArray(owner.behaviorIds)&&owner.behaviorIds.includes(id))owner.behaviorIds=owner.behaviorIds.filter(x=>x!==id);
}
function behaviorDeleteApply(id){
 const b=behaviorById(id);if(!b)return false;
 const before=JSON.stringify(state);
 for(const t of state.tasks){behaviorUnlinkDeleted(t,id);behaviorUnlinkDeleted(t.completionDraft,id)}
 for(const item of state.deletedTasks||[]){behaviorUnlinkDeleted(item.task,id);behaviorUnlinkDeleted(item.task?.completionDraft,id)}
 const entryLogIds=new Set(b.entries.map(e=>e.logId).filter(Boolean));
 state.log=state.log.filter(l=>!(
  ['behavior_activity','behavior'].includes(l.type)&&(l.behaviorId===id||!l.behaviorId&&entryLogIds.has(l.id))
 ));
 for(const l of state.log){
  behaviorUnlinkDeleted(l,id);
  if(l.behaviorId!==id)continue;
  // A completed weekly settlement may already have been spent. Keep its ledger entry intact.
  if(l.type==='behavior_week'){l.text='行为周度结算 · 已删除行为';delete l.behaviorWeek}
  delete l.behaviorId;
 }
 state.behaviors=state.behaviors.filter(x=>x.id!==id);
 return saveStateOrRollback(before);
}
function behaviorDelete(id,fromArchive=false){
 const b=behaviorById(id);if(!b)return false;
 if(!confirm('永久删除「'+b.name+'」及其全部行为观察记录？该操作不可撤销。关联任务、专注、独立能量事件及已结算金币、经验会保留；该行为的手动投入与相关统计将移除。'))return false;
 if(!behaviorDeleteApply(id)){toast('尚未保存，行为与记录均保留，请重试。');return false}
 if(behaviorExpandedId===id)behaviorExpandedId='';
 if(!fromArchive)closeModal();
 render();if(fromArchive)behaviorArchive();
 toast('行为已删除');return true;
}
function behaviorJourneyCaption(entry){
 const p=jproject(entry.linkedJourneyId);
 return p?'<div class="journal-meta">关联旅程 · '+esc(p.name)+'</div>':'';
}
function behaviorJourneyOptions(day,selected='',old=''){
 return '<option value="">不关联旅程</option>'+state.journeys.filter(p=>journeyLinkProject(p.id,day,old)).map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.name)+'</option>').join('');
}
function behaviorJourneyRefresh(form,dayChanged=false){
 const select=form.elements.linkedJourneyId,input=form.elements.linkedJourneyQuantity,day=form.elements.day.value,old=form.dataset.journeyId;
 if(dayChanged){const selected=select.value;select.innerHTML=behaviorJourneyOptions(day,selected,old);if(select.value!==selected)input.value=''}
 const p=jproject(select.value),mode=p&&(p.id===old?form.dataset.journeyMode:journeyLinkUnit(p));
 const label=form.querySelector('[data-behavior-journey-quantity]'),hint=form.querySelector('[data-behavior-journey-hint]');
 label.hidden=mode!=='quantity';input.disabled=label.hidden;input.required=!label.hidden;
 label.querySelector('span').textContent='本次完成量'+(p?'（'+p.unit+'）':'');
 form.querySelector('[data-behavior-journey-name]').textContent=p?.name||'选填';
 hint.hidden=!p;
 hint.textContent=mode==='quantity'?'请单独填写本次旅程的实际完成量。':p?'采用上面填写的实际时长。':'';
 form.querySelector('[data-behavior-journey]').hidden=select.options.length<2;
}
function behaviorRecordMetric(b,day){return behaviorRuleForDay(b,day).metric}
function behaviorRecordMetricField(b,key,value){
 const count=key==='count',minutes=key==='minutes',unit=behaviorUnit(b,key),label=count?'次数':minutes?'实际时长':'数量';
 const input='<input name="'+key+'" type="number" inputmode="'+(count||minutes?'numeric':'decimal')+'" min="'+(count?1:0)+'" max="'+(count?10000:minutes?1440:100000)+'" step="'+(count||minutes?1:'0.01')+'" value="'+esc(value)+'" aria-label="'+esc(label)+'" '+(count?'required':'')+'>';
 return '<div class="behavior-entry-row" data-entry-metric="'+key+'"><label>'+label+'</label><div class="behavior-entry-value">'+(count?'<button class="ghost behavior-count-step" type="button" aria-label="减少一次" onclick="behaviorRecordStep(this.form,-1)">−</button>':'')+input+(count?'<button class="ghost behavior-count-step" type="button" aria-label="增加一次" onclick="behaviorRecordStep(this.form,1)">+</button>':'')+'<span>'+esc(unit)+'</span></div></div>';
}
function behaviorRecordStep(form,delta){const input=form.elements.count;input.value=Math.max(1,Math.min(10000,Math.round(Number(input.value)||1)+delta))}
function behaviorRecordRefresh(form,dayChanged=false){
 const b=behaviorById(form.dataset.behaviorId);if(!b)return;
 const day=form.elements.day.value;if(!validPlanDay(day))return;const metric=behaviorRecordMetric(b,day);if(metric==='measurement'){form.elements.day.setCustomValidity?.('请使用测量值记录入口');return}form.elements.day.setCustomValidity?.('');const main=form.querySelector('[data-entry-primary]'),extras=form.querySelector('[data-entry-extras]');
 for(const key of ['count','minutes','quantity']){
  const row=form.querySelector('[data-entry-metric="'+key+'"]'),input=form.elements[key],primary=key===metric;
  (primary?main:extras).appendChild(row);
  input.required=primary||key==='count';input.min=key==='count'||primary&&key==='minutes'?'1':primary&&key==='quantity'?'0.01':'0';
 }
 const reference=form.querySelector('[data-entry-reference]'),progress=day===date()&&metric==='count'?behaviorDailyProgress(b,day):'';
 reference.textContent=progress?progress+' 已记录':'';reference.hidden=!progress;
 behaviorJourneyRefresh(form,dayChanged);
}
function behaviorRecordForm(id,eid=''){
 const b=behaviorById(id),old=eid?b?.entries.find(e=>e.id===eid):null;
 if(!b||eid&&!old||!old&&b.archived||old&&behaviorReview(b,bweek(old.day)))return;
 const day=old?.day||date(),journeyId=old?.linkedJourneyId||'',metric=behaviorRecordMetric(b,day);
 if(metric==='measurement'){behaviorMeasurementForm(b,old);return}
 const links='<details class="focus-note-fold" data-behavior-journey '+(journeyId?'open':'')+'>'+
  '<summary><span>关联长期旅程</span><small><span data-behavior-journey-name>'+esc(jproject(journeyId)?.name||'选填')+'</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></small></summary>'+
  '<label class="field">长期旅程<select name="linkedJourneyId" onchange="this.form.elements.linkedJourneyQuantity.value=\'\';behaviorJourneyRefresh(this.form)">'+behaviorJourneyOptions(day,journeyId,journeyId)+'</select></label>'+
  '<label class="field" data-behavior-journey-quantity hidden><span>本次完成量</span><input name="linkedJourneyQuantity" type="number" min="0" max="100000" step="0.01" value="'+esc(old?.linkedJourneyQuantity??'')+'"></label>'+
  '<p class="muted" data-behavior-journey-hint hidden></p></details>';
 const dateAttrs='min="'+b.created+'" max="'+date()+'" '+(old?'readonly':'required onchange="behaviorRecordRefresh(this.form,true)"');
 const values={count:old?.count??1,minutes:old?.minutes??0,quantity:old?.quantity??0},fields=Object.keys(values).filter(k=>k!==metric),reference=day===date()&&metric==='count'?behaviorDailyProgress(b,day):'';
 const extrasOpen=old&&(fields.some(k=>k==='count'?values[k]!==1:values[k]!==0)||old.energy!==null&&old.energy!==undefined||old.note||journeyId);
 modal((old?'编辑 · ':'记录 · ')+b.name,'<form id="behaviorentry" data-behavior-id="'+esc(id)+'" data-journey-id="'+esc(journeyId)+'" data-journey-mode="'+esc(old?.linkedJourneyMode||'')+'"><div class="behavior-entry-row behavior-entry-date"><label for="behavior-entry-day">发生日期</label><input id="behavior-entry-day" name="day" type="date" value="'+esc(day)+'" '+dateAttrs+'></div><div data-entry-primary>'+behaviorRecordMetricField(b,metric,values[metric])+'</div><small data-entry-reference class="behavior-entry-reference" '+(reference?'':'hidden')+'>'+ (reference?reference+' 已记录':'')+'</small><details class="behavior-entry-more" '+(extrasOpen?'open':'')+'><summary><span>补充信息</span><small>选填 <span aria-hidden="true">›</span></small></summary><div data-entry-extras>'+fields.map(k=>behaviorRecordMetricField(b,k,values[k])).join('')+'</div><label class="field">实际能量变化（EP）<input name="energy" type="number" min="-200" max="200" step="0.1" value="'+esc(old?.energy??'')+'" placeholder="不记录"></label><label class="field">备注<textarea name="note" rows="2" maxlength="1000" placeholder="选填">'+esc(old?.note||'')+'</textarea></label>'+links+'</details>' +editActionBar(old?'behaviorDeleteFromForm(\''+esc(id)+'\',\''+esc(eid)+'\')':'','删除记录')+'</form>','behavior-entry-sheet');
 const form=el('behaviorentry');
 if(form.elements)behaviorRecordRefresh(form);
 form.onsubmit=e=>{
  e.preventDefault();const f=e.target.elements;
  if(!behaviorSaveEntry(id,eid,{day:f.day.value,count:f.count.value,minutes:f.minutes.value,quantity:f.quantity.value,energy:f.energy.value,note:f.note.value,linkedJourneyId:f.linkedJourneyId?.value,linkedJourneyQuantity:f.linkedJourneyQuantity?.value})){
   toast('无法保存。请检查数值、旅程所需的时长或完成量，以及该周是否已结算。');return
  }
  imprintAfterSave('behavior',eid||behaviorById(id).entries.at(-1).id,()=>{closeModal();render();toast(old?'活动已更新。':'活动已记录。')},id);
 };
}
function behaviorMeasurementForm(b,old){
 const day=old?.day||date(),id=b.id,eid=old?.id||'';
 modal((old?'编辑 · ':'记录 · ')+b.name,'<form id="behaviorentry"><div class="behavior-entry-row behavior-entry-date"><label for="behavior-entry-day">测量日期</label><input id="behavior-entry-day" name="day" type="date" min="'+esc(b.created)+'" max="'+date()+'" value="'+esc(day)+'" '+(old?'readonly':'required')+'></div><label class="field">测量值 · '+esc(b.unit)+'<input name="measurement" type="number" inputmode="decimal" min="0" max="100000" step="0.01" required value="'+esc(old?.measurement??'')+'"></label><label class="field">备注<textarea name="note" rows="2" maxlength="1000">'+esc(old?.note||'')+'</textarea></label>'+editActionBar(old?"behaviorDeleteFromForm('"+esc(id)+"','"+esc(eid)+"')":'','删除记录')+'</form>','behavior-entry-sheet');
 el('behaviorentry').onsubmit=e=>{e.preventDefault();const f=e.target.elements;if(behaviorRecordMetric(b,f.day.value)!=='measurement'||!behaviorSaveEntry(id,eid,{day:f.day.value,measurement:f.measurement.value,note:f.note.value})){toast('无法保存，请确认日期与测量值有效。');return}closeModal();render();toast('测量已记录')};
}
function behaviorReviewForm(id){let b=behaviorById(id),r=b&&behaviorPreview(b);if(!r||b.archived||behaviorReview(b,r.week))return;modal('确认上周记录','<p>'+esc(b.name)+' · '+esc(r.week)+' 至 '+jfrom(jord(r.week)+6)+'</p><div class="card"><small>上一完整周</small><h2>'+behaviorValue(b,r.value,r.metric)+'</h2><p>前一周基准：'+(r.previous===null?'无已确认基准':behaviorValue(b,r.previous,r.metric))+'</p><strong>'+esc(behaviorStatusText(b,r))+'</strong><p>金币 '+epText(r.coins)+' · 不扣奖励</p></div><p>请确认该周的记录完整（包括确实没有发生的日子）。如果忘记记录，请跳过，不产生任何奖励。确认后该周锁定，避免重复或反复结算。</p><button class="primary full" onclick="behaviorConfirm(\''+id+'\',\''+r.week+'\',true)">确认完整并结算</button><button class="ghost full" onclick="behaviorConfirm(\''+id+'\',\''+r.week+'\',false)">记录不完整，跳过</button>')}
function behaviorConfirm(id,week,complete){if(!confirm(complete?'确认该周记录完整并锁定？':'跳过该周结算并锁定？'))return;if(settleBehavior(id,week,complete)){closeModal();render();toast('周度回顾已保存。')}}
function behaviorTrendData(b,days=7,today=date(),entries=blEntries(b,undefined,today)){
 days=days===30?30:7;const r=behaviorRuleForDay(b,today),coverage=patternBehaviorCoverage(b,days,today,entries),byDay=new Map();
 for(const e of entries){if(!reflectIn(e.day,coverage.p.from,coverage.p.to)||behaviorRecordMetric(b,e.day)!==r.metric||!Number.isFinite(e.count)||e.count<=0)continue;
  if(!byDay.has(e.day))byDay.set(e.day,[]);byDay.get(e.day).push(e);
 }
 const series=coverage.rows.map(x=>{
  if(behaviorRecordMetric(b,x.day)!==r.metric)return {...x,value:null,status:x.status==='outside'?'outside':'incompatible'};
  const rows=byDay.get(x.day)||[],value=rows.length?behaviorSum(b,x.day,x.day,r.metric,rows):r.metric!=='measurement'&&x.status==='absent'?0:null;
  return {...x,value,status:value!==null&&rows.length?'occurred':r.metric==='measurement'&&value===null&&x.status!=='outside'?'unknown':x.status};
 });
 const known=series.filter(x=>x.value!==null);
 return {p:coverage.p,series,sum:r.metric==='measurement'?(known.at(-1)?.value??null):jround(known.reduce((n,x)=>n+x.value,0)),occurred:series.filter(x=>x.status==='occurred').length};
}
function behaviorHistoryDetail(b,entries,days,mode,associationDays,limit=200){
 limit=Math.max(200,Math.floor(Number(limit)||200));
 const groups=new Map(),sorted=entries.slice().sort((a,b)=>b.day.localeCompare(a.day)||(b.time||0)-(a.time||0));
 for(const e of sorted){if(!groups.has(e.day))groups.set(e.day,[]);groups.get(e.day).push(e)}
 const today=date(),back=()=>behaviorHistory(b.id,days,mode,associationDays,limit);
 let remaining=limit,first=true,markup='';
 for(const [day,all] of groups){
  if(remaining<=0)break;
  const shown=all.slice(0,remaining);remaining-=shown.length;
  const metric=behaviorRecordMetric(b,day),total=behaviorSum(b,day,day,metric,all),locked=!!behaviorReview(b,bweek(day)),daily=day===today&&metric==='count'?behaviorDailyReference(b):null;
  const summary=daily!==null?jf(total)+'/'+daily+' 次':behaviorValue(b,total,metric),heading=day===today?'今天':day===addPlanDays(today,-1)?'昨天':day;
  const open=first;first=false;
  const rows=shown.map(e=>{
   const values=(metric==='measurement'?['measurement']:[metric,...['count','minutes','quantity'].filter(k=>k!==metric&&e[k]>0&&(k!=='count'||e.count!==1))]).map(k=>behaviorValue(b,k==='measurement'?(e.measurement??null):e[k]||0,k));
   if(Number.isFinite(e.energy))values.push(epText(e.energy)+' EP');
   const time=behaviorTimestamp(e,Date.now())?new Date(e.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'补录';
   const action=locked?'<small class="behavior-history-state">已结算</small>':e.linked?'<small class="behavior-history-state">随原记录更新</small>':recordTraceButton(()=>behaviorRecordForm(b.id,e.id),back,'编辑记录','pencil')+'<button class="ghost behavior-history-delete" type="button" aria-label="删除记录" title="删除记录" onclick="behaviorDeleteEntry(\''+esc(b.id)+'\',\''+esc(e.id)+'\','+days+',\''+mode+'\','+associationDays+','+limit+')">'+behaviorActionIcon('delete')+'</button>';
   return '<div class="behavior-history-row"><small class="behavior-history-time">'+esc(time)+'</small><div class="behavior-history-main">'+(e.linked?'<strong>'+esc(e.title)+'</strong>':'')+'<span>'+values.join(' · ')+'</span>'+(e.linked?'<small>自动联动 · '+esc(e.source)+'</small>':'')+journalNote(e.note)+behaviorJourneyCaption(e)+'</div><div class="behavior-history-actions">'+action+'</div></div>';
  }).join('');
  markup+='<details class="behavior-history-day" data-trace-detail="behavior-day-'+esc(day)+'" '+(open?'open':'')+'><summary><strong>'+esc(heading)+'</strong><small>'+summary+(locked?' · 已结算':'')+'</small><span aria-hidden="true">›</span></summary>'+rows+'</details>';
 }
 return '<div class="behavior-history-list">'+(markup||'<p class="muted">暂无记录。</p>')+(sorted.length>limit?'<button class="ghost full behavior-history-more" type="button" onclick="behaviorHistoryMore(\''+esc(b.id)+'\','+days+',\''+mode+'\','+associationDays+','+(limit+200)+')">查看更多（剩余 '+(sorted.length-limit)+' 条）</button><small class="muted">当日合计包含全部记录。</small>':'')+'</div>';
}
function behaviorHistory(id,days=7,mode='both',associationDays=30,limit=200){
 const b=behaviorById(id);if(!b)return;days=days===30?30:7;const r=behaviorActiveRule(b),entries=blEntries(b,undefined,date());
 const detail=mode==='trend'?'':behaviorHistoryDetail(b,entries,days,mode,associationDays,limit);
 if(mode==='detail'){modal(b.name+' · 记录明细',detail,'behavior-history-sheet');return}
 const data=behaviorTrendData(b,days,date(),entries),series=data.series,max=Math.max(1,...series.map(x=>x.value??0));
 const measured=r.metric==='measurement',known=series.filter(x=>x.value!==null),lo=known.length?Math.min(...known.map(x=>x.value)):0,hi=known.length?Math.max(...known.map(x=>x.value)):1,spread=Math.max(hi-lo,0.5),y=v=>20+68*(hi-v)/spread,points=series.map((x,i)=>x.value===null?null:{...x,x:12+i*296/Math.max(1,days-1),y:y(x.value)}).filter(Boolean);
 const chart=measured?'<svg viewBox="0 0 320 116" role="img" aria-label="测量值趋势，未测量留空" style="width:100%">'+(points.length>1?'<polyline points="'+points.map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".6"/>':'')+points.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="3" fill="currentColor"><title>'+esc(p.day+' · '+behaviorValue(b,p.value,r.metric))+'</title></circle>').join('')+'<text x="4" y="112" font-size="9" fill="currentColor">'+series[0].day.slice(5)+'</text><text x="316" y="112" text-anchor="end" font-size="9" fill="currentColor">今天</text></svg>':'<svg viewBox="0 0 320 116" role="img" aria-label="每日行为记录趋势，无记录留空" style="width:100%">'+series.map((x,i)=>{const value=x.value,px=4+i*312/days,w=Math.max(2,312/days-3),label=value===null?(x.status==='outside'?'观察开始前':x.status==='incompatible'?'历史指标不同 · 不比较':'无记录 · 情况未知'):behaviorValue(b,value,r.metric)+(x.status==='absent'?' · 确认未进行':'');return '<g><title>'+esc(x.day+' · '+label)+'</title>'+(value===null?'<circle cx="'+(px+w/2)+'" cy="98" r="1.5" fill="currentColor" opacity=".18"/>':'<rect x="'+px+'" y="'+(98-Math.max(1,value/max*90))+'" width="'+w+'" height="'+Math.max(1,value/max*90)+'" rx="2" fill="var(--green)" opacity="'+(value?'.8':'.4')+'"/>')+'</g>'}).join('')+'<text x="4" y="112" font-size="9" fill="currentColor">'+series[0].day.slice(5)+'</text><text x="316" y="112" text-anchor="end" font-size="9" fill="currentColor">今天</text></svg>';
 const reviews=b.reviews.slice().reverse().map(r=>'<div class="statline"><span>'+esc(r.week)+' · '+(r.metric!==behaviorActiveRule(b).metric?'旧指标结算 · ':'')+esc(behaviorStatusText(b,r))+'</span><small>'+epText(r.coins)+' '+resourceIcon('coin')+' · +'+r.xp+' XP</small></div>').join('');
 const trend=reportSegments([['7','近7天'],['30','近30天']],String(days),v=>"behaviorHistory('"+id+"',"+v+",'"+mode+"',"+associationDays+")",'report-periods')+'<div class="journal-card"><div class="behavior-metrics"><div><small>'+(measured?'最近测量值':'已记录总量')+'</small><strong>'+(series.some(x=>x.value!==null)?behaviorValue(b,data.sum,r.metric):'—')+'</strong></div><div><small>有记录天数</small><strong>'+data.occurred+'/'+days+'</strong></div></div>'+chart+'<small>'+(measured?'按每个测量日最后一次实际测量展示，未测量不计为零。':'实色表示有效记录，浅色短线表示确认未进行或明确零值，圆点表示未记录、历史指标不同或观察开始前。')+'</small></div><details class="journal-card atlas-calibration"><summary><strong>周度回顾</strong><span>'+b.reviews.length+' 周</span></summary>'+(reviews||'<p class="muted">暂无确认的周记录。</p>')+'</details>';
 modal('行为分析',behaviorAnalysisTabs(id,'trend',days,associationDays)+trend+(mode==='both'?detail:''),'behavior-association-sheet');
}

function behaviorConfirmDelete(id,eid){
 const b=behaviorById(id),e=b?.entries.find(x=>x.id===eid);
 if(!e||behaviorReview(b,bweek(e.day))){toast('该记录不存在或所在周已结算。');return false}
 if(!confirm('删除这次行为记录？关联的统计也会更新。'))return false;
 if(!behaviorRemove(id,eid)){toast('尚未保存，记录保留，请重试。');return false}
 return true;
}
function behaviorDeleteFromForm(id,eid){if(!behaviorConfirmDelete(id,eid))return false;closeModal();render();toast('记录已删除');return true}
function behaviorHistoryViewState(){
 const sheet=el('modal').querySelector?.('.sheet');
 return {scroll:sheet?.scrollTop,opened:new Map([...(sheet?.querySelectorAll?.('.behavior-history-day')||[])].map(d=>[d.dataset.traceDetail,d.open]))};
}
function behaviorHistoryRestore(view){
 const next=el('modal').querySelector?.('.sheet');if(next){for(const d of next.querySelectorAll('.behavior-history-day'))if(view.opened.has(d.dataset.traceDetail))d.open=view.opened.get(d.dataset.traceDetail);if(Number.isFinite(view.scroll))next.scrollTop=view.scroll}
}
function behaviorHistoryMore(id,days,mode,associationDays,limit){
 const view=behaviorHistoryViewState();behaviorHistory(id,days,mode,associationDays,limit);behaviorHistoryRestore(view);
}
function behaviorDeleteEntry(id,eid,days,mode='both',associationDays=30,limit=200){
 const view=behaviorHistoryViewState();
 if(!behaviorConfirmDelete(id,eid))return false;
 render();behaviorHistory(id,days,mode,associationDays,limit);behaviorHistoryRestore(view);
 toast('记录已删除');return true;
}
const quickAddIcons={
 task:['#748675','<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1" fill="var(--paper)"/><path d="M12 10v7m-3.5-3.5h7"/>'],
 energy:['#9582B5','<path d="m6 3-4 6 10 12L22 9l-4-6H6ZM2 9h20M6 3l6 18 6-18"/>'],
 behavior:['#748A91','<path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3"/><path d="M3 12s3.3-5 9-5 9 5 9 5-3.3 5-9 5-9-5-9-5Z"/><circle cx="12" cy="12" r="2"/>'],
 journey:['#A58D61','<circle cx="12" cy="12" r="9"/><path d="m16 8-2.4 5.6L8 16l2.4-5.6L16 8Z"/>']
};
function quickAddIcon(key){const [color,shape]=quickAddIcons[key];return '<svg class="add-menu-icon" data-add-icon="'+key+'" style="color:'+color+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shape+'</svg>'}
// Quick energy actions reuse the normal point-event save path.
// Lucide 0.456.0 original SVG paths (license: assets/lucide-LICENSE.txt); broom is the confirmed custom preview.
const quickEnergyIcons={
 energy:['通用','<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />'],
 transit:['通勤','<path d="M4 6 2 7" /><path d="M10 6h4" /><path d="m22 7-2-1" /><rect width="16" height="16" x="4" y="3" rx="2" /><path d="M4 11h16" /><path d="M8 15h.01" /><path d="M16 15h.01" /><path d="M6 19v2" /><path d="M18 21v-2" />'],
 meal:['吃饭','<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />'],
 cup:['休息','<path d="M10 2v2" /><path d="M14 2v2" /><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" /><path d="M6 2v2" />'],
 walk:['散步','<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" /><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" /><path d="M16 17h4" /><path d="M4 13h4" />'],
 clean:['家务','<path d="M19 2L11 13 M8 11L15 15L11 22L2 17Z M6 15L12 19 M4 17L10 21"/>'],
 sleep:['睡眠','<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />'],
 music:['娱乐','<path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />'],
 heart:['社交','<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />'],
 leaf:['放松','<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />']
};
const quickEnergyPickerKeys=Object.keys(quickEnergyIcons);
const quickEnergyRetiredKeys=['water','book','work','sport','sun'];
function quickEnergyGuessIcon(name){return /通勤|公交|地铁|开车/.test(name)?'transit':/饭|早餐|午餐|晚餐|用餐/.test(name)?'meal':/休息|咖啡|喝茶/.test(name)?'cup':/散步|走路/.test(name)?'walk':/家务|吸尘|打扫|清洁|拖地/.test(name)?'clean':/睡眠|睡觉|午睡/.test(name)?'sleep':'energy'}
function quickEnergyNormalize(rows){
 const seen=new Set(),out=[];for(const r of rows){const name=String(r?.name||'').trim(),key=nameSuggestionKey(name),energy=r?.energy;if(!name||name.length>100||!key||seen.has(key)||typeof energy!=='number'||!Number.isFinite(energy)||Math.abs(energy)>200)continue;seen.add(key);out.push({name,energy:Math.round(energy*10)/10,icon:Object.hasOwn(quickEnergyIcons,r?.icon)?r.icon:quickEnergyRetiredKeys.includes(r?.icon)?'energy':quickEnergyGuessIcon(name)});if(out.length===4)break}return out;
}
// Keep manually configured shortcuts; never derive them from recent activity.
function quickEnergyMigrate(s){s.quickEnergyPresets=Array.isArray(s.quickEnergyPresets)?quickEnergyNormalize(s.quickEnergyPresets):[];return s}
function quickEnergyPresets(){return quickEnergyNormalize(Array.isArray(state.quickEnergyPresets)?state.quickEnergyPresets:[])}
function quickEnergyIcon(key){
 const path=(Object.hasOwn(quickEnergyIcons,key)?quickEnergyIcons[key]:quickEnergyIcons.energy)[1];
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
}
function quickEnergyMarkup(){
 const rows=quickEnergyPresets();
 const settings='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M10 3h4l.6 2.4 2 .9 2.2-1.2 2 3.5-1.8 1.8v2.2l1.8 1.8-2 3.5-2.2-1.2-2 .9L14 21h-4l-.6-2.4-2-.9-2.2 1.2-2-3.5L5 13.6v-2.2L3.2 9.6l2-3.5 2.2 1.2 2-.9L10 3Z"/></svg>';
 return '<section class="quick-energy"><div class="quick-energy-heading"><span>快捷能量记录</span><button type="button" aria-label="设置快捷能量" onclick="quickEnergySettings()">'+settings+'</button></div>'+(rows.length?'<div class="quick-energy-grid">'+rows.map((r,i)=>'<button class="quick-energy-item '+(r.energy>0?'ep-positive':r.energy<0?'ep-negative':'')+'" type="button" onclick="quickEnergyRecord('+i+')" aria-label="'+esc(r.name+' '+epText(r.energy)+' EP')+'">'+quickEnergyIcon(r.icon)+'<span>'+esc(r.name)+'</span><small>'+epText(r.energy)+'</small></button>').join('')+'</div>':'')+'</section>';
}
function quickEnergyEditRow(r,i){
 const icon=r?.icon||'energy';
 return '<div class="quick-energy-edit"><button type="button" class="quick-energy-icon-pick" aria-label="选择第 '+(i+1)+' 项图标" aria-expanded="false" onclick="quickEnergyToggleIcons('+i+',this)" id="qe-icon-'+i+'">'+quickEnergyIcon(icon)+'</button><input type="hidden" name="icon'+i+'" value="'+icon+'"><label class="field">活动<input name="name'+i+'" maxlength="100" value="'+esc(r?.name||'')+'" placeholder="活动名称"></label><label class="field">EP<input name="ep'+i+'" type="number" min="-200" max="200" step="0.1" value="'+(r?.energy??'')+'"></label><div class="quick-energy-icon-grid" id="qe-icons-'+i+'" hidden>'+quickEnergyPickerKeys.map(key=>[key,quickEnergyIcons[key][0]]).map(([key,label])=>'<button type="button" aria-label="'+label+'" title="'+label+'" data-icon="'+key+'" aria-pressed="'+(icon===key)+'" onclick="quickEnergyChooseIcon('+i+',this.dataset.icon)">'+quickEnergyIcon(key)+'<span class="quick-energy-icon-label">'+esc(label)+'</span></button>').join('')+'</div></div>';
}
function quickEnergyToggleIcons(i,button){const panel=el('qe-icons-'+i);panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden))}
function quickEnergyChooseIcon(i,key){if(!Object.hasOwn(quickEnergyIcons,key))return;const form=el('quick-energy-settings');form.elements['icon'+i].value=key;const button=el('qe-icon-'+i),panel=el('qe-icons-'+i);button.innerHTML=quickEnergyIcon(key);button.setAttribute('aria-expanded','false');panel.hidden=true;panel.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.icon===key)))}
function quickEnergySettings(){
 const rows=quickEnergyPresets();
 modal('快捷能量设置','<form id="quick-energy-settings"><p class="muted">固定最多四项，留空可移除。点击左侧图标可更换。</p>'+Array.from({length:4},(_,i)=>quickEnergyEditRow(rows[i],i)).join('')+'<button class="primary full" type="submit">保存</button></form>');
 el('quick-energy-settings').onsubmit=e=>{e.preventDefault();const f=e.target.elements,items=[],seen=new Set();for(let i=0;i<4;i++){const name=f['name'+i].value.trim(),raw=f['ep'+i].value;if(!name&&!raw)continue;const energy=Number(raw),key=nameSuggestionKey(name);if(!name||!raw.trim()||!Number.isFinite(energy)||Math.abs(energy)>200||seen.has(key)){toast('请填写不重复的活动名称和有效 EP。');return}seen.add(key);items.push({name,energy:epRound(energy),icon:f['icon'+i].value})}const before=JSON.stringify(state);state.quickEnergyPresets=quickEnergyNormalize(items);if(saveStateOrRollback(before))quickAddMenu()};
}
let quickEnergyUndo=null;
function quickEnergyRecord(index){
 const r=quickEnergyPresets()[index];if(!r)return false;
 const id=uid(),day=date(),feeling=r.energy===0?'neutral':'custom',journeyId=journeyEventDefault(r.name,day);
 if(!energyEventPut(id,day,r.name,r.energy,feeling,null,null,undefined,energyEventBehaviorDefaults(r.name,day),journeyId)){if(!storageIssue)toast('未能记录能量，请使用完整记录入口。');return false}
 quickEnergyUndo={id,snapshot:JSON.stringify(state.log.find(l=>l.id===id))};
 closeModal();if(homeMode==='timeline'&&previewDay()!==day)setPlanningDay(day);else render();toast('已记录 · '+r.name,'',id);return true;
}
function quickEnergyUndoRecord(id){
 const l=state.log.find(l=>l.id===id&&l.type==='energy_event');if(!l||quickEnergyUndo?.id!==id||quickEnergyUndo.snapshot!==JSON.stringify(l)){toast('记录已变化，请在时间线中修改或删除。');return false}
 const before=JSON.stringify(state);state.log=state.log.filter(x=>x!==l);if(!saveStateOrRollback(before))return false;quickEnergyUndo=null;render();toast('已撤销能量记录');return true;
}
function quickAddMenu(){
 const entries=[['task','新建任务','quickTaskForm()'],['energy','记录能量','energyEventForm()'],['behavior','记录观察',"closeModal();switchPage('behavior')"],['journey','新建旅程','journeyForm()']];
 const buttons=entries.map(([key,label,action])=>'<button type="button" onclick="'+esc(action)+'">'+quickAddIcon(key)+'<span>'+label+'</span></button>').join('');
 el('modal').innerHTML='<div class="quick-add-overlay" onclick="if(event.target===this)closeModal()" onkeydown="if(event.key===\'Escape\'){event.preventDefault();closeModal();el(\'taskDock\').querySelector(\'button\')?.focus()}"><div class="quick-add-popover" role="dialog" aria-label="添加记录"><div class="add-menu">'+quickEnergyMarkup()+buttons+'</div></div></div>';
 el('modal').querySelector?.('.quick-add-popover button')?.focus({preventScroll:true});
}

let behaviorReturnPage='rhythm';
function openBehaviorFrom(origin){behaviorReturnPage=origin==='profile'?'profile':'rhythm';if(behaviorReturnPage==='rhythm')rhythmTab='behavior';switchPage('behavior')}
function rhythmBehaviorSummary(){return '<section class="rhythm-behavior behavior-compact-section">'+behaviorCompactList(true)+'</section>'}
