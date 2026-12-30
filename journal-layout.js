/* Shared journal presentation; no mutation of saved records. */
'use strict';
const journalIcons={
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 pencil:'<path d="m14 5 5 5M4 20l4-1L20 7l-3-3L5 16z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 sliders:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--paper)"/><circle cx="15" cy="17" r="2" fill="var(--paper)"/>',
 export:'<path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5"/>',
 check:'<path d="M5 12l4 4L19 6"/>'
};
function journalIcon(key){return '<svg class="journal-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(journalIcons[key]||journalIcons.pencil)+'</svg>'}
function journalDateLabel(day){let m=String(day||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?m[1]+'年'+Number(m[2])+'月'+Number(m[3])+'日':String(day||'日期未记录')}
function journalGroups(items,dayOf,cardOf){let groups=new Map();for(const item of items){let day=String(dayOf(item)||'');if(!groups.has(day))groups.set(day,[]);groups.get(day).push(item)}return [...groups].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,rows])=>'<section class="journal-group"><div class="journal-day"><time>'+esc(journalDateLabel(day))+'</time></div>'+rows.map(cardOf).join('')+'</section>').join('')}
function lifePortraitMemoryGroups(notes,row,{journal=false,dayOf=n=>n.day}={}){
 const days=new Map();
 for(const n of notes){const day=String(dayOf(n)||'');if(!days.has(day))days.set(day,[]);days.get(day).push(n)}
 let previousMonth='';
 return '<div class="life-memory-groups'+(journal?' life-journal-groups':'')+'">'+[...days].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,items])=>{
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(day),month=valid?day.slice(0,7):'',monthHeading=journal&&month&&month!==previousMonth?'<h3 class="life-journal-month" data-journal-month="'+esc(month)+'" lang="en">'+esc(new Date(month+'-01T00:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'}))+'</h3>':'';
  previousMonth=month;
  return monthHeading+'<section class="life-memory-day" data-memory-day="'+esc(day)+'"><time datetime="'+esc(day)+'" aria-label="'+esc(journalDateLabel(day))+'">'+(valid?'<strong>'+Number(day.slice(8,10))+'</strong><small>'+Number(day.slice(5,7))+'月</small>':'<small>日期未记</small>')+'</time><div class="life-memory-day-card">'+items.map(n=>row(n)).join('')+'</div></section>';
 }).join('')+'</div>';
}
function journalSearch(id,q,placeholder){return '<form id="'+esc(id)+'" class="journal-search"><label class="journal-search-field">'+journalIcon('search')+'<input name="q" aria-label="'+esc(placeholder)+'" placeholder="'+esc(placeholder)+'" value="'+esc(q)+'" maxlength="200"></label><button type="submit">搜索</button></form>'}
function journalNote(note,highlightTerm=''){return typeof note==='string'&&note.trim()?'<div class="journal-note">'+(highlightTerm?imprintHighlightedNote(note,highlightTerm):esc(note))+'</div>':''}
function journalTags(tags){const chips=journalInlineTags(tags,'static');return chips?'<div class="journal-tags">'+chips+'</div>':''}
function journalEnergy(l,{omitMatchingEstimate=false}={}){let n=l.energy,estimated=l.estimatedEnergy;return '<div class="journal-energy">'+(Number.isFinite(n)?'<span class="journal-ep '+(n>0?'ep-positive':n<0?'ep-negative':'ep-neutral')+'">'+esc(epText(n))+' EP</span>':'')+(Number.isFinite(estimated)&&(!omitMatchingEstimate||!Number.isFinite(n)||epText(n)!==epText(estimated))?'<span class="journal-estimate">预计 '+esc(epText(estimated))+'</span>':'')+'</div>'}
function journalAction(label,icon,fn,args,primary=false){if(!args.every(x=>typeof x==='string'&&/^[a-z0-9]+$/i.test(x)))return '';return '<button type="button" class="journal-action'+(primary?' journal-action-primary':'')+'" onclick="'+fn+'('+args.map(x=>"'"+x+"'").join(',')+')">'+journalIcon(icon)+'<span>'+esc(label)+'</span></button>'}
function journalActions(left,right=''){return left||right?'<div class="journal-actions">'+left+right+'</div>':''}
function journalMeta(left,right=''){return left||right?'<div class="journal-meta"><div class="journal-meta-left">'+left+'</div>'+right+'</div>':''}
function journalDuration(minutes){return Number.isFinite(minutes)?'<span class="journal-duration">'+journalIcon('clock')+esc(minutes)+' 分钟</span>':''}
function journalCard(title,meta,note,tags,actions){return '<article class="journal-card"><h3>'+esc(title||'未命名记录')+'</h3>'+meta+journalTags(tags)+journalNote(note)+actions+'</article>'}
function journalHeaderAction(label,icon,fn,id){if(typeof id!=='string'||!/^[a-z0-9]+$/i.test(id))return '';return '<button type="button" class="life-card-edit" aria-label="'+esc(label)+'" title="'+esc(label)+'" onclick="'+fn+"('"+id+"')"+'">'+journalIcon(icon)+'</button>'}
function taskJournalCard(l){
 const has=typeof l.note==='string'&&l.note.trim(),actions=journalHeaderAction(has?'编辑想法':'写下想法',has?'pencil':'plus','editTaskNote',l.id)+journalHeaderAction('修改记录','sliders','editCompletionForm',l.id);
 const meta=journalDuration(l.minutes),metrics=Number.isFinite(l.energy)||Number.isFinite(l.estimatedEnergy)?journalEnergy(l,{omitMatchingEstimate:true}):'';
 return journalInlineCard(l.text,actions,meta,metrics,'',journalInlineTags(l.tags,'task'),l.note,{lifeCompact:true,tagsWithMeta:true});
}
function focusRecordTitle(l){let name=String(l.focusTitle||'').trim();if(name)return name;let m=String(l.text||'').match(/^专注\s*\d+(?:\.\d+)?\s*分钟(?:\s*·\s*(.+))?$/);return m?(m[1]||'自由专注'):l.text||'自由专注'}
function focusRecordTime(l){if(!Number.isFinite(l.sessionStartedAt)||!Number.isFinite(l.sessionEndedAt)||l.sessionEndedAt<l.sessionStartedAt)return '';let fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});return fmt(l.sessionStartedAt)+'–'+fmt(l.sessionEndedAt)}
function focusRecordMeta(l){let time=focusRecordTime(l),meta=[time,state.cats[l.cat]||'',l.journeyId?'旅程':'',l.source==='manual'?'手动补录':'',l.focusEndReason&&Object.hasOwn(focusEndReasons,l.focusEndReason)?'提前结束 · '+focusEndReasons[l.focusEndReason]:'',Number.isSafeInteger(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes?'计时修正 · 原计时 '+l.focusCountedMinutes+' 分钟':'',l.focusMood||''].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')+(l.tomatoHalfUnits?'<span>'+tomatoIcon()+' +'+esc(l.tomatoHalfUnits/2)+'</span>':'')+(l.poisonEarned?'<span>'+poisonIcon()+' 毒番茄 +'+esc(l.poisonEarned)+'</span>':'');return journalMeta(journalDuration(l.minutes),journalEnergy(l))+(meta?'<div class="focus-record-detail">'+meta+'</div>':'')}
function focusRecordHeader(l){return '<div class="focus-record-heading"><h3>'+esc(focusRecordTitle(l))+'</h3><div class="journal-day"><time>'+esc(journalDateLabel(l.date))+'</time></div>'+focusRecordMeta(l)+'</div>'}
function journalInlineDuration(minutes){return Number.isFinite(minutes)?'<span class="focus-inline-duration" aria-label="'+esc(minutes)+' 分钟">'+timelineClockIcon()+'<span>'+esc(jf(minutes))+' min</span></span>':''}
function journalInlineTags(tags,scope='focus'){
 const [selected,fn]=scope==='task'?[taskArchiveTag,'taskArchiveSelectTag']:scope==='life'?[lifeJournalTag,'lifeJournalSelectTag']:scope==='focus'?[focusArchiveTag,'focusArchiveSelectTag']:['',''];
 return libraryTagNames(tags).map(n=>{if(!fn)return '<span class="journal-tag-static">#'+esc(n)+'</span>';const active=!!selected&&taskTagKey(selected)===taskTagKey(n);return '<button type="button" class="focus-compact-tag'+(active?' active':'')+'" data-tag="'+esc(n)+'" onclick="'+fn+'(this.dataset.tag)" aria-label="筛选标签 '+esc(n)+'" aria-pressed="'+active+'">#'+esc(n)+'</button>'}).join('');
}
function journalInlineMood(mood){const cls=({'心流':'good','专注':'good','分心':'distracted','疲惫':'tired'})[mood]||'';return mood?'<span class="focus-compact-mood '+cls+'">'+esc(mood)+'</span>':''}
function journalFocusDetail(l,{showJourney=true}={}){
 const reason=l.focusEndReason&&Object.hasOwn(focusEndReasons,l.focusEndReason)?'<span title="'+esc(focusEndReasons[l.focusEndReason])+'">提前结束</span>':'',corrected=Number.isSafeInteger(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes?'<span title="原计时 '+esc(l.focusCountedMinutes)+' 分钟">计时修正</span>':'';
 return [focusRecordTime(l),showJourney&&l.journeyId?'旅程':'',l.source==='manual'?'手动补录':''].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')+(l.tomatoHalfUnits?'<span class="focus-inline-reward">'+tomatoIcon()+' +'+esc(l.tomatoHalfUnits/2)+'</span>':'')+(l.poisonEarned?'<span class="focus-inline-reward">'+poisonIcon()+' 毒番茄 +'+esc(l.poisonEarned)+'</span>':'')+reason+corrected;
}
function journalInlineCard(title,edit,meta,metrics,detail,chips,note,{tagsWithMeta=false,highlightTerm='',lifeCompact=false,bookmark='',source=''}={}){
 const inline=chips&&(!detail||tagsWithMeta)?'<div class="journal-tags focus-inline-tags inline-meta-tags">'+chips+'</div>':'',secondary=chips&&detail&&!tagsWithMeta?'<div class="journal-tags focus-inline-tags">'+chips+'</div>':'';
 const heading='<h3>'+esc(title||'未命名记录')+'</h3>';
 const headerMetrics=lifeCompact&&!meta&&!inline?metrics:'';
 const head=lifeCompact?'<div class="life-note-heading"><div class="life-note-title">'+heading+(source?'<div class="life-note-source">'+source+'</div>':'')+'</div>'+(headerMetrics?'<div class="focus-inline-metrics">'+headerMetrics+'</div>':'')+((bookmark||edit)?'<div class="life-note-controls">'+bookmark+edit+'</div>':'')+'</div>':heading+edit;
 const rowMeta=meta,rowMetrics=headerMetrics?'':metrics;
 return '<article class="journal-card life-journal-card focus-compact-card'+(edit?' has-edit':'')+(lifeCompact?' life-note-compact':'')+'">'+head+(rowMeta||rowMetrics||inline?'<div class="focus-inline-row journal-meta"><div class="journal-meta-left">'+rowMeta+inline+'</div><div class="focus-inline-metrics">'+rowMetrics+'</div></div>':'')+(detail?'<div class="focus-inline-row focus-inline-detail"><div class="focus-record-detail">'+detail+'</div>'+secondary+'</div>':'')+journalNote(note,highlightTerm)+'</article>';
}
function focusJournalCard(l){
 const has=typeof l.note==='string'&&l.note.trim(),cat=state.cats[l.cat]||'',meta=(cat?'<span>'+esc(cat)+'</span>':'')+journalInlineMood(l.focusMood),metrics=journalInlineDuration(l.minutes)+(Number.isFinite(l.energy)||Number.isFinite(l.estimatedEnergy)?journalEnergy(l,{omitMatchingEstimate:true}):'');
 const label=has?'编辑想法':'写下想法',edit=typeof l.id==='string'&&/^[a-z0-9]+$/i.test(l.id)?'<button type="button" class="life-card-edit focus-compact-edit" aria-label="'+label+'" title="'+label+'" onclick="focusNoteForm(\''+l.id+'\')">'+journalIcon('pencil')+'</button>':'';
 return journalInlineCard(focusRecordTitle(l),edit,meta,metrics,journalFocusDetail(l),journalInlineTags(l.tags),l.note,{lifeCompact:true,tagsWithMeta:true});
}
function journeyRecordIdentity(p,r){
 const logType=['task','energy_event','focus'].includes(r.sourceType)?r.sourceType:r.focusId?'focus':'';
 const logId=r.sourceId||r.focusId;
 const log=logType?state.log.find(l=>l.type===logType&&l.id===logId&&l.date===r.day):null;
 const behavior=r.sourceType==='behavior'?behaviorById(r.behaviorId):null;
 const ref=behavior?recordTraceRef('behavior',r.sourceId,r.behaviorId):
  log?recordTraceRef(logType,logId):
  !logType&&!r.sourceId?recordTraceRef('journey',r.id,p.id):null;
 const source=({task:'完成任务',energy_event:'能量事件',focus:'专注'})[logType]||(r.sourceType==='behavior'?'手动行为':'手动投入');
 const title=behavior?.name||(log?.type==='focus'?focusRecordTitle(log):log?.text)||p.name;
 return {title:String(title||'未命名记录').trim()||'未命名记录',source,log,ref};
}
function journeyWeekRecordCard(p,r,back,backLabel='返回本周记录'){
 const {title,source,log,ref}=journeyRecordIdentity(p,r);
 const duration=r.minutes>0?journeyWeekDuration(r.minutes):'';
 const quantity=journeyLinkUnit(p)==='quantity'&&r.quantity>0?jf(r.quantity)+' '+p.unit:'';
 const available=recordTraceExists(ref);
 const summary='<span class="journey-week-record-name"><strong>'+esc(title)+'</strong><small>'+source+(available?'':' · 原记录不可定位')+'</small></span>'+
  '<span class="journey-week-record-values"><strong>'+esc(quantity||duration)+'</strong>'+(quantity&&duration?'<small>'+esc(duration)+'</small>':'')+'</span>';
 const row=available?'<button class="ghost journey-week-record" type="button" aria-label="'+esc('查看原记录 · '+title)+'" onclick="recordTraceInvoke('+recordTraceRegister(()=>recordTraceView(ref),back,backLabel)+')">'+summary+'<span aria-hidden="true">›</span></button>':
  '<div class="journey-week-record">'+summary+'</div>';
 return '<article class="journey-week-entry">'+row+journalNote(log?.note||r.note)+'</article>';
}
function rhythmJournal(){
 const days=Object.keys(state.rhythm.days).filter(validPlanDay).sort().reverse().slice(0,14);
 return days.length?'<div class="journal-list rhythm-journal">'+days.map(k=>{
  const x=state.rhythm.days[k],e=reflectEnergyDay(k),mode=Number.isInteger(x.mode)&&x.mode>=0&&x.mode<4?dailyIcons[x.mode]+' '+dailyModes[x.mode]:'',season=/^[0-3]$/.test(String(x.season))?'旧版标记 · '+seasonInfo[Number(x.season)][1]:'';
  return '<article class="journal-card journal-state-card"><div class="rhythm-record-head"><time datetime="'+esc(k)+'">'+esc(journalDateLabel(k))+'</time><strong>'+(e.known?'起始 '+e.initial+' EP':'起始能量未记录')+'</strong></div><div class="rhythm-record-meta">'+(mode?'<span>'+esc(mode)+'</span>':'')+(e.known?'<span>'+(k===date()?'当前':'记录余额')+' '+Math.max(0,e.raw)+' / '+e.initial+' EP</span>':'')+(season?'<span>'+esc(season)+'</span>':'')+'</div>'+journalNote(x.notes)+'</article>';
 }).join('')+'</div>':'<p class="journal-empty">暂无状态记录。</p>';
}
function rhythmCycleJournal(month=''){
 const days=state.rhythm.starts.filter(validPlanDay).filter(k=>!month||k.slice(0,7)===month||(k.slice(0,7)<month&&rhythmPeriodEnd(k).slice(0,7)>=month)).slice().sort().reverse();
 return days.length?'<div class="journal-list rhythm-cycle-journal">'+days.map(k=>{
  const end=rhythmPeriodEnd(k),current=k===state.rhythm.cycle.start,info=end?'实际结束 '+journalDateLabel(end)+' · '+(dayDiff(end,k)+1)+' 天':current?'结束待确认':'结束未记录';
  return '<article class="journal-card"><div class="rhythm-record-head"><time datetime="'+esc(k)+'">'+esc(journalDateLabel(k))+'</time><div class="rhythm-cycle-actions"><button type="button" class="ghost" onclick="rhythmPeriodEdit(\''+k+'\',true)">修改</button><button type="button" class="ghost" onclick="removeStart(\''+k+'\')">删除</button></div></div><div class="rhythm-record-meta">'+esc(info)+'</div></article>';
 }).join('')+'</div>':'<p class="journal-empty">暂无历史记录。</p>';
}
