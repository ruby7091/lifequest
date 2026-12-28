/* Live behavior projections: source records are authoritative; settled weeks are snapshots. */
'use strict';
const blSources=[['task','任务完成'],['focus','专注与补录'],['journey','旅程学习'],['energy_event','能量事件']];
function blEnergyName(v){return typeof v==='string'?v.normalize('NFKC').trim().toLowerCase():''}
function blConfig(v={}){v=v&&typeof v==='object'?v:{};let strings=a=>Array.isArray(a)?[...new Set(a.filter(x=>typeof x==='string'&&x.length>0&&x.length<=300))].slice(0,100):[];return {sources:strings(v.sources).filter(x=>blSources.some(s=>s[0]===x)),tasks:strings(v.tasks).filter(jid),tags:strings(v.tags).map(taskTagKey).filter(Boolean),cats:Array.isArray(v.cats)?[...new Set(v.cats.filter(x=>Number.isInteger(x)&&x>=0&&x<7))]:[],types:strings(v.types),energyNames:[...new Set(strings(v.energyNames).map(blEnergyName).filter(Boolean))],logic:v.logic==='all'?'all':'any'}}
function blEnabled(c){return !!c&&((c.sources.some(s=>s!=='energy_event')&&[c.tasks,c.tags,c.cats,c.types].some(x=>x.length))||(c.sources.includes('energy_event')&&!!c.energyNames?.length))}
function blPeriods(b){return Array.isArray(b.links)?b.links:[]}
function blRule(b,day){return blPeriods(b).filter(x=>x.from<=day).sort((a,b)=>b.from.localeCompare(a.from))[0]?.config||null}
function blCurrent(b){return blRule(b,date())||blConfig()}
function blMigrate(b,raw){b.links=(Array.isArray(raw.links)?raw.links:[]).filter(x=>x&&Number.isFinite(jord(x.from))).map(x=>({from:x.from,config:blConfig(x.config)})).sort((a,b)=>a.from.localeCompare(b.from));if(raw.savedLink)b.savedLink=blConfig(raw.savedLink);for(const r of b.reviews){let old=(Array.isArray(raw.reviews)?raw.reviews:[]).find(x=>x.week===r.week);r.linked=Array.isArray(old?.linked)?old.linked.filter(e=>e&&Number.isFinite(jord(e.day))&&bweek(e.day)===r.week&&typeof e.source==='string').map(e=>({id:jtxt(e.id,200),day:e.day,time:Number.isFinite(e.time)?e.time:null,count:bnum(e.count,1,10000,true),minutes:bnum(e.minutes,0,1440,true),quantity:bnum(e.quantity,0,100000),note:jtxt(e.note,1000),title:jtxt(e.title,200),source:jtxt(e.source,40),energy:null,linked:true})):[];}return b}
function blActivity(l,task,p){return l.activityType||(task?rewardType(task)[0]:p?rewardType({name:p.name,cat:p.cat,energyLevel:p.level,rewardMode:'auto'})[0]:'')}
function blCandidates(){
 let records=[],tasks=new Map(state.tasks.map(t=>[t.id,t])),projects=new Map(state.journeys.map(p=>[p.id,p])),focus=new Map(),journeyLinks=new Map();
 for(const p of state.journeys)for(const r of p.records)if(r.focusId)journeyLinks.set(r.focusId,{p,r});
 for(const l of state.log){if(!['task','focus','energy_event'].includes(l.type)||!jid(l.id)||!Number.isFinite(jord(l.date))||l.date>date())continue;
 if(l.type==='energy_event'){if(l.energyFeedbackOnly)continue;let name=blEnergyName(l.text);if(name)records.push({id:'energy_event:'+l.id,source:'energy_event',day:l.date,time:Number.isFinite(l.time)?l.time:null,title:l.text,behaviorIds:Array.isArray(l.behaviorIds)?l.behaviorIds:null,taskId:'',cat:null,types:[],tags:[],count:1,minutes:energyEventDuration(l)??0,quantity:0,note:energyEventNote(l.energyNote),group:'energy_event:'+l.id,linked:true,energy:null});continue;}
 let t=tasks.get(l.taskId),pair=journeyLinks.get(l.id),p=pair?.p||projects.get(l.journeyId),r=pair?.r,source=l.type,day=l.date,title=source==='task'?l.text:focusRecordTitle(l);
 let tags=libraryTagNames(l.tags);if(source==='focus')tags=libraryTagNames([...tags,...libraryTagNames(l.taskTags??t?.tags)]);
 let e={id:source+':'+l.id,source,day,time:l.time??null,title,behaviorIds:source==='task'&&Array.isArray(l.behaviorIds)?l.behaviorIds:null,taskId:l.taskId||'',cat:Number.isInteger(l.cat)?l.cat:t?.cat??p?.cat,types:[blActivity(l,t,p)].filter(Boolean),tags:tags.map(taskTagKey),count:1,minutes:Math.max(0,Number(l.minutes)||0),quantity:r?Math.max(0,Number(r.quantity)||0):0,note:l.note||'',group:l.taskId?'task:'+l.taskId+':'+day:'focus:'+l.id,range:reflectInvestmentRange(l),linked:true,energy:null};
 records.push(e);if(source==='focus')focus.set(l.id,e);
 }
 for(const p of state.journeys)for(const r of p.records){if(!Number.isFinite(jord(r.day))||r.day>date())continue;let f=focus.get(r.focusId);records.push({id:'journey:'+p.id+':'+r.id,source:'journey',day:r.day,time:f?.time??null,title:p.name,taskId:'',cat:p.cat,types:[r.activityType||f?.types[0]||rewardType({name:p.name,cat:p.cat,energyLevel:p.level,rewardMode:'auto'})[0]],tags:f?.tags||[],count:1,minutes:Math.max(0,Number(r.minutes)||0),quantity:Math.max(0,Number(r.quantity)||0),note:f?.note||r.note||'',group:r.focusId?'focus:'+r.focusId:'journey:'+p.id+':'+r.id,linked:true,energy:null})}
 return records
}
function blMatches(e,c){if(!blEnabled(c)||!c.sources.includes(e.source))return false;if(e.source==='energy_event')return (c.energyNames||[]).includes(blEnergyName(e.title));let tests=[];if(c.tasks.length)tests.push(c.tasks.includes(e.taskId));if(c.tags.length)tests.push(c.tags.some(t=>e.tags.includes(t)));if(c.cats.length)tests.push(c.cats.includes(e.cat));if(c.types.length)tests.push(c.types.some(t=>e.types.includes(t)));return tests.length>0&&(c.logic==='all'?tests.every(Boolean):tests.some(Boolean))}
// Keep a task occurrence as one observation, but credit the same actual-time
// evidence as the investment report. A duration without an interval is inclusive.
function blTaskMinutes(task,focus){
 if(task.minutes>0&&!task.range)return task.minutes;
 const ranges=[task.range,...focus.map(e=>e.range)].filter(Boolean).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let total=0,end=-Infinity;
 for(const [a,b] of ranges){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}
 return total+(task.minutes>0?0:focus.filter(e=>!e.range).reduce((n,e)=>n+e.minutes,0));
}
function blProjected(b,candidates){
 candidates=candidates||blCandidates();let groups=new Map(),frozen=new Map(b.reviews.map(r=>[r.week,r.linked||[]])),completed=new Set(candidates.filter(e=>e.source==='task').map(e=>e.group)),direct=new Set(candidates.filter(e=>e.source==='task'&&e.behaviorIds?.includes(b.id)).map(e=>e.group));
 const focusByGroup=new Map();for(const e of candidates)if(e.source==='focus'&&e.taskId){if(!focusByGroup.has(e.group))focusByGroup.set(e.group,[]);focusByGroup.get(e.group).push(e)}
 for(const e of candidates){if(frozen.has(bweek(e.day))||behaviorRecordMetric(b,e.day)==='measurement')continue;if(e.source==='energy_event'&&Array.isArray(e.behaviorIds)){if(e.behaviorIds.includes(b.id))groups.set(e.id,[{...e,matched:true}]);continue;}let c=blRule(b,e.day),explicit=e.source==='task'&&e.behaviorIds?.includes(b.id),automatic=blEnabled(c)&&c.sources.includes(e.source);if(!explicit&&!automatic)continue;let key=e.group;
 // Ordinary task+focus share a task/day group only when task completion is selected and exists.
 if(e.source==='focus'&&e.taskId&&!direct.has(key)&&(!c.sources.includes('task')||!completed.has(key)))key=e.id;
 if(!groups.has(key))groups.set(key,[]);groups.get(key).push({...e,matched:!!explicit||blMatches(e,c)});
 }
 let out=[];for(const rows of groups.values()){if(!rows.some(e=>e.matched))continue;let chosen=rows.find(e=>e.source==='task')||rows.find(e=>e.source==='journey')||rows.find(e=>e.matched);out.push({...chosen,minutes:chosen.source==='task'&&chosen.taskId?blTaskMinutes(chosen,focusByGroup.get(chosen.group)||[]):chosen.minutes,source:rows.map(e=>e.source).filter((v,i,a)=>a.indexOf(v)===i).map(v=>blSources.find(s=>s[0]===v)[1]).join(' / '),title:chosen.title})}
 return out.concat([...frozen.values()].flat());
}
function blEntries(b,from,to){return b.entries.concat(blProjected(b)).filter(e=>(!from||e.day>=from)&&(!to||e.day<=to))}
function blFreeze(b,week){return blProjected(b).filter(e=>bweek(e.day)===week).map(e=>({id:e.id,day:e.day,time:e.time,count:e.count,minutes:e.minutes,quantity:e.quantity,note:jtxt(e.note,1000),title:jtxt(e.title,200),source:e.source,energy:null,linked:true}))}
function blSet(b,config,backfill=false){if(behaviorActiveRule(b).metric==='measurement')return false;let c=blConfig(config),old=blCurrent(b);if(JSON.stringify(old)===JSON.stringify(c))return false;let from=date();if(backfill&&!blPeriods(b).length){let ds=blCandidates().map(e=>e.day).sort();from=ds[0]||date()}b.links=blPeriods(b).filter(x=>x.from<from);b.links.push({from,config:c});b.resumeFrom=bnext(date());return true}
function blArchive(b){let old=blCurrent(b),from=jfrom(jord(date())+1);if(b.archived){b.savedLink=old;b.links=blPeriods(b).filter(x=>x.from<from);b.links.push({from,config:blConfig()})}else{let c=blConfig(b.savedLink||old);b.links=blPeriods(b).filter(x=>x.from<date());b.links.push({from:date(),config:c});delete b.savedLink}}
function blTagChange(key,name){for(const l of state.log){if(Array.isArray(l.taskTags))l.taskTags=libraryTagNames(l.taskTags.flatMap(n=>taskTagKey(n)===key?(name?[name]:[]):[n]))}for(const b of state.behaviors||[]){for(const r of blPeriods(b)){let c=r.config;if(name&&c.tags.includes(key))c.tags=[...new Set(c.tags.map(k=>k===key?taskTagKey(name):k))]}if(name&&b.savedLink&&b.savedLink.tags.includes(key))b.savedLink.tags=[...new Set(b.savedLink.tags.map(k=>k===key?taskTagKey(name):k))]}}
function blLabel(b){if(behaviorActiveRule(b).metric==='measurement')return '手动测量';let c=blCurrent(b),sources=blEnabled(c)?c.sources.slice():[];if(state.log.some(l=>l.type==='energy_event'&&Array.isArray(l.behaviorIds)&&l.behaviorIds.includes(b.id))&&!sources.includes('energy_event'))sources.push('energy_event');if(state.log.some(l=>l.type==='task'&&l.behaviorIds?.includes(b.id))&&!sources.includes('task'))sources.push('task');return sources.length?'自动联动 · '+sources.map(v=>blSources.find(s=>s[0]===v)[1]).join(' / '):'手动记录'}
function blOptions(items,selected){return items.map(([v,n])=>'<option value="'+esc(v)+'" '+(selected.includes(v)?'selected':'')+'>'+esc(n)+'</option>').join('')}

function blHistoryRows(query=''){
 const q=blEnergyName(query),rows=new Map();
 for(const name of energyEventNames()){const key=blEnergyName(name);if(key&&!rows.has(key))rows.set(key,name)}
 return [...rows].filter(([key])=>!q||key.includes(q)).slice(0,q?20:5);
}
function blHistoryChips(selected){
 const labels=new Map(energyEventNames().map(n=>[blEnergyName(n),n]));
 return selected.map(v=>'<span class="bl-name-chip"><input type="hidden" name="energyNames" value="'+esc(v)+'"><button type="button" class="ghost" data-name="'+esc(v)+'" onclick="blHistoryToggle(this)" aria-label="移除 '+esc(labels.get(v)||v)+'">'+esc(labels.get(v)||v)+' ×</button></span>').join('');
}
function blHistoryResults(query,selected){
 const q=blEnergyName(query),rows=blHistoryRows(query);
 return '<small class="bl-list-caption">'+(q?'搜索结果（最多 20 项）':'最近使用的 5 个名称')+'</small>'+rows.map(([v,n])=>'<button type="button" class="bl-history-result" data-name="'+esc(v)+'" aria-pressed="'+selected.includes(v)+'" onclick="blHistoryToggle(this)"><span>'+esc(n)+'</span><span aria-hidden="true">'+(selected.includes(v)?'✓':'＋')+'</span></button>').join('')+(q&&q.length<=100&&!rows.some(([v])=>v===q)&&!selected.includes(q)?'<button type="button" class="bl-history-result" data-name="'+esc(q)+'" onclick="blHistoryToggle(this)"><span>添加「'+esc(String(query).trim())+'」</span><span aria-hidden="true">＋</span></button>':'')+(!rows.length&&!q?'<small class="muted">暂无历史事件，可输入名称添加。</small>':'');
}
function blHistorySelected(form){return Array.from(form.querySelectorAll('input[name="energyNames"]'),n=>n.value)}
function blHistoryRefresh(form){const selected=blHistorySelected(form);form.querySelector('[data-bl-history-results]').innerHTML=blHistoryResults(form.querySelector('[data-bl-history-search]').value,selected);form.querySelector('[data-bl-history-count]').textContent=selected.length?selected.length+' 项':'未设置'}
function blHistoryToggle(button){
 const form=button.form,selected=blHistorySelected(form),v=blEnergyName(button.dataset.name);
 if(!v)return;const index=selected.indexOf(v);
 if(index>=0)selected.splice(index,1);else{if(selected.length>=100){toast('最多关联 100 个名称。');return}selected.push(v)}
 form.querySelector('[data-bl-history-chips]').innerHTML=blHistoryChips(selected);blHistoryRefresh(form);
}
function blRefreshSections(form){
 const sources=Array.from(form.querySelectorAll('input[name="source"]:checked'),n=>n.value);
 form.querySelector('[data-bl-task]').hidden=!sources.some(s=>s!=='energy_event');
 form.querySelector('[data-bl-energy]').hidden=!sources.includes('energy_event');
}
function blSelectionCount(node){node.querySelector('[data-bl-count]').textContent=Array.from(node.querySelectorAll('input:checked')).length+' 项'}
function blSelectionRow(name,label,rows,selected){
 return '<details class="bl-condition-row" onchange="blSelectionCount(this)"><summary><span>'+esc(label)+'</span><small data-bl-count>'+selected.length+' 项</small><span class="bl-chevron" aria-hidden="true">›</span></summary><div class="bl-condition-options">'+(rows.length?rows.map(([v,n])=>'<label class="bl-check-row"><input type="checkbox" name="'+name+'" value="'+esc(v)+'" '+(selected.includes(v)?'checked':'')+'><span>'+esc(n)+'</span></label>').join(''):'<small class="muted">暂无可选项目</small>')+'</div></details>';
}
function behaviorLinkForm(id){
 let b=behaviorById(id);if(!b||b.archived||behaviorActiveRule(b).metric==='measurement')return;
 let c=blCurrent(b),taskRows=state.tasks.map(t=>[t.id,t.name]),tagRows=[...tagIndex(state).entries()].map(([k,t])=>[k,'#'+t.name]),typeRows=activityTypes().map(t=>[t[0],t[1]]),selected=c.energyNames||[];
 for(const [rows,values] of [[taskRows,c.tasks],[tagRows,c.tags],[typeRows,c.types]])for(const v of values)if(!rows.some(r=>r[0]===v))rows.push([v,'已归档或旧值 · '+v]);
 modal('行为联动 · '+b.name,'<form id="behaviorlink"><div class="bl-section-title">自动匹配来源</div><div class="bl-sources">'+blSources.map(([v,n])=>'<label class="bl-source-chip"><input type="checkbox" name="source" value="'+v+'" '+(c.sources.includes(v)?'checked':'')+' onchange="blRefreshSections(this.form)"><span>'+n+'</span></label>').join('')+'</div><p class="bl-hint">能量事件可直接选择行为标签，无需开启名称匹配。</p><section data-bl-task '+(c.sources.some(s=>s!=='energy_event')?'':'hidden')+'><div class="bl-section-title">任务与专注匹配条件</div><div class="bl-condition-list">'+blSelectionRow('tasks','指定任务',taskRows,c.tasks)+blSelectionRow('tags','标签',tagRows,c.tags)+blSelectionRow('cats','七元素',state.cats.map((n,i)=>[String(i),n]),c.cats.map(String))+blSelectionRow('types','活动类型',typeRows,c.types)+'</div><div class="bl-logic-row"><span>条件组合</span><div class="bl-logic-options">'+[['any','任意类别'],['all','所有类别']].map(([v,n])=>'<label class="bl-logic-chip"><input type="radio" name="logic" value="'+v+'" '+(c.logic===v?'checked':'')+'><span>'+n+'</span></label>').join('')+'</div></div></section><section data-bl-energy '+(c.sources.includes('energy_event')?'':'hidden')+'><div class="bl-section-title">能量事件</div><p class="bl-hint">记录时选择「'+esc(b.name)+'」行为标签，即可计入统计。</p><details class="bl-history"><summary><span>名称自动匹配</span><small data-bl-history-count>'+(selected.length?selected.length+' 项':'未设置')+'</small><span class="bl-chevron" aria-hidden="true">›</span></summary><div class="bl-history-body"><input type="search" maxlength="100" data-bl-history-search aria-label="搜索能量事件名称" placeholder="搜索或输入事件名称…" oninput="blHistoryRefresh(this.form)"><div class="bl-history-chips" data-bl-history-chips>'+blHistoryChips(selected)+'</div><div class="bl-history-results" data-bl-history-results>'+blHistoryResults('',selected)+'</div><p class="bl-hint">完整名称匹配，明确选择或取消的行为标签优先。</p></div></details></section>'+(!blPeriods(b).length?'<label class="bl-backfill"><input type="checkbox" name="backfill"> 回溯历史记录（不补发奖励）</label>':'')+'<details class="bl-help"><summary>联动规则说明</summary><p>同类别多选为任一项匹配，未选择条件时不启用自动匹配。任务和专注同时启用时，同一任务同日的专注与完成合计为一次；没有任务实际时长时采用专注时长，有明确独立时段时合并去重；旅程专注与关联旅程记录只计一次。能量事件的时间段按实际时长统计，时间点仅计次数，不提供数量或时长。历史已结算周不改变；规则变更后的首个完整周重新建立基准。手动记录、任务与独立能量事件无法自动判定是否同一次，请勿重复录入。联动不重复计算 EP 或发放单次奖励。</p></details><button class="primary full">保存联动</button></form>');
 el('behaviorlink').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);const target=behaviorById(id);if(!target||target.archived)return;const before=JSON.stringify(state);if(blSet(target,{sources:f.getAll('source'),tasks:f.getAll('tasks'),tags:f.getAll('tags'),cats:f.getAll('cats').map(Number),types:f.getAll('types'),energyNames:f.getAll('energyNames'),logic:f.get('logic')},f.has('backfill'))&&!saveStateOrRollback(before))return;closeModal();render();toast('联动规则已保存。')};
}
