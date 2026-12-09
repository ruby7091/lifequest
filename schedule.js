/* V0.7.2: weekly schedules and independent task tags. */
'use strict';
const weekdayNames=['日','一','二','三','四','五','六'],weekdayOrder=[1,2,3,4,5,6,0];
function cleanWeekdays(v){return weekdayOrder.filter(n=>Array.isArray(v)&&v.includes(n))}
function cleanTags(v){let input=Array.isArray(v)?v:typeof v==='string'?v.split(/[,，、;；\n]+/):[],out=[],seen=new Set();for(const x of input){if(typeof x!=='string')continue;let tag=x.trim().replace(/^#+/,'').trim().slice(0,30),key=tag.normalize('NFKC').toLowerCase();if(tag&&!seen.has(key)){seen.add(key);out.push(tag)}if(out.length>=12)break}return out}
function scheduleMigrate(s){for(const t of s.tasks){t.tags=cleanTags(t.tags);if(t.calendarKey)t.repeat='once';if(t.repeat==='weekly'){t.weekdays=cleanWeekdays(t.weekdays);if(!t.weekdays.length)t.weekdays=[new Date().getDay()]}else delete t.weekdays}return s}
function recurring(t){return t.repeat==='daily'||t.repeat==='weekly'}
function localWeekday(day){let a=String(day).split('-').map(Number);return new Date(a[0],a[1]-1,a[2]).getDay()}
function scheduledToday(t,day=date()){return t.repeat!=='weekly'||cleanWeekdays(t.weekdays).includes(localWeekday(day))}
function taskToday(t,day=date()){if(t.repeat==='weekly')return scheduledToday(t,day)||t.done===day;if(t.repeat==='once')return !t.done||t.done===day;return true}
function repeatLabel(t){return t.repeat==='weekly'?'每周 '+cleanWeekdays(t.weekdays).map(n=>'周'+weekdayNames[n]).join('、'):t.repeat==='daily'?'每日':'一次性'}
function repeatSelect(t,prefix){return '<label class="field">重复<select name="repeat" onchange="repeatChanged(this.form,\''+prefix+'\')" '+(t.calendarKey?'disabled':'')+'>'+[['once','一次性'],['daily','每日'],['weekly','每周']].map(([v,n])=>'<option value="'+v+'" '+(t.repeat===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'}
function weekdayFields(t,prefix){let days=cleanWeekdays(t.weekdays);if(!days.length)days=[new Date().getDay()];return '<div id="'+prefix+'-weekdays" '+(t.repeat==='weekly'?'':'hidden')+'><p class="muted">选择每周重复的日期（可多选）</p><div class="weekday-grid">'+weekdayOrder.map(n=>'<label><input type="checkbox" name="weekday'+n+'" '+(days.includes(n)?'checked':'')+'><span>周'+weekdayNames[n]+'</span></label>').join('')+'</div></div>'}
function repeatChanged(f,prefix){el(prefix+'-weekdays').hidden=f.elements.repeat.value!=='weekly';if(prefix==='edit')previewReward()}
function readRepeat(f,calendar=false){let repeat=calendar?'once':f.elements.repeat.value;if(!['once','daily','weekly'].includes(repeat))return null;let weekdays=repeat==='weekly'?weekdayOrder.filter(n=>f.elements['weekday'+n]?.checked):[];if(repeat==='weekly'&&!weekdays.length){toast('请至少选择一个重复日期。');return null}return {repeat,weekdays}}
function tagField(t){return '<label class="field">标签（选填）<input name="tags" maxlength="400" value="'+esc(cleanTags(t.tags).join('，'))+'" placeholder="如：备课，出题，英语学习"></label><small>用逗号分隔多个标签，最多12个。</small>'}
function taskTagKey(s){return String(s).normalize('NFKC').trim().toLowerCase()}
let taskScope='today',taskTagFilter='';
function allTaskTags(){let tags=new Map();for(const t of state.tasks)for(const x of cleanTags(t.tags)){let k=taskTagKey(x);if(!tags.has(k))tags.set(k,x)}return [...tags].sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'))}
function visibleTasks(){return state.tasks.filter(t=>(taskScope==='all'||taskToday(t))&&(filter==='all'||(filter==='open'&&!done(t))||(filter==='done'&&done(t))||String(t.cat)===filter)&&(!taskTagFilter||cleanTags(t.tags).some(x=>taskTagKey(x)===taskTagFilter)))}
function taskScopeControls(){let tags=allTaskTags();if(taskTagFilter&&!tags.some(x=>x[0]===taskTagFilter))taskTagFilter='';return '<div class="tabs" aria-label="任务范围"><button class="'+(taskScope==='today'?'active':'')+'" onclick="setTaskScope(\'today\')">今天</button><button class="'+(taskScope==='all'?'active':'')+'" onclick="setTaskScope(\'all\')">全部任务</button></div><label class="field tag-filter">标签筛选<select onchange="setTaskTagFilter(this.value)"><option value="">全部标签</option>'+tags.map(([k,v])=>'<option value="'+esc(k)+'" '+(taskTagFilter===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'}
function setTaskScope(v){taskScope=v==='all'?'all':'today';render()}
function setTaskTagFilter(v){taskTagFilter=allTaskTags().some(x=>x[0]===v)?v:'';render()}
function taskTagBadges(t){return cleanTags(t.tags).map(x=>'<span class="tasktag">#'+esc(x)+'</span>').join('')}
