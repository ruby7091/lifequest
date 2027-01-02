/* V0.7.3: local calendar recurrence and independent task tags. */
'use strict';
const weekdayNames=['日','一','二','三','四','五','六'],weekdayOrder=[1,2,3,4,5,6,0];
function cleanWeekdays(v){return weekdayOrder.filter(n=>Array.isArray(v)&&v.includes(n))}
function cleanTags(v){let input=Array.isArray(v)?v:typeof v==='string'?v.split(/[,，、;；\n]+/):[],out=[],seen=new Set();for(const x of input){if(typeof x!=='string')continue;let tag=x.trim().replace(/^#+/,'').trim().slice(0,30),key=tag.normalize('NFKC').toLowerCase();if(tag&&!seen.has(key)){seen.add(key);out.push(tag)}if(out.length>=12)break}return out}
const repeatModes=[['once','一次性'],['daily','每日'],['weekly','每周 · 按星期'],['weeklyCount','每周 · 按次数'],['monthly','每月'],['interval','每隔 N 天']];
function monthDayValid(n){return n==='last'||Number.isInteger(n)&&n>=1&&n<=31}
function intervalValid(n){return Number.isInteger(n)&&n>=1&&n<=365}
function weeklyTargetValid(n){return Number.isInteger(n)&&n>=1&&n<=6}
// Count distinct saved completion dates within the local Monday–Sunday week. No separate counter.
function weeklyTaskDays(t,day=date(),logs=state.log){
 const end=dayOrdinal(day),weekday=localWeekday(day),days=new Set();if(!Number.isFinite(end))return days;
 const start=end-(weekday+6)%7,add=d=>{let n=dayOrdinal(d);if(n>=start&&n<=end)days.add(d)};
 if(t.id){for(const l of logs||[])if(l.type==='task'&&l.taskId===t.id)add(l.date)}
 add(t.done);return days;
}
function weeklyTaskProgress(t,day=date()){return '本周 '+weeklyTaskDays(t,day).size+'/'+t.weeklyTarget+' 次'}
function dayOrdinal(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;let ms=Date.parse(day+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day?ms/86400000:NaN}
function monthLength(day){let [y,m]=day.split('-').map(Number);return m===2?(y%4===0&&(y%100!==0||y%400===0)?29:28):[4,6,9,11].includes(m)?30:31}
function validRepeat(t){if(!repeatModes.some(x=>x[0]===t.repeat)||t.calendarKey&&t.repeat!=='once')return false;if(t.repeat==='weekly')return Array.isArray(t.weekdays)&&t.weekdays.length>0&&t.weekdays.every(d=>Number.isInteger(d)&&d>=0&&d<=6);if(t.repeat==='weeklyCount')return weeklyTargetValid(t.weeklyTarget);if(t.repeat==='monthly')return monthDayValid(t.monthDay);if(t.repeat==='interval')return intervalValid(t.intervalDays)&&Number.isFinite(dayOrdinal(t.intervalStart));return true}
function scheduleMigrate(s){for(const t of s.tasks){pruneOccurrenceFlexibleDays(t);if(t.calendarKey||!recurring(t)||t.occurrenceMinutes!==undefined&&!validOccurrenceMinutes(t.occurrenceMinutes))delete t.occurrenceMinutes;else if(t.occurrenceMinutes)for(const day of Object.keys(t.occurrenceMinutes))if(t.repeat!=='weeklyCount'&&!scheduledToday(t,day))delete t.occurrenceMinutes[day];if(t.calendarKey||!recurring(t))delete t.occurrenceTimes;else if(t.occurrenceTimes!==undefined){if(!validOccurrenceTimes(t.occurrenceTimes))delete t.occurrenceTimes;else for(const day of Object.keys(t.occurrenceTimes))if(t.repeat!=='weeklyCount'&&!scheduledToday(t,day))delete t.occurrenceTimes[day]}if(!validPlanning(t)){delete t.planDay;delete t.planTime;delete t.deadline;delete t.planInbox}t.tags=cleanTags(t.tags);if(t.calendarKey)t.repeat='once';if(t.repeat==='weekly'){t.weekdays=cleanWeekdays(t.weekdays);if(!t.weekdays.length)t.weekdays=[new Date().getDay()]}else delete t.weekdays;if(t.repeat==='weeklyCount'){if(!weeklyTargetValid(t.weeklyTarget))t.weeklyTarget=1;delete t.planTime}else delete t.weeklyTarget;if(t.repeat==='monthly'){if(!monthDayValid(t.monthDay))t.monthDay=new Date().getDate()}else delete t.monthDay;if(t.repeat==='interval'){if(!intervalValid(t.intervalDays))t.intervalDays=3;if(!Number.isFinite(dayOrdinal(t.intervalStart)))t.intervalStart=date()}else{delete t.intervalDays;delete t.intervalStart}}return s}
function recurring(t){return ['daily','weekly','weeklyCount','monthly','interval'].includes(t.repeat)}
function localWeekday(day){let n=dayOrdinal(day);return Number.isFinite(n)?new Date(n*86400000).getUTCDay():NaN}
function scheduledToday(t,day=date()){if(isTaskGroup(t))return false;if(t.repeat==='weekly')return cleanWeekdays(t.weekdays).includes(localWeekday(day));if(t.repeat==='weeklyCount'){if(!Number.isFinite(dayOrdinal(day))||!weeklyTargetValid(t.weeklyTarget))return false;let days=weeklyTaskDays(t,day);return days.has(day)||days.size<t.weeklyTarget}if(t.repeat==='monthly'){if(!Number.isFinite(dayOrdinal(day))||!monthDayValid(t.monthDay))return false;let last=monthLength(day);return Number(day.slice(-2))===(t.monthDay==='last'?last:Math.min(t.monthDay,last))}if(t.repeat==='interval'){let delta=dayOrdinal(day)-dayOrdinal(t.intervalStart);return intervalValid(t.intervalDays)&&delta>=0&&delta%t.intervalDays===0}return true}
function taskToday(t,day=date()){if(isTaskGroup(t))return false;if(recurring(t))return scheduledToday(t,day)||t.done===day;if(t.repeat==='once'){let pending=anyPendingActual(t);return t.done===day||!t.done&&(pending?pending.day===day:plannedForDay(t,day))}return true}
function repeatLabel(t){if(t.repeat==='weekly')return '每周 '+cleanWeekdays(t.weekdays).map(n=>'周'+weekdayNames[n]).join('、');if(t.repeat==='weeklyCount')return '每周 '+t.weeklyTarget+' 次';if(t.repeat==='monthly')return t.monthDay==='last'?'每月最后一天':'每月 '+t.monthDay+' 日';if(t.repeat==='interval')return '每隔 '+t.intervalDays+' 天 · '+t.intervalStart+' 起';return t.repeat==='daily'?'每日':'一次性'}
function repeatSelect(t,prefix){return '<label class="field">重复<select name="repeat" onchange="repeatChanged(this.form,\''+prefix+'\')" '+(t.calendarKey||taskParent(t)?'disabled':'')+'>'+repeatModes.map(([v,n])=>'<option value="'+v+'" '+(t.repeat===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'}
function weekdayFields(t,prefix){let days=cleanWeekdays(t.weekdays);if(!days.length)days=[new Date().getDay()];return '<div id="'+prefix+'-weekdays" '+(t.repeat==='weekly'?'':'hidden')+'><p class="muted">选择每周重复的日期（可多选）</p><div class="weekday-grid">'+weekdayOrder.map(n=>'<label><input type="checkbox" name="weekday'+n+'" '+(days.includes(n)?'checked':'')+'><span>周'+weekdayNames[n]+'</span></label>').join('')+'</div></div>'}
function repeatMonthDayLabel(v){return v==='last'?'最后一天':v+' 日'}
function syncRepeatMonthDay(input){const v=input.value==='last'?'last':Number(input.value);if(!monthDayValid(v))return;const label=input.closest('.repeat-month-picker')?.querySelector('[data-repeat-month-value]');if(label)label.textContent=repeatMonthDayLabel(v)}
function syncRepeatStartDate(input){const label=input.closest('.repeat-date-control')?.querySelector('[data-repeat-date-value]');if(label)label.textContent=Number.isFinite(dayOrdinal(input.value))?input.value:'选择日期'}
function repeatExtraFields(t,prefix){
 const md=monthDayValid(t.monthDay)?t.monthDay:new Date().getDate(),n=intervalValid(t.intervalDays)?t.intervalDays:3,start=Number.isFinite(dayOrdinal(t.intervalStart))?t.intervalStart:date();
 const days=Array.from({length:31},(_,i)=>i+1).concat('last').map(v=>'<label class="repeat-month-day'+(v==='last'?' repeat-month-last':'')+'"><input type="radio" name="monthDay" value="'+v+'" '+(v===md?'checked':'')+' aria-label="'+repeatMonthDayLabel(v)+'" onchange="syncRepeatMonthDay(this)"><span>'+(v==='last'?'最后一天':v)+'</span></label>').join('');
 const calendarIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>';
 const target=weeklyTargetValid(t.weeklyTarget)?t.weeklyTarget:1;
 return '<fieldset class="repeat-extra" id="'+prefix+'-weeklyCount" '+(t.repeat==='weeklyCount'?'':'hidden disabled')+'><label class="field repeat-count-field"><span>每周完成</span><select name="weeklyTarget" aria-label="每周完成次数">'+Array.from({length:6},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(n===target?'selected':'')+'>'+n+' 次</option>').join('')+'</select></label></fieldset><fieldset class="repeat-extra" id="'+prefix+'-monthly" '+(t.repeat==='monthly'?'':'hidden disabled')+'><details class="repeat-month-picker"><summary><span>每月日期</span><span class="repeat-picker-current"><strong data-repeat-month-value>'+repeatMonthDayLabel(md)+'</strong>'+calendarIcon+'</span></summary><div class="repeat-month-grid" role="group" aria-label="每月重复日期">'+days+'</div></details><p class="muted repeat-hint">短月取月末，下月恢复原日期。</p></fieldset><fieldset class="repeat-extra" id="'+prefix+'-interval" '+(t.repeat==='interval'?'':'hidden disabled')+'><div class="repeat-interval-grid"><label class="field">间隔天数<span class="repeat-number-control"><input name="intervalDays" type="number" inputmode="numeric" min="1" max="365" step="1" required value="'+n+'"><span aria-hidden="true">天</span></span></label><label class="field">起始日期<span class="repeat-date-control"><span data-repeat-date-value aria-hidden="true">'+esc(start)+'</span>'+calendarIcon+'<input name="intervalStart" type="date" aria-label="起始日期" required value="'+esc(start)+'" oninput="syncRepeatStartDate(this)" onchange="syncRepeatStartDate(this)"></span></label></div><p class="muted repeat-hint">从起始日期起每隔指定天数重复，漏做不顺延。</p></fieldset>';
}
function repeatChanged(f,prefix){let mode=f.elements.repeat.value;el(prefix+'-weekdays').hidden=mode!=='weekly';for(const k of ['weeklyCount','monthly','interval']){let x=el(prefix+'-'+k);x.hidden=mode!==k;x.disabled=mode!==k}let plan=el(prefix+'-once-plan');if(plan)plan.hidden=mode!=='once';let sub=el(prefix+'-subtask-draft'),trigger=el(prefix+'-subtask-trigger');if(trigger)trigger.hidden=mode!=='once';if(sub){if(mode!=='once'){sub.hidden=true;if(trigger){trigger.setAttribute('aria-expanded','false');let icon=trigger.querySelector?.('[data-subtask-trigger-icon]');if(icon)icon.textContent='+'}}}refreshPlanningUI(f);if(prefix==='edit')previewReward()}
function readRepeat(f,calendar=false){let repeat=calendar?'once':f.elements.repeat.value;if(!repeatModes.some(x=>x[0]===repeat))return null;let weekdays=repeat==='weekly'?weekdayOrder.filter(n=>f.elements['weekday'+n]?.checked):[];if(repeat==='weekly'&&!weekdays.length){toast('请至少选择一个重复日期。');return null}let out={repeat,weekdays};if(repeat==='weeklyCount'){let n=Number(f.elements.weeklyTarget?.value);if(!weeklyTargetValid(n)){toast('请选择每周1–6次。');return null}out.weeklyTarget=n}if(repeat==='monthly'){let v=f.elements.monthDay?.value,md=v==='last'?'last':Number(v);if(!monthDayValid(md)){toast('请选择有效的每月日期。');return null}out.monthDay=md}if(repeat==='interval'){let n=Number(f.elements.intervalDays?.value),start=f.elements.intervalStart?.value;if(!intervalValid(n)||!Number.isFinite(dayOrdinal(start))){toast('请输入1–365天的间隔及有效起始日期。');return null}out.intervalDays=n;out.intervalStart=start}return out}
function applyRepeatSettings(t,schedule){delete t.weekdays;delete t.monthDay;delete t.intervalDays;delete t.intervalStart;delete t.weeklyTarget;Object.assign(t,schedule);if(t.repeat!=='weekly')delete t.weekdays;if(t.repeat!=='weeklyCount')delete t.weeklyTarget;else delete t.planTime;if(!recurring(t)||t.calendarKey){delete t.occurrenceTimes;delete t.occurrenceMinutes}else for(const key of ['occurrenceTimes','occurrenceMinutes'])if(t[key])for(const day of Object.keys(t[key]))if(t.repeat!=='weeklyCount'&&!scheduledToday(t,day))delete t[key][day];pruneOccurrenceFlexibleDays(t);return t}
function tagField(t){return tagEditor(t,'task')}
function taskTagKey(s){return String(s).normalize('NFKC').trim().toLowerCase()}
let taskScope='today',taskTagFilter='';
function allTaskTags(){let tags=new Map();for(const t of state.tasks)for(const x of cleanTags(t.tags)){let k=taskTagKey(x);if(!tags.has(k))tags.set(k,x)}return [...tags].sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'))}
function visibleTasks(){return state.tasks.filter(t=>(taskScope==='all'||(taskScope==='future'?!isTaskGroup(t)&&!done(t)&&!recurring(t)&&!t.planInbox&&validPlanDay(effectivePlanDay(t))&&effectivePlanDay(t)>date():taskToday(t)||isTaskGroup(t)&&!done(t)))&&(filter==='all'||(filter==='open'&&!done(t))||(filter==='done'&&done(t))||String(t.cat)===filter)&&(!taskTagFilter||cleanTags(t.tags).some(x=>taskTagKey(x)===taskTagFilter)))}
function taskScopeControls(){let tags=allTaskTags();if(taskTagFilter&&!tags.some(x=>x[0]===taskTagFilter))taskTagFilter='';return '<div class="management-filters"><select aria-label="任务范围" onchange="setTaskScope(this.value)">'+[['today','今天'],['future','未来计划'],['all','全部日期']].map(([k,v])=>'<option value="'+k+'" '+(taskScope===k?'selected':'')+'>'+v+'</option>').join('')+'</select><select aria-label="状态或元素筛选" onchange="setManagementFilter(this.value)">'+[['all','全部状态'],['open','待完成'],['done','已完成'],...state.cats.map((v,i)=>[String(i),v])].map(([k,v])=>'<option value="'+esc(k)+'" '+(filter===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select><select aria-label="标签筛选" onchange="setTaskTagFilter(this.value)"><option value="">全部标签</option>'+tags.map(([k,v])=>'<option value="'+esc(k)+'" '+(taskTagFilter===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div>'}
function setManagementFilter(v){filter=['all','open','done',...state.cats.map((_,i)=>String(i))].includes(v)?v:'all';render()}
function setTaskScope(v){homeMode='list';taskScope=['all','future'].includes(v)?v:'today';render()}
function setTaskTagFilter(v){homeMode='list';taskTagFilter=allTaskTags().some(x=>x[0]===v)?v:'';render()}
function taskTagBadges(t){return cleanTags(t.tags).map(x=>'<span class="tasktag">#'+esc(x)+'</span>').join('')}

/* V0.10: execution plan is independent of deadline and completion eligibility. */
function validPlanDay(v){return typeof v==='string'&&Number.isFinite(dayOrdinal(v))}
function validPlanTime(v){return typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)}
function validOccurrenceFlexibleDays(v){return Array.isArray(v)&&new Set(v).size===v.length&&v.every(validPlanDay)}
function occurrenceIsFlexible(t,day){return recurring(t)&&Array.isArray(t.occurrenceFlexibleDays)&&t.occurrenceFlexibleDays.includes(day)}
function pruneOccurrenceFlexibleDays(t){if(t.occurrenceFlexibleDays===undefined)return;if(!recurring(t)||t.calendarKey||!validOccurrenceFlexibleDays(t.occurrenceFlexibleDays)){delete t.occurrenceFlexibleDays;return}t.occurrenceFlexibleDays=t.occurrenceFlexibleDays.filter(day=>t.repeat==='weeklyCount'||scheduledToday(t,day));if(!t.occurrenceFlexibleDays.length)delete t.occurrenceFlexibleDays}
function clearOccurrenceFlexibleDay(t,day){if(!Array.isArray(t.occurrenceFlexibleDays))return;t.occurrenceFlexibleDays=t.occurrenceFlexibleDays.filter(d=>d!==day);if(!t.occurrenceFlexibleDays.length)delete t.occurrenceFlexibleDays}
function setOccurrenceTime(t,day,time){clearOccurrenceFlexibleDay(t,day);t.occurrenceTimes={...t.occurrenceTimes,[day]:time}}
function validOccurrenceTimes(v){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([day,time])=>validPlanDay(day)&&validPlanTime(time))}
function validOccurrenceMinutes(v){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([day,m])=>validPlanDay(day)&&m!==undefined&&validTaskMinutes(m))}
function plannedMinutes(t,day=date()){return recurring(t)&&Object.hasOwn(t.occurrenceMinutes||{},day)?t.occurrenceMinutes[day]:t.minutes??null}
function validPlanning(t){return (t.occurrenceFlexibleDays===undefined||recurring(t)&&!t.calendarKey&&validOccurrenceFlexibleDays(t.occurrenceFlexibleDays))&&(t.occurrenceMinutes===undefined||recurring(t)&&!t.calendarKey&&validOccurrenceMinutes(t.occurrenceMinutes))&&(t.occurrenceTimes===undefined||recurring(t)&&!t.calendarKey&&validOccurrenceTimes(t.occurrenceTimes))&&(t.planDay===undefined||t.planDay===''||validPlanDay(t.planDay))&&(t.deadline===undefined||t.deadline===''||validPlanDay(t.deadline))&&(t.planTime===undefined||t.planTime===''||validPlanTime(t.planTime))&&(t.planInbox===undefined||typeof t.planInbox==='boolean')&&!(t.planInbox&&(t.planDay||t.planTime))&&!(recurring(t)&&(t.planDay||t.deadline||t.planInbox))&&!(t.repeat==='weeklyCount'&&t.planTime)}
function effectivePlanDay(t){return t.planDay!==undefined?t.planDay:t.scheduledDay||''}
function plannedForDay(t,day=date()){if(isTaskGroup(t))return false;if(recurring(t))return scheduledToday(t,day);if(t.planInbox)return false;let d=effectivePlanDay(t);return d?d===day:day===date()}
function localPlanStart(t,day=date()){if(!plannedForDay(t,day)||occurrenceIsFlexible(t,day))return null;if(recurring(t)&&validPlanTime(t.occurrenceTimes?.[day]))return +new Date(day+'T'+t.occurrenceTimes[day]+':00');if(t.repeat==='weeklyCount')return null;if(validPlanTime(t.planTime))return +new Date(day+'T'+t.planTime+':00');if(t.planTime===undefined&&Number.isFinite(t.scheduledStart))return t.scheduledStart;return null}
function planSummary(mode,day,time,deadline,rec=false,minutes=null){let parts=[];if(!rec){parts.push(mode==='inbox'?'收件箱':mode==='dated'?(day?(day===date()?'今天':day===addPlanDays(date(),1)?'明天':day.slice(5).replace('-','/')):'请选择日期'):'今日灵活（旧任务）');if(deadline)parts.push('截止 '+deadline.slice(5).replace('-','/'))}if(time&&(rec||mode!=='inbox')){let v=scheduleFinishPreview(day||date(),time,minutes);parts.push(v.empty?time:time+'–'+v.text)}return parts.join(' · ')||'不限定时间'}
function planInputRow(name,label,type,value){return '<div class="plan-row"><label for="plan-'+name+'">'+label+'</label><input id="plan-'+name+'" type="'+type+'" name="'+name+'" value="'+esc(value)+'" aria-label="'+label+'" onchange="planFieldChanged(this.form,this.name)"><button type="button" class="plan-clear" aria-label="清除'+label+'" onclick="clearPlanField(this.form,\''+name+'\')" '+(value?'':'hidden')+'>×</button><span class="plan-empty" '+(value?'hidden':'')+'>未设置</span></div>'}
function deadlineLabel(value){if(!validPlanDay(value))return '截止日期';let [y,m,d]=value.split('-').map(Number);return '截止日期 · '+(y===Number(date().slice(0,4))?'':y+'年')+m+'月'+d+'日'}
function deadlineHeaderField(value){return '<label class="plan-deadline-control"><span data-deadline-label>'+esc(deadlineLabel(value))+'</span><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 2 4 4-4 4"/></svg><input type="date" id="plan-deadline" name="deadline" value="'+esc(value)+'" aria-label="截止日期" onchange="planFieldChanged(this.form,this.name)"></label><button type="button" class="plan-clear" data-deadline-clear aria-label="清除截止日期" onclick="clearPlanField(this.form,\'deadline\')" '+(value?'':'hidden')+'>×</button>'}
function refreshDeadlineHeader(row,value){if(!row)return;let label=row.querySelector('[data-deadline-label]'),clear=row.querySelector('[data-deadline-clear]');if(label)label.textContent=deadlineLabel(value);if(clear)clear.hidden=!value}
function planDateShort(v){return validPlanDay(v)?Number(v.slice(5,7))+'月'+Number(v.slice(8,10))+'日':'未设置'}
function planRangeLabel(day,deadline,mode){let start=day||(mode==='flex'?date():'');return start?planDateShort(start)+(deadline?(deadline<start?' · 截止 '+planDateShort(deadline):' – '+planDateShort(deadline)):''):deadline?'截止 '+planDateShort(deadline):'未安排'}
function planRangeDays(start,end){return validPlanDay(start)&&validPlanDay(end)?Math.round((Date.parse(end)-Date.parse(start))/86400000):null}
function planRangePick(d,v){if(!validPlanDay(v))return d;if(d.only)return {...d,start:'',end:v,selected:true};if(!d.selected||!d.start||d.end||v<d.start)return {...d,start:v,end:'',selected:true};return {...d,end:v,selected:true}}
function planRangeFields(day,deadline,mode,prefix,rec){return '<div id="'+prefix+'-once-plan" '+(rec?'hidden':'')+'><input type="hidden" name="planPlacement" value="'+mode+'"><input type="hidden" name="planDay" value="'+esc(day||'')+'"><input type="hidden" name="deadline" value="'+esc(deadline||'')+'"><button type="button" class="plan-range-trigger" onclick="togglePlanRange(this.form)"><span>日期</span><span data-plan-range-label>'+esc(planRangeLabel(day,deadline,mode))+'</span><span aria-hidden="true">⌄</span></button><div class="plan-range-panel" data-plan-range-panel hidden></div></div>'}
function togglePlanRange(f){const panel=f.querySelector('[data-plan-range-panel]');if(!panel.hidden){panel.hidden=true;return}const e=f.elements,start=e.planDay.value||(e.planPlacement.value==='flex'?date():''),end=e.deadline.value;panel.range={start,end,only:!start&&!!end,selected:false,month:(start||end||date()).slice(0,7)};panel.hidden=false;renderPlanRange(f)}
function renderPlanRange(f){
 const panel=f.querySelector('[data-plan-range-panel]'),d=panel.range,[y,m]=d.month.split('-').map(Number),offset=(new Date(y,m-1,1).getDay()+6)%7,count=new Date(y,m,0).getDate(),days=planRangeDays(d.start,d.end);
 const cells=Array.from({length:offset},()=>'<span></span>').concat(Array.from({length:count},(_,i)=>{let v=d.month+'-'+String(i+1).padStart(2,'0'),edge=v===d.start||v===d.end,inside=d.start&&d.end&&v>d.start&&v<d.end;return '<button type="button" class="'+(edge?'range-edge':inside?'range-between':'')+'" aria-label="'+v+'" aria-pressed="'+edge+'" onclick="pickPlanRange(this.form,\''+v+'\')">'+(i+1)+'</button>'})).join('');
 panel.innerHTML='<div class="plan-range-month"><button type="button" class="ghost" aria-label="上个月" onclick="shiftPlanRange(this.form,-1)">‹</button><strong>'+y+'年 '+m+'月</strong><button type="button" class="ghost" aria-label="下个月" onclick="shiftPlanRange(this.form,1)">›</button></div><div class="plan-range-grid">'+['一','二','三','四','五','六','日'].map(w=>'<small>'+w+'</small>').join('')+cells+'</div><div class="actual-time-grid plan-range-summary"><div><small>计划日期</small><strong>'+esc(planDateShort(d.start))+'</strong></div><div class="actual-duration-arrow"><span>'+esc(days===null?'—':days===0?'当日':days<0?'已逾期 '+Math.abs(days)+' 天':days+' 天')+'</span><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div><div><small>截止日期</small><strong>'+esc(planDateShort(d.end))+'</strong></div></div><div class="plan-range-actions"><button type="button" class="ghost" onclick="clearPlanRange(this.form)">清除</button><label><input type="checkbox" '+(d.only?'checked':'')+' onchange="onlyPlanDeadline(this.form,this.checked)"> 仅设截止</label><button type="button" class="primary" onclick="confirmPlanRange(this.form)">确认</button></div>';
}
function pickPlanRange(f,v){const p=f.querySelector('[data-plan-range-panel]');p.range=planRangePick(p.range,v);renderPlanRange(f)}
function shiftPlanRange(f,n){let p=f.querySelector('[data-plan-range-panel]'),[y,m]=p.range.month.split('-').map(Number),d=new Date(y,m-1+n,1);p.range.month=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');renderPlanRange(f)}
function clearPlanRange(f){let p=f.querySelector('[data-plan-range-panel]');p.range={...p.range,start:'',end:'',selected:true};renderPlanRange(f)}
function onlyPlanDeadline(f,v){let p=f.querySelector('[data-plan-range-panel]'),d=p.range;p.range={...d,only:v,start:'',end:v?d.end:'',selected:true};renderPlanRange(f)}
function applyPlanRange(f,d){let e=f.elements;if(!d.selected)return;e.planDay.value=d.start||'';e.deadline.value=d.end||'';e.planPlacement.value=d.start?'dated':'inbox';e.planPlacement.dataset.changed='1';if(!d.start){e.planTime.value='';let p=f.querySelector?.('[data-plan-time-panel]');if(p)delete p.dataset.expanded}refreshPlanningUI(f)}
function confirmPlanRange(f){let p=f.querySelector('[data-plan-range-panel]');applyPlanRange(f,p.range);p.hidden=true}
function planningFields(t,prefix){let occurrenceDay=previewDay();let day=effectivePlanDay(t),time=t.repeat==='weeklyCount'?'':t.planTime??sourcePlanTime(t),mode=t.planInbox?'inbox':day?'dated':'flex',rec=recurring(t);return '<section class="planning-fields" data-planning><div class="plan-heading"><strong>时间安排</strong></div>'+planRangeFields(day,t.deadline||'',mode,prefix,rec)+durationFields(t,prefix,(rec||mode!=='inbox')&&validPlanTime(time))+planTimeEditor(t,rec,mode,day,time)+(prefix==='edit'?unscheduleTaskButton(t):'')+occurrenceArrangementMarkup(t,occurrenceDay,prefix)+'</section>'}
function planTimeEditor(t,rec,mode,day,time){let v=scheduleFinishPreview(day||date(),time,t.minutes??null),has=validPlanTime(time),label=rec?'固定重复时间':'计划开始';return '<div data-plan-time '+(t.repeat==='weeklyCount'||!rec&&mode==='inbox'?'hidden':'')+'><button type="button" class="plan-time-toggle" data-plan-time-toggle '+(has?'hidden':'')+' onclick="expandPlanTime(this.form)"><span data-plan-time-toggle-label>◷ '+(rec?'设置固定重复时间':'安排具体时间')+'</span><span aria-hidden="true">＋</span></button><div class="plan-time-panel" data-plan-time-panel '+(has?'':'hidden')+'><div class="plan-time-heading"><span>具体时间</span><button type="button" class="ghost" onclick="clearPlanField(this.form,\'planTime\')">清除时间 ×</button></div><div class="actual-time-grid gap-preview-grid"><label class="field"><span data-plan-time-label>'+label+'</span><input type="time" name="planTime" value="'+esc(time||'')+'" aria-label="计划开始时间" oninput="planFieldChanged(this.form,\'planTime\')" onchange="planFieldChanged(this.form,\'planTime\')"></label><div class="actual-duration-middle"><span aria-hidden="true"></span><div class="actual-duration-arrow"><label class="schedule-duration-edit"><input type="number" min="0" max="1440" step="1" value="'+esc(plannedMinutes(t,day)??'')+'" placeholder="待定" data-plan-minutes aria-label="预计时长（分钟）" oninput="syncPlanMinutes(this)"><span>分</span></label><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><div class="field"><span>预计结束</span><output class="gap-end-value" data-plan-end data-empty="'+v.empty+'" data-next="'+v.next+'" aria-live="polite">'+esc(v.text)+'</output></div></div></div></div>'}
function expandPlanTime(f){let root=f.querySelector('[data-planning]'),panel=root.querySelector('[data-plan-time-panel]');panel.dataset.expanded='1';refreshPlanningUI(f);let input=f.elements.planTime;try{if(typeof input.showPicker==='function')input.showPicker();else input.focus?.()}catch{input.focus?.()}}
function syncPlanMinutes(input){let f=input.form;if(!f?.elements?.minutes)return;f.elements.minutes.value=input.value;f.elements.minutes.dataset.changed='1';durationInputChanged(f)}
function refreshPlanTimeEditor(f,root,rec,mode,day,time){let panel=root.querySelector('[data-plan-time-panel]'),toggle=root.querySelector('[data-plan-time-toggle]');if(!panel||!toggle)return;if(!rec&&mode==='inbox')delete panel.dataset.expanded;let open=f.elements.repeat?.value!=='weeklyCount'&&(rec||mode!=='inbox')&&(!!time||panel.dataset.expanded==='1');panel.hidden=!open;toggle.hidden=open;let toggleLabel=toggle.querySelector?.('[data-plan-time-toggle-label]');if(toggleLabel)toggleLabel.textContent=rec?'◷ 设置固定重复时间':'◷ 安排具体时间';let standalone=root.querySelector('[data-duration-standalone]');if(standalone)standalone.hidden=open;let display=root.querySelector('[data-duration-display]');if(display)display.hidden=!open;let label=root.querySelector('[data-plan-time-label]');if(label)label.textContent=rec?'固定重复时间':'计划开始';let minutes=f.elements.minutes?.value??'',v=scheduleFinishPreview(day||date(),time,minutes===''?null:Number(minutes)),mirror=root.querySelector('[data-plan-minutes]'),output=root.querySelector('[data-plan-end]');if(display)display.textContent=minutes===''?'未预设':minutes+' 分钟';let unit=root.querySelector('[data-duration-unit]'),clear=root.querySelector('[data-duration-clear]');if(unit)unit.hidden=minutes==='';if(clear)clear.hidden=minutes==='';if(mirror&&mirror.value!==minutes)mirror.value=minutes;if(output){output.textContent=v.text;output.dataset.empty=String(v.empty);output.dataset.next=String(v.next)}syncTimeControl(f.elements.planTime)}

function planFieldChanged(f,name){let e=f.elements;if(name==='planDay'&&e.planDay.value){e.planPlacement.value='dated';e.planPlacement.dataset.changed='1'}if(name==='deadline')planningDeadlineChanged(f);if(name==='planTime'&&e.planTime.value&&e.repeat.value==='once'&&e.planPlacement.value==='flex'){e.planPlacement.value='dated';e.planDay.value=date();e.planPlacement.dataset.changed='1'}refreshPlanningUI(f)}
function clearPlanField(f,name){let e=f.elements;e[name].value='';if(name==='planTime'||name==='planDay'){let panel=f.querySelector?.('[data-plan-time-panel]');if(panel)delete panel.dataset.expanded}if(name==='planDay'){e.planPlacement.value='inbox';e.planTime.value='';e.planPlacement.dataset.changed='1'}refreshPlanningUI(f)}
function choosePlanDate(f,v){let e=f.elements;e.planPlacement.dataset.changed='1';if(v==='flex'||v==='inbox'){e.planPlacement.value=v;e.planDay.value='';e.planTime.value='';let panel=f.querySelector?.('[data-plan-time-panel]');if(panel)delete panel.dataset.expanded}else if(v==='today'||v==='tomorrow'){e.planPlacement.value='dated';e.planDay.value=v==='today'?date():addPlanDays(date(),1)}else if(validPlanDay(e.planDay.value)){e.planPlacement.value='dated'}refreshPlanningUI(f,v==='custom');if(v==='custom'){let input=e.planDay;try{if(typeof input.showPicker==='function')input.showPicker();else input.focus?.()}catch{input.focus?.()}}}
function refreshPlanningUI(f,forceCustom=false){let e=f.elements,root=f.querySelector?.('[data-planning]');if(!root||!e.planPlacement)return;let rec=e.repeat.value!=='once',mode=e.planPlacement.value,day=e.planDay.value,time=e.repeat.value==='weeklyCount'?'':e.planTime.value,deadline=e.deadline.value,choice=forceCustom?'custom':mode==='inbox'?'inbox':mode==='flex'?'flex':day===date()?'today':day===addPlanDays(date(),1)?'tomorrow':'custom';root.querySelectorAll('[data-plan-choice]').forEach(b=>{let active=b.dataset.planChoice===choice;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});let custom=root.querySelector('[data-custom-day]');if(custom)custom.hidden=choice!=='custom';root.querySelector('[data-plan-time]').hidden=e.repeat.value==='weeklyCount'||!rec&&mode==='inbox';let deadlineRow=root.querySelector('[data-plan-deadline]');if(deadlineRow){deadlineRow.hidden=rec;refreshDeadlineHeader(deadlineRow,deadline)}refreshPlanTimeEditor(f,root,rec,mode,day,time);let raw=e.minutes?.value??'';let summary=root.querySelector('[data-plan-summary]');if(summary)summary.textContent=planSummary(mode,day,time,'',rec,raw===''?null:Number(raw));let range=root.querySelector('[data-plan-range-label]');if(range)range.textContent=planRangeLabel(day,deadline,mode);refreshDurationSelect(f,root);for(let row of root.querySelectorAll('.plan-row')){let input=row.querySelector('input'),has=!!input.value;row.querySelector('.plan-clear').hidden=!has;row.querySelector('.plan-empty').hidden=has;row.classList.toggle('has-value',has)}}
function planningPlacementChanged(f){let e=f.elements;if(e.planPlacement.value!=='dated')e.planDay.value='';if(e.planPlacement.value==='inbox')e.planTime.value=''}
function planningDeadlineChanged(f){let e=f.elements;if(e.deadline.value&&!e.planDay.value&&!e.planTime.value&&!e.planPlacement.dataset.changed){e.planPlacement.value='inbox';planningPlacementChanged(f)}}
function readPlanning(f,repeat){let e=f.elements,rec=repeat!=='once',mode=rec?'flex':e.planPlacement?.value||'flex',day=rec?'':e.planDay?.value||'',deadline=rec?'':e.deadline?.value||'',time=repeat==='weeklyCount'?'':e.planTime?.value||'',inbox=mode==='inbox';if(inbox&&(day||time)){toast('请先选择执行计划，再设置日期或开始时间。');return null}if(!rec&&mode==='dated'&&!day){toast('请选择计划日期。');return null}if(!rec&&time&&!day)day=date();let p={planDay:day,deadline,planTime:time,planInbox:inbox};if(!validPlanning({...p,repeat})){toast('请检查时间安排。');return null}if(!rec&&!inbox&&!confirmTaskDeadline(p,day||date()))return null;return p}
function taskPlanMeta(t){let parts=[];if(t.deadline)parts.push('截止 '+t.deadline);if(t.planDay)parts.push('计划 '+t.planDay);if(t.planTime)parts.push(t.planTime);return parts.map(x=>'<span class="plan-meta">'+esc(x)+'</span>').join('')}
let homeMode='timeline';
function setHomeMode(v){todayPendingDay='';planningPreviewDay='';planningStripStart='';homeMode=['list','inbox'].includes(v)?v:'timeline';taskScope='today';filter='all';taskTagFilter='';render()}
function homeTaskManagementButton(){return '<button type="button" class="ghost home-task-management" onclick="setHomeMode(\'list\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 2 2 4-4m-6 8 2 2 4-4m-6 8 2 2 4-4M12 6h9m-9 6h9m-9 6h9"/></svg>任务管理 <span aria-hidden="true">›</span></button>'}
function homeModeControls(){return previewDay()===date()?'':'<div class="home-timeline-toolbar"><h2>时间线</h2>'+homeTaskManagementButton()+'</div>'}
function taskManagementTabs(){return '<div class="task-management-heading"><h1>任务管理</h1><button class="ghost" type="button" onclick="setHomeMode(\'timeline\')">返回时间线 ›</button></div>'+reportSegments([['list','任务'],['inbox','收件箱']],homeMode,v=>"setHomeMode('"+v+"')",'task-management-tabs')}
let todayPendingDay='';
// Child plans without exact time are managed by their parent.
function standaloneFlexibleTasks(tasks){return tasks.filter(t=>!taskParent(t))}
function todayPendingSummary(flex=agendaDayData(date()).flex){
 flex=standaloneFlexibleTasks(flex).filter(t=>t.repeat!=='weeklyCount'||!done(t));
 const groups=openTaskGroups(),due=deadlineTasks(),dueIds=new Set(due.map(t=>t.id)),other=flex.filter(t=>!dueIds.has(t.id)),open=todayPendingDay===date(),icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 0 1-4 0V5a2 2 0 0 0-4 0v3h4M4 3h14a2 2 0 0 1 2 2v12M10 8h6m-6 4h6"/></svg>';
 return '<div class="home-timeline-shortcuts"><button type="button" class="pending-shortcut" aria-expanded="'+open+'" aria-controls="today-pending-panel" onclick="todayPending()">'+icon+'<span class="pending-title">任务板</span><span class="pending-summary-counts">'+(due.length?'<span class="pending-deadline-count">截止 '+due.length+'</span><span class="pending-separator" aria-hidden="true">·</span>':'')+'<span>灵活 '+other.length+'</span>'+(groups.length?'<span class="pending-separator" aria-hidden="true">·</span><span>项目 '+groups.length+'</span>':'')+'</span><svg class="pending-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div id="today-pending-panel" class="today-pending-panel" '+(open?'':'hidden')+'>'+(open?todayPendingContent(due,flex,other):'')+'</div></div>';
}
function todayPendingContent(due,flex,other){
 const flexibleIds=new Set(flex.map(t=>t.id));
 // Promote unfinished repeats due today after deadline reminders; preserve relative order.
 const repeats=[],rest=[];for(const t of other)(recurring(t)&&!done(t)&&scheduledToday(t)?repeats:rest).push(t);
 const rows=[...due.map(t=>flexibleIds.has(t.id)?compactFlexibleRow(t,false,true):deadlineRow(t)),...[...repeats,...rest].map(t=>compactFlexibleRow(t))];
 const groups=openTaskGroups(),rowTitle=due.length?(other.length?'截止与灵活任务':'截止提醒'):'灵活任务';
 return '<div class="today-pending-list">'+(groups.length?'<div class="task-group-section"><strong class="pending-section-title">进行中的项目</strong>'+groups.map(taskGroupRow).join('')+'</div>':'')+(rows.length?(groups.length?'<strong class="pending-section-title">'+rowTitle+'</strong>':'')+'<div class="agenda-list">'+rows.join('')+'</div>':groups.length?'':'<p class="agenda-empty">今天暂无任务。</p>')+'</div>';
}
function todayPending(){
 todayPendingDay=todayPendingDay===date()?'':date();render();
}
function deadlineTasks(day=date()){return state.tasks.filter(t=>!isTaskGroup(t)&&!done(t)&&validPlanDay(t.deadline)&&dayOrdinal(t.deadline)-dayOrdinal(day)<=7).sort((a,b)=>a.deadline.localeCompare(b.deadline))}
function deadlineText(t){let n=dayOrdinal(t.deadline)-dayOrdinal(date());return n<0?'逾期 '+(-n)+' 天':n===0?'今天截止':n===1?'明天截止':n+' 天后截止'}
function deadlineSchedulingAllowed(t,day=date()){return !!t&&!done(t)&&!anyPendingActual(t)&&day===date()&&!recurring(t)&&deadlineTasks(day).some(x=>x.id===t.id)}
function deadlineRow(t){let today=plannedForDay(t,date()),p=today?displayedPlacement(t,date()):null,pending=anyPendingActual(t),m=plannedMinutes(t,date()),meta=[deadlineText(t),m==null?'':m+' 分钟',pending?'待确认补录':p?'已安排 '+actualRangeLabel(p):''].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('');
return '<div class="agenda-flex-row compact-flexible deadline-row" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span><div class="agenda-task" data-element="'+timelineElement(t.cat)+'"><button type="button" class="agenda-title" onclick="taskForm(\''+t.id+'\')"><span class="agenda-name-line"><strong>'+esc(t.name)+'</strong></span><span class="agenda-meta">'+meta+taskJourneyMeta(t)+'</span></button><button type="button" class="agenda-schedule" aria-label="'+(pending?'已有待确认补录':p?'调整今日安排':'安排到今日时间线')+'" '+(deadlineSchedulingAllowed(t)?'':'disabled')+' onclick="openTaskScheduling(\''+t.id+'\',true)">'+scheduleCalendarIcon()+'</button><button type="button" class="agenda-check" aria-label="'+(scheduledToday(t)?'完成任务':'非今日任务')+'" '+(scheduledToday(t)?'':'disabled')+' onclick="taskCompletionForm(\''+t.id+'\')"></button></div></div>'}
function deadlinePanel(){let ts=deadlineTasks();return ts.length?agendaSection('截止提醒',ts.map(deadlineRow).join(''),ts.length,'','flexible-agenda','deadline'):''}
function clockLabel(ms){return new Date(ms).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}
/* V0.11.1: presentation only; planning and settlement use the existing task IDs. */
function timelineElement(cat){let i=Number.isInteger(cat)&&cat>=0&&cat<7?cat:6;return i}
/* Use the first full emoji cluster from the user's current element label. */
function elementEmoji(label){let s=String(label??'');let re=/(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?(?:[\u{E0020}-\u{E007E}]+\u{E007F})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?)*)/u;return s.match(re)?.[0]||''}
function timelineGlyph(cat){let emoji=elementEmoji(state.cats[timelineElement(cat)]);if(emoji)return '<span class="element-emoji" aria-hidden="true">'+esc(emoji)+'</span>';let paths=['<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5h6v2M4 12h16"/>','<path d="M12 6v14M12 6C8 4 5 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-2-1-5-1-9 1Z"/>','<path d="M12 20 4 12C-1 6 8 2 12 8c4-6 13-2 8 4Z"/>','<path d="M12 3c1 6 7 7 7 12a7 7 0 0 1-14 0c0-3 2-6 4-7-1 4 2 5 3 1 1-2 0-4 0-6Z"/>','<path d="m3 11 9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>','<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>','<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z"/>'];return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[timelineElement(cat)]+'</svg>'}
function scheduleCalendarIcon(){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 2v4M8 2v4M3 10h18M10 21H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5"/><path d="M17.5 13.5v8M13.5 17.5h8"/></svg>'}
function timelineClockIcon(){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12H16"/></svg>'}
function timelineEP(t,record=null){if(!record||!Number.isFinite(record.energy))return '';let ep=record.energy;return '<span class="agenda-ep '+(ep>0?'positive':ep<0?'negative':'neutral')+'">'+epText(ep)+' EP</span>'}
function timelineSproutIcon(centerLeaves=false){
 // The paired leaves carry more visual weight than the stem in small timeline markers.
 const viewBox=centerLeaves?'0 -5 64 64':'0 0 64 64';
 return '<svg class="focus-sprout-icon" viewBox="'+viewBox+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M32 56Q35 37 31 23" fill="none" stroke="var(--sprout-stem,#63865f)" stroke-width="4"/><path d="M32 35Q9 36 6 15Q29 10 32 35Z" fill="var(--sprout-left,#b9cea7)" stroke="var(--sprout-left-edge,#8aa780)" stroke-width="2"/><path d="M32 29Q31 6 57 8Q58 31 32 29Z" fill="var(--sprout-right,#88af94)" stroke="var(--sprout-right-edge,#739b81)" stroke-width="2"/><path d="M13 20L29 32M49 14L34 27" fill="none" stroke="var(--sprout-vein,#e0ead5)" stroke-width="1.7"/></svg>'}
function agendaFocusLabel(id,day,activeOnly=false){let minutes=agendaFocusMinutes(id,day,activeOnly),released=!activeOnly&&minutes>agendaFocusMinutes(id,day,true);return minutes>0?'<span class="agenda-focus-label">'+timelineSproutIcon()+(released?'当日累计专注 ':'专注 ')+minutes+' 分钟</span>':''}
function agendaFocusMinutes(id,day,activeOnly=false){return id&&validPlanDay(day)?state.log.reduce((total,l)=>total+(l.type==='focus'&&l.taskId===id&&l.date===day&&(!activeOnly||!l.taskSessionEnded)&&Number.isInteger(l.minutes)&&l.minutes>0?l.minutes:0),0):0}
// The remaining target is a suggestion, never a completion condition or a recorded duration.
function taskFocusRemaining(t,day=date()){
 const planned=plannedMinutes(t,day),recorded=agendaFocusMinutes(t.id,day,true);
 return {planned,recorded,remaining:Number.isInteger(planned)&&planned>0?Math.max(0,planned-recorded):null};
}
function agendaCompactDuration(minutes,focus=0,completed=false){
 const duration=Number.isInteger(minutes)&&minutes>=0?minutes+' 分钟':completed?'时长未记录':'时长未预设';
 return focus>0?'':'<span class="agenda-duration">'+esc(duration)+'</span>';
}
function agendaFocusShortcut(t,future=false,day=date()){if(future||t.calendarKey||!eligibleFocusTask(t))return '';const active=focusLocked()&&state.timer.task===t.id&&!state.timer.journeyId,progress=taskFocusRemaining(t,day),minutes=progress.recorded,partial=minutes>0&&progress.remaining!==null&&progress.remaining>0,label=active?'返回专注':partial?'继续专注':'开始专注',copy=active?(state.timer.end?'专注中':'专注已暂停')+(minutes?' · 已 '+minutes+' 分':''):partial?'专注 '+minutes+'/'+progress.planned+' 分钟':minutes?'专注 '+minutes+' 分钟':'';return '<button type="button" class="agenda-focus-shortcut'+(copy?' agenda-focus-label':'')+'" data-focus-active="'+active+'" data-focus-state="'+(active?(state.timer.end?'running':'paused'):minutes?'recorded':'idle')+'" aria-label="'+label+'：'+esc(t.name)+'" title="'+label+'" onclick="taskFocusEntry(\''+esc(t.id)+'\')">'+timelineSproutIcon()+(copy?'<span>'+copy+'</span>':'')+'</button>'}
function taskJourneyMeta(t,record=null){const p=jproject((record||t)?.linkedJourneyId||'');return p?'<span class="agenda-journey-link" title="关联旅程：'+esc(p.name)+'"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 6M14 11a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 18"/></svg><span>'+esc(p.name)+'</span></span>':''}
function agendaTaskContent(t,{future=false,flex=false,rail=false,highlightDeadline=false,groupParent=null,groupSort=false,childIndex=0,childCount=0}={}){let isDone=!future&&done(t),record=isDone?completionRecord(t):null,pending=!future&&!isDone?pendingActual(t):null,placement=record?recordedActual(record):pending,minutes=record&&Number.isInteger(record.minutes)?record.minutes:pending?.minutes??plannedMinutes(t,future?previewDay():date()),canComplete=future?!recurring(t):isDone||scheduledToday(t),action=isDone?'completedTaskOptions':'taskCompletionForm',label=isDone?'已完成，查看任务详情':canComplete?(future?'提前完成':'完成任务'):'非今日任务',duration=minutes==null?'时长未预设':minutes+' 分钟',compact=rail&&!flex,focusDay=record?.date||date(),focus=future?0:agendaFocusMinutes(t.id,focusDay,!isDone&&!groupParent),meta=[groupParent?taskGroupChildPlanLabel(t,record):taskParent(t)?.name||'',flex&&(!isDone||!focus||minutes!==focus)?duration:'',t.repeat==='weeklyCount'?weeklyTaskProgress(t,future?previewDay():date()):'',t.calendarKey?calendarSourceLabel(t):'',!isDone&&t.deadline?deadlineText(t):''].filter(Boolean).map(x=>'<span'+(highlightDeadline&&!isDone&&t.deadline&&x===deadlineText(t)?' class="pending-due-text"':'')+'>'+esc(x)+'</span>').join('');const shortcut=groupSort?'':agendaFocusShortcut(t,future,focusDay),actionAttr=' onclick="'+(isDone?'completedTaskOptions':'taskForm')+'(\''+t.id+'\')"',heading='<span class="agenda-name-line"><strong>'+esc(t.name)+'</strong>'+(compact?timelineEP(t,record):!flex?'<span class="agenda-duration">'+esc(duration)+'</span>':'')+'</span>',details='<span class="agenda-meta">'+meta+taskJourneyMeta(t,record)+(compact?(t.calendarKey?'':agendaCompactDuration(isDone?(record?.minutes??null):minutes,focus,isDone)):timelineEP(t,record))+(shortcut||(!future?agendaFocusLabel(t.id,focusDay,!isDone&&!groupParent):''))+'</span>',title=shortcut?'<div class="agenda-title agenda-title-with-focus"><button type="button" class="agenda-title-hit"'+actionAttr+'>'+heading+'</button>'+details+'</div>':'<button type="button" class="agenda-title"'+actionAttr+'>'+heading+details+'</button>';return '<div class="agenda-task '+(isDone?'agenda-done':'')+'" data-element="'+timelineElement(t.cat)+'">'+title+(groupParent?taskGroupChildActions(groupParent,t,groupSort,childIndex,childCount,isDone,canComplete,action,label):(flex&&!future&&!isDone&&canComplete&&!pending?'<button type="button" class="agenda-schedule" aria-label="安排具体时间" onclick="openTaskScheduling(\''+t.id+'\')">'+scheduleCalendarIcon()+'</button>':'')+(rail?'':'<button type="button" class="agenda-check" aria-label="'+label+'" '+(canComplete?'':'disabled')+' onclick="'+action+'(\''+t.id+'\')">'+(isDone?'✓':'')+'</button>'))+'</div>'}
function compactFlexibleRow(t,future=false,highlightDeadline=false){return '<div class="agenda-flex-row compact-flexible" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span>'+agendaTaskContent(t,{future,flex:true,highlightDeadline})+'</div>'}
function agendaEventContent(e,i){let t={...calendarMatch(e),energyMode:'auto',minutes:e.minutes};return '<div class="agenda-task agenda-event" data-element="'+timelineElement(t.cat)+'"><div class="agenda-title"><span class="agenda-name-line"><strong>'+esc(e.title)+'</strong><span class="agenda-duration">'+(e.allDay?'全天':e.minutes+' 分钟')+'</span></span><span class="agenda-meta"><span>'+calendarSourceLabel(e)+'</span>'+timelineEP(t)+'</span></div><button type="button" class="agenda-import" onclick="importCalendarEvent('+i+')" aria-label="导入待办">＋</button></div>'}
let flexibleAgendaExpanded={today:false,future:false,deadline:false};
function rememberFlexibleAgenda(node,key){if(node.isConnected)flexibleAgendaExpanded[key]=node.open}
function agendaSection(title,rows,count,empty,extra='',key='today'){if(extra==='flexible-agenda')return '<details class="agenda-section flexible-agenda'+(key==='deadline'?' home-deadlines':'')+'" '+(flexibleAgendaExpanded[key]?'open ':'')+'ontoggle="rememberFlexibleAgenda(this,\''+key+'\')"><summary class="agenda-fold-heading"><span class="agenda-fold-title">'+esc(title)+'</span><span class="agenda-fold-count">'+count+' 项</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></summary>'+(rows?'<div class="agenda-list">'+rows+'</div>':'<p class="agenda-empty">'+empty+'</p>')+'</details>';return '<section class="agenda-section '+extra+'"><div class="agenda-heading"><h2>'+title+'</h2><span>'+count+' 项</span></div>'+(rows?'<div class="agenda-list">'+rows+'</div>':'<p class="agenda-empty">'+empty+'</p>')+'</section>'}
// Hour ticks are independent of task boundaries. Their positions follow the local interval.
function agendaHourTicks(start,end,b,seen=new Set(),now=null){if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return [];let d=new Date(start);d.setMinutes(0,0,0);let at=+d;if(at<start)at+=3600000;let out=[];for(;at<=end&&at<=b.end;at+=3600000){let label=agendaClock(at,b);if(seen.has(at))continue;seen.add(at);if(Number.isFinite(now)&&Math.floor(at/60000)===Math.floor(now/60000))continue;out.push({label,pos:end>start?(at-start)/(end-start)*100:0})}return out}
function agendaFixedTicks(item,start,end,b,seen=new Set(),now=null){
 const bounds=[Math.max(b.start,item.start),item.end===null?null:Math.min(b.end,item.end)];
 return [...new Set(bounds)].filter(at=>Number.isFinite(at)&&at>=start&&at<=end).flatMap(at=>{
  if(seen.has(at)||Number.isFinite(now)&&Math.floor(at/60000)===Math.floor(now/60000))return [];
  seen.add(at);return [{label:agendaClock(at,b),pos:end>start?(at-start)/(end-start)*100:0}];
 });
}
function agendaHourColumn(ticks){return ticks.map(t=>'<span class="agenda-hour-tick" style="--hour-position:'+t.pos+'%">'+esc(t.label)+'</span>').join('')}
function agendaHourHeight(height,start,end,ticks){return Math.max(height,ticks.length>1?Math.ceil((end-start)/3600000*27)+12:height)}
function agendaRangeLabel(start,end,b){return agendaClock(start,b)+' – '+(end===null?'待定':agendaClock(end,b))}
function agendaFocusMeasure(start,end,now){if(!(end>start))return 0;if(!Number.isFinite(now))return end-start;
 const minute=60000, x=(start-now)/minute,y=(end-now)/minute;
 const smooth=t=>t*t*t-.5*t*t*t*t;
 // The magnified window is now exactly one hour on either side of the current time.
 const primitive=t=>t<=-60?.78*(t+60):t<=0?.78*(t+60)+.82*60*smooth((t+60)/60):t<=60?71.4+1.6*t-.75*60*smooth(t/60):144.9+.85*(t-60);
 return Math.max(0,(primitive(y)-primitive(x))*minute)
}
function agendaFocusScale(start,end,now){return end>start?agendaFocusMeasure(start,end,now)/(end-start):1}
function agendaFocusPosition(start,end,at,now){const span=agendaFocusMeasure(start,end,now);return span>0?Math.max(0,Math.min(100,agendaFocusMeasure(start,Math.max(start,Math.min(end,at)),now)/span*100)):0}
function agendaAxisPhase(start,end,now){if(now<=start)return {phase:'future',cut:0};if(end===null||end<=start||now>=end)return {phase:'past',cut:100};return {phase:'current',cut:(now-start)/(end-start)*100}}
function agendaAxisAttrs(axis){return axis?' data-axis-phase="'+axis.phase+'" data-axis-cut="'+axis.cut+'"':''}
function agendaAxisStyle(axis){return axis?';--agenda-elapsed-cut:'+axis.cut+'%':''}
function agendaTimeRow(item,b,now=null,labels={}){let start=Math.max(b.start,item.start),unknown=item.end===null,end=unknown?start:Math.min(b.end,item.end),vs=labels.visualStart??start,ve=labels.visualEnd??end,duration=Math.max(0,(ve-vs)/60000),height=unknown?56:Math.round(52+Math.min(240,duration)*.36*agendaFocusScale(vs,ve,labels.focusNow)),current=Number.isFinite(now)&&!unknown&&ve>vs&&now>=vs&&now<ve,pos=current?agendaFocusPosition(vs,ve,now,labels.focusNow):0,ticks=labels.hours||(item.fixed?agendaFixedTicks(item,vs,ve,b,new Set(),now):agendaHourTicks(start,end,b,new Set(),now)),kind=item.kind==='backfill'&&!item.completed?'补录':item.kind&&item.kind!=='plan'?'实际':'计划',range=item.sessionSpan?'':'<span class="agenda-task-range">'+(item.fixed&&!unknown&&(!item.completed||item.kind&&item.kind!=='plan')?'':'<span>'+esc(kind)+'</span> ')+esc(agendaRangeLabel(start,unknown?null:end,b))+'</span>',body=item.html.includes('<span class="agenda-name-line">')?item.html.replace('<span class="agenda-name-line">',range+'<span class="agenda-name-line">'):'<div class="agenda-range-fallback">'+range+item.html+'</div>';let taskNow=labels.taskNow??now;if(Number.isFinite(taskNow)&&!unknown&&taskNow>=start&&taskNow<end&&!item.completed&&(!item.kind||item.kind==='plan')){let remaining=Math.max(1,Math.ceil((end-taskNow)/60000));body=body.replace(/<span class="agenda-duration">[^<]*<\/span>/,'<span class="agenda-duration agenda-remaining" aria-label="计划剩余 '+remaining+' 分钟">剩余 '+remaining+' 分钟</span>') }if(!unknown&&(item.fixed||item.kind==='actual'||item.kind==='backfill'))body=body.replace(/<span class="agenda-duration(?: agenda-remaining)?"[^>]*>[^<]*<\/span>/g,'');body=body.replace(/<span class="agenda-meta"><\/span>/g,'');if(labels.fixedEnergy?.length)body=agendaFixedEnergyMarkup(body,labels.fixedEnergy,labels.fixedEnergyKey,b);const pastDensity=agendaPastDensity(ve,labels.focusNow);if(!unknown)height=Math.round(height*pastDensity);if(!item.fixed)height=agendaHourHeight(height,vs,ve,ticks);if(current)height=Math.max(104,height);return '<div class="agenda-timed-row'+(item.completed?' agenda-timed-completed':'')+(current?' agenda-current-slot':'')+(item.sessionSpan?' agenda-focus-session-point':'')+(item.source==='focus'?' agenda-focus-record':'')+'" data-element="'+timelineElement(item.cat)+'" style="--slot-height:'+height+'px'+(current?';--now-position:'+pos+'%':'')+(Number.isFinite(taskNow)&&!unknown&&taskNow>=start&&taskNow<end&&!item.completed&&(!item.kind||item.kind==='plan')?';--agenda-remaining-color:'+(reflectColors[item.cat]||'var(--agenda-accent)'):'')+agendaAxisStyle(labels.axis)+'"'+agendaAxisAttrs(labels.axis)+(pastDensity<1?' data-compact-past="true"':'')+'><div class="agenda-times">'+agendaHourColumn(item.sessionSpan?[{label:agendaClock(start,b),pos:50}]:ticks)+(current?'<span class="agenda-now-clock" aria-hidden="true">'+esc(agendaClock(now,b))+'</span>':'')+'</div><div class="agenda-rail">'+(item.node||'<span class="agenda-node">'+timelineGlyph(item.cat)+'</span>')+'</div><div class="agenda-content">'+body+'</div>'+(current?'<div class="agenda-now-in-slot" aria-label="当前时间 '+esc(agendaClock(now,b))+'"><i aria-hidden="true"></i></div>':'')+'</div>'}
function agendaMarker(kind,label,time=''){return '<div class="agenda-marker '+kind+'"'+(kind==='now'?' aria-label="当前时间 '+esc(time)+'"':'')+'><div class="agenda-marker-time">'+esc(time)+'</div><div class="agenda-marker-rail"><i></i></div><div class="agenda-marker-label">'+esc(label)+'</div></div>'}
/* Full-day agenda: gaps are unplanned intervals, not measured free time. */
function agendaClock(ms,b){return ms===b.end?'24:00':ms===b.start?'00:00':clockLabel(ms)}
function agendaDurationLabel(ms){let n=Math.max(0,Math.round(ms/60000)),h=Math.floor(n/60),m=n%60;return (h?h+'小时':'')+(m?m+'分':h?'':'0分')}
function agendaSegments(items,b){let cursor=b.start,uncertain=false,out=[];let sorted=items.filter(t=>Number.isFinite(t.start)&&t.start<b.end&&(t.end===null||Number.isFinite(t.end)&&t.end>=b.start&&t.end>=t.start)).slice().sort((a,b)=>a.start-b.start);for(let t of sorted){let start=Math.max(b.start,t.start),end=t.end===null?null:Math.min(b.end,t.end);if(start>cursor)out.push({kind:'gap',start:cursor,end:start,uncertain});else if(start<cursor&&t.kind!=='focus-session')out.push({kind:'overlap',start});out.push({kind:'task',start,end,item:t});if(end===null){uncertain=true;cursor=Math.max(cursor,start)}else cursor=Math.max(cursor,end)}if(cursor<b.end)out.push({kind:'gap',start:cursor,end:b.end,uncertain});return out}
// Subtract recorded energy activity intervals from task gaps, and split at point events.
function agendaFreeSegments(items,b,events=energyEventTimelineRows(b)){
 const periods=events.map(e=>({start:energyEventStart(e),end:e.time})).filter(p=>p.start!==null&&p.end>p.start);
 return agendaSegments(items,b).flatMap(seg=>{
  if(seg.kind!=='gap')return [seg];
  const cuts=[seg.start,seg.end,...events.map(e=>e.time),...periods.map(p=>p.start)].filter(x=>x>=seg.start&&x<=seg.end);
  const sorted=[...new Set(cuts)].sort((a,b)=>a-b),out=[];
  for(let i=1;i<sorted.length;i++){
   const start=sorted[i-1],end=sorted[i];
   out.push({...seg,start,end,kind:periods.some(p=>p.start<end&&p.end>start)?'occupied':'gap'});
  }
  return out;
 });
}
function agendaGapTicks(start,end,b,seen=new Set(),now=null){
 const minutes=(end-start)/60000,step=minutes>=120?2:1;
 return agendaHourTicks(start,end,b,new Set(),now).filter(t=>{
  const at=start+(end-start)*t.pos/100,edge=t.label==='00:00'||t.label==='24:00';
  if(!edge&&(minutes<60||step===2&&Number(t.label.slice(0,2))%2!==0))return false;
  const key=Math.round(at/60000)*60000;
  if(seen.has(key))return false;seen.add(key);return true;
 });
}
// Gradually tighten older records without reducing the current-time focus area.
function agendaPastDensity(end,now){
 if(!Number.isFinite(end)||!Number.isFinite(now))return 1;
 return 1-.25*Math.max(0,Math.min(1,(now-end-3600000)/3600000));
}
function agendaGapHeight(minutes,short=false,tickCount=0,focusScale=1){
 if(short)return Math.max(6,Math.round(minutes*.65*focusScale));
 const duration=Math.max(0,minutes);
 // Compact the first half-hour, then increase the visual scale smoothly toward one hour.
 const fraction=(duration-30)/30;
 const height=duration<=30?20+(duration-15)*(4/15):duration<=60?24+48*(.65*fraction+.35*fraction*fraction):duration<=120?72+(duration-60)*.30:90+Math.min(240,duration-120)*.12;
 return Math.max(20,Math.round(height*focusScale),tickCount>1?(tickCount-1)*19+10:0);
}
function agendaGapRow(start,end,b,uncertain=false,available=false,labels={}){if(end<=start)return '';let actionStart=Math.ceil(start/60000)*60000,canArrange=available&&!uncertain&&actionStart<end&&b.day>=date(),canBackfill=!available&&!uncertain&&b.day===date()&&actionStart+60000<=Math.min(end,Date.now()),vs=labels.visualStart??start,ve=labels.visualEnd??end,short=!uncertain&&end-start<15*60000,ticks=labels.hours||agendaGapTicks(start,end,b),height=agendaGapHeight((ve-vs)/60000,short,ticks.length,agendaFocusScale(vs,ve,labels.focusNow)*agendaPastDensity(ve,labels.focusNow));if(short)return '<div class="agenda-gap-row agenda-gap-short" style="--gap-height:'+height+'px'+agendaAxisStyle(labels.axis)+'"'+agendaAxisAttrs(labels.axis)+' aria-label="空档 '+agendaDurationLabel(end-start)+'"><div class="agenda-gap-times">'+agendaHourColumn(ticks)+'</div><div class="agenda-marker-rail"></div></div>';const duration=agendaDurationLabel(end-start),action=canArrange?'openAgendaGap':canBackfill?'openAgendaBackfill':'',actionLabel=canArrange?'在此空档安排任务':'补录过去时段',content=action?'<button type="button" class="agenda-gap-add agenda-gap-hit'+(canBackfill?' agenda-gap-backfill':'')+'" aria-label="'+actionLabel+' · '+duration+'" onclick="'+action+'(\''+b.day+'\','+actionStart+','+end+')"><small>'+duration+'</small><span class="agenda-gap-plus" aria-hidden="true">＋</span></button>':'<div>'+(uncertain?'<strong>间隔待确认</strong>':'')+'<small>'+duration+(uncertain?' · 前序时长未知':'')+'</small></div>';return '<div class="agenda-gap-row '+(uncertain?'agenda-gap-uncertain':available?'agenda-gap-available':'')+'" style="--gap-height:'+height+'px'+agendaAxisStyle(labels.axis)+'"'+agendaAxisAttrs(labels.axis)+'><div class="agenda-gap-times">'+agendaHourColumn(ticks)+'</div><div class="agenda-marker-rail"><i></i></div><div class="agenda-gap-content" aria-label="'+(uncertain?'间隔待确认':available?'可安排时段':'未排程')+' '+agendaDurationLabel(end-start)+'">'+content+'</div></div>'}
function agendaTimelineRows(items,b,showNow,now=Date.now(),window=null){let current=false,rows=[],show=showNow&&now>=b.start&&now<b.end,wake=false,sleep=false,j=window?.journey;
function add(row){rows.push(row)}
function markNow(){if(show&&!current){add({kind:'now',at:now});current=true}}
function boundaries(at){if(j?.wake&&!wake&&window.start<=at){add({kind:'wake',at:window.start,time:j.wake});wake=true}if(j?.sleep&&!j.next&&!sleep&&window.end<=at){add({kind:'sleep',at:window.end,time:j.sleep});sleep=true}}
function gap(start,end,uncertain,available){add({kind:'gap',start,end,uncertain,available,labels:{}})}
const events=energyEventTimelineRows(b,now);for(let seg of agendaFreeSegments(items,b,events)){if(seg.kind==='occupied'){boundaries(seg.start);boundaries(seg.end);continue}if(seg.kind==='gap'){let start=window?Math.max(seg.start,window.start):seg.start,end=window?Math.min(seg.end,window.end):seg.end;if(start<end){boundaries(start);if(show&&!current&&now<=start)markNow();if(show&&!current&&now>start&&now<end){gap(start,now,seg.uncertain,false);markNow();gap(now,end,seg.uncertain,!window?.closed)}else gap(start,end,seg.uncertain,!window?.closed&&(!showNow||start>=now))}boundaries(seg.end);continue}if(seg.kind==='overlap'){add({kind:'overlap'});continue}boundaries(seg.start);if(show&&!current&&now<=seg.start)markNow();let inside=show&&!current&&seg.end!==null&&now>=seg.start&&now<seg.end;add({kind:'task',start:seg.start,end:seg.end,item:seg.item,now:inside?now:null,labels:{}});if(inside)current=true;if(seg.end!==null)boundaries(seg.end)}boundaries(b.end);markNow();
// Recorded activities reserve time; energy markers still retain their existing point layout.
const balances=events.length?energyEventBalances(b.day):new Map(),independent=agendaGroupTimedEnergy(rows,events,b),display=agendaInsertEnergyRows(rows,independent);
// Keep the next-day sleep boundary inside the same timeline, after the midnight tick.
if(j?.sleep&&j.next)display.push({kind:'sleep',at:b.end,time:'次日 '+j.sleep});
let seenHours=new Set(independent.filter(e=>e.time%3600000===0).map(e=>e.time));
for(const r of display)if(r.kind==='task'||r.kind==='gap'||r.kind==='continuation'){
 const start=r.labels.visualStart??r.start,end=r.labels.visualEnd??(r.end===null?r.start:r.end);
 r.labels.hours=r.kind==='gap'?agendaGapTicks(start,end,b,seenHours,show?now:null):r.item?.fixed?agendaFixedTicks(r.item,start,end,b,seenHours,show?now:null):agendaHourTicks(start,end,b,seenHours,show?now:null);r.labels.axis=agendaAxisPhase(start,end,now);if(show){r.labels.focusNow=now;r.labels.hours=r.labels.hours.map(t=>({...t,pos:agendaFocusPosition(start,end,start+(end-start)*t.pos/100,now)}));if(r.labels.axis.phase==='current')r.labels.axis.cut=agendaFocusPosition(start,end,now,now)}
}
return '<div class="agenda-timeline" data-axis-mode="'+(now>=b.end?'past':now<=b.start?'future':'live')+'">'+display.map(r=>r.kind==='energy'?agendaEnergyMarker(r.event,b,balances.get(r.event.id),show?now:null):r.kind==='continuation'?agendaEnergyContinuation(r,b):r.kind==='gap'?agendaGapRow(r.start,r.end,b,r.uncertain,r.available,r.labels):r.kind==='task'?agendaTimeRow(r.item,b,r.now,r.labels):r.kind==='now'?agendaMarker('now','',agendaClock(r.at,b)):r.kind==='overlap'?agendaMarker('overlap','时间重叠'):journeyTimelineMarker(r.kind,r.time,b.day)).join('')+'</div>'}
// Keep the red time aligned with its pointer. Other timestamps yield on actual pixel collision.
function agendaClockCollision(a,b,gap=4){return a.bottom>a.top&&b.bottom>b.top&&a.right>a.left&&b.right>b.left&&a.left<b.right+gap&&a.right+gap>b.left&&a.top<b.bottom+gap&&a.bottom+gap>b.top}
function agendaAxisPosition(timeline){
 if(!timeline?.style?.setProperty||!timeline.getBoundingClientRect||!timeline.querySelector)return;
 const mode=timeline.dataset?.axisMode;if(mode!=='live'){timeline.style.setProperty('--agenda-axis-cut',mode==='past'?'100%':'0%');return}
 const rect=timeline.getBoundingClientRect();if(!(rect.height>0))return;
 const marker=timeline.querySelector('.agenda-now-in-slot,.agenda-marker.now');
 if(timeline.dataset)timeline.dataset.axisNow=marker?'true':'false';
 let y;
 if(marker){const m=marker.getBoundingClientRect();y=m.top+m.height/2}
 else{const row=timeline.querySelector('[data-axis-phase="current"],[data-axis-phase="future"]');if(row){const r=row.getBoundingClientRect();y=r.top+r.height*(Number(row.dataset.axisCut)||0)/100}else y=rect.bottom}
 timeline.style.setProperty('--agenda-axis-cut',Math.max(0,Math.min(100,(y-rect.top)/rect.height*100))+'%');
}
function agendaAvoidNowLabels(root=el('main')){
 if(!root?.querySelectorAll)return;
 for(const timeline of root.querySelectorAll('.agenda-timeline')){
  agendaAxisPosition(timeline);
  const current=[...timeline.querySelectorAll('.agenda-now-clock,.agenda-marker.now .agenda-marker-time')].filter(n=>n.textContent.trim());
  const events=[...timeline.querySelectorAll('.agenda-energy-time,.agenda-marker:not(.now) .agenda-marker-time')].filter(n=>n.textContent.trim());
  const ticks=[...timeline.querySelectorAll('.agenda-hour-tick')].filter(n=>n.textContent.trim());
  for(const label of [...current,...events,...ticks])label.style.visibility='';
  const occupied=current.map(n=>n.getBoundingClientRect());
  // Current clock always wins. Preserve event timestamps ahead of ordinary hour ticks.
  for(const label of [...events,...ticks]){
   const rect=label.getBoundingClientRect();
   if(occupied.some(other=>agendaClockCollision(rect,other,6)))label.style.visibility='hidden';
   else occupied.push(rect);
  }
 }
}

function agendaGapTasks(day){return state.tasks.filter(t=>!isTaskGroup(t)&&!t.calendarKey&&(recurring(t)?scheduledToday(t,day)&&!(t.done===day||state.log.some(l=>l.type==='task'&&l.taskId===t.id&&l.date===day))&&!pendingActual(t,day)&&!Number.isFinite(localPlanStart(t,day)):!done(t)&&!anyPendingActual(t)&&(t.planInbox||effectivePlanDay(t)&&effectivePlanDay(t)<date()||plannedForDay(t,day)&&!Number.isFinite(localPlanStart(t,day)))))}
function agendaGapWindow(day,start,end){if(!validPlanDay(day)||day<date()||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;let data=agendaDayData(day),b=LifeCalendar.bounds(new Date(day+'T12:00:00')),w=day===date()?dailyJourneyWindow(day):null;if(w&&(w.closed||start<w.start||end>w.end))return null;let gap=agendaFreeSegments(data.timed,b).find(x=>x.kind==='gap'&&!x.uncertain&&start>=x.start&&end<=x.end);if(!gap)return null;let from=Math.ceil(Math.max(start,day===date()?Date.now():start)/60000)*60000;return from<end?{start:from,end,b}:null}
function applyAgendaGapTask(id,day,start,end,time){let w=agendaGapWindow(day,start,end),t=agendaGapTasks(day).find(x=>x.id===id);if(!w||!t||!validPlanTime(time)){toast('空档或任务已变化，请重新选择。');return false}let ms=+new Date(day+'T'+time+':00');if(ms<w.start||ms>=w.end||plannedMinutes(t,day)!=null&&ms+plannedMinutes(t,day)*60000>w.end){toast('该任务或开始时间超出此空档，请调整。');return false}if(!confirmTaskDeadline(t,day))return false;const before=JSON.stringify(state);if(recurring(t))setOccurrenceTime(t,day,time);else Object.assign(t,{planDay:day,planTime:time,planInbox:false});if(!saveStateOrRollback(before))return false;closeModal();render();toast('已安排任务');return true}
function agendaGapPreview(day,start,end,id,time){let t=agendaGapTasks(day).find(x=>x.id===id),ms=validPlanTime(time)?+new Date(day+'T'+time+':00'):NaN,m=t?plannedMinutes(t,day):null,b=LifeCalendar.bounds(new Date(day+'T12:00:00')),finish=t&&m!==null&&Number.isFinite(ms)?ms+m*60000:null,valid=!!t&&Number.isFinite(ms)&&ms>=start&&ms<end&&(finish===null||finish<=end);return {duration:t?(m===null?'待定':compactActualDuration(m)):'—',end:finish===null?(t&&m===null?'待定':'—'):finish>b.end?'次日 '+clockLabel(finish):agendaClock(finish,b),valid,message:t&&!valid?'任务超出此空档，请调整开始时间。':''}}
function refreshAgendaGapPreview(f){let d=f.dataset,p=agendaGapPreview(d.day,Number(d.start),Number(d.end),f.elements.task.value,f.elements.start.value);f.querySelector('[data-gap-duration]').textContent=p.duration;f.querySelector('[data-gap-end]').textContent=p.end;let msg=f.querySelector('[data-gap-message]');msg.textContent=p.message;msg.hidden=!p.message;f.querySelector('[data-gap-submit]').disabled=!p.valid}
function openAgendaGap(day,start,end){let w=agendaGapWindow(day,start,end);if(!w){toast('空档已变化，请重新选择。');render();return}let tasks=agendaGapTasks(day),max=Math.floor((w.end-w.start)/60000);modal('安排空档','<p>'+esc(agendaClock(w.start,w.b)+' – '+agendaClock(w.end,w.b))+' · '+agendaDurationLabel(w.end-w.start)+'</p>'+(tasks.length?'<form id="agenda-gap-form" data-day="'+esc(day)+'" data-start="'+w.start+'" data-end="'+w.end+'"><label class="field">待办或灵活任务<select name="task" required onchange="refreshAgendaGapPreview(this.form)"><option value="">请选择任务</option>'+tasks.map(t=>'<option value="'+t.id+'" '+(plannedMinutes(t,day)!=null&&plannedMinutes(t,day)>max?'disabled':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label><div class="actual-time-grid gap-preview-grid"><label class="field">计划开始<input type="time" name="start" value="'+new Date(w.start).toTimeString().slice(0,5)+'" required oninput="refreshAgendaGapPreview(this.form)" onchange="refreshAgendaGapPreview(this.form)"></label><div class="actual-duration-middle"><span aria-hidden="true"></span><div class="actual-duration-arrow"><strong data-gap-duration aria-label="预计时长" aria-live="polite">—</strong><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><div class="field"><span>预计结束</span><output class="gap-end-value" data-gap-end aria-label="预计结束时间" aria-live="polite">—</output></div></div><p class="muted actual-time-error" data-gap-message hidden role="status"></p><p class="muted">重复任务仅安排本次。</p><button class="primary full" type="submit" data-gap-submit disabled>安排到时间线</button></form>':'<p class="muted">暂无可安排的待办或灵活任务。</p>')+'<button class="ghost full" onclick="openNewAgendaGapTask(\''+day+'\','+start+','+end+')">＋ 新建任务</button>');if(tasks.length)el('agenda-gap-form').onsubmit=e=>{e.preventDefault();applyAgendaGapTask(e.target.elements.task.value,day,start,end,e.target.elements.start.value)}}
function agendaCompletionNode(t,future=false){let isDone=!future&&done(t),canComplete=future?!recurring(t):isDone||scheduledToday(t),action=isDone?'completedTaskOptions':'taskCompletionForm',label=isDone?'已完成，查看任务详情':canComplete?(future?'提前完成':'完成任务'):'非今日任务';return '<button type="button" class="agenda-node-action '+(isDone?'node-completed':'')+'" aria-label="'+label+'" '+(canComplete?'':'disabled')+' title="'+label+'" onclick="'+action+'(\''+t.id+'\')"><span class="agenda-node">'+timelineGlyph(t.cat)+'</span></button>'}
function agendaTaskItem(t,day,future=false){let p=displayedPlacement(t,day,future);return {start:p?.start??null,end:p?.end??null,kind:p?.kind,sessionSpan:p?.sessionSpan,fixed:!!t.calendarKey,foldKey:t.calendarKey||'task:'+t.id,cat:t.cat,completed:!future&&done(t),html:agendaTaskContent(t,{future,rail:true}),node:agendaCompletionNode(t,future)}}
/* Recorded activity projections for the timeline. A saved timestamp is not a time interval. */
function agendaIndependentFocusPlacement(l,day,now=Date.now()){
 const start=l.sessionStartedAt,end=l.sessionEndedAt,m=l.minutes,b=LifeCalendar.bounds(new Date(day+'T12:00:00'));
 if(l.source==='manual'||!Number.isSafeInteger(m)||m<=0||!Number.isFinite(start)||!Number.isFinite(end)||start<b.start||end>b.end||end>now||end<=start||end-start<m*60000)return null;
 // Pauses and corrected timers make the occupied interval uncertain, not the recorded session.
 // Anchor one card at the real end and retain the true session range for display only.
 if(l.sessionHadPause===true||l.focusCountedMinutes>m||end-start>=(m+1)*60000)return {start:end,end,kind:'focus-session',sessionSpan:{start,end}};
 return {start,end,kind:'actual'};
}
function agendaRecordedActivityMarkup(r){
 const ref=r.ref,action=recordTraceExists(ref)?'recordTraceView(recordTraceRef('+JSON.stringify(ref.type)+','+JSON.stringify(ref.id)+','+JSON.stringify(ref.parent)+'))':'';
 const content='<span class="agenda-name-line"><strong>'+esc(r.name)+'</strong>'+(Number.isFinite(r.energy)?timelineEP(null,r):'')+'</span><span class="agenda-meta"><span>'+esc(r.label)+'</span><span>'+(r.placement?.sessionSpan?'专注 ':'')+esc(jf(r.minutes))+' 分钟</span></span>';
 return '<div class="agenda-task agenda-done agenda-recorded-activity">'+(action?'<button type="button" class="agenda-title" onclick="'+esc(action)+'">'+content+'</button>':'<div class="agenda-title">'+content+'</div>')+'</div>';
}
function agendaRecordedActivityIcon(r){return r.source==='focus'?(r.focusLinked?timelineSproutIcon(true).replace('class="focus-sprout-icon"','class="focus-sprout-icon focus-element-sprout"'):timelineSproutIcon(true)):timelineGlyph(r.cat)}
function agendaRecordedActivities(day,represented=new Set(),now=Date.now()){
 if(!validPlanDay(day)||day>date())return {timed:[],untimed:[]};
 const timed=[],untimed=[],rows=reflectActivityRows(day,day,true,true).rows;
 // Use the source data rather than name or overlap matching. Linked task focus already has a sprout.
 const add=r=>{const html=agendaRecordedActivityMarkup(r);if(r.placement)timed.push({...r.placement,cat:r.cat,completed:true,source:r.source,foldKey:r.ref?r.ref.type+':'+r.ref.id:'',recordName:r.name,html,node:'<span class="agenda-node agenda-independent-node">'+agendaRecordedActivityIcon(r)+'</span>'});else untimed.push(r)};
 for(const l of state.log){
  if(l.type!=='focus'||l.date!==day||!(Number.isFinite(l.minutes)&&l.minutes>0)||l.taskId&&represented.has(l.taskId)&&!l.taskSessionEnded)continue;
  add({source:'focus',focusLinked:!!(l.taskId||l.journeyId),name:focusRecordTitle(l),cat:reflectCat(l.cat),minutes:l.minutes,energy:l.energy,ref:recordTraceRef('focus',l.id),label:l.taskSessionEnded?'本次已结束':l.journeyId?'旅程专注':l.taskId?'任务专注':l.source==='manual'?'补录专注':'自由专注',placement:agendaIndependentFocusPlacement(l,day,now)});
 }
 for(const r of rows){
  if(r.minutes<=0||!['journey','activity'].includes(r.source))continue;
  // A journey projection without its original focus must not invent a time or edit target.
  const b=r.source==='activity'&&r.ref?behaviorById(r.ref.parent):null,e=b?.entries.find(x=>x.id===r.ref.id);
  add({...r,energy:e?.energy,label:r.source==='journey'?'长期旅程':'行为投入',placement:null});
 }
 return {timed,untimed};
}
function agendaUntimedActivityRows(rows){
 return rows.map(r=>'<div class="agenda-flex-row agenda-recorded-untimed'+(r.source==='focus'?' agenda-focus-record':'')+'" data-element="'+timelineElement(r.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+agendaRecordedActivityIcon(r)+'</span>'+agendaRecordedActivityMarkup(r)+'</div>').join('');
}
function agendaUntimedActivitySection(rows){
 return rows.length?'<details class="agenda-untimed-activities"><summary><strong>未记录具体时间</strong><small>'+rows.length+' 项</small></summary><div class="agenda-list">'+agendaUntimedActivityRows(rows)+'</div></details>':'';
}
function agendaDayData(day){let isToday=day===date(),ts=isToday?state.tasks.filter(t=>taskToday(t)):futureTasks(day),flex=ts.filter(t=>!displayedPlacement(t,day,!isToday)),timed=ts.filter(t=>displayedPlacement(t,day,!isToday)).map(t=>agendaTaskItem(t,day,!isToday)),allDay=[];if(isToday){let events=todayCalendarEvents(),keys=new Set(state.tasks.map(t=>t.calendarKey).filter(Boolean));for(let i=0;i<events.length;i++){let e=events[i];if(keys.has(e.key)||calendarAlreadyImported(e))continue;let t=calendarMatch(e),html=agendaEventContent(e,i);if(e.allDay)allDay.push('<div class="agenda-flex-row" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon">'+timelineGlyph(t.cat)+'</span>'+html+'</div>');else timed.push({start:e.start,end:e.end,fixed:true,foldKey:e.key,cat:t.cat,html})}}const extra=isToday?agendaRecordedActivities(day,new Set(ts.map(t=>t.id))):{timed:[],untimed:[]};timed.push(...extra.timed);return {flex,timed,allDay,untimedActivities:extra.untimed}}
function timelineHome(){let day=date(),{flex,timed,allDay,untimedActivities}=agendaDayData(day);
return todayPendingSummary(flex)+'<div class="agenda-heading agenda-today-heading home-timeline-toolbar"><h2>时间线</h2><div class="home-timeline-actions"><button type="button" class="ghost agenda-now-jump" onclick="jumpToNow()" aria-label="回到现在"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg><span>现在</span></button>'+homeTaskManagementButton()+'</div></div><section class="agenda-section home-main-timeline">'+(allDay.length?'<div class="agenda-list">'+allDay.join('')+'</div>':'')+'<div id="today-journey-timeline" data-clock-minute="'+Math.floor(Date.now()/60000)+'">'+todayJourneyTimeline(timed)+'</div>'+agendaUntimedActivitySection(untimedActivities)+'</section>'}
function sourcePlanTime(t){if(!Number.isFinite(t.scheduledStart))return '';let ms=t.scheduledStart;if(validPlanDay(t.scheduledDay))ms=Math.max(ms,+new Date(t.scheduledDay+'T00:00:00'));return new Date(ms).toTimeString().slice(0,5)}
function preserveCalendarPlan(t,p){if(t.calendarKey&&t.planDay===undefined&&t.planTime===undefined&&!p.planInbox&&p.planDay===t.scheduledDay&&p.planTime===sourcePlanTime(t))return {...p,planDay:undefined,planTime:undefined};return p}
let planningPreviewDay='',planningStripStart='';
function addPlanDays(day,n){let d=new Date(day+'T12:00:00');d.setDate(d.getDate()+n);return LifeCalendar.bounds(d).day}
function previewDay(){return validPlanDay(planningPreviewDay)?planningPreviewDay:date()}
function dateStripStart(){let day=previewDay(),start=validPlanDay(planningStripStart)?planningStripStart:date();return day>=start&&day<=addPlanDays(start,6)?start:day}
function setPlanningDay(day){if(!validPlanDay(day))return;planningMonthOpen=false;todayPendingDay='';let start=dateStripStart();if(day===date()){planningPreviewDay='';planningStripStart=''}else{planningStripStart=day>=start&&day<=addPlanDays(start,6)?start:day;planningPreviewDay=day}homeMode='timeline';render()}
function shiftPlanningWeek(n){if(n!==-1&&n!==1)return;todayPendingDay='';let day=addPlanDays(previewDay(),n*7),start=addPlanDays(dateStripStart(),n*7);if(day===date()){setPlanningDay(day);return}planningStripStart=start;planningPreviewDay=day;homeMode='timeline';render()}
function planningDateLabel(day){let [y,m,d]=day.split('-');return (y===date().slice(0,4)?'':y+'年')+Number(m)+'月'+Number(d)+'日'}
function agendaDateCategories(day){let cats=new Set(),add=c=>cats.add(timelineElement(c));if(day<date()){for(const l of historyTaskRecords(day))if(Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7)add(l.cat);return [...cats].sort((a,b)=>a-b)}for(const t of day===date()?state.tasks.filter(t=>taskToday(t)):futureTasks(day))add(t.cat);if(day===date()){let keys=new Set(state.tasks.map(t=>t.calendarKey).filter(Boolean));for(let e of todayCalendarEvents())if(!keys.has(e.key)&&!calendarAlreadyImported(e))add(calendarMatch(e).cat)}return [...cats].sort((a,b)=>a-b)}
function agendaDateDots(day){let cats=agendaDateCategories(day);return '<span class="agenda-date-dots" aria-label="'+esc(cats.length?cats.map(c=>state.cats[c]).join('、'):'暂无任务')+'">'+cats.map(c=>'<i data-element="'+c+'" aria-hidden="true"></i>').join('')+'</span>'}
let planningMonthOpen=false,planningMonthView='',planningWeekGesture=null,planningWeekClickGuard=0;
function planningMonthStart(day){return validPlanDay(day)?day.slice(0,7)+'-01':date().slice(0,7)+'-01'}
function planningMonthShift(day,n){let d=new Date(planningMonthStart(day)+'T12:00:00');d.setMonth(d.getMonth()+n);return LifeCalendar.bounds(d).day}
function planningMonthToggle(){planningMonthOpen=!planningMonthOpen;if(planningMonthOpen)planningMonthView=planningMonthStart(previewDay());render()}
function planningMonthMove(n){if(!planningMonthOpen||![-1,1].includes(n))return;const next=planningMonthShift(planningMonthView,n);if(!validPlanDay(next))return;planningMonthView=next;render()}
function planningMonthClose(){if(!planningMonthOpen)return;planningMonthOpen=false;render()}
function planningMonthChoose(day){if(!validPlanDay(day))return;planningMonthOpen=false;setPlanningDay(day)}
function planningMonthMarkup(){
 if(!planningMonthOpen)return '';
 let first=planningMonthStart(planningMonthView),next=planningMonthShift(first,1),last=addPlanDays(next,-1),offset=(localWeekday(first)+6)%7,days=Number(last.slice(-2)),selected=previewDay(),now=date();
 return '<div class="planning-month" id="planning-month" role="group" aria-label="选择日期月历"><div class="planning-month-heading"><button type="button" class="ghost" aria-label="上个月" onclick="planningMonthMove(-1)">‹</button><strong>'+esc(first.slice(0,4)+'年'+Number(first.slice(5,7))+'月')+'</strong><button type="button" class="ghost" aria-label="下个月" onclick="planningMonthMove(1)">›</button></div><div class="planning-month-grid">'+['一','二','三','四','五','六','日'].map(d=>'<small>'+d+'</small>').join('')+Array.from({length:Math.ceil((offset+days)/7)*7},(_,i)=>{let n=i-offset+1;if(n<1||n>days)return '<span aria-hidden="true"></span>';let d=addPlanDays(first,n-1);return '<button type="button" class="planning-month-day'+(d===selected?' selected':'')+(d===now?' today':'')+'" aria-label="'+d+'" aria-current="'+(d===now?'date':'false')+'" aria-pressed="'+(d===selected)+'" onclick="planningMonthChoose(\''+d+'\')">'+n+'</button>'}).join('')+'</div><div class="planning-month-footer"><button type="button" class="ghost" onclick="planningMonthChoose(date())">回到今天</button><button type="button" class="ghost" onclick="planningMonthClose()">收起</button></div></div>';
}
function planningWeekDown(e){if(e.isPrimary===false||e.button!==undefined&&e.button!==0)return;planningWeekClickGuard=0;planningWeekGesture={id:e.pointerId,x:e.clientX,y:e.clientY}}
function planningWeekUp(e){let g=planningWeekGesture;planningWeekGesture=null;if(!g||g.id!==e.pointerId)return;let dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.abs(dx)<42||Math.abs(dx)<Math.abs(dy)*1.5)return;planningWeekClickGuard=Date.now()+400;planningMonthOpen=false;shiftPlanningWeek(dx<0?1:-1)}
function planningWeekCancel(){planningWeekGesture=null}
function planningWeekSelect(day){if(Date.now()<planningWeekClickGuard)return;planningMonthChoose(day)}
function dateStrip(){let day=previewDay(),start=dateStripStart();return '<div class="planning-date"><div class="planning-date-heading"><button type="button" class="ghost planning-date-chip" aria-label="选择计划日期" aria-expanded="'+planningMonthOpen+'" aria-controls="planning-month" onclick="planningMonthToggle()"><span class="planning-date-chip-text"><span>'+esc(day.slice(0,4)+'年'+Number(day.slice(5,7))+'月')+'</span><svg class="planning-date-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span></button><div class="home-journey-switch-row">'+(day===date()?journeyHeaderButton():'<button type="button" class="ghost planning-today-link" onclick="planningMonthChoose(date())">回到今天</button>')+'</div></div>'+planningMonthMarkup()+'<div class="planning-week-nav" role="group" aria-label="七天日期，左右滑动切换" onpointerdown="planningWeekDown(event)" onpointerup="planningWeekUp(event)" onpointercancel="planningWeekCancel()" onkeydown="if(event.altKey&&(event.key===\'ArrowLeft\'||event.key===\'ArrowRight\')){event.preventDefault();planningMonthOpen=false;shiftPlanningWeek(event.key===\'ArrowLeft\'?-1:1)}"><div class="planning-week">'+Array.from({length:7},(_,i)=>{let d=addPlanDays(start,i);return '<button type="button" class="'+(d===day?'active':'')+'" onclick="planningWeekSelect(\''+d+'\')" aria-label="'+d+'" aria-pressed="'+(d===day?'true':'false')+'"><small>'+['日','一','二','三','四','五','六'][localWeekday(d)]+'</small><strong>'+Number(d.slice(-2))+'</strong>'+agendaDateDots(d)+'</button>'}).join('')+'</div></div></div>'}

function futureTasks(day){return state.tasks.filter(t=>plannedForDay(t,day)&&(recurring(t)||!done(t)&&!anyPendingActual(t)))}
function futureTimeline(day){let {flex,timed}=agendaDayData(day),bounds=LifeCalendar.bounds(new Date(day+'T12:00:00'));flex=standaloneFlexibleTasks(flex);return '<div class="agenda-heading"><h2>'+esc(day)+' · 计划预览</h2></div><p class="agenda-empty">仅展示本地计划，未同步未来日历；不计入今日能量预算。</p>'+agendaSection('灵活任务',flex.map(t=>compactFlexibleRow(t,true)).join(''),flex.length,'暂无灵活任务。','flexible-agenda','future')+'<section class="agenda-section"><div class="agenda-heading"><h2>时间线</h2><span>'+timed.length+' 项定时</span></div>'+agendaTimelineRows(timed,bounds,false)+'</section>'}
// Today's reference is read-only; no prediction or change to the user's plan.
// Only explicitly chosen frequency goals; never assume missing records mean inactivity.
function journeyReferenceGoal(rows,goals,plans,today){
 const planned=new Set(plans.map(t=>t.cat));
 const options=rows.filter(r=>Number.isInteger(r.cat)&&r.cat>=0&&r.cat<7&&goals[r.cat]>0&&r.active<goals[r.cat]&&!r.days.includes(today)&&!planned.has(r.cat));
 options.sort((a,b)=>a.active/goals[a.cat]-b.active/goals[b.cat]||goals[b.cat]-b.active-(goals[a.cat]-a.active)||a.cat-b.cat);
 const r=options[0];return r?{cat:r.cat,active:r.active,target:goals[r.cat]}:null;
}
// Titles are presentation only. Decisions use plan timing and the existing EP estimates.
function journeyReferenceFacts(plans,today=date()){
 return plans.map(t=>({name:typeof t.name==='string'?t.name.trim():'',minutes:plannedMinutes(t,today),start:Number.isFinite(t.order)?t.order:t.scheduledStart,energy:taskEstimateEnergy(t)}));
}
function journeyReferenceEligibility(e,plans,mode,facts=journeyReferenceFacts(plans)){
 if(!Number.isFinite(e.raw)||!Number.isFinite(e.initial)||e.initial<=0)return {recovery:false,goal:false,risk:0,low:false,drain:0};
 const forecastMin=Math.min(0,...(Array.isArray(e.forecastPoints)?e.forecastPoints.filter(Number.isFinite):[]));
 const risk=forecastMin<Math.min(0,e.raw)?-forecastMin:0,low=e.raw<=e.initial*.3,drain=epRound(facts.reduce((sum,t)=>sum+Math.max(0,-(t.energy??0)),0));
 const light=facts.length<=2&&facts.every(t=>Number.isFinite(t.minutes)&&t.minutes>=0&&Number.isFinite(t.energy))&&facts.reduce((sum,t)=>sum+t.minutes,0)<=60&&drain<=e.initial*.25;
 return {recovery:low||risk>0,goal:mode===0&&!e.unknown&&!risk&&e.raw>=e.initial*.8&&light,risk,low,drain};
}
function journeyReferenceTitle(name){
 const chars=Array.from(name.replace(/\s+/g,' '));return '「'+chars.slice(0,24).join('')+(chars.length>24?'…':'')+'」';
}
function journeyReferenceTightGap(facts,now){
 const timed=facts.filter(t=>t.name&&Number.isFinite(t.start)&&Number.isFinite(t.minutes)&&t.minutes>0&&t.start+t.minutes*60000>now).sort((a,b)=>a.start-b.start);
 for(let i=1;i<timed.length;i++){
  const a=timed[i-1],b=timed[i],end=a.start+a.minutes*60000,gap=(b.start-end)/60000;
  if(gap>=0&&gap<=10&&(end-Math.max(now,a.start))/60000+b.minutes>=120)return journeyReferenceTitle(a.name)+'与'+journeyReferenceTitle(b.name)+(gap<1?'之间未预留间隔':'之间仅间隔'+Math.floor(gap)+'分钟')+'；若条件允许，可预留休息时间。';
 }
 return '';
}
function journeyReferenceData(e,plans,profiles,mode,context={}){
 if(!Number.isFinite(e.raw)||!Number.isFinite(e.initial)||e.initial<=0)return null;
 const facts=journeyReferenceFacts(plans),eligibility=journeyReferenceEligibility(e,plans,mode,facts),{risk,low,drain}=eligibility;
 const pressure=low&&drain>=Math.max(2,Math.max(0,e.raw)*.5)&&Array.isArray(e.forecastPoints)&&e.forecastPoints.some(v=>Number.isFinite(v)&&v<=e.initial*.3);
 const notes=[],largest=facts.filter(t=>t.name&&Number.isFinite(t.energy)&&t.energy<0).sort((a,b)=>a.energy-b.energy)[0];
 const expense=largest?'；'+journeyReferenceTitle(largest.name)+'预计消耗 '+epRound(-largest.energy)+' EP':'';
 if(risk>0)notes.push('按已估算安排，能量最低可能超支 '+epRound(risk)+' EP'+expense+'。');
 else if(pressure)notes.push('剩余 '+Math.max(0,e.raw)+' EP，待办预计消耗 '+drain+' EP'+expense+'。');
 else {const gap=journeyReferenceTightGap(facts,context.now??Date.now());if(gap)notes.push(gap);}
 // Only non-routine recovery evidence, and only when energy is actually constrained.
 const routine=/^(吃饭|用餐|进餐|三餐|早餐|午餐|晚餐|早饭|午饭|晚饭|喝水|饮水|睡觉|睡眠)$/;
 const candidates=(eligibility.recovery?profiles:[]).filter(g=>g.name&&!routine.test(g.name.trim())&&!facts.some(t=>t.name===g.name.trim())).map(g=>({g,p:atlasFeedbackProfile(g)})).filter(({g,p})=>p.direction==='recovery'&&p.count>=8&&p.median>0&&new Set(g.samples.filter(s=>Number.isFinite(s.energy)).map(s=>s.day)).size>=3).sort((a,b)=>b.p.recovery/b.p.count-a.p.recovery/a.p.count||b.p.count-a.p.count).slice(0,1);
 const recovery=candidates[0];
 if(recovery&&(!notes.length||risk>0||pressure))notes.push('近30天，'+journeyReferenceTitle(recovery.g.name)+'的反馈多为恢复，可作为间歇活动。');
 const goal=eligibility.goal&&!notes.length?context.goal||null:null;
 if(goal)notes.push('本周'+reflectName(goal.cat).split(' · ')[0]+'元素已记录 '+goal.active+'/'+goal.target+' 天，今日尚无此类安排。');
 if(!notes.length)return null;
 return {notes,goal,candidates:candidates.map(({g,p})=>({name:g.name,count:p.count,recovery:p.recovery,days:new Set(g.samples.filter(s=>Number.isFinite(s.energy)).map(s=>s.day)).size})),count:plans.length,unknown:e.unknown||0};
}
let journeyReferenceOpen=false,journeyReferenceDay='';
function journeyReferenceIsOpen(){return journeyReferenceOpen&&journeyReferenceDay===date()}
function toggleJourneyReference(button){
 const panel=el('home-journey-reference');if(!panel)return;
 journeyReferenceOpen=panel.hidden;journeyReferenceDay=date();panel.hidden=!journeyReferenceOpen;button.setAttribute('aria-expanded',String(journeyReferenceOpen));
}
function journeyReferenceMarkup(e,d,plans=null){
 if(previewDay()!==date()||!dailyChosen()||!dailyJourney().wake||dailyJourney().sleep)return '';
 const today=date();plans=plans??plannedActivities();const eligibility=journeyReferenceEligibility(e,plans,d.mode),goals=vitalityGoals(),needGoal=eligibility.goal&&goals.some(v=>v>0);
 const profiles=eligibility.recovery?reviewEnergyAtlas(jfrom(jord(today)-30),jfrom(jord(today)-1),'subjective'):[],goal=needGoal?journeyReferenceGoal(vitalityData({from:bweek(today),to:today},today).rows,goals,plans,today):null;
 const r=journeyReferenceData(e,plans,profiles,d.mode,{goal});
 if(!r){journeyReferenceOpen=false;return '';}
 return '<div class="journey-reference-body" id="home-journey-reference" '+(journeyReferenceIsOpen()?'':'hidden')+'><small class="journey-reference-label">旅程参考</small>'+r.notes.map(note=>'<p>'+esc(note)+'</p>').join('')+'</div>';
}
function journeyReferenceButton(){
 return '<button type="button" class="ghost journey-reference-toggle" title="旅程参考" aria-label="旅程参考" aria-expanded="'+journeyReferenceIsOpen()+'" aria-controls="home-journey-reference" onclick="event.preventDefault();event.stopPropagation();toggleJourneyReference(this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/></svg></button>';
}
let homeEnergyExpanded=false;
function rememberHomeEnergy(node){if(node.isConnected)homeEnergyExpanded=node.open}
function compactHomeEnergy(active,n,earned){let plans=plannedActivities(),e=energyToday(null,plans),d=dayRecord(),reference=journeyReferenceMarkup(e,d,plans);return '<section class="home-energy-compact"><details class="home-energy-details" '+(homeEnergyExpanded?'open ':'')+'ontoggle="rememberHomeEnergy(this)"><summary><span class="home-energy-main">'+resourceIcon('ep')+' <strong>'+e.remaining+'</strong><small> / '+e.initial+' EP</small></span>'+(reference?journeyReferenceButton():'')+'<span class="home-energy-caret" aria-hidden="true">›</span>'+(e.raw<0?'<span class="home-energy-alert">今日实际能量已超支。</span>':'')+'</summary><div class="home-energy-detail"><div class="bar"><span style="width:'+dailyEnergyPercent(e)+'%"></span></div><div class="flex between"><small>'+dailyIcons[d.mode]+' '+dailyModes[d.mode]+'状态 · 今日任务 '+n+'/'+active.length+'</small><small>'+resourceIcon('coin')+' +'+earned+'</small></div><div class="home-energy-actions"><button type="button" class="ghost" onclick="dailyModeForm()">调整状态</button><button type="button" class="ghost" onclick="energyCalibrationForm()">校准能量</button><button type="button" class="ghost" onclick="switchPage(\'rhythm\')">能量与节律 ›</button></div>'+'</div></details>'+reference+'</section>'}

/* V0.11: capture and planning are independent; null duration is not zero. */
function validTaskMinutes(v){return v===null||v===undefined||Number.isInteger(v)&&v>=0&&v<=1440}
function readTaskMinutes(f){let raw=f.elements.minutes?.value;if(raw===undefined||raw===null||String(raw).trim()==='')return null;let n=Number(raw);if(!validTaskMinutes(n)){toast('请输入0–1440分钟的整数，或留空不预设。');return undefined}return n}
function taskEstimateEnergy(t){if(recurring(t))t={...t,minutes:plannedMinutes(t)};if(t.minutes==null&&(t.energyMode==='auto'||t.smartEstimate))return null;return energyOf(t)||0}
function taskEstimateReward(t){if(recurring(t))t={...t,minutes:plannedMinutes(t)};return t.minutes==null&&t.rewardMode==='auto'?null:taskRewardRange(t)}
const durationPresets=['15','30','60','90','120'];
function durationSelectOptions(val,smart=false){return '<option value="unknown" '+(val===''&&!smart?'selected':'')+'>未预设</option><option value="smart" '+(smart?'selected':'')+'>✧ 智能预设'+(smart&&val!==''?' · '+esc(val)+' 分':'')+'</option>'+durationPresets.map(v=>'<option value="'+v+'" '+(!smart&&String(val)===v?'selected':'')+'>'+v+' 分钟</option>').join('')+(val!==''&&!durationPresets.includes(String(val))?'<option value="current" '+(!smart?'selected':'')+'>'+esc(val)+' 分钟</option>':'')+'<option value="custom">自定义</option>'}
function durationFields(t,prefix,compact=false){let val=t.minutes==null?'':String(t.minutes),smart=t.durationAutoDraft===true;return '<div class="duration-block"><div class="duration-heading"><span class="duration-label">预计时长</span><select class="duration-select" data-duration-select aria-label="预计时长选择" onchange="selectTaskDuration(this.form,this.value)">'+durationSelectOptions(val,smart)+'</select></div><div data-duration-custom hidden><label class="field duration-inline-input" data-duration-standalone '+(compact?'hidden':'')+'><input name="minutes" type="number" min="0" max="1440" step="1" value="'+esc(val)+'" data-duration-auto="'+(smart?'1':'0')+'" placeholder="未预设" aria-label="预计时长（分钟）" oninput="durationInputChanged(this.form)"><span>分钟</span></label></div><small data-duration-note></small></div>'}
function refreshDurationSelect(f,root){let s=root.querySelector('[data-duration-select]'),c=root.querySelector('[data-duration-custom]');if(!s||!c)return;let val=f.elements.minutes?.value??'',custom=c.dataset.editing==='1',smart=f.elements.minutes?.dataset?.durationAuto==='1';s.innerHTML=durationSelectOptions(val,smart);if(custom)s.value='custom';let time=root.querySelector('[data-plan-time-panel]');c.hidden=!custom||!!time&&!time.hidden}
function selectTaskDuration(f,v){let root=f.querySelector('[data-planning]'),c=root.querySelector('[data-duration-custom]');if(v==='custom'){f.elements.minutes.dataset.durationAuto='0';c.dataset.editing='1';refreshDurationSelect(f,root);let time=root.querySelector('[data-plan-time-panel]');if(time&&!time.hidden)root.querySelector('[data-plan-minutes]')?.focus();else f.elements.minutes.focus();return}delete c.dataset.editing;if(v==='current'){f.elements.minutes.dataset.durationAuto='0';refreshDurationSelect(f,root);return}chooseDuration(f,v)}
function autoTaskDuration(f){const e=f?.elements;if(e?.minutes?.dataset?.durationAuto!=='1'||!e.name)return false;if(!e.name.value.trim()){e.minutes.value='';return true}const cat=e.cat?+e.cat.value:f.id==='quicktask'?quickMatchSelection(e.name.value).cat:smartMatch(e.name.value).cat,m=durationSuggestion({id:f.dataset?.taskId,name:e.name.value,cat});e.minutes.value=String(m.minutes);let n=f.querySelector?.('[data-duration-note]');if(n)n.textContent='参考：'+m.source;return true}
function durationSuggestion(t){let samples=state.log.filter(l=>l.type==='task'&&Number.isInteger(l.minutes)&&l.minutes>0&&(t.id&&l.taskId===t.id||normalizeTaskName(l.text)===normalizeTaskName(t.name)&&l.cat===t.cat)).slice(0,5).map(l=>l.minutes).sort((a,b)=>a-b);if(samples.length){let i=Math.floor(samples.length/2);return {minutes:Math.round(samples.length%2?samples[i]:(samples[i-1]+samples[i])/2),source:'最近 '+samples.length+' 次同类记录'}}let m=smartMatch(t.name);return {minutes:m.minutes,source:m.source==='未匹配默认设置'?'默认参考值，可修改':m.source}}
function chooseDuration(f,v){let e=f.elements;if(e.minutes.dataset)e.minutes.dataset.durationAuto=v==='smart'?'1':'0';if(v==='unknown'){e.minutes.value='';e.minutes.dataset.changed='1'}else if(v==='smart'){let t={id:f.dataset?.taskId,name:e.name.value,cat:e.cat?+e.cat.value:f.id==='quicktask'?quickMatchSelection(e.name.value).cat:smartMatch(e.name.value).cat},m=durationSuggestion(t);e.minutes.value=m.minutes;e.minutes.dataset.changed='1';let n=f.querySelector?.('[data-duration-note]');if(n)n.textContent='参考：'+m.source}else{e.minutes.value=v;e.minutes.dataset.changed='1'}durationInputChanged(f,v)}
function durationInputChanged(f,choice=''){if(f.elements.minutes?.dataset)f.elements.minutes.dataset.durationAuto=choice==='smart'?'1':'0';let m=readTaskMinutes(f);if(m===undefined)return;for(let b of f.querySelectorAll?.('[data-duration-choice]')||[]){let v=b.dataset.durationChoice;let active=choice==='smart'?v==='smart':m!==null&&String(m)===v;b.classList.toggle('active',active);b.setAttribute?.('aria-pressed',String(active))}let note=f.querySelector?.('[data-duration-note]');if(note&&choice!=='smart')note.textContent='';refreshPlanningUI(f);if(f.id==='quicktask')quickTaskPreview(false);else previewReward()}
function inboxTaskRow(t,future=false){return '<div class="inbox-row" data-element="'+timelineElement(t.cat)+'"><button class="check" aria-label="完成任务" onclick="taskCompletionForm(\''+t.id+'\')">○</button><span class="agenda-flex-icon inbox-element-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span><button class="ghost inbox-name" onclick="taskForm(\''+t.id+'\')"><strong>'+esc(t.name)+'</strong><small>'+esc(state.cats[t.cat].replace(elementEmoji(state.cats[t.cat]),'').trim())+(t.minutes!=null?' · '+t.minutes+' 分':'')+(t.deadline?' · '+esc(deadlineText(t)):'')+(future&&effectivePlanDay(t)?' · '+esc(effectivePlanDay(t)):'')+'</small></button><button class="agenda-schedule inbox-today" aria-label="加入今天" title="加入今天（不指定时间）" onclick="addTaskToday(\''+t.id+'\')">'+scheduleCalendarIcon()+'</button></div>'}
// Remove only the planned clock time; keep the day and all actual records.
function canUnscheduleTask(t){return !!t&&!isTaskGroup(t)&&t.repeat==='once'&&!t.calendarKey&&!t.planInbox&&!done(t)&&!anyPendingActual(t)&&!t.completionDraft&&!(focusLocked()&&state.timer.task===t.id)&&Number.isFinite(localPlanStart(t,effectivePlanDay(t)||date()))}
function unscheduleTask(id){
 const t=state.tasks.find(x=>x.id===id);if(!canUnscheduleTask(t)){toast('此任务当前不能取消安排。');return false}
 const before=JSON.stringify(state);t.planTime='';
 if(!saveStateOrRollback(before))return false;
 closeModal();if(homeMode==='timeline'&&previewDay()===date()&&plannedForDay(t))todayPendingDay=date();render();toast(plannedForDay(t)?'已移回任务板':'已取消具体时间安排');return true;
}
function unscheduleTaskButton(t){return canUnscheduleTask(t)?'<button type="button" class="ghost full" onclick="if(confirm(\'取消具体时间安排？任务和已有记录将保留，未保存的编辑不会保留。\'))unscheduleTask(\''+esc(t.id)+'\')">取消安排</button>':''}
// Cancel only this day's time, even when the repeating rule has a default clock time.
function canUnscheduleOccurrence(t,day){return !!t?.id&&recurring(t)&&!t.calendarKey&&!isTaskGroup(t)&&validPlanDay(day)&&day>=date()&&scheduledToday(t,day)&&t.done!==day&&!state.log.some(l=>l.type==='task'&&l.taskId===t.id&&l.date===day)&&!anyPendingActual(t)&&!t.completionDraft&&!(focusLocked()&&state.timer.task===t.id)&&Number.isFinite(localPlanStart(t,day))}
function unscheduleOccurrence(id,day){
 const t=state.tasks.find(x=>x.id===id);if(!canUnscheduleOccurrence(t,day)){toast('此任务当前不能取消本次安排。');return false}
 const before=JSON.stringify(state);
 if(t.occurrenceTimes)delete t.occurrenceTimes[day];
 t.occurrenceFlexibleDays=[...new Set([...(t.occurrenceFlexibleDays||[]),day])];
 if(!saveStateOrRollback(before))return false;
 closeModal();if(homeMode==='timeline'&&previewDay()===date()&&day===date())todayPendingDay=date();render();toast(day===date()?'已移回任务板':'已取消本次安排');return true;
}
function occurrenceArrangementMarkup(t,day,prefix){
 if(prefix!=='edit'||!t.id||!recurring(t)||day<date()||!scheduledToday(t,day))return '';
 const can=canUnscheduleOccurrence(t,day),override=t.occurrenceTimes?.[day],flex=occurrenceIsFlexible(t,day);
 if(!can&&!validPlanTime(override)&&!flex)return '';
 const label=flex?'本次未安排具体时间':validPlanTime(override)?'单次安排 '+override:'本次安排 '+journeyMinute(localPlanStart(t,day));
 const adjust='<button type="button" class="ghost full" onclick="openOccurrenceScheduling(\''+esc(t.id)+'\',\''+esc(day)+'\')">调整本次安排 ›</button>';
 const cancel=can?'<button type="button" class="ghost full" onclick="if(confirm(\'仅取消这一天的具体时间安排？重复规则和已有记录将保留，未保存的编辑不会保留。\'))unscheduleOccurrence(\''+esc(t.id)+'\',\''+esc(day)+'\')">取消本次安排</button>':'';
 return '<p class="muted">'+esc(day+' '+label)+'</p>'+(cancel?'<div class="two">'+adjust+cancel+'</div>':adjust);
}
function addTaskToday(id){let t=state.tasks.find(x=>x.id===id);if(!t||isTaskGroup(t)||done(t)||recurring(t)||anyPendingActual(t)||!confirmTaskDeadline(t,date()))return false;const before=JSON.stringify(state);Object.assign(t,{planDay:date(),planTime:'',planInbox:false});if(!saveStateOrRollback(before))return false;planningPreviewDay='';homeMode='timeline';render();toast('已加入今天');return true}
function openOccurrenceScheduling(id,day){let t=state.tasks.find(x=>x.id===id);if(!t||!recurring(t)||day<date()||!scheduledToday(t,day)||t.done===day||state.log.some(l=>l.type==='task'&&l.taskId===id&&l.date===day))return;modal('调整本次安排','<p>'+esc(t.name)+' · '+esc(day)+'</p><form id="occurrence-schedule"><label class="field">本次开始时间<input type="time" name="start" value="'+esc(t.occurrenceTimes?.[day]||'')+'"></label><p class="muted">清空可恢复默认重复时间和时长，仅影响这一天。</p><button class="primary full" type="submit">保存本次安排</button></form>');el('occurrence-schedule').onsubmit=e=>{e.preventDefault();let t=state.tasks.find(x=>x.id===id);if(!t||!recurring(t)||day<date()||!scheduledToday(t,day)||t.done===day||state.log.some(l=>l.type==='task'&&l.taskId===t.id&&l.date===day))return;let value=e.target.elements.start.value;if(value&&!validPlanTime(value))return;const before=JSON.stringify(state);if(value)setOccurrenceTime(t,day,value);else {clearOccurrenceFlexibleDay(t,day);if(t.occurrenceTimes)delete t.occurrenceTimes[day];if(t.occurrenceMinutes)delete t.occurrenceMinutes[day]}if(!saveStateOrRollback(before))return;closeModal();render()}}
function scheduleFinishPreview(day,start,minutes){if(!validPlanDay(day)||!validPlanTime(start))return {text:'—',empty:true,next:false};if(minutes==null)return {text:'不预设',empty:true,next:false};if(!validTaskMinutes(minutes))return {text:'—',empty:true,next:false};let ms=+new Date(day+'T'+start+':00')+minutes*60000,b=LifeCalendar.bounds(new Date(day+'T12:00:00'));return {text:ms>b.end?'次日 '+clockLabel(ms):agendaClock(ms,b),empty:false,next:ms>b.end}}
function refreshTaskSchedule(f){let raw=f.elements.minutes.value,minutes=raw.trim()===''?null:Number(raw),v=scheduleFinishPreview(f.dataset.day,f.elements.start.value,minutes),node=f.querySelector('[data-schedule-end]');if(node){node.textContent=v.text;node.dataset.empty=String(v.empty);node.dataset.next=String(v.next)}syncTimeControl(f.elements.start)}
function confirmTaskDeadline(t,day){return !t.deadline||day<=t.deadline||confirm('计划日期晚于截止日期，仍然安排？')}
function saveTaskSchedule(id,start,minutes,day=date(),fromDeadline=false){let t=state.tasks.find(x=>x.id===id);if(!t||done(t)||anyPendingActual(t)||day!==date()||(!plannedForDay(t,day)&&!(fromDeadline&&deadlineSchedulingAllowed(t,day)))||!validPlanTime(start)||minutes===undefined||!validTaskMinutes(minutes)){toast('请选择有效开始时间，并检查预计时长。');return false}if(!confirmTaskDeadline(t,day))return false;const before=JSON.stringify(state);if(recurring(t)){setOccurrenceTime(t,day,start);t.occurrenceMinutes={...t.occurrenceMinutes,[day]:minutes}}else Object.assign(t,{planTime:start,minutes,planDay:day,planInbox:false});if(!saveStateOrRollback(before))return false;closeModal();setHomeMode('timeline');toast('已加入今日时间线');return true}
function openTaskScheduling(id,fromDeadline=false){let t=state.tasks.find(x=>x.id===id),now=Date.now(),day=date(now);if(!t||done(t)||anyPendingActual(t)||(!plannedForDay(t,day)&&!(fromDeadline&&deadlineSchedulingAllowed(t,day))))return;let existing=plannedForDay(t,day)&&!occurrenceIsFlexible(t,day)?t.occurrenceTimes?.[day]||t.planTime||sourcePlanTime(t):'',start=validPlanTime(existing)?existing:journeyMinute(now),minutes=plannedMinutes(t,day),v=scheduleFinishPreview(day,start,minutes);modal('安排时间','<p>'+esc(t.name)+'</p>'+(fromDeadline&&!plannedForDay(t,day)?'<p class="muted">保存后将此任务安排到今天，原截止日期不变。</p>':'')+'<form id="schedule-task" data-day="'+day+'"><div class="actual-time-grid gap-preview-grid"><label class="field">计划开始<input name="start" type="time" value="'+esc(start)+'" required oninput="refreshTaskSchedule(this.form)" onchange="refreshTaskSchedule(this.form)"></label><div class="actual-duration-middle"><span aria-hidden="true"></span><div class="actual-duration-arrow"><label class="schedule-duration-edit"><input name="minutes" type="number" min="0" max="1440" step="1" value="'+esc(minutes??'')+'" placeholder="待定" aria-label="预计时长（分钟）" oninput="refreshTaskSchedule(this.form)"><span>分</span></label><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><div class="field"><span>预计结束</span><output class="gap-end-value" data-schedule-end data-empty="'+v.empty+'" data-next="'+v.next+'" aria-label="预计结束时间" aria-live="polite">'+esc(v.text)+'</output></div></div><small class="schedule-note">点击箭头上方的分钟数可修改时长；保存后自动加入今日时间线。'+(recurring(t)?' 重复任务仅修改本次时间与时长。':'')+'</small><button class="primary full" type="submit">安排到时间线</button></form>');el('schedule-task').onsubmit=e=>{e.preventDefault();let f=e.target,m=readTaskMinutes(f);if(m!==undefined)saveTaskSchedule(id,f.elements.start.value,m,day,fromDeadline)}}

function homeSources(){modal('导入与工具','<div class="home-source-list"><button onclick="closeModal();switchPage(\'calendar\')">日历导入 <span>›</span></button><button onclick="closeModal();reminderView()">苹果提醒事项 <span>›</span></button></div>')}
function homeToolsButton(){return '<button class="ghost home-tools" aria-label="导入与工具" onclick="homeSources()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4 12h16m-10 0v2h4v-2" stroke-linejoin="round"/></svg><span>导入与工具</span></button>'}
function managementTaskRow(t,{inbox=false,future=false,overdue=false}={}){if(isTaskGroup(t))return taskGroupRow(t);let finished=done(t),day=effectivePlanDay(t),start=localPlanStart(t),minutes=plannedMinutes(t),meta=[!finished&&t.deadline?'<span class="pending-due-text">'+esc(deadlineText(t))+'</span>':'',overdue&&validPlanDay(day)?'<span class="inbox-original-date">原计划 '+esc(planDateShort(day))+'</span>':Number.isFinite(start)?'<span>'+esc(clockLabel(start))+'</span>':day&&day!==date()?'<span>'+esc(day.slice(5).replace('-','/'))+'</span>':'',minutes==null?'':'<span>'+minutes+' 分钟</span>',recurring(t)?'<span>'+esc(repeatLabel(t))+'</span>':'',t.repeat==='weeklyCount'?'<span>'+esc(weeklyTaskProgress(t))+'</span>':'',...cleanTags(t.tags).map(x=>'<span>#'+esc(x)+'</span>')].filter(Boolean).join('');return '<div class="agenda-flex-row compact-flexible management-task-row" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span><div class="agenda-task '+(finished?'agenda-done':'')+'"><button type="button" class="agenda-title" onclick="taskForm(\''+t.id+'\')"><span class="agenda-name-line"><strong>'+esc(t.name)+'</strong></span><span class="agenda-meta">'+meta+taskJourneyMeta(t,finished?completionRecord(t):null)+(finished?timelineEP(t,completionRecord(t)):'')+'</span></button>'+(inbox?'<button type="button" class="agenda-schedule management-add-today" aria-label="加入今天" title="加入今天（不指定时间）" onclick="addTaskToday(\''+t.id+'\')">'+scheduleCalendarIcon()+'</button>':!finished&&plannedForDay(t,date())&&!Number.isFinite(start)&&!anyPendingActual(t)?'<button type="button" class="agenda-schedule" aria-label="安排具体时间" onclick="openTaskScheduling(\''+t.id+'\')">'+scheduleCalendarIcon()+'</button>':'')+'<button type="button" class="agenda-check" aria-label="'+(finished?'已完成，查看任务详情':scheduledToday(t)?'完成任务':'非今日任务')+'" '+(!finished&&!scheduledToday(t)?'disabled':'')+' onclick="'+(finished?'completedTaskOptions':'taskCompletionForm')+'(\''+t.id+'\')">'+(finished?'✓':'')+'</button></div></div>'}
function inboxTaskGroups(day=date()){
 const candidates=state.tasks.filter(t=>!isTaskGroup(t)&&!done(t)&&!anyPendingActual(t)&&!recurring(t)&&!plannedForDay(t,day));
 const waiting=[],overdue=[];
 for(const t of candidates){let d=effectivePlanDay(t);if(t.planInbox)waiting.push(t);else if(validPlanDay(d)&&d<day)overdue.push(t)}
 return {waiting,overdue};
}
function homeInbox(){
 const {waiting,overdue}=inboxTaskGroups();
 const section=(title,tasks,late=false)=>tasks.length?'<section class="management-inbox-group'+(late?' management-inbox-overdue':'')+'"><div class="management-section-heading"><strong>'+title+'</strong><span>'+tasks.length+' 项</span></div><div class="management-task-list">'+tasks.map(t=>managementTaskRow(t,{inbox:true,overdue:late})).join('')+'</div></section>':'';
 return '<section class="management-inbox">'+section('待改期',overdue,true)+section('待安排',waiting)+(!waiting.length&&!overdue.length?'<p class="agenda-empty">暂无待安排或待改期任务。</p>':'')+'</section>';
}
function newAgendaGapTask(day,start,end,name,minutes,time){let w=agendaGapWindow(day,start,end);name=String(name||'').trim();if(!w||!name||name.length>100||!validPlanTime(time)||!validTaskMinutes(minutes)||minutes===undefined){toast('请检查任务名称、时长及空档。');return false}let ms=+new Date(day+'T'+time+':00');if(ms<w.start||ms>=w.end||minutes!==null&&ms+minutes*60000>w.end){toast('该任务或开始时间超出此空档，请调整。');return false}const before=JSON.stringify(state);let t={...quickTaskDraft(name,minutes,'once'),id:uid(),done:'',planDay:day,planTime:time,planInbox:false,tags:[]};delete t.source;state.tasks.push(t);nameSuggestionRestore('task',name);if(!saveStateOrRollback(before))return false;closeModal();render();toast('已新建并安排任务');return true}
function openNewAgendaGapTask(day,start,end){let w=agendaGapWindow(day,start,end);if(!w){toast('空档已变化，请重新选择。');closeModal();render();return}modal('在空档新建任务','<p>'+esc(agendaClock(w.start,w.b)+' – '+agendaClock(w.end,w.b))+' · '+agendaDurationLabel(w.end-w.start)+'</p><form id="new-agenda-gap"><label class="field">任务名称<input name="name" maxlength="100" required placeholder="想做什么？"></label><div class="planned-time-grid"><label class="field">计划开始时间<input type="time" name="start" value="'+new Date(w.start).toTimeString().slice(0,5)+'" required></label><label class="field">预计时长（分钟）<input type="number" name="minutes" min="0" max="1440" step="1" placeholder="不预设"></label></div><small>按任务名称智能匹配七元素，时长可留空。</small><button class="primary full" type="submit">新建并安排</button><button class="ghost full" type="button" onclick="openAgendaGap(\''+day+'\','+start+','+end+')">返回选择已有任务</button></form>');el('new-agenda-gap').onsubmit=e=>{e.preventDefault();let f=e.target,m=readTaskMinutes(f);if(m!==undefined)newAgendaGapTask(day,start,end,f.elements.name.value,m,f.elements.start.value)}}

/* Today's elapsed intervals may be backfilled, without silently granting rewards. */
function agendaBackfillWindow(day,start,end){if(day!==date()||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;let b=LifeCalendar.bounds(),w=dailyJourneyWindow(day);if(start<w.start||end>w.end)return null;let gap=agendaFreeSegments(agendaDayData(day).timed,b).find(x=>x.kind==='gap'&&!x.uncertain&&start>=x.start&&end<=x.end);if(!gap)return null;let from=Math.ceil(start/60000)*60000,to=Math.floor(Math.min(end,Date.now())/60000)*60000;return to-from>=60000?{start:from,end:to,b}:null}
function agendaBackfillTasks(){let day=date();return state.tasks.filter(t=>!isTaskGroup(t)&&!recurring(t)&&!t.calendarKey&&((!done(t)&&!anyPendingActual(t)&&(t.planInbox||effectivePlanDay(t)&&effectivePlanDay(t)<day||plannedForDay(t,day)&&!Number.isFinite(localPlanStart(t,day))))||(t.done===day&&!recordedActual(completionRecord(t))&&!displayedPlacement(t,day)&&Number.isInteger(completionRecord(t)?.minutes)&&completionRecord(t).minutes>0)))}
// An empty slot is only a shortcut to enter an actual occurrence, not a constraint on it.
function agendaBackfillConflicts(day,p,excludeId=''){let actual=[],planned=[],seen=new Set(),add=(list,name,q)=>{if(!q||!Number.isFinite(q.start)||!Number.isFinite(q.end))return;let mins=Math.round((Math.min(p.end,q.end)-Math.max(p.start,q.start))/60000);if(mins>0)list.push({name,minutes:mins})};for(const l of historyTaskRecords(day)){if(excludeId&&l.taskId===excludeId)continue;let q=recordedActual(l);if(q)add(actual,l.text,q);else add(planned,l.text,historyPlanPlacement(l,LifeCalendar.bounds(new Date(day+'T12:00:00'))));if(l.taskId)seen.add(l.taskId)}for(const t of state.tasks){if(t.id===excludeId||seen.has(t.id)||!taskToday(t))continue;let q=pendingActual(t,day);if(q)add(actual,t.name,q);else add(planned,t.name,displayedPlacement(t,day))}let keys=new Set(state.tasks.map(t=>t.calendarKey).filter(Boolean));for(const e of todayCalendarEvents()){if(!e.allDay&&!keys.has(e.key)&&!calendarAlreadyImported(e))add(planned,e.title,e)}const sources=agendaRecordedActivities(day,new Set([...seen,...state.tasks.filter(t=>taskToday(t)).map(t=>t.id)]));for(const row of sources.timed)add(actual,row.recordName,row);return {actual,planned}}
function agendaBackfillConflictText(c){return [...c.actual.slice(0,5).map(x=>'实际记录「'+x.name+'」重叠 '+x.minutes+' 分钟'),...c.planned.slice(0,5).map(x=>'计划「'+x.name+'」重叠 '+x.minutes+' 分钟')].join('；')+(c.actual.length>5||c.planned.length>5?'；另有其他重叠时段':'')}
function backfillAgendaTask(day,start,end,id,name,minutes,time,completeNow=true,feeling=null){let t=id?agendaBackfillTasks().find(x=>x.id===id):null;name=String(name||'').trim();if(day!==date()||id&&!t||!id&&(!name||name.length>100)||!validPlanTime(time)||!Number.isInteger(minutes)||minutes<1||minutes>1440){toast('请检查补录的任务、时间和实际时长。');return false}let ms=+new Date(day+'T'+time+':00'),finished=t&&done(t),p={start:ms,end:ms+minutes*60000,kind:'backfill'};if(!validActualPlacement(p,day,minutes)){toast('实际时间必须在当天，结束不得晚于现在。');return false}if(finished&&completionRecord(t)?.minutes!==minutes){toast('已完成任务请保持原实际时长。');return false}let conflicts=agendaBackfillConflicts(day,p,id);if(conflicts.actual.length&&!confirm('实际时间重叠提醒：'+agendaBackfillConflictText(conflicts)+'。确认这些活动确实同时发生，仍然保存？'))return false;const before=JSON.stringify(state);let created=!t;if(created){t={...quickTaskDraft(name,null,'once'),id:uid(),done:'',tags:[],planInbox:true};delete t.source;state.tasks.push(t);nameSuggestionRestore('task',name)}if(!finished&&completeNow){let feedback=feeling===null?{calibrate:false}:taskCompletionEnergyResult(t,minutes,String(feeling),{},day);let ok=complete(t.id,{minutes,actualPlacement:p,...feedback});if(!ok){if(created)restoreStateSnapshot(before);return false}return true}if(finished){let l=completionRecord(t);if(l)l.actualPlacement=p}else t.actualDraft={...p,day,minutes};if(!saveStateOrRollback(before))return false;closeModal();render();toast((finished?'已补充实际时间，未重复结算':'已补录任务，确认完成后才结算')+(conflicts.planned.length?' · 与计划时间重叠':'') );return true}
function backfillTimeText(ms){return new Date(ms).toTimeString().slice(0,5)}
function agendaBackfillSelected(f){return f.elements.mode.value==='existing'?agendaBackfillTasks().find(x=>x.id===f.elements.task.value):null}
function agendaBackfillRead(f,update=true){let e=f.elements,day=f.dataset.day,t=agendaBackfillSelected(f),fixed=t&&done(t)?completionRecord(t).minutes:null,start=validPlanTime(e.start.value)?+new Date(day+'T'+e.start.value+':00'):NaN,end=validPlanTime(e.end.value)?+new Date(day+'T'+e.end.value+':00'):NaN;if(fixed!==null&&Number.isFinite(start)){end=start+fixed*60000;let b=LifeCalendar.bounds(new Date(day+'T12:00:00'));e.end.value=end<b.end?backfillTimeText(end):'';syncTimeControl(e.end)}let m=(end-start)/60000,p={start,end,kind:'backfill'},msg=!Number.isInteger(m)||m<1?'结束时间必须晚于开始时间。':!validActualPlacement(p,day,m)||!e.end.value?'时间须在当天，结束不得晚于现在。':'';let conflicts=msg?{actual:[],planned:[]}:agendaBackfillConflicts(day,p,t?.id||'');if(update){f.querySelector('[data-backfill-duration]').textContent=msg?'—':compactActualDuration(m);let info=f.querySelector('[data-backfill-message]');info.hidden=!msg&&!conflicts.actual.length&&!conflicts.planned.length;info.textContent=msg||agendaBackfillConflictText(conflicts)+(conflicts.actual.length?'。保存时需确认实际重叠。':conflicts.planned.length?'。可按真实时间保存。':'');f.querySelector('[data-backfill-submit]').disabled=!!msg}return msg?null:{minutes:m,time:e.start.value}}
function agendaBackfillSelect(f){let existing=f.elements.mode.value==='existing',t=agendaBackfillSelected(f),finished=t&&done(t);f.querySelector('[data-backfill-existing]').hidden=!existing;f.querySelector('[data-backfill-new]').hidden=existing;f.elements.task.disabled=!existing;f.elements.task.required=existing;f.elements.name.disabled=existing;f.elements.name.required=!existing;f.elements.end.disabled=!!finished;f.elements.end.required=!finished;f.elements.completeNow.disabled=!!finished;if(t&&!finished&&Number.isInteger(t.minutes)&&t.minutes>0&&validPlanTime(f.elements.start.value)){let ms=+new Date(f.dataset.day+'T'+f.elements.start.value+':00')+t.minutes*60000,b=LifeCalendar.bounds(new Date(f.dataset.day+'T12:00:00'));if(ms<b.end&&ms<=Date.now())f.elements.end.value=backfillTimeText(ms);syncTimeControl(f.elements.end)}agendaBackfillRead(f)}
function openAgendaBackfill(day,start,end){let w=agendaBackfillWindow(day,start,end);if(!w){toast('过去空档已变化，请重新选择。');render();return}let tasks=agendaBackfillTasks();modal('补录过去时段','<p>参考空档：'+esc(agendaClock(w.start,w.b)+' – '+agendaClock(w.end,w.b))+' · '+agendaDurationLabel(w.end-w.start)+'</p><form id="agenda-backfill" data-day="'+esc(day)+'"><fieldset class="backfill-mode"><legend>补录方式</legend><label><input type="radio" name="mode" value="new" checked onchange="agendaBackfillSelect(this.form)"><span>新建事项</span></label><label><input type="radio" name="mode" value="existing" '+(!tasks.length?'disabled':'')+' onchange="agendaBackfillSelect(this.form)"><span>选择已有任务</span></label></fieldset><label class="field" data-backfill-existing hidden>已有任务<select name="task" disabled onchange="agendaBackfillSelect(this.form)"><option value="">请选择</option>'+tasks.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+(done(t)?'（已完成）':'')+'</option>').join('')+'</select></label><label class="field" data-backfill-new>事项名称<input name="name" maxlength="100" required placeholder="刚才做了什么？"></label><div class="actual-time-grid backfill-actual-grid"><label class="field">实际开始<input type="time" name="start" value="'+backfillTimeText(w.start)+'" required oninput="agendaBackfillRead(this.form)"></label><div class="actual-duration-middle"><span aria-hidden="true"></span><div class="actual-duration-arrow"><strong data-backfill-duration aria-live="polite">'+compactActualDuration((w.end-w.start)/60000)+'</strong><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><label class="field">实际结束<input type="time" name="end" value="'+backfillTimeText(w.end)+'" required oninput="agendaBackfillRead(this.form)"></label></div><p class="muted" data-backfill-message hidden role="status"></p><label class="backfill-complete-choice"><input type="checkbox" name="completeNow" checked><span>补录后确认完成</span></label><p class="muted">补录后进入完成确认，按实际感受结算 EP；已完成任务只补充时间，不重复结算。</p><button class="primary full" type="submit" data-backfill-submit>保存补录</button></form>');let submitted=false;el('agenda-backfill').onsubmit=e=>{e.preventDefault();if(submitted)return;let f=e.target.elements,existing=f.mode.value==='existing';if(existing&&!f.task.value)return;let v=agendaBackfillRead(e.target);if(v){submitted=true;let selected=existing?agendaBackfillSelected(e.target):null,shouldComplete=f.completeNow.checked&&!(selected&&done(selected)),beforeIds=new Set(state.tasks.map(t=>t.id));if(!backfillAgendaTask(day,start,end,existing?f.task.value:'',existing?'':f.name.value,v.minutes,v.time,false)){submitted=false;return}if(shouldComplete){let task=selected||state.tasks.find(t=>!beforeIds.has(t.id));if(task)taskCompletionForm(task.id)}}}}

/* V0.13: wake/sleep are day boundaries, not tasks or settlement events. */
function dailyJourney(day=date()){let d=state.rhythm.days[day]||{},wake=validPlanTime(d.wakeTime)?d.wakeTime:'',sleep=wake&&validPlanTime(d.sleepTime)?d.sleepTime:'',next=!!sleep&&d.sleepNextDay===true;return {wake,sleep,next,note:typeof d.journeyNote==='string'?d.journeyNote:''}}
/* Daily journey boundaries are wall-clock markers, not activity duration. */
function journeyClockMinutes(time){return validPlanTime(time)?Number(time.slice(0,2))*60+Number(time.slice(3)):null}
function journeyBoundaryStats(day=date()){
 const j=dailyJourney(day),start=journeyClockMinutes(j.wake),clockEnd=journeyClockMinutes(j.sleep),end=clockEnd===null?null:clockEnd+(j.next?1440:0);
 const minutes=start!==null&&end!==null&&end>=start&&end-start<=1440?end-start:null;
 return {day,wake:j.wake,sleep:j.sleep,next:j.next,start,end,minutes};
}
function journeyClockLabel(minutes){if(!Number.isFinite(minutes))return '—';const m=((Math.round(minutes)%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
function journeySpanLabel(minutes){if(!Number.isFinite(minutes))return '—';const n=Math.max(0,Math.round(minutes));return Math.floor(n/60)+'h'+(n%60?' '+n%60+'m':'')}
function journeyEndLabel(minutes){return (minutes>=1440?'次日 ':'')+journeyClockLabel(minutes)}
function journeyTicketIcon(kind){const shapes={sun:'<path d="M3 18h18M6 14a6 6 0 0 1 12 0M12 2v4M4 7l3 3m13-3-3 3M2 14h2m16 0h2"/>',moon:'<path d="M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15Z"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>'};return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes[kind]+'</svg>'}
function journeyTicket(day=date()){
 const j=journeyBoundaryStats(day),note=dailyJourney(day).note,end=j.sleep?esc(j.sleep)+(j.next?'<small class="journey-next-day">次日</small>':''):'—';
 return '<div class="journey-ticket"><div class="journey-ticket-top"><div class="journey-ticket-heading"><span>LIFE QUEST</span><time datetime="'+esc(day)+'">'+esc(day.replace(/-/g,'.'))+'</time></div><div class="journey-ticket-route"><div class="journey-ticket-point"><small>开启旅程</small><strong>'+esc(j.wake||'—')+'</strong>'+journeyTicketIcon('sun')+'</div><div class="journey-ticket-center"><div class="journey-ticket-compass">'+journeyTicketIcon('compass')+'</div><strong>'+journeySpanLabel(j.minutes)+'</strong><small>旅程时长</small></div><div class="journey-ticket-point"><small>结束旅程</small><strong>'+end+'</strong>'+journeyTicketIcon('moon')+'</div></div>'+(note.trim()?'<div class="journey-ticket-note"><p>“'+esc(note)+'”</p></div>':'')+'</div><div class="journey-ticket-perforation" aria-hidden="true"></div><div class="journey-ticket-bottom">'+journeySummary(day,false)+'</div></div>';
}
function journeyClosedModal(day=date()){
 if(!validPlanDay(day)||day>date()||!dailyJourney(day).sleep)return false;
 const today=day===date(),yesterday=day===addPlanDays(date(),-1),title=today?'今日旅程已结束':yesterday?'昨日旅程已结束':day+' · 旅程车票';
 modal(title,journeyTicket(day)+'<div class="journey-status-options"><button class="primary full" onclick="closeModal()">'+(today||yesterday?'完成':'关闭')+'</button>'+'<button class="ghost full" onclick="journeyBoundaryForm(\''+esc(day)+'\')">修改时间/随记</button>'+(today?'<button class="ghost full journey-reopen" onclick="reopenDailyJourney()">重新开启旅程</button>':'')+'</div>','journey-ticket-sheet');return true
}
function dailyJourneyWindow(day=date()){let b=LifeCalendar.bounds(new Date(day+'T12:00:00')),j=dailyJourney(day),start=j.wake?+new Date(day+'T'+j.wake+':00'):b.start,end=j.sleep?+new Date((j.next?addPlanDays(day,1):day)+'T'+j.sleep+':00'):b.end;return {...b,start:Math.max(b.start,start),end:Math.min(b.end,Math.max(start,end)),closed:!!j.sleep,journey:j}}
function journeyMinute(now=Date.now()){return new Date(now).toTimeString().slice(0,5)}
function journeyBoundaryEditable(day){return validPlanDay(day)&&day<=date()&&(day===date()||Object.hasOwn(state.rhythm.days,day))}
function setJourneyBoundary(day,wake,sleep='',next=false,note=''){
 const today=date();if(!journeyBoundaryEditable(day)||!validPlanTime(wake)||sleep&&!validPlanTime(sleep)||next&&(!sleep||day===today))return false;
 const start=+new Date(day+'T'+wake+':00'),followingDay=addPlanDays(day,1),end=sleep?+new Date((next?followingDay:day)+'T'+sleep+':00'):null,now=Date.now();
 if(!Number.isFinite(start)||start>now||end!==null&&(!Number.isFinite(end)||end<start||end>now||end-start>24*3600000)){toast('请检查起床和入睡时间，不能晚于现在，旅程不能超过24小时。');return false}
 const following=dailyJourney(followingDay),prev=dailyJourney(addPlanDays(day,-1));
 if(end!==null&&following.wake&&end>+new Date(followingDay+'T'+following.wake+':00')){toast('入睡时间不能晚于下一天的起床时间。');return false}
 if(prev.sleep&&prev.next&&start<+new Date(day+'T'+prev.sleep+':00')){toast('起床时间不能早于上一天的入睡时间。');return false}
 const d=state.rhythm.days[day]||(day===today?dayRecord():null);if(!d)return false;
 const before=JSON.stringify(state);state.rhythm.days[day]={...d,wakeTime:wake,sleepTime:sleep,sleepNextDay:!!next,journeyNote:String(note||'').slice(0,1000)};
 if(!saveStateOrRollback(before))return false;closeModal();render();return true
}
function wakeDailyJourney(){let j=dailyJourney();if(j.wake)return false;let ok=setJourneyBoundary(date(),journeyMinute(),'');if(ok)toast('今日旅程已开启');return ok}
function sleepDailyJourney(day=date()){if(day!==date()&&day!==addPlanDays(date(),-1))return false;let j=dailyJourney(day);if(!j.wake||j.sleep)return false;if(state.timer.end||focusLocked(state.timer)){toast('请先结束或重置当前专注。');return false}let next=day!==date();if(!setJourneyBoundary(day,j.wake,journeyMinute(),next,j.note))return false;journeyClosedModal(day);toast('旅程已结束，未完成任务保留');return true}
function reopenDailyJourney(day=date()){let j=dailyJourney(day);if(!j.wake||!j.sleep)return false;return setJourneyBoundary(day,j.wake,'',false,j.note)}
function journeyBoundaryForm(day=date()){
 if(!journeyBoundaryEditable(day))return false;
 const j=dailyJourney(day),previous=day!==date();modal(previous?day+' · 调整旅程时间':'调整旅程时间','<form id="journey-boundary"><div class="journey-boundary-times"><label class="field">起床时间<input type="time" name="wake" required value="'+esc(j.wake||(previous?'':journeyMinute()))+'"></label><label class="field">入睡时间（选填）<input type="time" name="sleep" value="'+esc(j.sleep)+'"></label></div>'+(previous?'<label class="flex journey-boundary-next"><input type="checkbox" name="next" '+(j.next?'checked':'')+'> 次日凌晨入睡</label>':'')+'<label class="field journey-note-field">'+(previous?'每日随记':'今日随记')+'（选填）<textarea name="note" maxlength="1000" rows="3" placeholder="记录今天的想法与感受…">'+esc(j.note)+'</textarea></label><p class="muted">只调整每日旅程边界，不修改任务、能量或奖励流水。</p><button class="primary full" type="submit">保存</button></form>');el('journey-boundary').onsubmit=e=>{e.preventDefault();let f=e.target.elements;if(setJourneyBoundary(day,f.wake.value,f.sleep.value,!!f.sleep.value&&!!f.next?.checked,f.note.value))imprintAfterSave('daily',day)};return true
}
function journeySummary(day=date(),includeNote=true){let logs=state.log.filter(l=>l.date===day),n=logs.filter(l=>l.type==='task').length,coins=logs.reduce((s,l)=>s+(l.coins>0?l.coins:0),0),xp=logs.reduce((s,l)=>s+(l.xp||0),0),e=day===date()?energyToday().remaining:reflectEnergyDay(day).raw,j=dailyJourney(day);return '<div class="journey-day-summary"><div><small>完成任务</small><strong>'+n+' 项</strong></div><div><small>剩余能量</small><strong>'+(e==null?'未记录':Math.max(0,e)+' EP')+'</strong></div><div><small>获得金币</small><strong>+'+coins+'</strong></div><div><small>获得经验</small><strong>+'+xp+' XP</strong></div></div>'+(includeNote&&j.note.trim()?'<div class="journey-day-note"><p>“'+esc(j.note)+'”</p></div>':'')}
function journeyPreviousNotice(){let prev=addPlanDays(date(),-1),p=dailyJourney(prev);return p.wake&&!p.sleep?'<div class="journey-previous"><small>昨日旅程尚未结束</small><button class="ghost" onclick="journeyBoundaryForm(\''+prev+'\')">补填时间</button><button onclick="sleepDailyJourney(\''+prev+'\')">现在结束</button></div>':''}
function journeyHeaderButton(){if(previewDay()!==date())return '';let j=dailyJourney(),status=j.sleep?'closed':j.wake?'active':'ready',label=j.sleep?'旅程已结束':j.wake?'旅程进行中':'开启旅程吧',active=status==='active',season=seasonInfo[cycleInfo().i],icon=season?season[0]:active||status==='closed'?'✓':'☀';return '<button type="button" role="switch" aria-checked="'+active+'" class="journey-header-button '+status+'" aria-label="今日旅程，'+label+'，'+(active?'向右滑动结束':'向左滑动开启')+'" onpointerdown="journeySwitchDown(event,this)" onpointermove="journeySwitchMove(event,this)" onpointerup="journeySwitchUp(event,this)" onpointercancel="journeySwitchCancel(this)" onclick="journeySwitchClick(event,this)" onkeydown="journeySwitchKey(event)"><span class="journey-switch-track" aria-hidden="true"><span class="journey-switch-label">'+label+'</span><span class="journey-switch-thumb">' +icon+'</span></span></button>'}
function journeySwitchAction(direction='toggle'){if(previewDay()!==date())return false;let j=dailyJourney(),active=!!j.wake&&!j.sleep;if(direction==='left'&&active||direction==='right'&&!active)return false;if(!j.wake)return wakeDailyJourney();journeyStatusForm();return true}
function journeySwitchDown(e,button){if(e.isPrimary===false||e.button!==0)return;button._journeySuppressClick=false;button._journeyDrag={id:e.pointerId,x:e.clientX,y:e.clientY,active:button.getAttribute('aria-checked')==='true'};button.setPointerCapture?.(e.pointerId)}
function journeySwitchTravel(track,thumb){const styled=track&&typeof getComputedStyle==='function'?parseFloat(getComputedStyle(track).getPropertyValue('--journey-travel')):NaN;return Number.isFinite(styled)&&styled>=0?styled:Math.max(0,(track?.clientWidth||122)-(thumb?.offsetWidth||24)-29)}
function journeySwitchMove(e,button){let d=button._journeyDrag;if(!d||d.id!==e.pointerId)return;let dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)<5||Math.abs(dx)<Math.abs(dy))return;let track=button.querySelector('.journey-switch-track'),thumb=button.querySelector('.journey-switch-thumb'),travel=journeySwitchTravel(track,thumb),x=Math.max(0,Math.min(travel,(d.active?0:travel)+dx));button.classList.add('dragging');button.style.setProperty('--journey-thumb-x',x+'px')}
function journeySwitchCancel(button){button._journeyDrag=null;button._journeySuppressClick=true;button.classList.remove('dragging');button.style.removeProperty('--journey-thumb-x')}
function journeySwitchUp(e,button){let d=button._journeyDrag;if(!d||d.id!==e.pointerId)return;let dx=e.clientX-d.x,dy=e.clientY-d.y,swipe=Math.abs(dx)>=14&&Math.abs(dx)>Math.abs(dy),moved=Math.abs(dx)>=14||Math.abs(dy)>=14;journeySwitchCancel(button);button._journeySuppressClick=moved;if(swipe)journeySwitchAction(dx<0?'left':'right')}
function journeySwitchClick(e,button){if(button._journeySuppressClick&&e.detail!==0){button._journeySuppressClick=false;return}button._journeySuppressClick=false;journeySwitchAction()}
function journeySwitchKey(e){if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();journeySwitchAction(e.key==='ArrowLeft'?'left':'right')}}
function journeyStatusForm(){let day=date(),j=dailyJourney();if(!j.wake){journeyBoundaryForm(day);return}if(j.sleep){journeyClosedModal(day);return}modal('是否结束今日旅程？','<p>确认后记录当前时间为入睡时间，未完成任务仍会保留。</p><div class="journey-status-options"><button class="primary full" onclick="sleepDailyJourney()">结束旅程</button><button class="full" onclick="closeModal()">继续今日旅程</button><button class="ghost full" onclick="journeyBoundaryForm()">修改时间/随记</button></div>')}
function journeyTimelineMarker(kind,time,day=date()){let label=kind==='wake'?'☀️ 起床 · 开启旅程':'🌙 入睡 · 结束旅程',editable=journeyBoundaryEditable(day);if(!editable)return agendaMarker('journey-'+kind,time+' · '+label);return '<div class="agenda-marker journey-'+kind+'"><div class="agenda-marker-time"></div><div class="agenda-marker-rail"><i></i></div><button type="button" class="agenda-marker-label journey-marker-edit" onclick="journeyBoundaryForm(\''+esc(day)+'\')" aria-label="'+esc(label+'，调整时间与随记')+'"><span class="agenda-boundary-range">'+esc(time)+'</span> '+esc(label)+'</button></div>'}
function todayJourneyTimeline(items){let b=LifeCalendar.bounds(),w=dailyJourneyWindow(),j=w.journey;if(!j.wake)return agendaTimelineRows(items,b,true);return agendaTimelineRows(items,b,!w.closed,Date.now(),w)}
function refreshJourneyClock(force=false){let node=el('today-journey-timeline');if(page!=='tasks'||homeMode!=='timeline'||previewDay()!==date()||!node||!node.isConnected||document.hidden||el('modal').innerHTML)return;let minute=Math.floor(Date.now()/60000);if(!force&&node.dataset.clockMinute===String(minute))return;const selector='.agenda-now-clock,.agenda-marker.now .agenda-marker-time',before=node.querySelector?.(selector)?.getBoundingClientRect?.(),viewport=window.innerHeight||0,anchored=before&&before.top>=0&&before.bottom<=viewport&&window.scrollY>0;node.innerHTML=todayJourneyTimeline(agendaDayData(date()).timed);agendaAvoidNowLabels(node);if(anchored){const after=node.querySelector?.(selector)?.getBoundingClientRect?.(),delta=after?after.top-before.top:0;if(Number.isFinite(delta)&&Math.abs(delta)>1&&Math.abs(delta)<viewport)window.scrollBy?.({top:delta,behavior:'instant'})}node.dataset.clockMinute=String(minute)}

function rememberAgendaPlacement(t,l,actual){let p=planSnapshot(t,l.date);l.planSnapshot=p;let b=LifeCalendar.bounds(new Date(l.date+'T12:00:00')),old=historyPlanPlacement(l,b);if(old)l.agendaPlacement={start:old.start,end:old.end,kind:'plan'};l.actualPlacement=actual?{start:actual.start,end:actual.end,kind:actual.kind==='backfill'?'backfill':actual.kind==='focus'?'focus':'actual'}:null;delete t.actualDraft;delete t.backfillPlacement}
// Historical plans are advisory records only; never count them as task completion or time invested.
function taskArchivedPlan(t,day){return (Array.isArray(state.taskPlanHistory)?state.taskPlanHistory:[]).slice().reverse().find(x=>x.taskId===t.id&&x.day===day&&x.plan)}
function archiveTaskPlanRow(t,day){
 if(!Array.isArray(state.taskPlanHistory))state.taskPlanHistory=[];
 const row={taskId:t.id,day,name:t.name,cat:t.cat};state.taskPlanHistory.push(row);return row;
}
function projectTaskSessionCanEnd(t,day=date()){
 const p=taskParent(t);
 return day===date()&&!storageQuarantined&&!storageConflict&&!storageIssue&&taskGroupChildCanSchedule(p,t)&&!t.calendarKey&&!t.reminderKey&&taskCompletionAllowed(t,day)&&agendaFocusMinutes(t.id,day,true)>0&&(t.planInbox||effectivePlanDay(t)===day);
}
// Each visit stores a single feedback sample on its latest focus record. Earlier segments refer to it.
function projectSessionFocus(t,day){return state.log.filter(l=>l.type==='focus'&&l.taskId===t.id&&l.date===day&&Number.isInteger(l.minutes)&&l.minutes>0&&!l.taskSessionEnded)}
function projectSessionEnergyCredit(id,day){
 const feedback=new Set(state.log.filter(l=>l.type==='focus'&&l.taskId===id&&l.date===day&&l.taskSessionFeedbackId===l.id&&Number.isFinite(l.energy)).map(l=>l.id));
 return state.log.reduce((n,l)=>n+(l.type==='focus'&&l.taskId===id&&l.date===day&&feedback.has(l.taskSessionFeedbackId)&&Number.isInteger(l.minutes)&&l.minutes>0?l.minutes:0),0);
}
function projectHasSessionFeedback(id){return state.log.some(l=>l.type==='focus'&&l.taskId===id&&l.taskSessionFeedbackId===l.id&&Number.isFinite(l.energy))}
// An already settled visit needs no second feeling; restore explicit feedback levels only.
function projectSessionFeedbackState(t,day,mode){
 const minutes=projectSessionFocus(t,day).filter(l=>!Number.isFinite(l.energy)).reduce((n,l)=>n+l.minutes,0),draft=taskCompletionDayDraft(t,day);
 const explicit=v=>completionFeelings.some(([level])=>String(level)===String(v));
 const resolved=t.energyMode==='manual'?'fixed':explicit(mode)?String(mode):mode==='restored'&&Number.isFinite(draft.energy)&&draft.energyModel===1&&explicit(draft.energyFeedbackLevel)?String(draft.energyFeedbackLevel):null;
 return {minutes,mode:resolved,ready:minutes===0||resolved!==null,energy:minutes>0&&resolved!==null?completionEnergyResult(t,minutes,resolved).energy:0};
}
function endProjectTaskSessionFromForm(id,day){
 const t=state.tasks.find(x=>x.id===id),f=el('taskcompletion');
 if(!projectTaskSessionCanEnd(t,day)||!f?.elements)return false;
 const feedback=projectSessionFeedbackState(t,day,f.dataset.energyChoice);
 if(!feedback.ready){toast('请选择本次实际能量感受。');return false}
 return endProjectTaskSession(id,day,{mode:feedback.mode,note:f.elements.note?.value||''});
}
function endProjectTaskSession(id,day=date(),feedback=null){
 const t=state.tasks.find(x=>x.id===id);
 if(!projectTaskSessionCanEnd(t,day)){toast('本次投入已结束或状态已变化。');return false}
 const before=JSON.stringify(state),draft=taskCompletionDayDraft(t,day),records=projectSessionFocus(t,day);
 let feedbackRecord=null;
 if(feedback){
  const selection=projectSessionFeedbackState(t,day,feedback.mode);
  if(!selection.ready)return false;
  const unsettled=records.filter(l=>!Number.isFinite(l.energy));
  // Existing energy on a linked focus visit is settled too; credit it without changing the sample.
  for(const l of records)if(Number.isFinite(l.energy)&&!l.taskSessionFeedbackId){l.taskSessionFeedbackId=l.id;l.taskSessionFeedbackMinutes=l.minutes}
  const latest=rows=>rows.slice().sort((a,b)=>(b.sessionEndedAt??b.time??0)-(a.sessionEndedAt??a.time??0))[0];
  feedbackRecord=latest(unsettled.length?unsettled:records);
  const minutes=unsettled.reduce((n,l)=>n+l.minutes,0);
  if(minutes>0){
   const result=completionEnergyResult(t,minutes,selection.mode);
   Object.assign(feedbackRecord,{energy:result.energy,taskSessionFeedbackId:feedbackRecord.id,taskSessionFeedbackMinutes:minutes,...(result.energyModel===1?{energyModel:1,energyFeedbackLevel:result.energyFeedbackLevel}:{})});
   for(const l of unsettled)l.taskSessionFeedbackId=feedbackRecord.id;
   if(!state.rhythm.days[day])state.rhythm.days[day]=dayRecord();
  }
  const note=String(feedback.note||'').trim();
  if(note&&note!==String(feedbackRecord.note||'').trim())feedbackRecord.note=[feedbackRecord.note||'',note].filter(Boolean).join('\n\n').slice(0,10000);
  feedbackRecord.notePending=false;
 }
 if(!t.planInbox&&effectivePlanDay(t)===day){
  const row=archiveTaskPlanRow(t,day);row.plan=planSnapshot(t,day);
  if(t.completionDraft&&Object.keys(draft).length)row.completionDraft={...draft,completionDay:day};
  Object.assign(t,{planDay:'',planTime:'',minutes:null,planInbox:true});
 }else if(t.completionDraft&&Object.keys(draft).length){archiveTaskPlanRow(t,day).completionDraft={...draft,completionDay:day}}
 if(t.completionDraft&&Object.keys(draft).length)delete t.completionDraft;
 const visitId=uid();for(const l of records){l.taskSessionEnded=true;l.taskSessionGroupId=visitId;}
 if(!saveStateOrRollback(before))return false;
 const after=()=>{closeModal();switchPage('tasks');setHomeMode('timeline');toast('本次投入已记录，可再次安排')};if(feedbackRecord&&feedback?.note?.trim())imprintAfterSave('focus',feedbackRecord.id,after);else after();return true;
}
function rolloverUnfinishedTasks(day=date(),leavingModal=false){
 if(storageQuarantined||storageConflict||storageIssue||!validPlanDay(day)||!leavingModal&&el('modal').innerHTML)return false;
 const pending=state.tasks.filter(t=>!isTaskGroup(t)&&!recurring(t)&&!t.calendarKey&&!t.reminderKey&&!t.done&&!state.log.some(l=>l.type==='task'&&l.taskId===t.id)&&!anyPendingActual(t)&&!(focusLocked()&&state.timer.task===t.id));
 const changes=pending.map(t=>{const planDay=effectivePlanDay(t),draft=correctionDraft(t),draftDay=draft.completionDay||draft.randomDay||(validPlanDay(planDay)?planDay:'');return {t,planDay,draft,draftDay,oldPlan:!t.planInbox&&validPlanDay(planDay)&&planDay<day,oldDraft:!!t.completionDraft&&validPlanDay(draftDay)&&draftDay<day}}).filter(x=>x.oldPlan||x.oldDraft);
 if(!changes.length)return false;
 const before=JSON.stringify(state);if(!Array.isArray(state.taskPlanHistory))state.taskPlanHistory=[];
 for(const {t,planDay,draft,draftDay,oldPlan,oldDraft} of changes){
  let row=null;
  if(oldPlan){row=archiveTaskPlanRow(t,planDay);row.plan=planSnapshot(t,planDay);Object.assign(t,{planDay:'',planTime:'',minutes:null,planInbox:true})}
  if(oldDraft){let r=row&&draftDay===planDay?row:archiveTaskPlanRow(t,draftDay);r.completionDraft={...draft,completionDay:draftDay};delete t.completionDraft}
 }
 return saveStateOrRollback(before);
}
function historicalPlanMarkup(day){
 const rows=(Array.isArray(state.taskPlanHistory)?state.taskPlanHistory:[]).filter(x=>x.day===day&&x.plan);
 return rows.length?'<details class="agenda-section"><summary class="agenda-fold-heading"><span class="agenda-fold-title">当日原计划（曾顺延）</span><span class="agenda-fold-count">'+rows.length+' 项</span></summary><div class="agenda-list">'+rows.map(r=>'<div class="statline"><strong>'+esc(r.name)+'</strong><small>'+esc((Number.isFinite(r.plan.start)?actualRangeLabel(r.plan)+' · ':'')+(r.plan.minutes==null?'时长未预设':r.plan.minutes+' 分钟'))+'</small></div>').join('')+'</div></details>':'';
}
// Linked tasks with discontinuous focus retain a real end point, never a false occupied interval.
function linkedTaskFocusPlacement(id,day,minutes){
 if(!id)return null;const records=state.log.filter(l=>l.type==='focus'&&l.taskId===id&&l.date===day&&Number.isInteger(l.minutes)&&l.minutes>0);
 if(!records.length)return null;
 const points=records.map(l=>agendaIndependentFocusPlacement(l,day)).filter(Boolean);
 if(points.length!==records.length)return null;
 const end=Math.max(...points.map(p=>p.end));return {start:end,end,kind:'focus-session',sessionSpan:{start:end,end}};
}
function historyTaskRecords(day){return state.log.filter(l=>l.type==='task'&&l.date===day)}
function historyPlacement(l,b){let p=recordedActual(l);return p?{...p,kind:p.kind||'actual'}:linkedTaskFocusPlacement(l.taskId,l.date,l.minutes)|| (agendaFocusMinutes(l.taskId,l.date)>0?null:historyPlanPlacement(l,b))}
function historyTaskContent(l,timed=false){
 const cat=Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?l.cat:null,focus=agendaFocusMinutes(l.taskId,l.date),ep=Number.isFinite(l.energy)?timelineEP(null,l):'',edit=/^[a-z0-9]+$/.test(l.id||''),meta=(recordedActual(l)||focus>0?'':'<span>未记录</span>')+(l.calendarKey?'<span>'+calendarSourceLabel(l)+'</span>':agendaCompactDuration(l.minutes,focus,true))+taskJourneyMeta(l)+agendaFocusLabel(l.taskId,l.date);
 return '<div class="agenda-task agenda-done" '+(cat===null?'':'data-element="'+cat+'"')+'><'+(edit?'button type="button" class="agenda-title" onclick="completionDetail(\''+l.id+'\')"':'div class="agenda-title"')+'><span class="agenda-name-line"><strong>'+esc(l.text)+'</strong>'+ep+'</span><span class="agenda-meta">'+meta+'</span></'+(edit?'button':'div')+'></div>';
}
function historyJourneySummary(day){
 const editable=journeyBoundaryEditable(day),ticket=editable&&!!dailyJourney(day).sleep,action=ticket?'journeyClosedModal':'journeyBoundaryForm',label=ticket?'查看 '+day+' 旅程车票':'调整 '+day+' 旅程时间与随记';
 return '<div class="journey-day-panel history-summary'+(ticket?' history-ticket-link':editable?' history-boundary-link':'')+'">'+journeySummary(day)+(editable?'<button type="button" class="'+(ticket?'history-ticket-open':'history-boundary-open')+'" aria-label="'+esc(label)+'" onclick="'+action+'(\''+esc(day)+'\')"><span aria-hidden="true">›</span></button>':'')+'</div>'
}
function historyTimeline(day){let b=LifeCalendar.bounds(new Date(day+'T12:00:00')),j=dailyJourney(day),logs=historyTaskRecords(day),timed=[],untimed=[];for(const l of logs){let p=historyPlacement(l,b);if(p){let cat=Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?l.cat:6;timed.push({start:p.start,end:p.end,kind:p.kind,sessionSpan:p.sessionSpan,fixed:!!l.calendarKey,foldKey:l.calendarKey||'task-record:'+l.id,cat,completed:true,html:historyTaskContent(l,true),node:/^[a-z0-9]+$/.test(l.id||'')?'<button type="button" class="agenda-node-action node-completed" aria-label="查看任务详情" onclick="completionDetail(\''+l.id+'\')"><span class="agenda-node">'+(Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?timelineGlyph(l.cat):'•')+'</span></button>':Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?undefined:'<span class="agenda-node">•</span>'})}else untimed.push(l)}const extra=agendaRecordedActivities(day,new Set(logs.map(l=>l.taskId).filter(Boolean)));timed.push(...extra.timed);let summary=logs.length||extra.timed.length||extra.untimed.length||j.wake||state.rhythm.days[day]||state.log.some(l=>l.date===day)?historyJourneySummary(day):'<p class="agenda-empty">这一天暂无记录。</p>';let w={...dailyJourneyWindow(day),closed:true},rows='';if(timed.length||energyEventTimelineRows(b,Date.now()).length){rows=agendaTimelineRows(timed,b,false,Date.now(),w);}else if(j.wake){rows='<div class="agenda-timeline" data-axis-mode="past">'+journeyTimelineMarker('wake',j.wake,day)+(j.sleep?journeyTimelineMarker('sleep',(j.next?'次日 ':'')+j.sleep,day):'')+'</div>'}return '<section class="history-journey"><div class="agenda-heading"><h2>'+esc(planningDateLabel(day))+' · 历史回顾</h2><button type="button" class="ghost" onclick="openHistoryTaskBackfill(\''+esc(day)+'\')">＋ 补录任务</button></div>'+summary+(rows?'<section class="agenda-section"><div class="agenda-heading"><h2>历史时间线</h2></div>'+rows+'</section>':'')+(untimed.length||extra.untimed.length?'<section class="agenda-section"><div class="agenda-heading"><h2>未记录具体时间</h2><span>'+(untimed.length+extra.untimed.length)+' 项</span></div><div class="agenda-list history-untimed">'+untimed.map(l=>'<div class="agenda-flex-row" '+(Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?'data-element="'+l.cat+'"':'')+'><span class="agenda-flex-icon" aria-hidden="true">'+(Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?timelineGlyph(l.cat):'•')+'</span>'+historyTaskContent(l)+'</div>').join('')+agendaUntimedActivityRows(extra.untimed)+'</div></section>':'')+historicalPlanMarkup(day)+'</section>'}

/* V0.14: planned schedule, pending actual placement and settled actual placement are independent. */
function planSnapshot(t,day=date()){const archived=day!==effectivePlanDay(t)&&taskArchivedPlan(t,day);if(archived)return {...archived.plan};let pd=recurring(t)?day:effectivePlanDay(t)||(!t.planInbox?day:'');let start=pd?localPlanStart(t,pd):null,m=plannedMinutes(t,pd||day),end=Number.isFinite(start)?t.planTime===undefined&&Number.isFinite(t.scheduledEnd)?t.scheduledEnd:m==null?null:start+m*60000:null;return {day:pd,start:Number.isFinite(start)?start:null,end,minutes:m}}
function validActualPlacement(p,day,minutes,now=Date.now()){if(!p||!validPlanDay(day)||!Number.isInteger(minutes)||minutes<0||minutes>1440||!Number.isFinite(p.start)||!Number.isFinite(p.end))return false;let b=LifeCalendar.bounds(new Date(day+'T12:00:00'));return p.start>=b.start&&p.start<b.end&&p.end>=p.start&&p.end<=b.end&&p.end<=now&&(p.kind==='focus'?minutes>0&&Math.floor((p.end-p.start)/60000)===minutes:p.end-p.start===minutes*60000)}
function recordedActual(l){if(!l)return null;let p=l.actualPlacement===undefined&&l.agendaPlacement?.kind==='backfill'?l.agendaPlacement:l.actualPlacement;return validActualPlacement(p,l.date,l.minutes)?p:null}
function anyPendingActual(t){let day=t.actualDraft?.day||t.backfillPlacement?.day;return validPlanDay(day)&&day<=date()?pendingActual(t,day):null}
// Imported calendar instances retain their original planned day unless explicitly rescheduled.
function calendarCompletionDay(t){if(!t?.calendarKey)return null;const day=effectivePlanDay(t)||t.scheduledDay;return validPlanDay(day)&&day<=date()?day:null}
function pendingCompletionDay(t){return anyPendingActual(t)?.day||calendarCompletionDay(t)||date()}
// A completion belongs to one local calendar date, independently of when it is entered.
function taskCompletionAllowed(t,day=date()){
 if(!t||isTaskGroup(t)||!validPlanDay(day)||day>date())return false;
 const pending=anyPendingActual(t),historical=day<date();
 if(pending&&pending.day!==day)return false;
 const calendarDay=calendarCompletionDay(t);
 if(!pending&&t.calendarKey&&(calendarDay?day!==calendarDay:historical))return false;
 if(historical&&!pending&&(t.reminderKey||focusLocked()&&state.timer.task===t.id))return false;
 if(t.calendarKey&&state.log.some(l=>l.calendarKey===t.calendarKey))return false;
 if(!scheduledToday(t,day))return false;
 if(recurring(t))return t.done!==day&&!state.log.some(l=>l.type==='task'&&l.taskId===t.id&&l.date===day);
 return !t.done&&!state.log.some(l=>l.type==='task'&&l.taskId===t.id&&validPlanDay(l.date));
}
function taskCompletionDayDraft(t,day){const d=correctionDraft(t);return d.completionDay&&d.completionDay!==day||recurring(t)&&day!==date()?{}:d}
function historyBackfillTasks(day){return day<date()&&validPlanDay(day)?state.tasks.filter(t=>!anyPendingActual(t)&&taskCompletionAllowed(t,day)).sort((a,b)=>Number(!!b.calendarKey)-Number(!!a.calendarKey)):[]}
function openHistoryTaskBackfill(day){
 if(!validPlanDay(day)||day>=date())return false;
 const tasks=historyBackfillTasks(day);modal('补录任务','<p>'+esc(day)+'</p>'+(tasks.length?'<form id="history-task-backfill"><label class="field">选择已有任务<select name="task" required><option value="">请选择任务</option>'+tasks.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+(t.calendarKey?' · '+esc(calendarSourceLabel(t)):recurring(t)?' · '+esc(repeatLabel(t)):'')+'</option>').join('')+'</select></label><button type="submit" class="primary full">填写完成记录</button></form>':'<p class="muted">这一天没有可补录的未完成任务。</p>'));
 if(tasks.length)el('history-task-backfill').onsubmit=e=>{e.preventDefault();const id=e.target.elements.task.value;if(!historyBackfillTasks(day).some(t=>t.id===id)){toast('此任务已变化，请重新选择。');return}taskCompletionForm(id,false,day)};return true;
}
function changeTaskCompletionDate(id,input){const f=input.form,day=input.value,old=f.dataset.completionDay,t=state.tasks.find(x=>x.id===id);if(!taskCompletionAllowed(t,day)){input.value=old;toast('该日期不可补录，任务可能已完成或不在重复计划内。');return false}if(day===old)return true;return taskCompletionForm(id,false,day)}

function pastPendingSection(day=null){let list=state.tasks.filter(t=>!done(t)&&!recurring(t)&&anyPendingActual(t)?.day<date()&&(!day||anyPendingActual(t).day===day));return list.length?'<section class="card"><strong>待确认补录 · '+list.length+' 项</strong>'+list.map(t=>{let p=anyPendingActual(t);return '<div class="statline"><div class="grow"><strong>'+esc(t.name)+'</strong><small>'+esc(p.day)+' · '+esc(actualRangeLabel(p))+'</small></div><button type="button" onclick="taskCompletionForm(\''+t.id+'\')">确认完成</button></div>'}).join('')+'</section>':''}
function pendingActual(t,day=date()){let p=t.actualDraft;if(p?.day===day&&validActualPlacement(p,day,p.minutes))return p;let q=t.backfillPlacement;if(q?.day===day&&validPlanTime(q.time)&&Number.isInteger(q.minutes)){let start=+new Date(day+'T'+q.time+':00'),v={day,start,end:start+q.minutes*60000,minutes:q.minutes,kind:'backfill'};if(validActualPlacement(v,day,v.minutes))return v}return null}
function displayedPlacement(t,day=date(),future=false){if(!future){let l=completionRecord(t),actual=recordedActual(l);if(actual)return {...actual,kind:actual.kind||'actual'};let p=!done(t)?pendingActual(t,day):null;if(p)return p;if(l){let focusPlacement=linkedTaskFocusPlacement(t.id,l.date,l.minutes);if(focusPlacement)return focusPlacement;if(agendaFocusMinutes(t.id,l.date)>0)return null;let b=LifeCalendar.bounds(new Date(day+'T12:00:00')),snap=historyPlanPlacement(l,b);if(snap)return snap;if(l.planSnapshot||l.actualPlacement!==undefined)return null}}let start=localPlanStart(t,day),m=plannedMinutes(t,day);return Number.isFinite(start)?{start,end:m==null?null:t.planTime===undefined&&Number.isFinite(t.scheduledEnd)?t.scheduledEnd:start+m*60000,kind:'plan'}:null}
function historyPlanPlacement(l,b){let p=l.planSnapshot?l.planSnapshot.day===l.date?{...l.planSnapshot,kind:'plan'}:null:l.agendaPlacement?.kind==='plan'?l.agendaPlacement:null;if(!p||!Number.isFinite(p.start)||p.start>=b.end||p.end!==null&&(!Number.isFinite(p.end)||p.end<p.start||p.end<b.start))return null;return {...p,start:Math.max(b.start,p.start),end:p.end===null?null:Math.min(b.end,p.end)}}
function actualRangeLabel(p){const label=n=>p.kind==='focus'?new Date(n).toTimeString().slice(0,8):clockLabel(n);return p&&Number.isFinite(p.start)?label(p.start)+' – '+(p.end===null?'待定':label(p.end)):''}
function compactActualDuration(minutes){if(!Number.isInteger(minutes)||minutes<0||minutes>1440)return '—';let h=Math.floor(minutes/60),m=minutes%60;return h?h+'h'+(m?' '+m+'m':''):m+'m'}
function exactCompletionPlanMinutes(plan,day){if(plan?.day!==day||!Number.isFinite(plan.start)||!Number.isFinite(plan.end))return null;let m=(plan.end-plan.start)/60000;return validActualPlacement(plan,day,m,Infinity)?m:null}
function completionTimeFields(day,plan,actual,minutes,mode,formId){let raw=actual?.kind==='focus'&&validActualPlacement(actual,day,minutes)?actual:null;let planMinutes=exactCompletionPlanMinutes(plan,day),canPlan=planMinutes!==null,p=actual||null,m=mode||'unknown';if(m==='plan'&&!canPlan)m='unknown';if(m==='plan')minutes=planMinutes;let start=p&&!raw?new Date(p.start).toTimeString().slice(0,5):'',end=p&&!raw?new Date(p.end).toTimeString().slice(0,5):'';return '<section class="completion-time"'+(raw?' data-focus-start="'+raw.start+'" data-focus-end="'+raw.end+'" data-focus-minutes="'+minutes+'"':'')+'><fieldset class="actual-time-modes" aria-label="实际发生时间"><legend>实际发生时间</legend>'+[...(raw?[['focus','按专注']]:[]),['plan','按计划'],['custom','自定义'],['unknown','仅记时长']].map(([v,n])=>'<label><input type="radio" name="timeMode" value="'+v+'" '+(m===v?'checked':'')+' '+(v==='plan'&&!canPlan?'disabled':'')+' onchange="actualTimeModeChanged(this.form)"><span>'+n+'</span></label>').join('')+'</fieldset>'+(raw?'<p class="muted actual-plan-note" data-actual-focus '+(m==='focus'?'':'hidden')+'><span>'+esc(actualRangeLabel(raw))+'</span><span>专注 '+minutes+' 分钟</span></p>':'')+'<p class="muted actual-plan-note" data-actual-plan '+(m==='plan'?'':'hidden')+'><span>'+esc(canPlan?actualRangeLabel(plan):'')+'</span><span>'+(canPlan?planMinutes+' 分钟':'')+'</span></p><div class="actual-time-grid" data-actual-custom '+(m==='custom'?'':'hidden')+'><label class="field">实际开始<input type="time" name="actualStart" aria-label="实际开始时间" value="'+esc(start)+'" '+(m==='custom'?'required':'disabled')+' oninput="actualTimeChanged(this.form)"></label><div class="actual-duration-middle" data-actual-duration '+(m==='custom'?'':'hidden')+'><span class="actual-duration-spacer" aria-hidden="true"></span><div class="actual-duration-arrow"><strong data-actual-duration-value aria-label="实际时长" aria-live="polite">'+(p&&validActualPlacement(p,day,minutes)?compactActualDuration(minutes):'—')+'</strong><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><label class="field">实际结束<input type="time" name="actualEnd" aria-label="实际结束时间" value="'+esc(end)+'" '+(m==='custom'?'required':'disabled')+' oninput="actualTimeChanged(this.form)"></label></div><label class="field actual-minutes-inline" data-actual-minutes '+(m==='unknown'?'':'hidden')+'><span>实际时长</span><input name="minutes" type="number" min="0" max="1440" step="1" value="'+(minutes??'')+'" '+(m!=='unknown'?'readonly':'')+' aria-label="实际时长（分钟）" inputmode="numeric" placeholder="—" oninput="actualTimeChanged(this.form)" required><small>分钟</small></label><p class="muted actual-time-error" data-actual-error hidden role="status"></p></section>'}
function actualTimeFormPlan(f){if(f.id==='correctionform'){let l=correctionRecord(f.dataset.recordId);return l?.planSnapshot|| (l?.agendaPlacement?.kind==='plan'?{...l.agendaPlacement,day:l.date}:null)}let t=state.tasks.find(x=>x.id===f.dataset.taskId);return t?planSnapshot(t,actualTimeFormDay(f)):null}
function actualTimeFormDay(f){return f.id==='correctionform'?correctionRecord(f.dataset.recordId)?.date:validPlanDay(f.dataset.completionDay)?f.dataset.completionDay:date()}
function actualTimeRead(f,showError=true){let e=f.elements,mode=e.timeMode.value,day=actualTimeFormDay(f),m=e.minutes.value===''?NaN:Number(e.minutes.value),plan=actualTimeFormPlan(f),p=null,msg='';if(mode==='focus'){const raw=f.querySelector?.('.completion-time')?.dataset;m=Number(raw?.focusMinutes);p={start:Number(raw?.focusStart),end:Number(raw?.focusEnd),kind:'focus'};if(!validActualPlacement(p,day,m))msg='专注时间已不可用，请选择仅记时长。';else e.minutes.value=String(m)}else if(mode==='custom'){if(!validPlanTime(e.actualStart.value)||!validPlanTime(e.actualEnd.value)){msg='请选择实际起止时间。';e.minutes.value=''}else{let start=+new Date(day+'T'+e.actualStart.value+':00'),end=+new Date(day+'T'+e.actualEnd.value+':00');m=(end-start)/60000;p={start,end,kind:'actual'};if(m>=0&&Number.isInteger(m))e.minutes.value=String(m);else e.minutes.value=''}}else if(mode==='plan'){let planned=exactCompletionPlanMinutes(plan,day);if(planned===null){msg='没有完整的当天计划起止时间。';e.minutes.value=''}else{m=planned;e.minutes.value=String(m);p={start:plan.start,end:plan.end,kind:'actual'}}}if(!msg&&(!Number.isInteger(m)||m<0||m>1440))msg='请填写有效的实际时长。';if(!msg&&p&&!validActualPlacement(p,day,m))msg='实际时间不能晚于现在，结束不能早于开始，暂不支持跨日。';if(showError){let duration=f.querySelector?.('[data-actual-duration-value]');if(duration)duration.textContent=msg?'—':compactActualDuration(m);let el=f.querySelector?.('[data-actual-error]');if(el){el.hidden=!msg;el.textContent=msg}}return msg?null:{minutes:m,actualPlacement:p}}
function actualTimeModeChanged(f){let e=f.elements,mode=e.timeMode.value,custom=mode==='custom';f.querySelector('[data-actual-plan]').hidden=mode!=='plan';let focusNote=f.querySelector('[data-actual-focus]');if(focusNote)focusNote.hidden=mode!=='focus';f.querySelector('[data-actual-custom]').hidden=!custom;for(let v of [e.actualStart,e.actualEnd]){v.disabled=!custom;v.required=custom}e.minutes.readOnly=mode!=='unknown';f.querySelector('[data-actual-minutes]').hidden=mode!=='unknown';f.querySelector('[data-actual-duration]').hidden=!custom;actualTimeChanged(f)}
function actualTimeChanged(f){syncModalTimeControls(f);actualTimeRead(f);if(f.id==='correctionform')correctionPreview(f.dataset.recordId);else completionUpdate(f.dataset.taskId)}
function jumpToNow(){let target=document.querySelector?.('#today-journey-timeline .agenda-now-in-slot,#today-journey-timeline .agenda-marker.now');if(!target)target=el('today-journey-timeline');target?.scrollIntoView?.({block:'center',behavior:'smooth'})}

/* Fixed visible time boxes preserve the native, focusable form input. */
function syncTimeControl(input){let display=input.parentElement?.querySelector('[data-time-display]');if(!display)return;let value=validPlanTime(input.value)?input.value:'';display.textContent=value||'未设置';display.classList.toggle('time-control-placeholder',!value)}
function syncModalTimeControls(root=el('modal')){for(const input of root?.querySelectorAll?.('.time-control input[type="time"]')||[])syncTimeControl(input)}
function initModalTimeControls(root=el('modal')){if(typeof document.createElement!=='function')return;for(const input of root?.querySelectorAll?.('.sheet .field input[type="time"]')||[]){if(input.parentElement?.classList.contains('time-control'))continue;let shell=document.createElement('span'),display=document.createElement('span');shell.className='time-control';display.className='time-control-value';display.setAttribute('data-time-display','');display.setAttribute('aria-hidden','true');input.parentNode.insertBefore(shell,input);shell.append(display,input);input.addEventListener('input',()=>syncTimeControl(input));input.addEventListener('change',()=>syncTimeControl(input));syncTimeControl(input)}}


/* V0.17.7: optional untracked daily events, no task or reward settlement. */
function energyEventRows(day=date()){return state.log.filter(l=>l.type==='energy_event'&&l.date===day)}
// Name suggestions are a view of manual history, with independent persistent exclusions.
function nameSuggestionKey(name){return normalizeTaskName(name)}
function nameSuggestionExclusions(kind,s=state){const list=s.nameSuggestionHidden?.[kind];return Array.isArray(list)?list.filter(x=>typeof x==='string'):[]}
function nameSuggestionSet(kind,keys){state.nameSuggestionHidden={task:nameSuggestionExclusions('task'),energy:nameSuggestionExclusions('energy'),[kind]:[...new Set(keys.filter(Boolean))]}}
function nameSuggestionRestore(kind,name){const key=nameSuggestionKey(name),list=nameSuggestionExclusions(kind);if(list.includes(key))nameSuggestionSet(kind,list.filter(x=>x!==key))}
function nameSuggestionImported(row){return !!(row?.calendarKey||row?.reminderKey||row?.reminderFingerprint||row?.taskId&&(state.tasks.some(t=>t.id===row.taskId&&(t.calendarKey||t.reminderKey||t.reminderFingerprint))||(state.reminderImports||[]).some(r=>r.taskId===row.taskId)))}
function taskNameRows(){return [...state.tasks.filter(t=>!nameSuggestionImported(t)).map(t=>({...t,text:t.name,time:t.matchUpdatedAt||0})),...state.log.filter(l=>l.type==='task'&&!nameSuggestionImported(l))].sort((a,b)=>(b.time||0)-(a.time||0))}
function nameSuggestionRank(names,value,kind){const q=nameSuggestionKey(value),hidden=new Set(nameSuggestionExclusions(kind)),seen=new Set(),exact=[],prefix=[],contains=[];if(!q)return [];for(const raw of names){const name=String(raw||'').trim(),key=nameSuggestionKey(name);if(!key.includes(q)||seen.has(key)||hidden.has(key))continue;seen.add(key);if(key===q)exact.push(name);else if(q.length>1&&key.startsWith(q))prefix.push(name);else contains.push(name)}return [...exact,...prefix,...contains].slice(0,5)}
function taskNameSuggestions(value){return nameSuggestionRank(taskNameRows().map(t=>t.text),value,'task')}
function taskNameSuggestionData(name){const key=nameSuggestionKey(name),rows=taskNameRows().filter(r=>nameSuggestionKey(r.text)===key),row=rows[0],match=smartMatch(name),cat=match.cat,actual=state.log.filter(l=>l.type==='task'&&!nameSuggestionImported(l)&&nameSuggestionKey(l.text)===key&&l.cat===cat&&Number.isInteger(l.minutes)&&l.minutes>0).slice(0,5).map(l=>l.minutes).sort((a,b)=>a-b),i=Math.floor(actual.length/2),planned=rows.find(r=>Number.isInteger(r.minutes)&&r.minutes>0);return {name,cat,rewardType:match.rewardType,tags:cleanTags(row?.tags),minutes:actual.length?Math.round(actual.length%2?actual[i]:(actual[i-1]+actual[i])/2):planned?.minutes??match.minutes,source:actual.length?'最近 '+actual.length+' 次实际时长':'历史任务参考值'}}
function nameSuggestionRemove(kind,name){const key=nameSuggestionKey(name);if(!key)return false;nameSuggestionSet(kind,[...nameSuggestionExclusions(kind),key]);return save()}
function nameSuggestionClear(kind){if(!['task','energy'].includes(kind)||!confirm('清空此类名称联想？实际任务、能量事件和统计记录不会删除。'))return false;const names=kind==='task'?taskNameRows().map(t=>t.text):energyEventNames();nameSuggestionSet(kind,[...nameSuggestionExclusions(kind),...names.map(nameSuggestionKey)]);if(!save())return false;toast('已清空名称联想');return true}
function recordManagementView(){const rows=[['tags','标签管理','tagManager()'],['history','名称联想','nameSuggestionManager()'],['sparkles','智能匹配规则','smartRulesForm()'],['check','任务分类检查','taskClassificationReview()']];return '<div class="record-management-links">'+rows.map(([icon,label,action])=>'<button type="button" onclick="'+action+'">'+recordManagementIcon(icon)+'<span>'+label+'</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>').join('')+'</div>'}
function recordManagementIcon(icon){const paths={tags:'<path d="M20 13 12 21 3 12V3h9l8 8a1.4 1.4 0 0 1 0 2Z"/><circle cx="7.5" cy="7.5" r="1"/>',history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2"/>',sparkles:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 2v4m-2-2h4"/>',check:'<path d="M9 6h11M9 12h11M9 18h11M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2"/>'};return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[icon]+'</svg>'}
let nameManagerKind='task',nameManagerQuery='';
function nameManagerNames(kind,query=''){const names=kind==='task'?taskNameRows().map(t=>t.text):energyEventNames(),hidden=new Set(nameSuggestionExclusions(kind)),seen=new Set(),q=nameSuggestionKey(query);return names.map(n=>String(n||'').trim()).filter(n=>{const k=nameSuggestionKey(n);if(!k||hidden.has(k)||seen.has(k))return false;seen.add(k);return !q||k.includes(q)})}
function nameManagerList(kind,query=''){const names=nameManagerNames(kind,query);return names.map(n=>'<div class="name-manager-row"><span>'+esc(n)+'</span><button type="button" aria-label="移除联想 '+esc(n)+'" data-name="'+esc(n)+'" onclick="nameManagerRemove(this)">×</button></div>').join('')||'<p class="journal-empty">'+(query?'没有匹配的名称':'暂无名称联想')+'</p>'}
function nameManagerRefresh(value){nameManagerQuery=String(value||'').slice(0,100);const names=nameManagerNames(nameManagerKind,nameManagerQuery);el('name-manager-list').innerHTML=nameManagerList(nameManagerKind,nameManagerQuery);el('name-manager-count').textContent=names.length+' 个名称';el('name-manager-clear').disabled=!nameManagerNames(nameManagerKind).length}
function nameManagerRemove(button){if(nameSuggestionRemove(nameManagerKind,button.dataset.name))nameManagerRefresh(nameManagerQuery)}
function nameManagerClear(){if(nameSuggestionClear(nameManagerKind))nameManagerRefresh(nameManagerQuery)}
function nameSuggestionManager(kind=nameManagerKind){if(!['task','energy'].includes(kind))return;if(kind!==nameManagerKind)nameManagerQuery='';nameManagerKind=kind;const names=nameManagerNames(kind,nameManagerQuery);modal('名称联想','<div class="tag-manager"><div class="name-manager-tabs" role="group" aria-label="联想类型">'+[['task','任务'],['energy','能量']].map(([key,label])=>'<button type="button" aria-pressed="'+(kind===key)+'" onclick="nameSuggestionManager(\''+key+'\')">'+label+'</button>').join('')+'</div><label class="journal-search-field">'+journalIcon('search')+'<input type="search" maxlength="100" value="'+esc(nameManagerQuery)+'" placeholder="搜索名称" aria-label="搜索名称" autocomplete="off" oninput="nameManagerRefresh(this.value)"></label><div class="name-manager-toolbar"><small id="name-manager-count">'+names.length+' 个名称</small><button id="name-manager-clear" type="button" class="ghost" onclick="nameManagerClear()" '+(!nameManagerNames(kind).length?'disabled':'')+'>清空联想</button></div><div id="name-manager-list" class="tag-manager-list">'+nameManagerList(kind,nameManagerQuery)+'</div><p class="muted">移除名称不影响原始记录；主动新建同名记录后重新收录。</p></div>','tag-manager-sheet')}
function nameSuggestionRemoveButton(button,kind){if(!nameSuggestionRemove(kind,button.dataset.name))return;const input=el(kind==='task'?'task-name-input':'energy-event-name-input');if(input){if(kind==='task')taskNameSuggest(input);else energyEventSuggest(input)}}
function nameSuggestionRow(kind,name,i,detail=''){const choose=kind==='task'?'taskNameChooseSuggestion':'energyEventChooseSuggestion';return '<div class="name-suggestion-row"><button type="button" class="name-suggestion-pick" role="option" aria-selected="false" tabindex="-1" id="'+kind+'-name-suggestion-'+i+'" data-name="'+esc(name)+'" onpointerdown="event.preventDefault()" onclick="'+choose+'(this)"><span>'+esc(name)+'</span>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</button><button type="button" class="name-suggestion-remove" tabindex="-1" aria-label="移除联想 '+esc(name)+'" data-name="'+esc(name)+'" onpointerdown="event.preventDefault()" onclick="nameSuggestionRemoveButton(this,\''+kind+'\')">×</button></div>'}
function taskNameField(label,name='',quick=false,action=''){return '<div class="field task-name-field"><div class="task-name-heading"><label for="task-name-input">'+esc(label)+'</label>'+action+'</div><div class="energy-event-name-wrap"><input id="task-name-input" name="name" maxlength="100" required value="'+esc(name)+'" placeholder="输入任务名称" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="task-name-suggestions" oninput="taskNameInput(this,event)" oncompositionend="taskNameInput(this,event)" onblur="taskNameHideSuggestions(this)" onkeydown="taskNameSuggestionKey(this,event)"><div id="task-name-suggestions" class="energy-event-suggestions" role="listbox" aria-label="历史任务" hidden></div></div></div>'}
function taskNameHideSuggestions(input){const menu=el('task-name-suggestions');if(!menu)return;menu.hidden=true;menu.innerHTML='';input.setAttribute('aria-expanded','false');input.removeAttribute?.('aria-activedescendant');input.dataset.suggestionIndex='-1'}
function taskNameSuggest(input){const menu=el('task-name-suggestions'),names=taskNameSuggestions(input.value);if(!menu)return;if(!names.length){taskNameHideSuggestions(input);return}input.dataset.suggestionIndex='-1';input.removeAttribute?.('aria-activedescendant');menu.innerHTML=names.map((n,i)=>nameSuggestionRow('task',n,i,taskNameSuggestionData(n).minutes+' 分')).join('');menu.hidden=false;input.setAttribute('aria-expanded','true')}
function taskNameInput(input,event){if(!event?.isComposing){if(autoTaskDuration(input.form))refreshPlanningUI(input.form);if(input.form.id==='quicktask')quickTaskPreview(true);else previewReward();refreshTagEditor(input.form)}taskNameSuggest(input)}
function taskNameChooseSuggestion(button){const input=el('task-name-input'),f=input?.form;if(!f)return;const d=taskNameSuggestionData(button.dataset?.name||button.textContent);input.value=d.name;if(f.id==='quicktask'){quickMatchSelection(d.name);quickMatchState.cat=d.cat;quickMatchState.rewardType=d.rewardType}else if(f.elements.cat){f.elements.cat.value=d.cat;if(f.elements.rewardType)f.elements.rewardType.value=d.rewardType}if(f.elements.tags)f.elements.tags.value=JSON.stringify(d.tags);if(f.elements.tagQuery)f.elements.tagQuery.value='';if(f.elements.minutes&&(f.elements.minutes.dataset?.durationAuto==='1'||f.elements.minutes.dataset?.durationAuto===undefined)){f.elements.minutes.value=d.minutes;durationInputChanged(f,'smart');const n=f.querySelector?.('[data-duration-note]');if(n)n.textContent='参考：'+d.source}refreshTagEditor(f);if(f.id==='quicktask')quickTaskPreview(false);else previewReward();taskNameHideSuggestions(input)}
function taskNameSuggestionKey(input,event){if(event.isComposing||event.keyCode===229)return;const menu=el('task-name-suggestions');if(!menu||menu.hidden)return;if(event.key==='Escape'){event.preventDefault();taskNameHideSuggestions(input);return}const options=Array.from(menu.querySelectorAll('[role="option"]'));if(!options.length)return;let index=Number(input.dataset.suggestionIndex??-1);if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();index=event.key==='ArrowDown'?(index+1)%options.length:index<0?options.length-1:(index-1+options.length)%options.length;input.dataset.suggestionIndex=String(index);options.forEach((o,i)=>o.setAttribute('aria-selected',String(i===index)));input.setAttribute('aria-activedescendant',options[index].id);options[index].scrollIntoView?.({block:'nearest'});return}if(event.key==='Enter'&&index>=0&&options[index]){event.preventDefault();taskNameChooseSuggestion(options[index])}}
function energyEventNames(){return [...new Set(state.log.filter(l=>l.type==='energy_event').sort((a,b)=>(b.recordedAt??b.time??0)-(a.recordedAt??a.time??0)).map(l=>String(l.text||'').trim()).filter(Boolean))]}
function energyEventSuggestions(value){return nameSuggestionRank(energyEventNames(),value,'energy')}
function energyEventHideSuggestions(input){
 const menu=el('energy-event-suggestions');if(!menu)return;
 menu.hidden=true;menu.innerHTML='';input.setAttribute('aria-expanded','false');input.removeAttribute?.('aria-activedescendant');input.dataset.suggestionIndex='-1';
}
function energyEventSuggest(input,event){
 // IME input can contain already committed Chinese characters even during composition.
 // Match the visible text on every input; only update linked behaviors after composition.
 if(!event?.isComposing){energyEventSyncBehaviors(input);journeyEventSync(input);energyEventSyncElement(input.form)}
 const menu=el('energy-event-suggestions'),names=energyEventSuggestions(input.value);
 if(!names.length){energyEventHideSuggestions(input);return}
 input.dataset.suggestionIndex='-1';input.removeAttribute?.('aria-activedescendant');
 menu.innerHTML=names.map((n,i)=>nameSuggestionRow('energy',n,i)).join('');
 menu.hidden=false;input.setAttribute('aria-expanded','true');
}
function energyEventChooseSuggestion(button){
 const input=el('energy-event-name-input');input.value=button.dataset?.name||button.textContent;energyEventSyncBehaviors(input);journeyEventSync(input);energyEventSyncElement(input.form);energyEventHideSuggestions(input);
}
function energyEventSuggestionKey(input,event){
 if(event.isComposing||event.keyCode===229)return;
 const menu=el('energy-event-suggestions');if(menu.hidden)return;
 if(event.key==='Escape'){event.preventDefault();energyEventHideSuggestions(input);return}
 const options=Array.from(menu.querySelectorAll('[role="option"]'));if(!options.length)return;
 let index=Number(input.dataset.suggestionIndex??-1);
 if(event.key==='ArrowDown'||event.key==='ArrowUp'){
  event.preventDefault();index=event.key==='ArrowDown'?(index+1)%options.length:index<0?options.length-1:(index-1+options.length)%options.length;
  input.dataset.suggestionIndex=String(index);options.forEach((o,i)=>o.setAttribute('aria-selected',String(i===index)));input.setAttribute('aria-activedescendant',options[index].id);options[index].scrollIntoView?.({block:'nearest'});return;
 }
 if(event.key==='Enter'&&index>=0&&options[index]){event.preventDefault();energyEventChooseSuggestion(options[index])}
}
// Feeling-to-EP mapping is independent of task duration.
const energyEventFeelings=[
 ['deep-recovery',2,'明显恢复精力，重新有活力',5,'充能'],
 ['light-recovery',1,'放松了一些，比之前更有精神',2,'放松'],
 ['neutral',0,'没有明显的精力变化',0,'平稳'],
 ['light-drain',-1,'有一点累，不影响接下来的事情',-1,'微累'],
 ['medium-drain',-2,'明显疲惫，想休息一下',-3,'疲惫'],
 ['heavy-drain',-3,'身心俱疲，不太想继续做其他事情',-5,'耗竭']
].map(([key,level,description,ep,short])=>{const [icon,...label]=completionFeelings.find(x=>x[0]===level)[1].split(' ');return [key,icon,label.join(' '),description,ep,short]});
function energyEventFeelingValue(feeling,amount){
 const preset=energyEventFeelings.find(x=>x[0]===feeling);
 if(preset)return preset[4];
 if(feeling!=='custom'||amount==null||String(amount).trim()==='')return null;
 const n=Number(amount);return Number.isFinite(n)&&Math.abs(n)<=200&&epRound(n)!==0?epRound(n):null;
}
function energyEventFeelingChoice(old){
 if(!old)return '';
 if(old.energyFeeling==='custom')return 'custom';
 const preset=energyEventFeelings.find(x=>x[0]===old.energyFeeling)||energyEventFeelings.find(x=>x[4]===old.energy);
 return preset?preset[0]:'custom';
}
// Reuse the visible calendar placements, including completed and historical fixed schedules.
function energyEventFixedIntervals(day){
 if(!validPlanDay(day))return [];
 const b=LifeCalendar.bounds(new Date(day+'T12:00:00'));
 const items=day===date()?agendaDayData(day).timed:historyTaskRecords(day).filter(l=>l.calendarKey).map(l=>({...historyPlacement(l,b),fixed:true}));
 return agendaSegments(items,b).filter(r=>r.kind==='task'&&r.item.fixed&&Number.isFinite(r.end)&&r.end>r.start);
}
function energyEventFixedAt(day,time){return Number.isFinite(time)&&energyEventFixedIntervals(day).some(r=>r.start<=time&&time<r.end)}
// Calendar placement controls presentation, not validity.
function energyEventFixedPeriodBlocked(day,start,end,old=null){return false}
function energyEventElement(value){return /^[0-6]$/.test(String(value??''))?Number(value):null}
function energyEventRememberedElement(name){
 const key=nameSuggestionKey(name);if(!key)return null;
 const recent=state.log.filter(l=>l.type==='energy_event'&&!l.energyFeedbackOnly&&energyEventDuration(l)>0&&energyEventElement(l.cat)!==null&&nameSuggestionKey(l.text)===key).sort((a,b)=>(b.recordedAt??b.time??0)-(a.recordedAt??a.time??0))[0];
 return energyEventElement(recent?.cat);
}
function energyEventActivityMatch(name,cat=null){
 if(!nameSuggestionKey(name))return {cat,rewardType:''};
 const match=rememberedTaskMatch(name)||historicalActivityMatch(name),rule=keywordMatch(name);
 cat=cat??match?.cat??energyEventRememberedElement(name)??rule?.cat??null;
 const type=match?.rewardType||rule?.rewardType||(cat!==null?inferLegacyRewardType({name,cat}):state.matchFallback.rewardType);
 return {cat,rewardType:activityTypes().some(t=>t[0]===type)?type:''};
}
function energyEventTypeVisibility(form){
 const f=form?.elements;if(!f?.energyActivityType)return;
 const enabled=f.eventMode.value==='period'&&!f.feedbackOnly?.checked;
 f.energyActivityType.disabled=!enabled;
 const label=el('energy-event-activity-type'),group=el('energy-event-element');
 if(label)label.hidden=!enabled;if(group)group.classList?.toggle('has-activity-type',enabled);
}
function energyEventActivityChanged(form){if(form?.dataset){form.dataset.elementName=nameSuggestionKey(form.elements.event.value);form.dataset.activityTouched='1'}}
function energyEventSyncElement(form){
 const f=form?.elements;if(!f?.energyCat||!f.event||form.dataset?.editing==='1')return;
 const key=nameSuggestionKey(f.event.value);
 if(form.dataset.elementName!==key){form.dataset.elementName=key;form.dataset.elementTouched='';form.dataset.activityTouched='';}
 if(f.eventMode?.value!=='period')return;
 if(!f.energyActivityType){if(form.dataset.elementTouched!=='1')f.energyCat.value=String(energyEventRememberedElement(f.event.value)??'');return}
 const match=energyEventActivityMatch(f.event.value,form.dataset.elementTouched==='1'?energyEventElement(f.energyCat.value):null);
 if(form.dataset.elementTouched!=='1')f.energyCat.value=String(match.cat??'');
 if(form.dataset.activityTouched!=='1')f.energyActivityType.value=match.rewardType;
}
function energyEventElementChanged(form){if(form?.dataset){form.dataset.elementName=nameSuggestionKey(form.elements.event.value);form.dataset.elementTouched='1';if(form.elements.energyActivityType&&form.dataset.activityTouched!=='1'&&form.dataset.editing!=='1')energyEventSyncElement(form)}}
function energyEventElementMarkup(old,period){
 const cat=energyEventElement(old?.cat),enabled=period&&!old?.energyFeedbackOnly;
 const type=period&&old?.text?(activityTypes().some(t=>t[0]===old.activityType)?old.activityType:energyEventActivityMatch(old.text,cat).rewardType):'';
 return '<div id="energy-event-element" '+(period?'':'hidden')+' class="energy-event-classification'+(enabled?' has-activity-type':'')+'"><label class="field">所属元素<select name="energyCat" aria-label="所属元素" onchange="energyEventElementChanged(this.form)" '+(period?'':'disabled')+'><option value="">未选择</option>'+opts(cat)+'</select></label><label class="field" id="energy-event-activity-type" '+(enabled?'':'hidden')+'>活动类型<select name="energyActivityType" aria-label="活动类型" onchange="energyEventActivityChanged(this.form)" '+(enabled?'':'disabled')+'><option value="">未选择</option>'+activityTypes().map(t=>'<option value="'+esc(t[0])+'" '+(t[0]===type?'selected':'')+'>'+esc(t[1])+'</option>').join('')+'</select></label></div>';
}
function energyEventFeedbackMarkup(old,period){return '<label id="energy-event-feedback-only" class="energy-feedback-only" '+(period?'':'hidden')+'><input type="checkbox" name="feedbackOnly" '+(old?.energyFeedbackOnly?'checked ':'')+(period?'':'disabled ')+'onchange="energyEventRefreshDuration(this.form)"><span>仅补充能量反馈<small>已有任务或专注记录时使用，不重复累计投入、旅程或行为；EP仍为本次额外变化。</small></span></label>'}
function energyEventPut(id,day,name,energy,feeling='custom',eventTime=null,startTime=undefined,note=undefined,behaviorIds=undefined,linkedJourneyId=undefined,linkedJourneyQuantity=undefined,element=undefined,reestimate=false,feedbackOnly=undefined,activityType=undefined,rememberMatch=false){
 name=String(name??'').trim();let value=energyEventFeelingValue(feeling,energy);
 if(!/^[a-z0-9]+$/.test(id||'')||!validPlanDay(day)||day>date()||!name||name.length>100||value===null)return false;
 const old=state.log.find(l=>l.id===id);
 if(old&&(old.type!=='energy_event'||old.date!==day))return false;
 const time=eventTime===null?(old?.time??Date.now()):energyEventTimeValue(day,eventTime,old);
 if(!Number.isFinite(time)||time>Date.now()||date(time)!==day)return false;
 const started=startTime===undefined?(energyEventStart(old)??null):startTime===null?null:energyEventTimeValue(day,startTime,Number.isFinite(old?.energyStartedAt)?{time:old.energyStartedAt}:null);
 if(startTime!==undefined&&startTime!==null&&started===null||started!==null&&(!Number.isFinite(started)||date(started)!==day||Math.floor(started/60000)>=Math.floor(time/60000)))return false;
 if(started!==null&&energyEventFixedPeriodBlocked(day,started,time,old))return false;
 if(feeling!=='custom'){const sameFeeling=old&&energyEventFeelingChoice(old)===feeling;value=sameFeeling&&!reestimate?old.energy:nonlinearEnergy(value,started===null?null:Math.floor(time/60000)-Math.floor(started/60000));}
 const only=started!==null&&(feedbackOnly===undefined?old?.energyFeedbackOnly===true:feedbackOnly===true);
 const type=started!==null&&!only?(activityType===undefined?old?.activityType:activityType):undefined;
 if(type&&!activityTypes().some(t=>t[0]===type))return false;
 const link=linkedJourneyId===undefined?null:journeyLinkSpec(linkedJourneyId,linkedJourneyQuantity,day,old?.linkedJourneyId||'',old?.linkedJourneyMode);if(linkedJourneyId!==undefined&&!link)return false;const linkId=link?.linkedJourneyId??old?.linkedJourneyId;if(!only&&linkId&&started!==null&&(linkId!==old?.linkedJourneyId||started!==energyEventStart(old)||time!==old?.time)&&!journeyLinkConfirmOverlap(linkId,day,started,time,id))return false;
 const before=JSON.stringify(state);
 if(day===date()&&!state.rhythm.days[day])state.rhythm.days[day]={...dayRecord()};
 const v={id,text:name,type:'energy_event',date:day,time,recordedAt:old?.recordedAt??old?.time??Date.now(),energy:value,energyFeeling:feeling,energyStartedAt:started,energyFeedbackOnly:only,energyNote:energyEventNote(note===undefined?old?.energyNote:note),coins:0,xp:0};
 if(behaviorIds!==undefined)v.behaviorIds=energyEventBehaviorIds(behaviorIds,old);if(link)Object.assign(v,link)
 const cat=started===null?null:energyEventElement(element===undefined?old?.cat:element);if(cat!==null)v.cat=cat;
 if(type)v.activityType=type;
 if(old){Object.assign(old,v);if(cat===null)delete old.cat;if(!type)delete old.activityType;}else {state.log.unshift(v);nameSuggestionRestore('energy',name)}
 if(rememberMatch&&type&&cat!==null)rememberTaskMatch(name,cat,type);
 return saveStateOrRollback(before);
}
function energyEventBehaviorIds(value,old=null){
 const kept=new Set(Array.isArray(old?.behaviorIds)?old.behaviorIds:[]);
 return Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&state.behaviors.some(b=>b.id===id&&(!b.archived||kept.has(id)))))]:[];
}
function energyEventBehaviorDefaults(name,day=date(),old=null){
 if(Array.isArray(old?.behaviorIds))return energyEventBehaviorIds(old.behaviorIds,old);
 const key=blEnergyName(name);if(!key)return [];
 if(!old){const recent=state.log.filter(l=>l.type==='energy_event'&&Array.isArray(l.behaviorIds)&&blEnergyName(l.text)===key).sort((a,b)=>(b.recordedAt??b.time??0)-(a.recordedAt??a.time??0))[0];if(recent)return energyEventBehaviorIds(recent.behaviorIds).filter(id=>behaviorRecordMetric(behaviorById(id),day)!=='measurement');}
 return state.behaviors.filter(b=>!b.archived&&behaviorRecordMetric(b,day)!=='measurement'&&blRule(b,day)?.sources.includes('energy_event')&&blRule(b,day)?.energyNames?.includes(key)).map(b=>b.id);
}
function energyEventLinkPicker(kind,label,summary,body){
 return '<label class="energy-link-picker" data-energy-link="'+kind+'"><span class="energy-link-label">'+esc(label)+'</span><span class="energy-link-value" data-energy-link-value aria-hidden="true">'+esc(summary||'未选择')+'</span><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 6 3-3 3 3m-6 4 3 3 3-3"/></svg>'+body+'</label>';
}
function energyEventBehaviorMarkup(old=null,explicit=false,day=old?.date||date()){
 const items=state.behaviors.filter(b=>!b.archived&&behaviorRecordMetric(b,day)!=='measurement');if(!items.length)return '';
 const picked=explicit?energyEventBehaviorIds(old?.behaviorIds,old):energyEventBehaviorDefaults(old?.text||'',day,old);
 const summary=items.filter(b=>picked.includes(b.id)).map(b=>b.icon+' '+b.name).join('、');
 const body='<select class="energy-event-behaviors" name="behaviorIds" multiple aria-label="关联行为（可多选）" onchange="energyEventBehaviorChanged(this.form)">'+items.map(b=>'<option value="'+esc(b.id)+'"'+(picked.includes(b.id)?' selected':'')+'>'+esc(b.icon+' '+b.name)+'</option>').join('')+'</select>';
 return energyEventLinkPicker('behavior','关联行为',summary,body);
}
function energyEventBehaviorOptions(form){return Array.from(form?.elements?.behaviorIds?.options||form?.querySelectorAll?.('input[name="behaviorIds"]')||[])}
function energyEventBehaviorPicked(option){return option.selected??option.checked}
function energyEventBehaviorSummary(form){
 const summary=form?.querySelector?.('[data-energy-link="behavior"] [data-energy-link-value]');if(!summary)return;
 const selected=new Set(energyEventBehaviorOptions(form).filter(energyEventBehaviorPicked).map(b=>b.value));
 const value=state.behaviors.filter(b=>!b.archived&&selected.has(b.id)).map(b=>b.icon+' '+b.name).join('、');summary.textContent=value||'未选择';summary.title=value;energyEventLinkSummaryRefresh(form);
}
function energyEventBehaviorChanged(form){if(form?.dataset)form.dataset.behaviorTouched='1';energyEventBehaviorSummary(form)}
function energyEventSyncBehaviors(input){
 const form=input?.form;if(!form||form.dataset?.behaviorTouched==='1'||form.dataset?.editing==='1')return;
 const selected=energyEventBehaviorDefaults(input.value,form.dataset?.day||date());
 for(const option of energyEventBehaviorOptions(form)){if('selected' in option)option.selected=selected.includes(option.value);else option.checked=selected.includes(option.value)}
 energyEventBehaviorSummary(form);
}
function energyEventJourneyMarkup(id='',day=date(),qty='',planning=false){
 const eligible=state.journeys.filter(p=>journeyLinkProject(p.id,day,id)),p=eligible.find(p=>p.id===id),selected=p?.id||'',quantity=!!p&&journeyLinkUnit(p)==='quantity';
 if(!eligible.length)return energyEventLinkPicker('journey','关联旅程','','<select aria-label="关联旅程" disabled><option>暂无可关联旅程</option></select>');
 const options=[['','不关联旅程'],...eligible.map(x=>[x.id,x.name])];
 const body='<select name="linkedJourneyId" aria-label="关联旅程" data-previous-journey="'+esc(selected)+'" onchange="energyEventChooseJourney(this)">'+options.map(([v,name])=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select>';
 return energyEventLinkPicker('journey','关联旅程',p?.name,body)+(planning?'':'<label class="energy-link-quantity" data-journey-quantity '+(quantity?'':'hidden')+'><span>实际完成量</span><input name="linkedJourneyQuantity" aria-label="实际完成量" type="number" min="0" max="100000" step="0.01" value="'+esc(quantity?qty:'')+'" placeholder="选填" '+(quantity?'':'disabled')+'><small data-energy-journey-unit>'+esc(quantity?p.unit:'')+'</small></label><p class="muted energy-link-time-hint" data-energy-journey-time '+(p&&!quantity?'':'hidden')+'>自动累计实际活动时长。</p>');
}
function energyEventRefreshJourney(form){
 const field=form?.elements?.linkedJourneyId;if(!field)return;
 const p=jproject(field.value),quantity=!!p&&journeyLinkUnit(p)==='quantity',row=form.querySelector?.('[data-journey-quantity]'),input=form.elements.linkedJourneyQuantity,summary=form.querySelector?.('[data-energy-link="journey"] [data-energy-link-value]'),unit=form.querySelector?.('[data-energy-journey-unit]'),hint=form.querySelector?.('[data-energy-journey-time]');
 if(row)row.hidden=!quantity;if(input){input.disabled=!quantity;if(!quantity)input.value=''}if(unit)unit.textContent=quantity?p.unit:'';if(hint)hint.hidden=!p||quantity;
 if(summary){summary.textContent=p?.name||'未选择';summary.title=p?.name||''}if(field.dataset)field.dataset.previousJourney=field.value;energyEventLinkSummaryRefresh(form);
}
function energyEventChooseJourney(select){
 const form=select.form,field=form?.elements?.linkedJourneyId;if(!field)return;
 if(form.dataset)form.dataset.journeyTouched='1';
 if(field.dataset?.previousJourney!==field.value&&form.elements.linkedJourneyQuantity)form.elements.linkedJourneyQuantity.value='';
 energyEventRefreshJourney(form);
}
function energyEventLinkSummaryText(ids,journeyId,planning=false){
 const count=new Set(ids||[]).size,journey=jproject(journeyId);
 return [count?'行为 '+count:'',journey?(planning?journey.name:'旅程 1'):''].filter(Boolean).join(' · ')||'添加关联';
}
function energyEventLinkSummaryRefresh(form){
 const summary=form?.querySelector?.('[data-energy-link-summary]');if(!summary||form.querySelector?.('[data-energy-tag-panel]')?.tagName!=='DIV')return;
 const panel=form.querySelector('[data-energy-tag-panel]'),planning=panel?.dataset?.associationMode==='planning',task=state.tasks.find(t=>t.id===form.dataset?.taskId),old=planning?{behaviorIds:JSON.parse(panel.dataset.initialBehaviors||'[]'),linkedJourneyId:panel.dataset.initialJourney||''}:task?taskCompletionAssociations(task,form.dataset?.completionDay||date()):state.log.find(l=>l.type==='energy_event'&&l.id===form.dataset?.id),options=energyEventBehaviorOptions(form),archived=(old?.behaviorIds||[]).filter(id=>state.behaviors.some(b=>b.id===id&&b.archived)),ids=options.length?[...archived,...options.filter(energyEventBehaviorPicked).map(x=>x.value)]:old?.behaviorIds||[],journeyId=form.elements?.linkedJourneyId?.value??old?.linkedJourneyId??'';
 const value=energyEventLinkSummaryText(ids,journeyId,planning);summary.textContent=value;
 const entry=form.querySelector('[data-energy-link-entry]');if(entry)entry.setAttribute('data-linked',String(!!(ids.length||journeyId)));
 for(const button of form.querySelectorAll?.('[data-energy-tag]')||[]){const active=button.dataset.energyTag==='behavior'?ids.includes(button.dataset.id):journeyId===button.dataset.id;button.setAttribute('aria-pressed',String(active))}
 for(const count of form.querySelectorAll?.('[data-energy-tag-count]')||[]){const n=count.dataset.energyTagCount==='behavior'?new Set(ids).size:journeyId?1:0;count.textContent=n?' '+n:''}
}
function energyEventLinkToggle(form,open){
 const panel=form?.querySelector?.('[data-energy-tag-panel]'),entry=form?.querySelector?.('[data-energy-link-entry]');if(!panel||!entry)return;
 const next=open===undefined?panel.hidden:open;panel.hidden=!next;entry.setAttribute('aria-expanded',String(next));
}
function energyEventLinkTab(form,tab){
 if(!['behavior','journey'].includes(tab))return;
 for(const button of form.querySelectorAll('[data-energy-tag-tab]'))button.setAttribute('aria-pressed',String(button.dataset.energyTagTab===tab));
 for(const group of form.querySelectorAll('[data-energy-tag-group]'))group.hidden=group.dataset.energyTagGroup!==tab;
}
function energyEventTagChoose(button){
 const form=button.form,id=button.dataset.id;
 if(button.dataset.energyTag==='behavior'){
  const option=energyEventBehaviorOptions(form).find(x=>x.value===id);if(!option)return;option.selected=!option.selected;energyEventBehaviorChanged(form);
 }else{
  const field=form?.elements?.linkedJourneyId;if(!field)return;field.value=field.value===id?'':id;energyEventChooseJourney(field);
 }
}
function energyEventLinkSettings(old,day,note='',taskCompletion=false,planning=false){
 const ids=taskCompletion||planning?energyEventBehaviorIds(old?.behaviorIds,old):energyEventBehaviorDefaults(old?.text||'',day,old),journey=journeyLinkProject(old?.linkedJourneyId||'',day,old?.linkedJourneyId||''),journeyId=journey?.id||'',value=energyEventLinkSummaryText(ids,journeyId,planning);
 const behaviorMarkup=energyEventBehaviorMarkup(old,taskCompletion||planning,day),journeyMarkup=energyEventJourneyMarkup(journeyId,day,old?.linkedJourneyQuantity??'',planning);
 const split=journeyMarkup.indexOf('</label>')+8,journeyPicker=journeyMarkup.slice(0,split),journeyExtras=journeyMarkup.slice(split).replace('name="linkedJourneyQuantity"','name="linkedJourneyQuantity" oninvalid="energyEventLinkToggle(this.form,true);energyEventLinkTab(this.form,\'journey\')"');
 const tag=(kind,id,label,active)=>'<button type="button" class="energy-association-tag" data-energy-tag="'+kind+'" data-id="'+esc(id)+'" aria-pressed="'+active+'" onclick="energyEventTagChoose(this)">'+esc(label)+'</button>';
 const behaviors=state.behaviors.filter(b=>!b.archived&&behaviorRecordMetric(b,day)!=='measurement').map(b=>tag('behavior',b.id,b.icon+' '+b.name,ids.includes(b.id))).join(''),journeys=state.journeys.filter(p=>journeyLinkProject(p.id,day,journeyId)).map(p=>tag('journey',p.id,p.name,p.id===journeyId)).join('');
 const noteId=taskCompletion?'task-completion-note':'energy-event-note';
 const hasBehavior=!!(behaviors||ids.length),hasJourney=!!(journeys||journeyId),hasAssociation=hasBehavior||hasJourney;
 const entry='<button type="button" class="energy-association-entry" data-energy-link-entry data-linked="'+!!(ids.length||journeyId)+'" aria-expanded="false" aria-controls="energy-tag-panel" onclick="energyEventLinkToggle(this.form)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L11.6 6M14 11a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 18"/></svg><span data-energy-link-summary aria-live="polite">'+esc(value)+'</span></button>';
 const panel='<div hidden class="energy-link-native" aria-hidden="true">'+behaviorMarkup+journeyPicker+'</div><div id="energy-tag-panel" class="energy-tag-panel" data-energy-tag-panel '+(planning?'data-association-mode="planning" data-initial-behaviors="'+esc(JSON.stringify(ids))+'" data-initial-journey="'+esc(journeyId)+'" ':'')+'hidden><div class="energy-tag-tabs" role="group" aria-label="关联类型"><button type="button" data-energy-tag-tab="behavior" '+(hasBehavior?'':'hidden ')+'aria-pressed="'+hasBehavior+'" onclick="energyEventLinkTab(this.form,\'behavior\')">行为<span data-energy-tag-count="behavior">'+(ids.length?' '+ids.length:'')+'</span></button><button type="button" data-energy-tag-tab="journey" '+(hasJourney?'':'hidden ')+'aria-pressed="'+(!hasBehavior&&hasJourney)+'" onclick="energyEventLinkTab(this.form,\'journey\')">旅程<span data-energy-tag-count="journey">'+(journeyId?' 1':'')+'</span></button><button type="button" class="energy-tag-close" aria-label="收起关联设置" onclick="energyEventLinkToggle(this.form,false)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button></div><div class="energy-tag-scroll" data-energy-tag-group="behavior" '+(hasBehavior?'':'hidden')+'>'+(behaviors||'<small>暂无可关联行为</small>')+'</div><div data-energy-tag-group="journey" '+(hasBehavior||!hasJourney?'hidden':'')+'><div class="energy-tag-scroll">'+(journeys||'<small>暂无可关联旅程</small>')+'</div>'+journeyExtras+'</div></div>';
 if(planning)return (hasAssociation?'<div class="task-association-row"><span>关联设置 <small class="muted">选填</small></span>'+entry+'</div>':'')+panel;
 const textarea='<textarea id="'+noteId+'" name="'+(taskCompletion?'note':'energyNote')+'" rows="2" maxlength="'+(taskCompletion?10000:1000)+'" placeholder="'+(taskCompletion?'灵感、感受、疑问':'记录当时的身体感受、情绪或能量变化的原因……')+'">'+esc(note)+'</textarea>';
 const tools=hasAssociation?'<div class="energy-note-tools">'+entry+'</div>':'';
 if(taskCompletion)return '<div class="field energy-event-note-field"><label for="'+noteId+'">随手记 <small class="muted">选填</small></label><div class="energy-note-composer">'+textarea+tools+'</div></div>'+panel;
 return '<div class="field energy-event-note-field"><div class="energy-note-composer"><details class="energy-event-note-fold" '+(note?'open':'')+'><summary>具体感受 <small class="muted">选填</small></summary>'+textarea.replace('<textarea ','<textarea aria-label="具体感受" ')+'</details>'+tools+'</div></div>'+panel;
}
function taskLinkSettings(t={},day=date(),planning=false){
 if(planning)return energyEventLinkSettings(t,day,'',false,true);
 return '<section class="energy-link-settings"><div class="energy-link-heading"><strong>关联设置</strong><small>选填</small></div>'+(energyEventBehaviorMarkup(t,true,day)||energyEventLinkPicker('behavior','关联行为','','<select aria-label="关联行为" disabled><option>暂无可关联行为</option></select>'))+energyEventJourneyMarkup(t.linkedJourneyId||'',day,t.linkedJourneyQuantity??'',planning)+'</section>';
}
function taskBehaviorSelection(form,old={}){
 const boxes=energyEventBehaviorOptions(form);
 if(!boxes.length)return Array.isArray(old?.behaviorIds)?energyEventBehaviorIds(old.behaviorIds,old):undefined;
 const archived=(old?.behaviorIds||[]).filter(id=>state.behaviors.some(b=>b.id===id&&b.archived));
 return energyEventBehaviorIds([...archived,...boxes.filter(energyEventBehaviorPicked).map(x=>x.value)],old);
}
function taskLinkDraft(form,old={}){
 const ids=taskBehaviorSelection(form,old),field=form?.elements?.linkedJourneyId;
 const linkedJourneyId=field?journeyLinkProject(field.value,date(),old.linkedJourneyId||'')?.id||'':old.linkedJourneyId||'';
 const draft=old.completionDraft,changed=linkedJourneyId!==(old.linkedJourneyId||'')||form?.dataset?.journeyTouched==='1';
 let completionDraft;
 if(draft&&changed){completionDraft={...draft};for(const key of ['linkedJourneyId','linkedJourneyQuantity','linkedJourneyMode','journeyTemplateId'])delete completionDraft[key]}
 return {...(ids!==undefined?{behaviorIds:ids}:{}),linkedJourneyId,...(completionDraft?{completionDraft}:{})};
}
function taskCompletionJourneySelection(form,t,day,d=correctionDraft(t)){
 const field=form?.elements?.linkedJourneyId;
 if(form?.dataset?.journeyTouched==='1')return field?.value||'';
 return field?.value||journeyCompletionLinkDefault(t,day,d);
}
function taskCompletionAssociations(t,day,d=correctionDraft(t)){
 const ids=Array.isArray(d.behaviorIds)?energyEventBehaviorIds(d.behaviorIds,d):energyEventBehaviorIds(t.behaviorIds);
 return {...t,...d,behaviorIds:ids,linkedJourneyId:journeyCompletionLinkDefault(t,day,d)};
}
function energyEventFormBehaviors(form,old){
 if(!form?.querySelectorAll&&!form?.elements?.behaviorIds)return undefined;
 const boxes=energyEventBehaviorOptions(form);
 if(!boxes.length)return old?undefined:[];
 const archived=(old?.behaviorIds||[]).filter(id=>state.behaviors.some(b=>b.id===id&&b.archived));
 if(!old&&form.dataset?.behaviorTouched!=='1')return energyEventBehaviorDefaults(form.elements.event.value,form.dataset?.day||date());
 return [...new Set([...archived,...boxes.filter(energyEventBehaviorPicked).map(box=>box.value)])];
}
function energyEventNote(value){return typeof value==='string'?value.trim().slice(0,1000):''}
function energyEventFeelingMarkup(choice,old){
 const radio=(key,emoji,short,description)=>'<label class="energy-event-option"><input type="radio" name="feeling" value="'+key+'" '+(choice===key?'checked ':'')+'required aria-label="'+esc(short+'：'+description)+'" onchange="energyEventFeelingChanged(this.form)"><span><span class="energy-event-emoji" aria-hidden="true">'+emoji+'</span><span class="energy-event-short">'+esc(short)+'</span></span></label>';
 return '<fieldset class="energy-event-feelings"><legend><span class="energy-event-feeling-heading"><span>这件事让你感觉怎么样？</span><label class="energy-event-custom-choice"><input type="radio" name="feeling" value="custom" '+(choice==='custom'?'checked ':'')+'required onchange="energyEventFeelingChanged(this.form)"><span>自定义数值 <span aria-hidden="true">›</span></span></label></span></legend>'+'<div class="energy-event-feeling-grid">'+energyEventFeelings.map(x=>radio(x[0],x[1],x[5],x[3])).join('')+'</div><p class="energy-event-description" id="energy-event-description" aria-live="polite" '+(energyEventFeelings.some(x=>x[0]===choice)?'':'hidden')+'>'+esc(energyEventFeelings.find(x=>x[0]===choice)?.[3]||'')+'</p></fieldset><label class="field" id="energy-event-amount" '+(choice==='custom'?'':'hidden')+'>实际能量变化（EP）<input name="amount" type="number" min="-200" max="200" step="0.1" value="'+(old&&choice==='custom'?old.energy:'')+'" '+(choice==='custom'?'required':'disabled')+' oninput="energyEventFeelingChanged(this.form)"></label>';
}
function energyEventFeelingChanged(form){
 const fields=form.elements,choice=fields.feeling.value,custom=choice==='custom',amount=fields.amount;
 el('energy-event-amount').hidden=!custom;amount.disabled=!custom;amount.required=custom;
 const description=el('energy-event-description'),preset=energyEventFeelings.find(x=>x[0]===choice);if(description){description.hidden=!preset;description.textContent=preset?.[3]||''}
}
function energyEventStart(l){return Number.isFinite(l?.energyStartedAt)&&Number.isFinite(l.time)&&date(l.energyStartedAt)===l.date&&Math.floor(l.energyStartedAt/60000)<Math.floor(l.time/60000)?l.energyStartedAt:null}
function energyEventDuration(l){const start=energyEventStart(l);return start===null?null:Math.floor(l.time/60000)-Math.floor(start/60000)}
function energyEventDurationPreview(day,start,end){
 const a=energyEventTimeValue(day,start),b=energyEventTimeValue(day,end);
 if(a===null||b===null)return '—';
 const m=Math.floor(b/60000)-Math.floor(a/60000);return m>0?compactActualDuration(m):'—';
}
function energyEventFormTimePolicy(form,day=form.dataset?.day,id=form.dataset?.id){
 const f=form.elements,old=state.log.find(l=>l.id===id&&l.type==='energy_event'),end=energyEventTimeValue(day,f.eventTime.value,old),start=energyEventTimeValue(day,f.eventStart.value,Number.isFinite(old?.energyStartedAt)?{time:old.energyStartedAt}:null);
 const legacy=f.eventMode.value==='period'&&start!==null&&energyEventStart(old)===start&&old?.time===end;
 return {fixed:energyEventFixedAt(day,end),legacy,blocked:f.eventMode.value==='period'&&energyEventFixedPeriodBlocked(day,start,end,old)};
}
function energyEventRefreshDuration(form){
 const f=form.elements;el('energy-event-duration-value').textContent=energyEventDurationPreview(form.dataset.day,f.eventStart.value,f.eventTime.value);
 const policy=energyEventFormTimePolicy(form),toggle=el('energy-event-mode-toggle'),hint=el('energy-event-fixed-hint');
 toggle.hidden=false;if(hint){hint.hidden=!policy.fixed;hint.textContent='可记录日程内的实际时间段；与已有活动重复时可选择仅补充能量反馈。'}
 const saveButton=form.querySelector?.('.energy-event-save');if(saveButton)saveButton.disabled=false;
 energyEventTypeVisibility(form);
 const journeyHint=form.querySelector?.('[data-energy-journey-time]');if(journeyHint)journeyHint.textContent=f.eventMode.value==='period'?(f.feedbackOnly?.checked?'补充反馈不累计旅程时长。':'自动累计实际活动时长。'):'时间点记录不累计旅程时长。';
}
function energyEventMode(form){energyEventSetMode(form,form.elements.eventMode.value!=='period')}
function energyEventSetMode(form,period){
 const f=form.elements;f.eventMode.value=period?'period':'point';
 el('energy-event-fields').classList.toggle('is-period',period);
 el('energy-event-start').hidden=!period;el('energy-event-duration').hidden=!period;el('energy-event-end-label').hidden=!period;
 f.eventStart.disabled=!period;f.eventStart.required=period;
 const element=el('energy-event-element');if(element)element.hidden=!period;if(f.energyCat)f.energyCat.disabled=!period;energyEventSyncElement(form);
 const feedback=el('energy-event-feedback-only');if(feedback)feedback.hidden=!period;if(f.feedbackOnly)f.feedbackOnly.disabled=!period;
 el('energy-event-time-label').textContent=period?'活动时间':'发生时间';
 f.eventTime.setAttribute('aria-label',period?'结束时间':'发生时间');
 const toggle=el('energy-event-mode-toggle');toggle.textContent=period?'切回时间点':'＋ 时间段';toggle.setAttribute('aria-expanded',String(period));
 energyEventRefreshDuration(form);
}
function energyEventForm(editId='',fromJournal=false,recordDay=date()){
 if(!validPlanDay(recordDay)||recordDay>date())return;
 const old=editId?state.log.find(l=>l.id===editId&&l.type==='energy_event'):null;if(editId&&!old)return;
 const day=old?.date||recordDay,id=old?.id||uid(),selected=old?.text||'',e=energyToday(),choice=energyEventFeelingChoice(old),time=Number.isFinite(old?.time)?journeyMinute(old.time):journeyMinute(),started=energyEventStart(old),period=started!==null,fixed=energyEventFixedAt(day,old?.time??energyEventTimeValue(day,time));
 modal(old?'修改能量事件':'记录能量变化',(day===date()?'<div class="energy-event-current flex between"><span>当前剩余能量</span><strong>'+e.remaining+' / '+e.initial+' EP</strong></div>':'<p class="muted">记录日期：'+esc(day)+'</p>')+'<form id="energy-event-form" data-id="'+esc(id)+'" data-day="'+esc(day)+'" data-editing="'+(old?'1':'0')+'"><input type="hidden" name="eventMode" value="'+(period?'period':'point')+'"><div id="energy-event-fields" class="energy-event-fields'+(period?' is-period':'')+'"><div class="field energy-event-name"><label for="energy-event-name-input">发生了什么？</label><div class="energy-event-name-wrap"><input id="energy-event-name-input" name="event" type="text" maxlength="100" required value="'+esc(selected)+'" placeholder="输入事件名称" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="energy-event-suggestions" oninput="energyEventSuggest(this,event)" oncompositionend="energyEventSuggest(this,event)" onblur="energyEventHideSuggestions(this)" onkeydown="energyEventSuggestionKey(this,event)"><div id="energy-event-suggestions" class="energy-event-suggestions" role="listbox" aria-label="历史事件" hidden></div></div></div><div class="energy-event-time"><div class="energy-event-time-heading"><span id="energy-event-time-label">'+(period?'活动时间':'发生时间')+'</span><button type="button" class="energy-event-mode-toggle" id="energy-event-mode-toggle" aria-expanded="'+period+'" '+'aria-controls="energy-event-time-grid" onclick="energyEventMode(this.form)">'+(period?'切回时间点':'＋ 时间段')+'</button></div><div class="actual-time-grid energy-event-time-grid" id="energy-event-time-grid"><label class="field energy-event-start" id="energy-event-start" '+(period?'':'hidden')+'>开始时间<input name="eventStart" type="time" aria-label="开始时间" value="'+(period?esc(journeyMinute(started)):'')+'" '+(period?'required':'disabled')+' oninput="energyEventRefreshDuration(this.form)" onchange="energyEventRefreshDuration(this.form)"></label><div class="actual-duration-middle" id="energy-event-duration" '+(period?'':'hidden')+'><span aria-hidden="true"></span><div class="actual-duration-arrow"><strong id="energy-event-duration-value" aria-label="持续时长" aria-live="polite">'+(period?energyEventDurationPreview(day,journeyMinute(started),time):'—')+'</strong><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><label class="field energy-event-end"><span id="energy-event-end-label" '+(period?'':'hidden')+'>结束时间</span><input name="eventTime" type="time" value="'+esc(time)+'" aria-label="'+(period?'结束时间':'发生时间')+'" '+(day===date()?'max="'+journeyMinute()+'" ':'')+'required oninput="energyEventRefreshDuration(this.form)" onchange="energyEventRefreshDuration(this.form)"></label></div><small id="energy-event-fixed-hint" class="energy-event-fixed-hint muted" '+(fixed?'':'hidden')+'>'+'可记录日程内的实际时间段；与已有活动重复时可选择仅补充能量反馈。'+'</small></div></div>' +energyEventElementMarkup(old,period)+energyEventFeedbackMarkup(old,period)+energyEventFeelingMarkup(choice,old)+(old?'<label class="energy-feedback-only"><input type="checkbox" name="reestimate"><span>根据当前感受和时长重新估算 EP<small>不勾选则保留原感受档位的已保存数值；自定义数值以输入为准。</small></span></label>':'')+energyEventLinkSettings(old,day,energyEventNote(old?.energyNote))+editActionBar(old?'energyEventDelete(\''+id+'\''+(fromJournal?',true':'')+')':'','删除此记录')+'</form>'+(fromJournal?'<button class="ghost full energy-event-history-link" onclick="lifeJournal()">返回手记</button>':'<button class="ghost full energy-event-history-link" onclick="energyEventHistory(\''+esc(day)+'\')">查看能量事件记录 ›</button>'),'journal-sheet');
 const form=el('energy-event-form');form.onsubmit=e=>{e.preventDefault();const f=e.target.elements,name=f.event.value,feeling=f.feeling.value,energy=energyEventFeelingValue(feeling,f.amount.value);if(!name.trim()||energy===null){toast('请输入事件名称并选择能量感受，或填写自定义数值。');return}if(energyEventPut(id,day,name,energy,feeling,f.eventTime.value,f.eventMode.value==='period'?f.eventStart.value:null,f.energyNote?.value,energyEventFormBehaviors(e.target,old),f.linkedJourneyId?.value,f.linkedJourneyQuantity?.value,f.energyCat?.value,!!f.reestimate?.checked,!!f.feedbackOnly?.checked,f.energyActivityType?.value,e.target.dataset?.activityTouched==='1'||e.target.dataset?.elementTouched==='1')){imprintAfterSave('energy_event',id,()=>{const traced=closeModal();render();if(!traced){if(fromJournal)lifeJournal();else if(day!==date())energyEventHistory(day)}toast('能量变化已记录')})}else if(!storageIssue)toast('请检查事件、数值及时间（开始须早于结束，结束不能晚于现在）。')};
}
function energyEventHistory(day=date()){
 if(!validPlanDay(day)||day>date())day=date();const rows=energyEventRows(day);
 modal('能量事件记录','<div class="energy-history-date-row"><span id="energy-history-date-label">记录日期</span><label class="energy-history-date-control"><span aria-hidden="true">'+esc(day)+'</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/></svg><input type="date" aria-labelledby="energy-history-date-label" value="'+esc(day)+'" max="'+date()+'" onchange="if(this.value)energyEventHistory(this.value)"></label></div>'+(rows.length?rows.map(l=>'<div class="statline"><button type="button" class="ghost grow" style="text-align:left;overflow-wrap:anywhere" onclick="energyEventForm(\''+esc(l.id)+'\')">'+(Number.isFinite(l.time)?esc(journeyMinute(l.time))+' · ':'')+esc(l.text)+'</button><strong class="'+(l.energy>0?'ep-positive':l.energy<0?'ep-negative':'')+'">'+epText(l.energy)+' EP</strong></div>').join(''):'<p class="muted">这一天暂无手动能量事件。</p>')+'<p class="muted">点击记录可修改或删除；仅影响能量流水，不影响任务及奖励。</p><button class="primary full" onclick="energyEventForm(\'\',false,\''+esc(day)+'\')">'+(day===date()?'记录今日能量':'补录这一天的能量事件')+'</button>','journal-sheet');
}
function energyEventDelete(id,fromJournal=false){const old=state.log.find(l=>l.id===id&&l.type==='energy_event');if(!old)return false;const start=energyEventStart(old),minutes=energyEventDuration(old),clock=Number.isFinite(old.time)?' '+(start===null?'':journeyMinute(start)+'–')+journeyMinute(old.time):'';const question='确认删除能量事件「'+old.text+'」？\n'+old.date+clock+(minutes===null?'':' · '+minutes+' 分钟')+' · '+epText(old.energy)+' EP\n\n删除后，能量流水、复盘、能量图谱、关联旅程与相关行为统计将按剩余记录重新计算。已结算的行为周记录保持不变。\n\n取消则不做任何修改。';if(!confirm(question))return false;const before=JSON.stringify(state);state.log=state.log.filter(l=>l!==old);if(!saveStateOrRollback(before))return false;render();if(!recordTraceBack()){if(fromJournal)lifeJournal();else energyEventHistory(old.date)}toast('已删除能量事件。');return true}


/* V0.17.9: expandable point events in the agenda, with independent visual segments. */
function energyEventTimeValue(day,time,old=null){
 if(!validPlanDay(day)||!validPlanTime(time))return null;
 if(old&&Number.isFinite(old.time)&&date(old.time)===day&&journeyMinute(old.time)===time)return old.time;
 const now=Date.now();if(day===date(now)&&journeyMinute(now)===time)return now;
 const at=+new Date(day+'T'+time+':00');return Number.isFinite(at)&&date(at)===day&&at<=now?at:null;
}
function energyEventTimelineRows(b,now=Date.now()){
 return energyEventRows(b.day).filter(l=>Number.isFinite(l.time)&&l.time>=b.start&&l.time<b.end&&l.time<=now&&Number.isFinite(l.energy)&&/^[a-z0-9]+$/.test(l.id||'')).reverse().sort((a,b)=>a.time-b.time);
}
function energyEventBalances(day){
 const d=state.rhythm.days[day],out=new Map();if(!d||!Number.isFinite(d.initial)||!Number.isFinite(d.cap))return out;
 const cap=dayCap(d);let raw=epRound(Math.min(cap,Math.max(0,Math.min(cap,d.initial))+(Number(d.adjust)||0)));
 for(const l of energyLedgerOrder(day,state.log,true)){const before=raw;raw=epRound(Math.min(cap,raw+l.energy));if(l.type==='energy_event')out.set(l.id,{before,after:raw,actual:epRound(raw-before)})}
 return out;
}
// Time-contained energy events share a display-only group with their unique dated task/focus row.
let agendaExpandedFixedEnergy=new Set();
function agendaGroupTimedEnergy(rows,events,b){
 const tasks=rows.filter(r=>r.kind==='task'&&Number.isFinite(r.start)),bounded=tasks.filter(r=>Number.isFinite(r.end)&&r.end>r.start&&!r.item?.sessionSpan),independent=[];
 for(const event of events){
  const start=energyEventStart(event)??event.time;
  // Never assign a partial, ambiguous or uncertain interval to one specific task.
  const matches=bounded.filter(r=>r.start<=event.time&&event.time<r.end);
  const overlaps=r=>{const span=r.item?.sessionSpan,a=span?.start??r.start,z=span?.end??r.end;return a<=event.time&&(z===null||Number.isFinite(z)&&z>start)};
  if(matches.length!==1||start<matches[0].start||tasks.some(r=>r!==matches[0]&&overlaps(r))){independent.push(event);continue}
  const row=matches[0];
  if(!row.labels.fixedEnergy){row.labels.fixedEnergy=[];row.labels.fixedEnergyKey=JSON.stringify([b.day,row.item.foldKey||[row.start,row.end,row.item.cat]])}
  row.labels.fixedEnergy.push(event);
 }
 return independent;
}
function agendaFixedEnergyMarkup(body,events,key,b){
 const candidate=body.match(/<span class="agenda-meta">([\s\S]*?)<\/span>(?=<\/(?:button|div)>)/);
 // A focus shortcut is an independent control, never move it into a disclosure summary.
 const meta=candidate&&!/<(?:button|a|input|select|textarea)\b/i.test(candidate[1])?candidate:null;
 if(meta)body=body.replace(meta[0],'');
 const children=events.map(e=>{
  const tone=e.energy>0?'positive':e.energy<0?'negative':'neutral',start=energyEventStart(e),time=agendaClock(e.time,b),range=start===null?time:agendaClock(start,b)+' – '+time;
  const label=range+' '+e.text+' '+epText(e.energy)+' EP，查看或编辑能量事件';
  return '<div class="agenda-fixed-energy-child"><button type="button" class="agenda-fixed-energy-chip" title="'+esc(label)+'" aria-label="'+esc(label)+'" onclick="energyEventForm(\''+esc(e.id)+'\')"><time title="'+esc(range)+'">'+esc(start===null?time:range)+'</time><span class="agenda-fixed-energy-name">'+esc(e.text)+'</span><span class="agenda-fixed-energy-ep '+tone+'">'+epText(e.energy)+'</span></button></div>';
 }).join('');
 return '<div class="agenda-fixed-energy-block">'+body+'<details class="agenda-fixed-energy-fold" data-fold-key="'+esc(key)+'" '+(agendaExpandedFixedEnergy.has(key)?'open ':'')+'ontoggle="rememberAgendaFixedEnergy(this)"><summary aria-label="期间能量事件 '+events.length+' 项"><span class="agenda-fixed-energy-toggle"><span class="agenda-fixed-energy-symbol">±</span><span>'+events.length+'</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg></span>'+(meta?'<span class="agenda-meta">'+meta[1]+'</span>':'')+'</summary><div class="agenda-fixed-energy-list">'+children+'</div></details></div>';
}
function rememberAgendaFixedEnergy(node){
 if(!node?.isConnected)return;
 const key=node.dataset.foldKey;
 if(node.open)agendaExpandedFixedEnergy.add(key);else agendaExpandedFixedEnergy.delete(key);
 agendaAvoidNowLabels();
}
// For an event within a task or gap, split the *visual* row at its time.
// Keep the original interval and its controls in the first row only.
function agendaInsertEnergyRows(rows,events){
 if(!events.length)return rows;
 const output=[];let index=0;
 const emit=()=>output.push({kind:'energy',event:events[index++]});
 const through=at=>{while(index<events.length&&events[index].time<=at)emit()};
 for(const row of rows){
  if(row.kind!=='task'&&row.kind!=='gap'){if(Number.isFinite(row.at))through(row.at);output.push(row);continue}
  through(row.start);
  const end=row.end;
  if(end===null||end<=row.start||index>=events.length||events[index].time>=end){output.push(row);continue}
  let cursor=row.start,first=true;
  function part(to){
   if(to<=cursor)return;
   const labels={...(row.labels||{}),visualStart:cursor,visualEnd:to,taskNow:row.now};
   const now=Number.isFinite(row.now)&&row.now>=cursor&&row.now<to?row.now:null;
   output.push(first?{...row,now,labels}:{kind:'continuation',source:row.kind,item:row.item,start:cursor,end:to,now,labels});
   first=false;cursor=to;
  }
  while(index<events.length&&events[index].time<end){part(events[index].time);emit()}
  part(end);
 }
 while(index<events.length)emit();
 return output;
}
function agendaEnergyContinuation(r,b){
 const {start,end,now,source,item,labels}=r,gap=source==='gap',current=Number.isFinite(now)&&end>start,position=current?agendaFocusPosition(start,end,now,labels.focusNow):0,hrs=labels.hours||[],height=Math.max(28,agendaHourHeight(Math.round(Math.min(180,(end-start)/60000)*.24*agendaFocusScale(start,end,labels.focusNow)),start,end,hrs));
 return '<div class="agenda-energy-continuation '+(gap?'agenda-gap-row':'agenda-timed-row')+(item?.completed?' agenda-timed-completed':'')+(current?' agenda-current-slot':'')+'" '+(gap?'':'data-element="'+timelineElement(item?.cat)+'" ')+'style="--continuation-height:'+height+'px'+(gap?';--gap-height:'+height+'px':';--slot-height:'+height+'px')+(current?';--now-position:'+position+'%':'')+agendaAxisStyle(labels.axis)+'"'+agendaAxisAttrs(labels.axis)+'><div class="agenda-times">'+agendaHourColumn(hrs)+(current?'<span class="agenda-now-clock" aria-hidden="true">'+esc(agendaClock(now,b))+'</span>':'')+'</div><div class="'+(gap?'agenda-marker-rail':'agenda-rail')+'" aria-hidden="true"></div><div class="agenda-energy-continuation-space" aria-hidden="true"></div>'+(current?'<div class="agenda-now-in-slot" aria-label="当前时间 '+esc(agendaClock(now,b))+'"><i aria-hidden="true"></i></div>':'')+'</div>';
}
let agendaExpandedEnergyEvents=new Set();
function agendaEnergyMarker(l,b,balance,focusNow=null){
 const tone=l.energy>0?'recover':l.energy<0?'drain':'neutral',key=energyEventFeelingChoice(l),feeling=energyEventFeelings.find(x=>x[0]===key),desc=feeling?feeling[3]:'按实际感受记录的能量变化',duration=energyEventDuration(l),start=energyEventStart(l),time=agendaClock(l.time,b),durationText=duration===null?'':agendaDurationLabel(duration*60000),note=energyEventNote(l.energyNote);
 return '<details class="agenda-energy-event energy-'+tone+'" data-energy-id="'+esc(l.id)+'" '+(agendaExpandedEnergyEvents.has(l.id)?'open ':'')+'ontoggle="rememberAgendaEnergy(this)"'+(agendaPastDensity(l.time,focusNow)<1?' data-compact-past="true"':'')+(l.time<=(Number.isFinite(focusNow)?focusNow:Date.now())?' data-event-past="true"':'')+'><summary><time class="agenda-energy-time">'+esc(time)+'</time><span class="agenda-energy-node" aria-hidden="true"></span><span class="agenda-energy-summary'+(duration===null?'':' has-duration')+'"><strong>'+esc(l.text)+'</strong>'+(duration===null?'':'<span class="agenda-energy-duration">'+esc(durationText)+'</span>')+'<span class="agenda-energy-value">'+epText(l.energy)+' EP</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></span></summary><div class="agenda-energy-detail"><div class="agenda-energy-detail-head"><strong>'+esc((feeling?feeling[1]+' ':'')+desc)+'</strong><button type="button" class="agenda-energy-edit ghost" aria-label="编辑能量事件" onclick="energyEventForm(\''+esc(l.id)+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15Z"/></svg></button></div><div class="agenda-energy-balance"><span>'+(duration===null?'记录时间':'活动时间')+'</span><strong>'+esc(duration===null?time:agendaClock(start,b)+' – '+time)+'</strong></div>'+(duration===null?'':'<div class="agenda-energy-balance"><span>持续时长</span><strong>'+esc(durationText)+'</strong></div>')+(balance?'<div class="agenda-energy-balance energy-change"><span>能量变化</span><strong>'+balance.before+' → '+balance.after+' EP</strong></div>'+(balance.actual!==l.energy?'<small>受当日上限限制，实际变化 '+epText(balance.actual)+' EP</small>':''):'<small>此日缺少起始能量，无法还原余额。</small>')+(note?'<div class="agenda-energy-note"><span>具体感受</span><p>'+esc(note)+'</p></div>':'')+'</div></details>';
}

function rememberAgendaEnergy(node){
 if(!node?.isConnected)return;const id=node.dataset.energyId;if(node.open)agendaExpandedEnergyEvents.add(id);else agendaExpandedEnergyEvents.delete(id);
 agendaAvoidNowLabels();
}


// A task group owns ordered child IDs, including deleted children with historical records.
// It is a summary, never an activity or a second settlement.
function isTaskGroup(t){return Array.isArray(t?.subtaskIds)}
function taskGroupChildren(t){return isTaskGroup(t)?t.subtaskIds.map(id=>state.tasks.find(x=>x.id===id)).filter(Boolean):[]}
function taskParent(t){return t&&state.tasks.find(p=>isTaskGroup(p)&&p.subtaskIds.includes(t.id))}
function taskGroupInherits(t,p,field){
 if(!t||!isTaskGroup(p)||!p.subtaskIds.includes(t.id))return false;
 const flag=field==='cat'?'inheritParentCat':'inheritParentRewardType';
 if(typeof t[flag]==='boolean')return t[flag];
 // Legacy children have no flag. Preserve different values as independent choices.
 return field==='cat'?t.cat===p.cat:(p.rewardType?(t.rewardType||'')===p.rewardType:!t.rewardType||t.rewardType===rewardType({...t,rewardType:''})[0]);
}
function taskGroupElementOptions(t){
 const p=taskParent(t);if(!p)return opts(t.cat);
 const inherited=taskGroupInherits(t,p,'cat');
 return '<option data-group-inherit value="'+p.cat+'" '+(inherited?'selected':'')+'>继承项目（'+esc(state.cats[p.cat])+')</option>'+opts(inherited?-1:t.cat);
}
function taskGroupClassificationDraft(t,f,v){
 const p=taskParent(t);if(!p)return;
 for(const [field,flag] of [['cat','inheritParentCat'],['rewardType','inheritParentRewardType']]){
  const option=f.elements[field]?.selectedOptions?.[0],inherited=option?option.hasAttribute('data-group-inherit'):(v[field]===t[field]&&taskGroupInherits(t,p,field));
  v[flag]=inherited;if(inherited)v[field]=field==='cat'?p.cat:p.rewardType||'';
 }
}
function taskGroupUpdate(id,{name,deadline,cat,rewardType:type}){
 const p=state.tasks.find(t=>t.id===id);
 if(!isTaskGroup(p)||typeof name!=='string'||!name.trim()||name.trim().length>100||typeof deadline!=='string'||deadline&&!validPlanDay(deadline)||!Number.isInteger(cat)||cat<0||cat>=7||typeof type!=='string'||type&&!activityTypes().some(x=>x[0]===type))return false;
 const changes=taskGroupChildren(p).filter(t=>!done(t)).map(t=>({t,inheritCat:taskGroupInherits(t,p,'cat'),inheritType:taskGroupInherits(t,p,'rewardType')}));
 if(changes.some(({t,inheritCat,inheritType})=>(inheritCat&&cat!==p.cat||inheritType&&type!==(p.rewardType||''))&&(focusLocked()&&state.timer.task===t.id||anyPendingActual(t)||t.completionDraft))){toast('请先结束项目内任务的关联专注或处理待确认记录，再修改归属。');return false}
 const prior=[p,...changes.map(x=>x.t)].map(t=>[t,{...t}]);
 const catChanged=cat!==p.cat,typeChanged=type!==(p.rewardType||'');
 Object.assign(p,{name:name.trim(),deadline,cat,rewardType:type,matchUpdatedAt:Date.now()});
 for(const {t,inheritCat,inheritType} of changes){
  t.inheritParentCat=inheritCat;t.inheritParentRewardType=inheritType;
  if(inheritCat&&catChanged)t.cat=cat;
  if(inheritType&&(typeChanged||!type&&inheritCat&&catChanged))t.rewardType=type;
 }
 if(!save()){for(const [t,old] of prior){for(const key of Object.keys(t))if(!Object.hasOwn(old,key))delete t[key];Object.assign(t,old)}return false}
 return true;
}
function validTaskGroups(s){
 const seen=new Set(),byId=new Map(s.tasks.map(t=>[t.id,t]));
 for(const p of s.tasks){
  for(const key of ['inheritParentCat','inheritParentRewardType'])if(p[key]!==undefined&&typeof p[key]!=='boolean')return false;
  if(p.subtaskIds===undefined)continue;
  if(!isTaskGroup(p)||p.repeat!=='once'||p.calendarKey||!p.planInbox||p.planDay||p.planTime)return false;
  for(const id of p.subtaskIds){
   if(typeof id!=='string'||!/^[a-z0-9]+$/.test(id)||id===p.id||seen.has(id))return false;
   const t=byId.get(id);if(t&&(isTaskGroup(t)||t.repeat!=='once'||t.calendarKey||t.reminderKey))return false;
   seen.add(id);
  }
 }
 return true;
}
function taskGroupCanAdd(t){return !!t&&!done(t)&&!t.calendarKey&&!recurring(t)&&!taskParent(t)&&!anyPendingActual(t)&&!(focusLocked()&&state.timer.task===t.id)&&(!t.completionDraft||isTaskGroup(t))}
function taskGroupProgress(t){
 const children=taskGroupChildren(t),ids=new Set([t.id,...(t.subtaskIds||[])]),days=state.log.filter(l=>ids.has(l.taskId)&&['task','focus'].includes(l.type)&&validPlanDay(l.date)).map(l=>l.date).sort();
 const minutes=days.length?reflectActivityRows(days[0],days.at(-1),false,false,ids).rows.reduce((sum,r)=>sum+r.minutes,0):0;
 return {completed:children.filter(done).length,total:children.length,minutes};
}
function taskGroupDraftEntry(t={},prefix='quick'){
 const count=String(t.subtaskDraft||'').split(/\r?\n/).filter(s=>s.trim()).length;
 return '<button type="button" class="task-subtask-trigger" id="'+prefix+'-subtask-trigger" aria-expanded="'+!!count+'" aria-controls="'+prefix+'-subtask-draft" '+(t.repeat&&t.repeat!=='once'?'hidden ':'')+' onclick="toggleSubtaskDraft(this.form,\''+prefix+'\')"><span data-subtask-trigger-icon>'+(count?'−':'+')+'</span> 设为项目<span data-subtask-count>'+(count?' · '+count:'')+'</span></button>';
}
function taskEditorName(t,id){
 const canAdd=!id||taskGroupCanAdd(t),action=canAdd?taskGroupDraftEntry(t,'edit'):'';
 return (id?'<div class="field task-name-field"><div class="task-name-heading"><label for="task-name-input">任务名称</label>'+action+'</div><input id="task-name-input" name="name" maxlength="100" required value="'+esc(t.name)+'" oninput="previewReward();refreshTagEditor(this.form)"></div>':taskNameField('任务名称',t.name,false,action))+(canAdd?taskGroupDraftFields(t,'edit'):'');
}
function taskGroupDraftFields(t={},prefix='quick'){
 const raw=String(t.subtaskDraft||''),names=raw.split(/\r?\n/).filter(Boolean);
 return '<div class="task-subtask-entry" id="'+prefix+'-subtask-draft" '+(!raw||t.repeat&&t.repeat!=='once'?'hidden':'')+'><textarea name="subtaskDraft" hidden>'+esc(raw)+'</textarea><div data-subtask-rows>'+names.map(taskGroupDraftRow).join('')+'</div><button type="button" class="task-subtask-add ghost" onclick="addSubtaskDraftRow(this.form)">＋ 添加任务</button>'+(t.id&&!t.planInbox?'<small>原计划将交给项目中的第一项任务。</small>':'')+'</div>';
}
function taskGroupDraftRow(name=''){return '<div class="task-subtask-draft-row"><span aria-hidden="true" class="subtask-branch">↳</span><input data-subtask-name maxlength="100" placeholder="任务名称" value="'+esc(name)+'" enterkeyhint="next" oninput="syncSubtaskDraft(this.form)" onkeydown="subtaskDraftKey(this,event)"><button type="button" class="ghost" aria-label="删除任务" onclick="removeSubtaskDraftRow(this)">×</button></div>'}
function toggleSubtaskDraft(f,prefix){const p=el(prefix+'-subtask-draft'),b=el(prefix+'-subtask-trigger');if(!p||!b)return;p.hidden=!p.hidden;b.setAttribute('aria-expanded',String(!p.hidden));b.querySelector('[data-subtask-trigger-icon]').textContent=p.hidden?'+':'−';if(!p.hidden){const rows=p.querySelector('[data-subtask-rows]');if(!rows.children.length)addSubtaskDraftRow(f);else rows.querySelector('input')?.focus()}}
function removeSubtaskDraftRow(b){let f=b.form;b.parentElement.remove();syncSubtaskDraft(f);if(!f.querySelector('[data-subtask-rows]').children.length)toggleSubtaskDraft(f,f.id==='quicktask'?'quick':'edit')}
function syncSubtaskDraft(f){const names=Array.from(f.querySelectorAll('[data-subtask-name]')).map(x=>x.value);f.elements.subtaskDraft.value=names.join('\n');const count=f.querySelector('[data-subtask-count]'),n=names.filter(x=>x.trim()).length;if(count)count.textContent=n?' · '+n:''}
function addSubtaskDraftRow(f){let rows=f.querySelector('[data-subtask-rows]');if(rows.children.length>=50){toast('最多一次添加50项任务。');return}rows.insertAdjacentHTML('beforeend',taskGroupDraftRow());rows.lastElementChild.querySelector('input').focus()}
function subtaskDraftKey(input,event){if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;event.preventDefault();if(!input.value.trim())return;syncSubtaskDraft(input.form);const next=input.parentElement.nextElementSibling?.querySelector('[data-subtask-name]');if(next)next.focus();else addSubtaskDraftRow(input.form)}
function taskGroupDraftNames(form,repeat){
 const raw=String(form.elements?.subtaskDraft?.value||'');
 const names=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(!names.length)return [];
 if(repeat!=='once'){toast('只有一次性任务可以设为项目；请清空项目任务或改为一次性。');return null}
 if(names.length>50||names.some(n=>n.length>100)){toast('最多一次添加50项任务，每项不超过100字。');return null}
 return names;
}
// Shared mutation for existing tasks and one-step creation. Caller saves once.
function taskGroupAppend(p,names){
 if(!Array.isArray(names)||!names.length||names.length>50||names.some(n=>typeof n!=='string'||!n.trim()||n.length>100)||!taskGroupCanAdd(p))return false;
 for(const name of names){
  const first=!isTaskGroup(p),child={...quickTaskDraft(name.trim(),null),id:uid(),cat:p.cat,tags:cleanTags(p.tags),done:'',planInbox:true,planDay:'',planTime:''};
  child.inheritParentCat=true;child.inheritParentRewardType=true;child.rewardType=p.rewardType||'';
  if(first){
   if(!p.planInbox){child.planDay=effectivePlanDay(p)||date();child.planTime=p.planTime||sourcePlanTime(p)||'';child.planInbox=false;child.minutes=p.minutes??null}
   p.subtaskIds=[];p.planDay='';p.planTime='';p.planInbox=true;
  }
  p.subtaskIds.push(child.id);state.tasks.push(child);rememberTags(child.tags);
 }
 return true;
}
function taskGroupAdd(id,name){
 const p=state.tasks.find(t=>t.id===id);name=String(name||'').trim();
 const before=JSON.stringify(state);if(!taskGroupAppend(p,[name]))return false;
 if(!saveStateOrRollback(before))return false;closeModal();render();taskGroupForm(p.id);return true;
}
function taskGroupMove(id,childId,delta,sorting=false){
 const p=state.tasks.find(t=>t.id===id);if(!isTaskGroup(p)||done(p)||![-1,1].includes(delta))return false;
 const children=taskGroupChildren(p),i=children.findIndex(t=>t.id===childId),other=children[i+delta];if(i<0||!other)return false;
 const before=JSON.stringify(state),a=p.subtaskIds.indexOf(childId),b=p.subtaskIds.indexOf(other.id);[p.subtaskIds[a],p.subtaskIds[b]]=[p.subtaskIds[b],p.subtaskIds[a]];
 if(!saveStateOrRollback(before))return false;render();taskGroupForm(id,sorting);return true;
}
function taskGroupCompletionPrompt(t){
 const p=taskParent(t);if(!p||done(p)||!done(t))return false;
 const children=taskGroupChildren(p);if(!children.length||children.some(c=>!done(c)))return false;
 modal('项目任务已全部完成','<div class="task-group-detail" data-element="'+timelineElement(p.cat)+'"><div class="task-group-name-line"><strong>'+esc(p.name)+'</strong><small class="muted">任务 '+children.length+'/'+children.length+'</small></div><div class="task-group-detail-progress">'+taskGroupTrack({total:children.length,completed:children.length})+'</div><p>是否确认结项？</p><div class="task-group-detail-actions"><button type="button" class="primary full" id="task-group-confirm-close">确认结项</button><button type="button" class="ghost full" onclick="closeModal()">暂不结项</button></div></div>');
 el('task-group-confirm-close').onclick=()=>taskGroupClose(p.id,true);return true;
}
function taskGroupClose(id,confirmed=false){
 const p=state.tasks.find(t=>t.id===id);if(!isTaskGroup(p)||done(p))return false;
 const children=taskGroupChildren(p);if(!children.length||children.some(t=>!done(t))){toast('请先完成项目中的全部任务。');return false}
 if(!confirmed&&!confirm('确认结项？已记录投入不会重复结算。'))return false;
 const before=JSON.stringify(state);p.done=date();if(!saveStateOrRollback(before))return false;closeModal();render();toast('项目已结项');return true;
}
function taskGroupReopen(id){
 const p=state.tasks.find(t=>t.id===id);if(!isTaskGroup(p)||!done(p))return false;
 const before=JSON.stringify(state);p.done='';if(!saveStateOrRollback(before))return false;render();taskGroupForm(id);return true;
}
function taskGroupAddForm(id){
 const p=state.tasks.find(t=>t.id===id);if(!taskGroupCanAdd(p)){toast('请先结束专注、处理待确认记录，或撤销完成。');return}
 const first=!isTaskGroup(p),plan=first&&!p.planInbox;
 modal('添加任务','<p>'+esc(p.name)+'</p>'+(plan?'<p class="muted">原任务的计划日期、时间和预计时长将交给项目中的第一项任务；历史投入保持不变。</p>':'')+'<form id="task-group-add"><label class="field">任务名称<input name="name" maxlength="100" required></label><button class="primary full" type="submit">添加任务</button></form>');
 el('task-group-add').onsubmit=e=>{e.preventDefault();taskGroupAdd(id,e.target.elements.name.value)};
}
function taskGroupTrack(p){
 const pct=p.total?100*p.completed/p.total:0;
 return '<span class="task-group-track" role="progressbar" aria-label="任务完成数" aria-valuemin="0" aria-valuemax="'+Math.max(1,p.total)+'" aria-valuenow="'+p.completed+'"><i style="width:'+pct+'%"></i></span>';
}
function taskGroupProgressHtml(t){
 const p=taskGroupProgress(t);
 return '<span class="task-group-progress"><small>累计投入 '+esc(reviewActivityDuration(p.minutes))+'</small>'+taskGroupTrack(p)+'<strong>'+p.completed+'/'+p.total+'</strong></span>';
}
function taskGroupDeadlineHtml(t){return done(t)?'<small>已结项</small>':t.deadline?'<small class="pending-due-text">'+esc(deadlineText(t))+'</small>':''}
function taskGroupRow(t){
 return '<div class="agenda-flex-row compact-flexible task-group-card" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span><button type="button" class="agenda-title task-group-heading" onclick="taskGroupForm(\''+t.id+'\')"><span class="task-group-name-line"><strong>'+esc(t.name)+'</strong>'+taskGroupDeadlineHtml(t)+'</span>'+taskGroupProgressHtml(t)+'</button></div>';
}
function taskGroupChildPlanLabel(t,record){
 if(done(t)){const p=recordedActual(record);return record?.date?planDateShort(record.date)+(p?' '+clockLabel(p.start)+'–'+clockLabel(p.end):''):'已完成'}
 if(anyPendingActual(t))return '待确认补录';
 if(t.planInbox)return '未安排';
 const day=effectivePlanDay(t)||date();
 return (day===date()?'今天':planDateShort(day))+(validPlanTime(t.planTime)?' '+t.planTime:'');
}
function taskGroupChildCanSchedule(p,t){
 return isTaskGroup(p)&&!done(p)&&!!t&&p.subtaskIds.includes(t.id)&&!done(t)&&!recurring(t)&&!anyPendingActual(t)&&!(focusLocked()&&state.timer.task===t.id);
}
function taskGroupChildActions(p,t,sorting,i,count,finished,canComplete,action,label){
 if(sorting&&!done(p))return '<button type="button" class="ghost task-group-move" aria-label="上移" '+(!i?'disabled':'')+' onclick="taskGroupMove(\''+p.id+'\',\''+t.id+'\',-1,true)">↑</button><button type="button" class="ghost task-group-move" aria-label="下移" '+(i===count-1?'disabled':'')+' onclick="taskGroupMove(\''+p.id+'\',\''+t.id+'\',1,true)">↓</button>';
 return (!done(p)&&!finished?'<button type="button" class="agenda-schedule" aria-label="安排到时间线" '+(taskGroupChildCanSchedule(p,t)?'':'disabled')+' onclick="openTaskGroupChildScheduling(\''+p.id+'\',\''+t.id+'\')">'+scheduleCalendarIcon()+'</button>':'')+'<button type="button" class="agenda-check" aria-label="'+label+'" '+(canComplete?'':'disabled')+' onclick="'+action+'(\''+t.id+'\')">'+(finished?'✓':'')+'</button>';
}
function taskGroupDateControl(name,label,value,extra=''){
 return '<label class="field">'+esc(label)+'<span class="repeat-date-control task-group-date-control"><span data-repeat-date-value aria-hidden="true">'+esc(value||'选择日期')+'</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg><input type="date" name="'+name+'" aria-label="'+esc(label)+'" value="'+esc(value||'')+'" '+extra+' oninput="syncRepeatStartDate(this);'+(name==='day'?'refreshTaskGroupScheduleDay(this);':'')+'" onchange="syncRepeatStartDate(this);'+(name==='day'?'refreshTaskGroupScheduleDay(this);':'')+'"></span></label>';
}
// Only group explicitly identified visits; same-day independent visits remain separate.
function taskGroupFeedbackRows(p,logs=state.log){
 const ids=new Set(p.subtaskIds||[]),raw=logs.filter(l=>ids.has(l.taskId)&&(l.type==='focus'&&l.taskSessionEnded||l.type==='task')).sort((a,b)=>b.date.localeCompare(a.date)||(b.time||b.sessionEndedAt||0)-(a.time||a.sessionEndedAt||0));
 const groups=new Map(),rows=[];
 for(const l of raw){
  if(l.type!=='focus'){rows.push(l);continue}
  const visit=jid(l.taskSessionGroupId)?'visit:'+l.taskSessionGroupId:jid(l.taskSessionFeedbackId)?'feedback:'+l.taskSessionFeedbackId:'';
  if(!visit){rows.push(l);continue}
  const key=JSON.stringify([l.taskId,l.date,visit]);
  if(!groups.has(key)){const group=[];groups.set(key,group);rows.push(group)}
  groups.get(key).push(l);
 }
 return rows.map(row=>{
  if(!Array.isArray(row))return row;
  if(row.length===1)return row[0];
  const chronological=row.slice().reverse(),sum=key=>{const values=row.map(l=>l[key]).filter(Number.isFinite);return values.length?jround(values.reduce((n,v)=>n+v,0)):undefined};
  const feelings=[...new Set(row.filter(l=>l.energyModel===1&&completionFeelings.some(([v])=>v===l.energyFeedbackLevel)).map(l=>l.energyFeedbackLevel))];
  return {...row[0],minutes:sum('minutes'),energy:sum('energy'),estimatedEnergy:sum('estimatedEnergy'),energyModel:feelings.length===1?1:undefined,energyFeedbackLevel:feelings.length===1?feelings[0]:undefined,note:chronological.map(l=>String(l.note||'').trim()).filter(Boolean).join('\n\n')};
 });
}
function taskGroupFeedbackMarkup(p){
 const rows=taskGroupFeedbackRows(p);
 if(!rows.length)return '';
 const html=rows.map(l=>{
  const name=l.type==='focus'?focusRecordTitle(l):l.text,feeling=l.energyModel===1?completionFeelings.find(([v])=>v===l.energyFeedbackLevel)?.[1]:'',minutes=l.type==='focus'?l.minutes:l.taskEnergyMinutes??l.minutes;
  return '<div class="journal-card"><div class="statline"><strong>'+esc(name)+'</strong>'+journalEnergy(l)+'</div><div class="journal-meta"><small>'+esc(l.date)+' · '+(l.type==='focus'?'本次投入':'任务完成')+(Number.isFinite(minutes)&&minutes>0?' · '+esc(jf(minutes))+' 分钟':'')+(feeling?' · '+esc(feeling):'')+'</small></div>'+journalNote(l.note)+'</div>';
 }).join('');
 return '<details class="agenda-section task-group-session-history"><summary class="agenda-fold-heading"><span class="agenda-fold-title">投入记录</span><span class="agenda-fold-count">'+rows.length+' 条</span></summary><div class="journal-list">'+html+'</div></details>';
}
function taskGroupForm(id,sorting=false){
 const p=state.tasks.find(t=>t.id===id);if(!isTaskGroup(p))return;
 const children=taskGroupChildren(p),closed=done(p),progress=taskGroupProgress(p),sort=!!sorting&&!closed,rows=children.map((t,i)=>'<div class="agenda-flex-row compact-flexible task-group-child" data-element="'+timelineElement(t.cat)+'"><span class="agenda-flex-icon" aria-hidden="true">'+timelineGlyph(t.cat)+'</span>'+agendaTaskContent(t,{flex:true,highlightDeadline:true,groupParent:p,groupSort:sort,childIndex:i,childCount:children.length})+'</div>').join('');
 const listHead='<div class="task-group-list-head"><strong>任务</strong>'+(!closed?'<div><button class="ghost" type="button" aria-pressed="'+sort+'" onclick="taskGroupForm(\''+id+'\','+(!sort)+')">'+(sort?'完成排序':'排序')+'</button><button class="ghost" type="button" onclick="taskGroupAddForm(\''+id+'\')">＋ 添加任务</button></div>':'')+'</div>';
 modal(p.name,'<div class="task-group-detail" data-element="'+timelineElement(p.cat)+'"><div class="task-group-detail-meta"><small>累计投入 '+esc(reviewActivityDuration(progress.minutes))+'</small>'+taskGroupDeadlineHtml(p)+'</div><div class="task-group-detail-progress">'+taskGroupTrack(progress)+'<strong>'+progress.completed+'/'+progress.total+'</strong></div>'+listHead+'<div class="task-group-children">'+rows+'</div>'+taskGroupFeedbackMarkup(p)+'<div class="task-group-detail-actions">'+(!closed?'<button class="primary full" '+(children.length&&children.every(done)?'':'disabled')+' onclick="taskGroupClose(\''+id+'\')">确认结项</button>':'<button class="ghost full" onclick="taskGroupReopen(\''+id+'\')">重新打开项目</button>')+'<button class="danger full" onclick="deleteTask(\''+id+'\')">删除项目</button></div></div>','task-group-detail-sheet','<button class="ghost task-group-edit-link" type="button" aria-label="编辑项目" onclick="taskGroupEditForm(\''+id+'\')">编辑</button>','<span class="agenda-flex-icon task-group-title-icon" data-element="'+timelineElement(p.cat)+'" aria-hidden="true">'+timelineGlyph(p.cat)+'</span>');
}
function taskGroupEditForm(id){
 const p=state.tasks.find(t=>t.id===id);if(!isTaskGroup(p))return;
 modal('编辑项目','<form id="task-group-edit">'+field('项目名称','name',p.name,'text','maxlength="100"')+taskGroupDateControl('deadline','截止日期',p.deadline||'')+'<label class="field">元素<select name="cat">'+opts(p.cat)+'</select></label>'+rewardTypeField(p)+'<button type="submit" class="primary full task-group-save">保存修改</button><button type="button" class="ghost full task-group-save" onclick="taskGroupForm(\''+id+'\')">返回</button></form>');
 el('task-group-edit').onsubmit=e=>{e.preventDefault();const f=e.target.elements;if(taskGroupUpdate(id,{name:f.name.value,deadline:f.deadline.value,cat:Number(f.cat.value),rewardType:f.rewardType.value})){render();taskGroupForm(id)}};
}
function refreshTaskGroupScheduleDay(input){input.form.dataset.day=input.value;refreshTaskSchedule(input.form)}
function saveTaskGroupChildSchedule(parentId,childId,day,start,minutes){
 const p=state.tasks.find(t=>t.id===parentId),t=state.tasks.find(t=>t.id===childId);
 if(!taskGroupChildCanSchedule(p,t)||!validPlanDay(day)||day<date()||typeof start!=='string'||start&&!validPlanTime(start)||minutes===undefined||!validTaskMinutes(minutes)){toast('请选择有效计划日期，并检查时间及预计时长。');return false}
 if(!confirmTaskDeadline(t,day))return false;
 if(p.deadline&&day>p.deadline&&(!t.deadline||day<=t.deadline)&&!confirm('计划日期晚于项目截止日期，仍然安排？'))return false;
 const old={...t};Object.assign(t,{planDay:day,planTime:start,minutes,planInbox:false});
 if(!save()){for(const key of Object.keys(t))if(!Object.hasOwn(old,key))delete t[key];Object.assign(t,old);return false}
 if(start){closeModal();setPlanningDay(day);toast(day===date()?'已加入今天时间线':'已加入 '+planDateShort(day)+' 时间线')}else{render();taskGroupForm(parentId);toast('已保存计划日期')}return true;
}
function openTaskGroupChildScheduling(parentId,childId){
 rolloverUnfinishedTasks(date(),true);
 const p=state.tasks.find(t=>t.id===parentId),t=state.tasks.find(t=>t.id===childId);if(!taskGroupChildCanSchedule(p,t)){toast('请先结束专注或处理待确认记录。');return false}
 const planned=effectivePlanDay(t),day=validPlanDay(planned)&&planned>=date()?planned:date(),start=validPlanTime(t.planTime)?t.planTime:'',v=scheduleFinishPreview(day,start,t.minutes??null);
 modal('安排时间','<p>'+esc(t.name)+'</p><form id="task-group-schedule" data-day="'+day+'">'+taskGroupDateControl('day','计划日期',day,'required min="'+date()+'"')+'<div class="actual-time-grid gap-preview-grid"><label class="field">计划开始<input name="start" type="time" value="'+esc(start)+'" oninput="refreshTaskSchedule(this.form)" onchange="refreshTaskSchedule(this.form)"></label><div class="actual-duration-middle"><span aria-hidden="true"></span><div class="actual-duration-arrow"><label class="schedule-duration-edit"><input name="minutes" type="number" min="0" max="1440" step="1" value="'+esc(t.minutes??'')+'" placeholder="待定" aria-label="预计时长（分钟）" oninput="refreshTaskSchedule(this.form)"><span>分</span></label><svg viewBox="0 0 64 10" width="64" height="10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5h59m-5-4 5 4-5 4"/></svg></div></div><div class="field"><span>预计结束</span><output class="gap-end-value" data-schedule-end data-empty="'+v.empty+'" data-next="'+v.next+'" aria-label="预计结束时间" aria-live="polite">'+esc(v.text)+'</output></div></div><small class="schedule-note">不填开始时间，仅保留在项目详情中。</small><button class="primary full" type="submit">保存安排</button><button class="ghost full" type="button" onclick="taskGroupForm(\''+parentId+'\')">返回</button></form>');
 el('task-group-schedule').onsubmit=e=>{e.preventDefault();const f=e.target,m=readTaskMinutes(f);if(m!==undefined)saveTaskGroupChildSchedule(parentId,childId,f.elements.day.value,f.elements.start.value,m)};
 return true;
}
function openTaskGroups(){return state.tasks.filter(t=>isTaskGroup(t)&&!done(t))}


/* Recently deleted tasks retain original identity and never rewrite historical ledgers. */
function deletedTaskLifetime(){return 30*86400000}
function validDeletedTasks(s){
 if(s.deletedTasks===undefined)return true;
 if(!Array.isArray(s.deletedTasks))return false;
 const ids=new Set(s.tasks.map(t=>t.id));
 return s.deletedTasks.every(e=>{
  const t=e?.task;
  if(!t||typeof t.id!=='string'||!/^[a-z0-9]+$/.test(t.id)||ids.has(t.id)||!Number.isSafeInteger(e.deletedAt)||e.deletedAt<0||!Number.isSafeInteger(e.index)||e.index<0||typeof t.name!=='string'||!Number.isInteger(t.cat)||t.cat<0||t.cat>6||!Number.isSafeInteger(t.coins)||t.coins<0||!Number.isSafeInteger(t.xp)||t.xp<0||typeof t.done!=='string'||!validRepeat(t)||!validPlanning(t)||!validTaskMinutes(t.minutes)||!validTaskGroups({tasks:[t]}))return false;
  ids.add(t.id);return true;
 });
}
function pruneDeletedTasks(s,now=Date.now()){
 if(s.deletedTasks===undefined)s.deletedTasks=[];
 if(Array.isArray(s.deletedTasks))s.deletedTasks=s.deletedTasks.filter(e=>!Number.isSafeInteger(e?.deletedAt)||now-e.deletedAt<deletedTaskLifetime());
 return s;
}
function deletedTaskRows(now=Date.now()){
 if(!Array.isArray(state.deletedTasks))return [];
 return state.deletedTasks.filter(e=>e?.task&&Number.isSafeInteger(e.deletedAt)&&now-e.deletedAt<deletedTaskLifetime()).slice().sort((a,b)=>b.deletedAt-a.deletedAt);
}
function archiveDeletedTask(t,now=Date.now()){
 if(!validDeletedTasks(state))return false;
 const index=state.tasks.indexOf(t);if(index<0)return false;
 pruneDeletedTasks(state,now);
 state.deletedTasks.push({task:JSON.parse(JSON.stringify(t)),deletedAt:now,index});
 state.tasks=state.tasks.filter(x=>x!==t);return true;
}
function restoreDeletedTask(id,fromArchive=false){
 if(!validDeletedTasks(state)){toast('最近删除数据存在冲突，请先导出备份。');return false}
 const e=deletedTaskRows().find(x=>x.task.id===id);if(!e){toast('该任务已恢复或超过保留期限。');if(fromArchive)recentDeletedTasksView();return false}
 const t=e.task;
 if(state.tasks.some(x=>x.id===id||t.calendarKey&&x.calendarKey===t.calendarKey||t.reminderKey&&x.reminderKey===t.reminderKey)){toast('已有相同任务，无法重复恢复。');return false}
 const tasks=state.tasks.slice();tasks.splice(Math.min(e.index,tasks.length),0,t);
 if(!validTaskGroups({tasks})){toast('任务的项目归属已变化，请先调整相关任务后再恢复。');return false}
 const before=JSON.stringify(state);state.tasks=tasks;state.deletedTasks=state.deletedTasks.filter(x=>x!==e);rememberTags(t.tags);
 // A restored unfinished task must not remain hidden inside a closed project.
 const project=isTaskGroup(t)?t:taskParent(t),reopened=!!project&&done(project)&&taskGroupChildren(project).some(child=>!done(child));
 if(reopened)project.done='';
 if(!saveStateOrRollback(before))return false;
 render();if(fromArchive)recentDeletedTasksView();toast(reopened?'已恢复，项目已重新打开':isTaskGroup(t)?'项目已恢复':'任务已恢复');return true;
}
function recentDeletedTasksView(){
 if(!validDeletedTasks(state)){modal('最近删除','<p class="muted">最近删除数据存在冲突，请先导出备份。</p>');return}
 const now=Date.now(),rows=deletedTaskRows(now);
 modal('最近删除','<p class="muted">项目和任务保留30天，到期后自动清理；历史流水不受影响。</p>'+ (rows.length?rows.map(e=>{
  const t=e.task,days=Math.min(30,Math.max(1,Math.ceil((deletedTaskLifetime()-now+e.deletedAt)/86400000)));
  return '<div class="card flex between" data-element="'+t.cat+'"><div class="grow"><strong style="overflow-wrap:anywhere">'+esc(t.name)+'</strong><div class="muted">'+(isTaskGroup(t)?'项目':recurring(t)?'重复任务':'普通任务')+' · 剩余'+days+'天</div></div><button type="button" class="ghost" onclick="restoreDeletedTask(\''+t.id+'\',true)">恢复</button></div>';
 }).join(''):'<div class="card empty">暂无已删除的项目或任务</div>'));
}
