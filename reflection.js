/* V0.8: local reflection reports and unified journal. No rewards are granted by reports. */
'use strict';
const reflectColors=['#b49a60','#78916e','#6f9bab','#bd826c','#a38b70','#837495','#8c9292'];
function reflectCat(n){return Number.isInteger(n)&&n>=0&&n<7?n:7}
function reflectName(i){return reflectCat(i)===7?'未归属':state.cats[i]}
function reflectPeriod(mode='week',today=date()){let n=jord(today),w=jord(bweek(today)),month=today.slice(0,7)+'-01';if(mode==='lastweek')return {from:jfrom(w-7),to:jfrom(w-1),label:'上周'};if(mode==='month')return {from:month,to:today,label:'本月'};if(mode==='lastmonth'){let end=jfrom(jord(month)-1);return {from:end.slice(0,7)+'-01',to:end,label:'上月'}}return {from:jfrom(w),to:jfrom(n),label:'本周'}}
function reflectIn(day,from,to){return typeof day==='string'&&day>=from&&day<=to&&Number.isFinite(jord(day))}
function reflectMinutes(v){return Number.isFinite(v)&&v>0?v:0}
function reflectActivityRows(from,to){
 let logs=state.log.filter(l=>reflectIn(l.date,from,to)),tasks=logs.filter(l=>l.type==='task'),focus=logs.filter(l=>l.type==='focus'),byTask=new Map(),byFocus=new Map(focus.filter(l=>l.id).map(l=>[l.id,l])),usedFocus=new Set(),rows=[],missing=0;
 for(const l of focus)if(l.taskId){let key=l.taskId+':'+l.date;if(!byTask.has(key))byTask.set(key,[]);byTask.get(key).push(l)}
 for(const l of tasks){let linked=l.taskId?byTask.get(l.taskId+':'+l.date)||[]:[],mins=reflectMinutes(l.minutes);for(const f of linked)usedFocus.add(f);if(!mins)mins=linked.reduce((sum,f)=>sum+reflectMinutes(f.minutes),0);if(!mins)missing++;rows.push({cat:reflectCat(l.cat),day:l.date,minutes:mins,source:'task'})}
 for(const l of focus)if(!usedFocus.has(l)){let mins=reflectMinutes(l.minutes);if(!mins)missing++;rows.push({cat:reflectCat(l.cat),day:l.date,minutes:mins,source:'focus'})}
 for(const p of state.journeys)for(const r of p.records){if(!reflectIn(r.day,from,to)||r.focusId&&byFocus.has(r.focusId))continue;let mins=reflectMinutes(r.minutes);if(!mins)missing++;rows.push({cat:reflectCat(p.cat),day:r.day,minutes:mins,source:'journey'})}
 for(const b of state.behaviors||[])for(const e of b.entries||[]){if(!reflectIn(e.day,from,to))continue;let mins=reflectMinutes(e.minutes);if(!mins)missing++;rows.push({cat:reflectCat(b.cat),day:e.day,minutes:mins,source:'activity'})}
 return {rows,missing,logs}
}
function reflectElements(from,to){let {rows,missing,logs}=reflectActivityRows(from,to),values=Array.from({length:8},(_,cat)=>({cat,minutes:0,xp:0,tasks:0,activities:0}));for(const r of rows){let v=values[r.cat];v.minutes+=r.minutes;v.activities++;if(r.source==='task')v.tasks++}for(const l of logs)if(Number.isFinite(l.xp)&&l.xp>0)values[reflectCat(l.cat)].xp+=l.xp;return {values,missing,totalMinutes:values.reduce((s,x)=>s+x.minutes,0),totalXP:values.reduce((s,x)=>s+x.xp,0),totalTasks:values.reduce((s,x)=>s+x.tasks,0)}}
const reflectMetrics=[['minutes','时间'],['xp','经验'],['tasks','任务']];
function reflectMetricValue(v,m){return m==='minutes'?jf(v/60)+' h':m==='xp'?jf(v)+' XP':jf(v)+' 项'}
function reflectTabs(items,current,fn,extra=''){return '<div class="tabs reflect-tabs'+(extra?' '+extra:'')+'">'+items.map(([v,n])=>'<button class="'+(current===v?'active':'')+'" onclick="'+fn(v)+'">'+n+'</button>').join('')+'</div>'}
function reflectRadar(values,metric){
 let max=Math.max(1,...values.slice(0,7).map(v=>v[metric])),cx=160,cy=122,rad=82,point=(i,r)=>[cx+Math.sin(i*Math.PI*2/7)*rad*r,cy-Math.cos(i*Math.PI*2/7)*rad*r],poly=scale=>values.slice(0,7).map((v,i)=>point(i,scale).join(',')).join(' '),shape=values.slice(0,7).map((v,i)=>point(i,v[metric]/max).join(',')).join(' ');
 return '<svg class="reflect-radar" viewBox="0 0 320 246" role="img" aria-label="七元素'+esc(reflectMetrics.find(x=>x[0]===metric)[1])+'分布">'+[.25,.5,.75,1].map(r=>'<polygon points="'+poly(r)+'" fill="none" stroke="var(--line)"/>').join('')+values.slice(0,7).map((v,i)=>{let p=point(i,1),q=point(i,1.26);return '<line x1="'+cx+'" y1="'+cy+'" x2="'+p[0]+'" y2="'+p[1]+'" stroke="var(--line)"/><text x="'+q[0]+'" y="'+(q[1]+4)+'" text-anchor="middle" font-size="10" fill="currentColor">'+esc(Array.from(reflectName(i)).slice(0,5).join(''))+'</text>'}).join('')+'<polygon points="'+shape+'" fill="var(--green)" fill-opacity=".17" stroke="var(--green)" stroke-width="1.8"/>'+values.slice(0,7).map((v,i)=>{let p=point(i,v[metric]/max);return '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3" fill="'+reflectColors[i]+'"/>'}).join('')+'</svg>'
}
function elementReport(mode='week',metric='minutes'){if(!reflectMetrics.some(x=>x[0]===metric))metric='minutes';if(!['week','lastweek','month','lastmonth'].includes(mode))mode='week';let p=reflectPeriod(mode),r=reflectElements(p.from,p.to),total=r.values.reduce((s,v)=>s+v[metric],0),max=Math.max(1,...r.values.map(v=>v[metric]));modal('七元素报告',reflectTabs([['week','本周'],['lastweek','上周'],['month','本月'],['lastmonth','上月']],mode,v=>"elementReport('"+v+"','"+metric+"')")+'<p class="reflect-range">'+p.from+' — '+p.to+'</p><div class="reflect-summary"><div><small>已记录时长</small><strong>'+jf(r.totalMinutes/60)+' h</strong></div><div><small>累计获得</small><strong>'+r.totalXP+' XP</strong></div><div><small>完成任务</small><strong>'+r.totalTasks+' 项</strong></div></div>'+reflectTabs(reflectMetrics,metric,v=>"elementReport('"+mode+"','"+v+"')")+'<div class="journal-card reflect-chart">'+(total?reflectRadar(r.values,metric):'<div class="empty">这一时段暂无该指标记录。</div>')+r.values.filter(v=>v.cat<7||v[metric]>0).map(v=>'<div class="reflect-bar-row"><div class="flex between"><span>'+esc(reflectName(v.cat))+'</span><strong>'+reflectMetricValue(v[metric],metric)+(total?' · '+jf(v[metric]/total*100)+'%':'')+'</strong></div><div class="reflect-bar"><span style="width:'+v[metric]/max*100+'%;background:'+(reflectColors[v.cat]||'#a0a0a0')+'"></span></div></div>').join('')+'</div><p class="muted">时间为已记录的投入，不等于全天时间。同一任务同日关联专注以任务完成时长为准，任务时长为零或缺失时采用关联专注时长；旅程与其专注去重。手动行为记录独立计入，未再次计入自动联动。'+(r.missing?' 有 '+r.missing+' 条活动未记录正时长。':'')+' 旧记录缺少元素时列为未归属；独立手动活动可能与任务重叠。XP 为期间流水获得量（含周度行为奖励），不是等级或生活平衡评分。</p>','journal-sheet')}
function reflectEnergyDay(day,logs=state.log){let d=state.rhythm.days[day],entries=energyLedgerOrder(day,logs),known=!!d&&Number.isFinite(d.initial)&&Number.isFinite(d.cap)&&d.cap>0,cap=known?Math.max(1,Math.min(200,d.cap)):null,initial=known?Math.max(0,Math.min(cap,d.initial)):null,adjust=known?Number(d.adjust)||0:null,raw=known?epRound(Math.min(cap,initial+adjust)):null,low=known?Math.min(initial,raw):null,recovery=0,drain=0,calibration=0;for(const l of entries){if(l.type==='energy_calibration')calibration+=l.energy;else if(l.energy>0)recovery+=l.energy;else drain-=l.energy;if(known){raw=epRound(Math.min(cap,raw+l.energy));low=Math.min(low,raw)}}return {day,known,initial,cap,adjust,raw,low,recovery:epRound(recovery),drain:epRound(drain),calibration:epRound(calibration),entries:entries.length,checked:!!(d?.checkedAt||d?.notes||d?.season&&d.season!=='auto'),season:/^[0-3]$/.test(String(d?.season))?Number(d.season):null}}
function reflectEnergy(days=7,today=date()){days=days===30?30:7;let n=jord(today),from=jfrom(n-days+1),logs=state.log.filter(l=>reflectIn(l.date,from,today)&&Number.isFinite(l.energy)&&l.energy!==0&&l.type!=='behavior_week'),rows=Array.from({length:days},(_,i)=>reflectEnergyDay(jfrom(n-days+1+i),logs)),known=rows.filter(x=>x.known),sources=new Map();for(const l of logs){if(l.type==='energy_calibration')continue;let name=l.type==='focus'?focusRecordTitle(l):l.text||'未命名活动',key=reflectCat(l.cat)+':'+name,v=sources.get(key)||{name,cat:reflectCat(l.cat),recovery:0,drain:0};if(l.energy>0)v.recovery+=l.energy;else v.drain-=l.energy;sources.set(key,v)}let avg=k=>known.length?epRound(known.reduce((s,r)=>s+r[k],0)/known.length):null;return {rows,known:known.length,averageInitial:avg('initial'),averageEnd:avg('raw'),overdraw:known.filter(r=>r.low<0).length,recovery:epRound(rows.reduce((s,r)=>s+r.recovery,0)),drain:epRound(rows.reduce((s,r)=>s+r.drain,0)),sources:[...sources.values()]}}
function reflectEnergyChart(r){let all=r.rows.filter(x=>x.known).flatMap(x=>[x.initial,x.raw,0]),max=Math.max(1,...all),min=Math.min(0,...all),x=i=>23+i*284/Math.max(1,r.rows.length-1),y=v=>12+(max-v)/(max-min||1)*112;function line(key,color){let parts=[],seg=[];for(let i=0;i<r.rows.length;i++){let d=r.rows[i];if(d.known)seg.push([x(i),y(d[key])]);else if(seg.length){parts.push(seg);seg=[]}}if(seg.length)parts.push(seg);return parts.map(p=>'<polyline points="'+p.map(a=>a.join(',')).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="1.8"/>'+p.map(a=>'<circle cx="'+a[0]+'" cy="'+a[1]+'" r="2.5" fill="'+color+'"/>').join('')).join('')}return '<svg viewBox="0 0 320 147" class="reflect-line" role="img" aria-label="已记录起始和剩余能量变化，缺失日期不连线"><line x1="23" x2="307" y1="'+y(0)+'" y2="'+y(0)+'" stroke="var(--line)" stroke-dasharray="3 3"/><text x="3" y="'+(y(0)+3)+'" font-size="9" fill="currentColor">0</text>'+line('initial','var(--green)')+line('raw','#bd9457')+'<text x="23" y="143" font-size="9" fill="currentColor">'+r.rows[0].day.slice(5)+'</text><text x="307" y="143" text-anchor="end" font-size="9" fill="currentColor">'+r.rows[r.rows.length-1].day.slice(5)+'</text></svg>'}
function energyReport(days=7){days=days===30?30:7;let r=reflectEnergy(days),fmt=v=>v===null?'—':jf(v)+' EP',top=(key,title)=>'<h3>'+title+'</h3>'+ (r.sources.filter(s=>s[key]>0).sort((a,b)=>b[key]-a[key]).slice(0,5).map(s=>'<div class="statline"><span>'+esc(s.name)+'</span><strong class="'+(key==='recovery'?'ep-positive':'ep-negative')+'">'+(key==='recovery'?'+':'−')+jf(s[key])+' EP</strong></div>').join('')||'<p class="muted">暂无记录。</p>');modal('历史能量分析',reflectTabs([['7','近7天'],['30','近30天']],String(days),v=>'energyReport('+v+')')+'<div class="reflect-summary"><div><small>平均起始</small><strong>'+fmt(r.averageInitial)+'</strong></div><div><small>平均记录剩余</small><strong>'+fmt(r.averageEnd)+'</strong></div><div><small>曾超支天数</small><strong>'+r.overdraw+' / '+r.known+'</strong></div></div><div class="journal-card"><div class="flex between"><strong>能量趋势</strong><small>'+r.known+'/'+days+' 天有保存预算</small></div>'+(r.known?reflectEnergyChart(r):'<p>尚无保存的每日预算。</p>')+'<div class="reflect-legend"><span>● 起始</span><span>● 剩余（含今日截至目前）</span></div></div><div class="reflect-summary"><div><small>活动恢复合计</small><strong class="ep-positive">+'+jf(r.recovery)+' EP</strong></div><div><small>活动消耗合计</small><strong class="ep-negative">−'+jf(r.drain)+' EP</strong></div></div><div class="journal-card">'+top('drain','主要消耗活动')+top('recovery','主要恢复活动')+'</div><details class="garden-archive"><summary>逐日记录</summary>'+r.rows.slice().reverse().map(d=>'<div class="statline"><span>'+esc(d.day)+(d.season!==null?' · '+esc(seasonInfo[d.season][1]):'')+'</span><div class="reflect-day"><strong>'+(d.known?fmt(d.initial)+' → '+fmt(d.raw):'预算未记录')+'</strong><small>恢复 +'+jf(d.recovery)+' · 消耗 −'+jf(d.drain)+(d.known&&d.adjust?' · 调整 '+epText(d.adjust):'')+(d.calibration?' · 校准 '+epText(d.calibration):'')+'</small></div></div>').join('')+'</details><button class="ghost full" type="button" onclick="energyCalibrationHistory()">查看能量校准记录 ›</button><p class="muted">依据已保存的每日预算和能量流水重算，按现有上限规则保留负值，不使用今日默认值填补历史缺失。活动合计不含手动额外调整及能量校准；无预算日不计算剩余或超支。自动估算与手动反馈均为游戏化记录，不是医学测量；只展示历史明确标记的季节，不倒推周期。</p>','journal-sheet')}
const lifeKinds=[['all','全部'],['task','任务'],['focus','专注'],['journey','旅程'],['rhythm','身心'],['energy','能量'],['behavior','行为']];
function lifeMigrate(s){let seen=new Set();s.lifeNotes=(Array.isArray(s.lifeNotes)?s.lifeNotes:[]).filter(n=>n&&Number.isFinite(jord(n.day))&&typeof n.note==='string'&&n.note.trim()).map(n=>{let id=jid(n.id)&&!seen.has(n.id)?n.id:uid();seen.add(id);return {id,day:n.day,title:jtxt(n.title||'随笔',100),note:jtxt(n.note,10000),tags:libraryTagNames(n.tags),cat:Number.isInteger(n.cat)&&n.cat>=0&&n.cat<7?n.cat:null,time:Number.isFinite(n.time)?n.time:null}});deepReviewMigrate(s);return s}
function lifeEntries(){let rows=[],focus=new Map(state.log.filter(l=>l.type==='focus'&&l.id).map(l=>[l.id,l])),pairs=new Map();for(const p of state.journeys)for(const r of p.records)if(r.focusId)pairs.set(r.focusId,{p,r});function push(e){if(typeof e.note==='string'&&e.note.trim()&&Number.isFinite(jord(e.day)))rows.push(e)}
 for(const l of state.log){if(l.type==='energy_event')push({kind:'energy',id:l.id,day:l.date,time:l.time,title:l.text,note:energyEventNote(l.energyNote),minutes:energyEventDuration(l),energy:l.energy});if(l.type==='task')push({kind:'task',id:l.id,day:l.date,time:l.time,title:l.text,note:l.note,tags:l.tags,cat:l.cat,minutes:l.minutes,energy:l.energy});if(l.type==='focus'){let pair=pairs.get(l.id);push({kind:pair?'journey':'focus',also:pair?'focus':'',id:l.id,day:l.date,time:l.time,title:focusRecordTitle(l),note:[...new Set([l.note,pair?.r.note].filter(n=>typeof n==='string'&&n.trim()))].join('\n\n'),tags:l.tags,cat:l.cat,minutes:l.minutes,energy:l.energy,edit:'focus',projectId:pair?.p.id})}}
 for(const p of state.journeys)for(const r of p.records){if(r.focusId&&focus.has(r.focusId))continue;push({kind:'journey',id:r.id,day:r.day,title:p.name,note:r.note,cat:p.cat,minutes:r.minutes,projectId:p.id,edit:r.focusId?'none':'journey'})}
 for(const [day,d] of Object.entries(state.rhythm.days))push({kind:'rhythm',id:day,day,title:'身心状态',note:d.notes,initial:d.initial});
 for(const b of state.behaviors||[])for(const e of b.entries)push({kind:'behavior',id:e.id,day:e.day,time:e.time,title:b.name,note:e.note,cat:b.cat,minutes:e.minutes,energy:e.energy,behaviorId:b.id});
 for(const n of state.lifeNotes||[])push({...n,kind:'personal'});
 for(const n of state.periodReviews||[])if(n.saved&&deepReviewBounds(n.kind,n.start))push({id:deepReviewKey(n.kind,n.start),kind:'personal',review:n,day:deepReviewBounds(n.kind,n.start).to,time:n.updated,title:deepReviewTitle(n.kind,n.start),note:deepReviewMarkdown(n),tags:[],cat:null});
 return rows.sort((a,b)=>b.day.localeCompare(a.day)||(b.time||0)-(a.time||0))}
function lifeKindLabel(k){return lifeKinds.find(x=>x[0]===k)?.[1]||'随笔'}
function lifeCardEdit(label,fn,args,icon='pencil'){if(!args.every(x=>typeof x==='string'&&(/^[a-z0-9]+$/i.test(x)||/^\d{4}-\d{2}-\d{2}$/.test(x))))return '';return '<button type="button" class="life-card-edit" aria-label="'+esc(label)+'" title="'+esc(label)+'" onclick="'+fn+'('+args.map(x=>"'"+x+"'").join(',')+')">'+journalIcon(icon)+'</button>'}
function lifeCard(e){let label=(e.review?'复盘':lifeKindLabel(e.kind))+(e.also?' · 专注':''),meta='<span>'+esc(label)+'</span>'+(Number.isInteger(e.cat)&&e.cat>=0&&e.cat<7?'<span>'+esc(state.cats[e.cat])+'</span>':'')+journalDuration(e.minutes)+(Number.isFinite(e.initial)?'<span>起始 '+jf(e.initial)+' EP</span>':'');let action=e.review?lifeCardEdit('编辑复盘','deepReviewEditor',[e.review.kind,e.review.start]):e.kind==='personal'?lifeCardEdit('编辑随笔','lifeNoteForm',[e.id]):e.kind==='task'?lifeCardEdit('编辑想法','editTaskNote',[e.id]):e.edit==='focus'||e.kind==='focus'?lifeCardEdit('编辑专注','focusNoteForm',[e.id]):e.edit==='journey'?lifeCardEdit('编辑学习记录','journeyEditRecord',[e.projectId,e.id]):e.kind==='energy'?lifeCardEdit('编辑能量事件','lifeEnergyEdit',[e.id]):e.kind==='behavior'?lifeCardEdit('查看原记录','behaviorHistory',[e.behaviorId],'sliders'):e.kind==='rhythm'&&Number.isFinite(jord(e.day))?lifeCardEdit('编辑感受','lifeRhythmEdit',[e.day]):'';return '<article class="journal-card life-journal-card'+(action?' has-edit':'')+'"><h3>'+esc(e.title||'未命名记录')+'</h3>'+action+journalMeta(meta,journalEnergy(e))+journalTags(e.tags)+journalNote(e.note)+'</article>'}
function lifeEnergyEdit(id){energyEventForm(id,true)}
let lifeFilter='all',lifeQuery='';
function lifeFiltered(){let q=normalizeTaskName(lifeQuery);return lifeEntries().filter(e=>(lifeFilter==='all'||e.kind===lifeFilter||e.also===lifeFilter)&&[e.title,e.note,e.day,e.review?'复盘':lifeKindLabel(e.kind),reflectName(e.cat),...libraryTagNames(e.tags)].some(v=>normalizeTaskName(v).includes(q)))}
function lifeJournal(filter=lifeFilter){lifeFilter=lifeKinds.some(x=>x[0]===filter)?filter:'all';let rows=lifeFiltered();modal('人生手记',journalSearch('life-search',lifeQuery,'搜索手记、标签、日期')+reflectTabs(lifeKinds,lifeFilter,v=>"lifeJournal('"+v+"')",'life-journal-tabs')+'<div class="journal-toolbar flex between"><small>'+rows.length+' 条手记</small><button class="journal-action" onclick="exportLifeJournal()">'+journalIcon('export')+' 导出当前筛选</button></div><div class="journal-list">'+journalGroups(rows.slice(0,200),e=>e.day,lifeCard)+'</div>'+(!rows.length?'<p class="journal-empty">暂无手记。完成活动并记录感受后，手记会自动汇集。</p>':'')+(rows.length>200?'<p class="journal-empty">仅展示前200条，搜索或导出可访问其余记录。</p>':''),'journal-sheet');el('life-search').onsubmit=e=>{e.preventDefault();lifeQuery=jtxt(new FormData(e.target).get('q'),200);lifeJournal()}}
function lifeSaveNote(id,data){let old=id?state.lifeNotes.find(n=>n.id===id):null;if(id&&!old)return false;let day=data.day,note=String(data.note||'').trim(),title=String(data.title||'').trim().slice(0,100)||'随笔',tags=canonicalTags(data.tags||[]),cat=data.cat===null||data.cat===''?null:Number(data.cat);if(!Number.isFinite(jord(day))||day>date()||!note||note.length>10000||tags.length>12||tags.join('，').length>300||cat!==null&&(!Number.isInteger(cat)||cat<0||cat>6))return false;rememberTags(tags,old?.tags);let v={day,title,note,tags,cat,time:old?old.time:day===date()?Date.now():null};if(old)Object.assign(old,v);else state.lifeNotes.push({id:uid(),...v});save();return true}
function lifeNoteForm(id,draft){let n=id?state.lifeNotes.find(x=>x.id===id):draft||{day:date(),title:'',note:'',tags:[],cat:null};if(!n)return;modal(id?'编辑随笔':'写一篇随笔','<form id="life-note">'+field('日期','day',n.day,'date','max="'+date()+'"')+'<label class="field">标题（选填）<input name="title" maxlength="100" value="'+esc(n.title)+'"></label><label class="field">归属元素（选填）<select name="cat"><option value="" '+(n.cat===null?'selected':'')+'>不归属</option>'+opts(n.cat)+'</select></label><label class="field">此刻想记录什么？<textarea name="note" rows="7" maxlength="10000" required style="width:100%">'+esc(n.note)+'</textarea></label>'+tagEditor(n,'focus')+'<button class="primary full">保存随笔</button>'+(id?'<button class="ghost full" type="button" onclick="lifeDeleteNote(\''+id+'\')">删除随笔</button>':'')+'<button class="ghost full" type="button" onclick="lifeJournal()">返回手记</button></form>','journal-sheet');el('life-note').onsubmit=e=>{e.preventDefault();let f=e.target.elements,tags=tagEditorValue(e.target,'focus');if(!tags)return;if(lifeSaveNote(id,{day:f.day.value,title:f.title.value,note:f.note.value,cat:f.cat.value,tags})){lifeJournal();toast('随笔已保存。')}else toast('请检查日期与正文。')}}
function lifeDeleteNote(id){if(!confirm('删除这篇随笔？'))return;state.lifeNotes=state.lifeNotes.filter(n=>n.id!==id);save();lifeJournal()}
function lifeRhythmEdit(day){let d=state.rhythm.days[day];if(!d||!Number.isFinite(jord(day)))return;modal('编辑身心感受','<p>'+esc(day)+'</p><form id="life-rhythm"><textarea name="note" rows="5" maxlength="300" style="width:100%">'+esc(d.notes||'')+'</textarea><button class="primary full">保存感受</button></form>');el('life-rhythm').onsubmit=e=>{e.preventDefault();d.notes=jtxt(e.target.elements.note.value,300);d.stateRecordedAt=Date.now();save();lifeJournal()}}
function lifeMarkdown(rows=lifeFiltered()){return '# 七境 · 人生手记\n\n'+rows.map(e=>'## '+e.day+' · '+e.title+'\n\n来源：'+(e.review?'复盘':lifeKindLabel(e.kind))+(e.also?' / 专注':'')+(Number.isInteger(e.cat)&&e.cat>=0&&e.cat<7?' · '+state.cats[e.cat]:'')+'\n\n'+(libraryTagNames(e.tags).length?'标签：'+libraryTagNames(e.tags).map(n=>'#'+n).join(' ')+'\n\n':'')+e.note+'\n\n').join('')}
function exportLifeJournal(){let u=URL.createObjectURL(new Blob([lifeMarkdown()],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='lifequest-journal-'+date()+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
const reflectionMenuIcons={"review":["#748675","<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18M8 14h8m-8 3h5\"/>"],"atlas":["#9582B5","<path d=\"m6 3-4 6 10 12L22 9l-4-6H6ZM2 9h20M6 3l6 18 6-18\"/>"],"elements":["#A58D61","<path d=\"M21 12a9 9 0 1 1-9-9v9Z\"/><path d=\"M15 3.5a7.5 7.5 0 0 1 5.5 5.5H15Z\"/>"],"energy":["#9582B5","<path d=\"M2 12h5l3-8 4 16 3-8h5\"/>"],"journal":["#A38B74","<rect x=\"4\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M2 7h4M2 12h4M2 17h4M9 7h5m-5 4h3\"/><path d=\"m14 18 1-4 5-5 2 2-5 5-3 2Z\" fill=\"var(--paper)\"/>"],"behavior":["#748A91","<path d=\"M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3\"/><path d=\"M3 12s3.3-5 9-5 9 5 9 5-3.3 5-9 5-9-5-9-5Z\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>"]};
function reflectionMenuIcon(key){const [color,shape]=reflectionMenuIcons[key];return '<span class="reflection-menu-icon" style="--reflection-icon-color:'+color+'"><svg data-reflection-icon="'+key+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shape+'</svg></span>'}
function reflectionLinks(){return '<div class="reflection-links"><button onclick="periodReview()">'+reflectionMenuIcon('review')+'<div><strong>旅程复盘</strong><small>周月回顾 · 行动与感受</small></div><b>›</b></button><button onclick="energyAtlas()">'+reflectionMenuIcon('atlas')+'<div><strong>个人能量图谱</strong><small>活动样本 · 恢复与消耗</small></div><b>›</b></button><button onclick="elementReport()">'+reflectionMenuIcon('elements')+'<div><strong>七元素报告</strong><small>时间 · XP · 任务</small></div><b>›</b></button><button onclick="energyReport()">'+reflectionMenuIcon('energy')+'<div><strong>历史能量分析</strong><small>恢复 · 消耗 · 节律</small></div><b>›</b></button><button onclick="lifeJournal()">'+reflectionMenuIcon('journal')+'<div><strong>人生手记</strong><small>想法 · 感受 · 复盘</small></div><b>›</b></button><button onclick="openBehaviorFrom(\'profile\')">'+reflectionMenuIcon('behavior')+'<div><strong>行为观察</strong><small>长期趋势 · 每周回顾</small></div><b>›</b></button></div>'}


/* V0.17: read-only period review and personal energy atlas. */
const reviewPeriods=[['week','本周'],['lastweek','上周'],['month','本月'],['lastmonth','上月']];
function reviewPeriod(mode,today=date()){return reflectPeriod(reviewPeriods.some(x=>x[0]===mode)?mode:'week',today)}
function reviewPrevious(p,mode){
 const days=jord(p.to)-jord(p.from)+1;
 if(mode==='week'||mode==='lastweek'){const start=jord(p.from)-7;return {from:jfrom(start),to:jfrom(start+days-1)}}
 const end=jord(p.from)-1,start=jord(jfrom(end).slice(0,7)+'-01');
 return {from:jfrom(start),to:jfrom(Math.min(end,start+days-1))};
}
function reviewEnergyAtlas(from,to){
 const groups=new Map();
 for(const l of state.log){
  if(!reflectIn(l.date,from,to)||!['task','focus','behavior','energy_event'].includes(l.type)||!Number.isFinite(l.energy))continue;
  const name=String(l.type==='focus'?focusRecordTitle(l):l.text||'未命名活动').trim()||'未命名活动',cat=reflectCat(l.cat),key=JSON.stringify([cat,normalizeTaskName(name)]);
  const g=groups.get(key)||{name,cat,count:0,total:0,timedCount:0,timedMinutes:0,timedEnergy:0,recovery:0,drain:0,neutral:0};
  g.count++;g.total+=l.energy;if(l.energy>0)g.recovery++;else if(l.energy<0)g.drain++;else g.neutral++;
  const m=reflectMinutes(l.minutes);if(m){g.timedCount++;g.timedMinutes+=m;g.timedEnergy+=l.energy}groups.set(key,g);
 }
 return [...groups.values()].map(g=>({...g,total:epRound(g.total),average:epRound(g.total/g.count),per30:g.timedMinutes?epRound(g.timedEnergy*30/g.timedMinutes):null})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
function reviewData(mode='week',today=date()){
 mode=reviewPeriods.some(x=>x[0]===mode)?mode:'week';
 const p=reviewPeriod(mode,today),previous=reviewPrevious(p,mode),current=reflectElements(p.from,p.to),prior=reflectElements(previous.from,previous.to),days=jord(p.to)-jord(p.from)+1;
 const energyDays=Array.from({length:days},(_,i)=>reflectEnergyDay(jfrom(jord(p.from)+i))),known=energyDays.filter(d=>d.known);
 const logs=state.log.filter(l=>reflectIn(l.date,p.from,p.to)),atlas=reviewEnergyAtlas(p.from,p.to);
 const focusMinutes=logs.filter(l=>l.type==='focus').reduce((s,l)=>s+reflectMinutes(l.minutes),0);
 const notes=lifeEntries().filter(n=>reflectIn(n.day,p.from,p.to));
 return {mode,p,previous,current,prior,days,previousDays:jord(previous.to)-jord(previous.from)+1,focusMinutes,notes,atlas,energy:{known:known.length,overdraw:known.filter(d=>d.low<0).length,recovery:epRound(energyDays.reduce((s,d)=>s+d.recovery,0)),drain:epRound(energyDays.reduce((s,d)=>s+d.drain,0))}};
}
function reviewDelta(current,prior,unit=''){
 const diff=current-prior;return (diff>0?'+':diff<0?'−':'')+jf(Math.abs(diff))+unit;
}
function reviewEnergyText(n){return n===null?'—':epText(n)+' EP'}
function reviewAtlasRows(rows){
 if(!rows.length)return '<p class="muted">暂无符合条件的能量记录。</p>';
 const max=Math.max(1,...rows.map(g=>Math.abs(g.average)));
 return rows.map(g=>'<div class="review-activity"><div class="flex between"><strong class="grow">'+esc(g.name)+'</strong><strong class="'+(g.average>0?'ep-positive':g.average<0?'ep-negative':'')+'">'+reviewEnergyText(g.average)+'</strong></div><small>'+esc(reflectName(g.cat))+' · '+g.count+' 次 · 恢复 '+g.recovery+' / 持平 '+g.neutral+' / 消耗 '+g.drain+'</small><div class="review-energy-track" aria-hidden="true"><i style="left:'+(g.average<0?50-Math.abs(g.average)/max*50:50)+'%;width:'+Math.abs(g.average)/max*50+'%;background:'+(g.average<0?'#bd826c':'#78916e')+'"></i></div><small>累计 '+reviewEnergyText(g.total)+' · 每30分钟 '+reviewEnergyText(g.per30)+'（'+g.timedCount+' 次有时长）'+(g.count<3?' · 样本不足':'')+'</small></div>').join('');
}
function energyAtlas(mode='month',filter='all'){
 mode=reviewPeriods.some(x=>x[0]===mode)?mode:'month';filter=['all','recovery','drain','neutral','small'].includes(filter)?filter:'all';
 const p=reviewPeriod(mode),groups=reviewEnergyAtlas(p.from,p.to),stable=groups.filter(g=>g.count>=3),small=groups.filter(g=>g.count<3);
 const recovery=stable.filter(g=>g.average>0).sort((a,b)=>b.average-a.average),drain=stable.filter(g=>g.average<0).sort((a,b)=>a.average-b.average),neutral=stable.filter(g=>g.average===0);
 const sections=[['recovery','平均恢复',recovery],['drain','平均消耗',drain],['neutral','平均持平',neutral],['small','样本不足 · 暂不排名',small]];
 modal('个人能量图谱',reflectTabs(reviewPeriods,mode,v=>"energyAtlas('"+v+"','"+filter+"')")+'<p class="reflect-range">'+p.from+' — '+p.to+'</p><div class="reflect-summary"><div><small>已记录活动</small><strong>'+groups.length+' 类</strong></div><div><small>能量记录</small><strong>'+groups.reduce((s,g)=>s+g.count,0)+' 次</strong></div><div><small>至少3次样本</small><strong>'+stable.length+' 类</strong></div></div>'+reflectTabs([['all','全部'],['recovery','恢复'],['drain','消耗'],['neutral','持平'],['small','待积累']],filter,v=>"energyAtlas('"+mode+"','"+v+"')")+(groups.length?sections.filter(s=>filter==='all'||filter===s[0]).map(s=>'<div class="journal-card"><h3>'+s[1]+'</h3>'+reviewAtlasRows(s[2])+'</div>').join(''):'<div class="empty">完成活动并记录能量后，图谱会逐步形成。</div>')+'<p class="muted">仅汇总已保存的任务、专注、行为和手动能量事件 EP 流水（含明确保存的 0 EP），同名同元素合并，未记录 EP 的活动不计入。单次平均按全部样本；每30分钟按有正时长的记录计算总EP÷总时长×30，并标注样本数。旧记录可能包含固定值或系统估算，无法可靠区分时不当作纯主观反馈。恢复为账本中的原始活动变化，未扣除每日上限溢出。图谱用于自我观察，不是医学测量或因果判断。</p><button class="ghost full" onclick="periodReview(\''+mode+'\')">返回旅程复盘</button>','journal-sheet');
}
function periodReview(mode='week'){
 const r=reviewData(mode),p=r.p,c=r.current,prev=r.prior,top=c.values.filter(v=>v.minutes>0).sort((a,b)=>b.minutes-a.minutes)[0],max=Math.max(1,...c.values.map(v=>v.minutes)),validCompare=r.days===r.previousDays&&(prev.totalMinutes>0||prev.totalTasks>0||prev.totalXP>0);
 const summary='<div class="reflect-summary"><div><small>已记录时长</small><strong>'+jf(c.totalMinutes/60)+' h</strong></div><div><small>完成任务</small><strong>'+c.totalTasks+' 项</strong></div><div><small>获得经验</small><strong>'+c.totalXP+' XP</strong></div></div>';
 const comparison='<div class="journal-card"><h3>同期对照</h3><p class="muted">'+r.previous.from+' — '+r.previous.to+'（'+r.previousDays+' 天）</p>'+(validCompare?'<div class="statline"><span>已记录时长变化</span><strong>'+reviewDelta(c.totalMinutes/60,prev.totalMinutes/60,' h')+'</strong></div><div class="statline"><span>完成任务变化</span><strong>'+reviewDelta(c.totalTasks,prev.totalTasks,' 项')+'</strong></div><div class="statline"><span>获得经验变化</span><strong>'+reviewDelta(c.totalXP,prev.totalXP,' XP')+'</strong></div>':'<p class="muted">'+(r.days!==r.previousDays?'月份天数不同，暂不直接比较总量。':'对照期间暂无可比较记录。')+'</p>')+'</div>';
 const bars='<div class="journal-card"><h3>七元素投入</h3>'+(c.totalMinutes?c.values.filter(v=>v.cat<7||v.minutes>0).map(v=>'<div class="reflect-bar-row"><div class="flex between"><span>'+esc(reflectName(v.cat))+'</span><strong>'+jf(v.minutes/60)+' h · '+jf(v.minutes/c.totalMinutes*100)+'%</strong></div><div class="reflect-bar"><span style="width:'+v.minutes/max*100+'%;background:'+(reflectColors[v.cat]||'#a0a0a0')+'"></span></div></div>').join(''):'<p class="muted">尚无投入时长记录。</p>')+'</div>';
 const insights='<div class="journal-card"><h3>'+ (r.mode.endsWith('month')?(r.mode==='month'?'本月洞察':'上月洞察'):(r.mode==='week'?'本周洞察':'上周洞察'))+'</h3>'+deepReviewInsightMarkup(r)+(top?'<p>已记录投入最多的是 '+esc(reflectName(top.cat))+'（'+jf(top.minutes/c.totalMinutes*100)+'%）。这不是生活平衡评分。</p>':'<p>暂时没有足够的时长记录。</p>')+'<div class="statline"><span>专注记录时长（已含于投入统计或与任务去重）</span><strong>'+jf(r.focusMinutes/60)+' h</strong></div><div class="statline"><span>活动恢复 / 消耗</span><strong>+'+jf(r.energy.recovery)+' / −'+jf(r.energy.drain)+' EP</strong></div><div class="statline"><span>曾超支 / 有预算记录的天数</span><strong>'+r.energy.overdraw+' / '+r.energy.known+'</strong></div><button class="ghost full" onclick="energyAtlas(\''+r.mode+'\')">查看个人能量图谱 ›</button></div>';
 const memories='<div class="journal-card"><h3>值得记住的瞬间</h3>'+(r.notes.some(n=>!n.review)?r.notes.filter(n=>!n.review).slice(0,3).map(n=>'<div class="review-memory"><small>'+esc(n.day)+' · '+esc(n.title||'手记')+'</small><p>'+esc(Array.from(n.note).slice(0,160).join(''))+(Array.from(n.note).length>160?'…':'')+'</p></div>').join(''):'<p class="muted">本期尚无手记。也可以直接写一份复盘。</p>')+'<button class="ghost full" onclick="lifeJournal()">查看人生手记 ›</button></div>';
 modal('旅程复盘',reflectTabs(reviewPeriods,r.mode,v=>"periodReview('"+v+"')")+'<p class="reflect-range">'+p.from+' — '+p.to+'（'+r.days+' 天）</p>'+summary+comparison+bars+insights+memories+deepReviewMonthlyMarkup(r)+deepReviewPanel(r)+'<p class="muted">投入为已记录的去重时长，不等于全天时间；独立手动行为可能重叠。'+(c.missing?'本期 '+c.missing+' 条活动没有正时长。':'')+' 能量仅依据保存的流水与预算，不填补缺失日期。报告不改变任何奖励、任务或历史记录。</p><button class="ghost full" onclick="deepReviewArchive()">查看复盘档案 ›</button>','journal-sheet');deepReviewBind();
}

/* V0.17.1: one editable review per calendar period, including drafts. */
const deepReviewFields=[['memory','最值得记住的事情','收获、快乐、经历，或值得珍藏的瞬间。'],['feeling','感受与发现','这一段时间过得怎么样？什么滋养了我，什么让我疲惫？'],['change','想做出的改变','想保持什么、减少什么，或者尝试什么？']];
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
 return '<div class="journal-card"><h3>'+(kind==='week'?'上周':'上月')+'想做出的改变</h3>'+(n?.change.trim()?'<p class="deep-review-text">'+esc(n.change)+'</p><small>来自'+(n.saved?'已保存复盘':'草稿')+' · '+esc(n.start)+'，仅供回顾，不自动添加任务。</small>':'<p class="muted">上一周期还没有记录改变。</p>')+'</div>';
}
function deepReviewInsightMarkup(r){
 const c=r.current,p=r.prior,rows=[],compare=r.days===r.previousDays&&p.totalMinutes>0&&c.totalMinutes>0;
 if(compare){
  const diff=c.values.map((v,i)=>({cat:v.cat,minutes:v.minutes-p.values[i].minutes})),up=diff.filter(v=>v.minutes>0).sort((a,b)=>b.minutes-a.minutes)[0],down=diff.filter(v=>v.minutes<0).sort((a,b)=>a.minutes-b.minutes)[0];
  rows.push(['时间投入',[up?'较同期增加最多的是 '+reflectName(up.cat)+'（+'+jf(up.minutes/60)+'h）':'',down?'减少最多的是 '+reflectName(down.cat)+'（−'+jf(-down.minutes/60)+'h）':''].filter(Boolean).join('；')||'各元素记录时长与同期一致。']);
 }else rows.push(['时间投入','尚无等长同期的有效时长记录，暂不判断变化。']);
 const reliable=r.atlas.filter(g=>g.count>=3),rec=reliable.filter(g=>g.average>0).sort((a,b)=>b.average-a.average)[0],drain=reliable.filter(g=>g.average<0).sort((a,b)=>a.average-b.average)[0];
 rows.push(['能量变化',[rec?rec.name+' 单次平均恢复 '+reviewEnergyText(rec.average)+'（'+rec.count+'次）':'',drain?drain.name+' 单次平均消耗 '+reviewEnergyText(drain.average)+'（'+drain.count+'次）':''].filter(Boolean).join('；')||'尚无至少3次的非持平活动样本，继续观察。']);
 const journeys=(state.journeys||[]).filter(j=>j.records.some(n=>reflectIn(n.day,r.p.from,r.p.to)&&Number(n.quantity)>0)),xp=c.values.filter(v=>v.cat<7&&v.xp>0).sort((a,b)=>b.xp-a.xp)[0];
 rows.push(['成长轨迹',(journeys.length?'有 '+journeys.length+' 个旅程记录了正完成量。':'暂无旅程完成量进展记录。')+(xp?' '+reflectName(xp.cat)+' 获得的经验最多（'+xp.xp+' XP）。':'')]);
 return '<div class="deep-review-insights">'+rows.map(([label,value])=>'<div><strong>'+label+'</strong><p>'+esc(value)+'</p></div>').join('')+'</div>';
}
function deepReviewMonthlyMarkup(r){
 if(!r.mode.endsWith('month'))return '';
 const rows=(state.periodReviews||[]).filter(n=>n.kind==='week'&&n.saved&&n.start<=r.p.to&&jfrom(jord(n.start)+6)>=r.p.from).sort((a,b)=>a.start.localeCompare(b.start));
 return '<div class="journal-card"><h3>本月关联周复盘</h3>'+(rows.length?rows.map(n=>'<details class="garden-archive"><summary>'+esc(deepReviewTitle(n.kind,n.start))+'</summary>'+deepReviewFields.filter(([k])=>n[k].trim()).map(([k,label])=>'<strong>'+label+'</strong><p class="deep-review-text">'+esc(n[k])+'</p>').join('')+'<button class="ghost full" onclick="deepReviewEditor(\'week\',\''+n.start+'\')">查看或编辑 ›</button></details>').join(''):'<p class="muted">暂无与本月重叠的已保存周复盘。</p>')+'<small>跨月的一周以完整周复盘显示，不拆分或重复写入。</small></div>';
}
function deepReviewFormMarkup(kind,start){
 const n=deepReviewGet(kind,start)||{},k=kind==='week'?'本周':'本月',next=kind==='week'?'下周':'下月';
 const label=(key,l)=>key==='change'?next+l:k+l;
 return '<div class="journal-card"><h3>我的复盘</h3><form id="deep-review-form" data-kind="'+kind+'" data-start="'+start+'">'+deepReviewFields.map(([key,l,placeholder])=>'<label class="field">'+label(key,l)+'<textarea name="'+key+'" maxlength="3000" rows="4" placeholder="'+esc(placeholder)+'" oninput="deepReviewInput(this.form)">'+esc(n[key]||'')+'</textarea></label>').join('')+'<p id="deep-review-status" role="status" class="muted">'+(n.saved?'已保存 · 修改会自动保存':n.updated?'草稿已保存':'输入后自动保存草稿')+'</p><button type="button" class="ghost full" onclick="deepReviewTask(this.form)">将改变转为待办 ›</button><button class="primary full" type="submit">保存本期复盘</button></form></div>';
}
function deepReviewPanel(r){const kind=r.mode.endsWith('month')?'month':'week',start=r.p.from;return deepReviewPriorMarkup(kind,start)+deepReviewFormMarkup(kind,start)}
function deepReviewRead(form){return Object.fromEntries(deepReviewFields.map(([k])=>[k,form.elements[k].value]))}
function deepReviewInput(form,finalize=false){
 const values=deepReviewRead(form),ok=deepReviewPut(form.dataset.kind,form.dataset.start,values,finalize),n=deepReviewGet(form.dataset.kind,form.dataset.start);
 el('deep-review-status').textContent=ok?(n?.saved?'已保存 · 可继续编辑':n?'草稿已保存':'输入后自动保存草稿'):'未保存，请检查内容或存档警告';
 return ok;
}
function deepReviewBind(){const f=el('deep-review-form');if(!f)return;f.onsubmit=e=>{e.preventDefault();if(deepReviewInput(e.target,true))toast('本期复盘已保存至人生手记。')}}
function deepReviewEditor(kind,start){if(!deepReviewBounds(kind,start))return;modal(deepReviewTitle(kind,start),deepReviewPriorMarkup(kind,start)+deepReviewFormMarkup(kind,start)+'<button class="ghost full" onclick="deepReviewArchive()">返回复盘档案</button>'+(deepReviewGet(kind,start)?'<button class="danger full" onclick="deepReviewDelete(\''+kind+'\',\''+start+'\')">删除本期复盘</button>':''),'journal-sheet');deepReviewBind()}
function reviewNoteForm(mode='week'){const r=reviewData(mode);deepReviewEditor(r.mode.endsWith('month')?'month':'week',r.p.from)}
function deepReviewDelete(kind,start){if(!confirm('删除这份复盘及草稿？不影响任务或其他手记。'))return;state.periodReviews=(state.periodReviews||[]).filter(n=>n.kind!==kind||n.start!==start);if(save())deepReviewArchive()}
function deepReviewArchive(filter='all'){
 filter=['all','week','month'].includes(filter)?filter:'all';
 const rows=(state.periodReviews||[]).filter(n=>filter==='all'||n.kind===filter).sort((a,b)=>b.start.localeCompare(a.start)||b.kind.localeCompare(a.kind));
 modal('复盘档案',reflectTabs([['all','全部'],['week','周复盘'],['month','月复盘']],filter,v=>"deepReviewArchive('"+v+"')")+'<p class="muted">每个周期一份记录；草稿也可继续编辑。旧版随笔形式的复盘仍保留在人生手记。</p>'+(rows.length?rows.map(n=>'<div class="journal-card"><strong>'+esc(deepReviewTitle(n.kind,n.start))+'</strong><p class="muted">'+(n.saved?'已保存':'草稿')+'</p><p class="deep-review-text">'+esc(Array.from(n.memory||n.feeling||n.change||'尚未填写').slice(0,120).join(''))+'</p><button class="ghost full" onclick="deepReviewEditor(\''+n.kind+'\',\''+n.start+'\')">查看或编辑 ›</button></div>').join(''):'<div class="empty">尚无独立复盘。</div>')+'<button class="ghost full" onclick="periodReview()">返回旅程复盘</button>','journal-sheet');
}
function deepReviewTask(form){
 const field=form.elements.change,value=field.value,selection=value.slice(field.selectionStart||0,field.selectionEnd||0).trim(),name=(selection||value.split(/\r?\n/).find(s=>s.trim())||'').trim().slice(0,100);
 if(!name){toast('请先填写想做出的改变。');return}
 if(!deepReviewInput(form))return;
 taskForm(undefined,{...quickTaskDraft(name,null),planInbox:true,tags:[]});
}
