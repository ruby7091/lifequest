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
function journalSearch(id,q,placeholder){return '<form id="'+esc(id)+'" class="journal-search"><label class="journal-search-field">'+journalIcon('search')+'<input name="q" aria-label="'+esc(placeholder)+'" placeholder="'+esc(placeholder)+'" value="'+esc(q)+'" maxlength="200"></label><button type="submit">搜索</button></form>'}
function journalNote(note){return typeof note==='string'&&note.trim()?'<div class="journal-note">'+esc(note)+'</div>':''}
function journalTags(tags){let v=libraryTagNames(tags);return v.length?'<div class="journal-tags">'+v.map(n=>'<span>#'+esc(n)+'</span>').join('')+'</div>':''}
function journalEnergy(l){let n=l.energy,estimated=l.estimatedEnergy;return '<div class="journal-energy">'+(Number.isFinite(n)?'<span class="journal-ep '+(n>0?'ep-positive':n<0?'ep-negative':'ep-neutral')+'">'+esc(epText(n))+' EP</span>':'')+(Number.isFinite(estimated)?'<span class="journal-estimate">预计 '+esc(epText(estimated))+'</span>':'')+'</div>'}
function journalAction(label,icon,fn,args,primary=false){if(!args.every(x=>typeof x==='string'&&/^[a-z0-9]+$/i.test(x)))return '';return '<button type="button" class="journal-action'+(primary?' journal-action-primary':'')+'" onclick="'+fn+'('+args.map(x=>"'"+x+"'").join(',')+')">'+journalIcon(icon)+'<span>'+esc(label)+'</span></button>'}
function journalActions(left,right=''){return left||right?'<div class="journal-actions">'+left+right+'</div>':''}
function journalMeta(left,right=''){return left||right?'<div class="journal-meta"><div class="journal-meta-left">'+left+'</div>'+right+'</div>':''}
function journalDuration(minutes){return Number.isFinite(minutes)?'<span class="journal-duration">'+journalIcon('clock')+esc(minutes)+' 分钟</span>':''}
function journalCard(title,meta,note,tags,actions){return '<article class="journal-card"><h3>'+esc(title||'未命名记录')+'</h3>'+meta+journalTags(tags)+journalNote(note)+actions+'</article>'}
function taskJournalCard(l){let has=typeof l.note==='string'&&l.note.trim(),actions=journalActions(journalAction(has?'编辑想法':'写下想法',has?'pencil':'plus','editTaskNote',[l.id],true),journalAction('修改记录','sliders','editCompletionForm',[l.id]));return journalCard(l.text,journalMeta(journalDuration(l.minutes),journalEnergy(l)),l.note,l.tags,actions)}
function focusRecordTitle(l){let name=String(l.focusTitle||'').trim();if(name)return name;let m=String(l.text||'').match(/^专注\s*\d+(?:\.\d+)?\s*分钟(?:\s*·\s*(.+))?$/);return m?(m[1]||'自由专注'):l.text||'自由专注'}
function focusRecordTime(l){if(!Number.isFinite(l.sessionStartedAt)||!Number.isFinite(l.sessionEndedAt)||l.sessionEndedAt<l.sessionStartedAt)return '';let fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});return fmt(l.sessionStartedAt)+'–'+fmt(l.sessionEndedAt)}
function focusRecordMeta(l){let time=focusRecordTime(l),meta=[time,state.cats[l.cat]||'',l.journeyId?'旅程':'',l.source==='manual'?'手动补录':'',l.focusEndReason&&Object.hasOwn(focusEndReasons,l.focusEndReason)?'提前结束 · '+focusEndReasons[l.focusEndReason]:'',Number.isSafeInteger(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes?'计时修正 · 原计时 '+l.focusCountedMinutes+' 分钟':'',l.focusMood||''].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')+(l.tomatoHalfUnits?'<span>'+tomatoIcon()+' +'+esc(l.tomatoHalfUnits/2)+'</span>':'')+(l.poisonEarned?'<span>'+poisonIcon()+' 毒番茄 +'+esc(l.poisonEarned)+'</span>':'');return journalMeta(journalDuration(l.minutes),journalEnergy(l))+(meta?'<div class="focus-record-detail">'+meta+'</div>':'')}
function focusRecordHeader(l){return '<div class="focus-record-heading"><h3>'+esc(focusRecordTitle(l))+'</h3><div class="journal-day"><time>'+esc(journalDateLabel(l.date))+'</time></div>'+focusRecordMeta(l)+'</div>'}
function focusJournalCard(l){
 const has=typeof l.note==='string'&&l.note.trim(),tags=libraryTagNames(l.tags),time=focusRecordTime(l),cat=String(state.cats[l.cat]||'').split('·')[0].trim(),mood=String(l.focusMood||''),moodClass=({'心流':'good','专注':'good','分心':'distracted','疲惫':'tired'})[mood]||'';
 const detail=[time,cat,l.journeyId?'旅程':'',l.source==='manual'?'手动补录':''].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')+(mood?'<span class="focus-compact-mood '+moodClass+'">'+esc(mood)+'</span>':'');
 const reason=l.focusEndReason&&Object.hasOwn(focusEndReasons,l.focusEndReason)?'<span class="focus-compact-reason" title="'+esc(focusEndReasons[l.focusEndReason])+'">提前结束</span>':'',corrected=Number.isSafeInteger(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes?'<span title="原计时 '+esc(l.focusCountedMinutes)+' 分钟">计时修正</span>':'';
 const rewards=(l.tomatoHalfUnits?'<span>'+tomatoIcon()+' +'+esc(l.tomatoHalfUnits/2)+'</span>':'')+(l.poisonEarned?'<span>'+poisonIcon()+' 毒番茄 +'+esc(l.poisonEarned)+'</span>':'')+reason+corrected+(Number.isFinite(l.energy)||Number.isFinite(l.estimatedEnergy)?journalEnergy(l):'');
 const label=has?'编辑想法':'写下想法';
 const edit=typeof l.id==='string'&&/^[a-z0-9]+$/i.test(l.id)?'<button type="button" class="focus-compact-edit" aria-label="'+label+'" title="'+label+'" onclick="focusNoteForm(\''+l.id+'\')"><span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 4l4 4M10 14l1-4 8-8 4 4-8 8-5 1z"/></svg></span></button>':'';
 const chips=tags.map(n=>'<button type="button" class="focus-compact-tag'+(typeof focusArchiveTag!=='undefined'&&taskTagKey(focusArchiveTag)===taskTagKey(n)?' active':'')+'" data-tag="'+esc(n)+'" onclick="focusArchiveSelectTag(this.dataset.tag)" aria-label="筛选标签 '+esc(n)+'">#'+esc(n)+'</button>').join('');
 return '<article class="journal-card focus-compact-card"><div class="focus-compact-head"><div class="focus-compact-subject"><h3>'+esc(focusRecordTitle(l))+'</h3>'+(detail?'<div class="focus-record-detail">'+detail+'</div>':'')+'</div><div class="focus-compact-metrics">'+(Number.isFinite(l.minutes)?'<strong class="focus-compact-duration" aria-label="'+esc(l.minutes)+' 分钟">'+esc(jf(l.minutes))+'<small>min</small></strong>':'')+(rewards?'<div class="focus-compact-rewards">'+rewards+'</div>':'')+'</div></div>'+journalNote(l.note)+'<div class="focus-compact-footer"><div class="focus-compact-tags">'+chips+'</div>'+edit+'</div></article>';
}
function journeyJournalCard(p,r){let l=r.focusId?state.log.find(x=>x.id===r.focusId):null,note=r.focusId?(l?.note||r.note||''):r.note||'',left=r.focusId?journalAction(note.trim()?'编辑专注记录':'写下想法',note.trim()?'pencil':'plus','focusNoteForm',[r.focusId],true):journalAction(note.trim()?'编辑记录':'写下想法',note.trim()?'pencil':'plus','journeyEditRecord',[p.id,r.id],true);return journalCard(jf(r.quantity)+' '+p.unit,journalMeta(journalDuration(r.minutes),r.focusId?journalEnergy(l||r):''),note,l?.tags,journalActions(left))}
function rhythmJournal(){
 const days=Object.keys(state.rhythm.days).filter(validPlanDay).sort().reverse().slice(0,14);
 return days.length?'<div class="journal-list rhythm-journal">'+days.map(k=>{
  const x=state.rhythm.days[k],e=reflectEnergyDay(k),mode=Number.isInteger(x.mode)&&x.mode>=0&&x.mode<4?dailyIcons[x.mode]+' '+dailyModes[x.mode]:'',season=/^[0-3]$/.test(String(x.season))?seasonInfo[Number(x.season)][1]:'';
  return '<article class="journal-card journal-state-card"><div class="rhythm-record-head"><time datetime="'+esc(k)+'">'+esc(journalDateLabel(k))+'</time><strong>'+(e.known?'起始 '+e.initial+' EP':'起始能量未记录')+'</strong></div><div class="rhythm-record-meta">'+(mode?'<span>'+esc(mode)+'</span>':'')+(e.known?'<span>'+(k===date()?'当前':'记录余额')+' '+Math.max(0,e.raw)+' / '+e.initial+' EP</span>':'')+(season?'<span>'+esc(season)+'</span>':'')+'</div>'+journalNote(x.notes)+'</article>';
 }).join('')+'</div>':'<p class="journal-empty">暂无状态记录。</p>';
}
function rhythmCycleJournal(){
 const days=state.rhythm.starts.filter(validPlanDay).slice().sort().reverse();
 return days.length?'<div class="journal-list rhythm-cycle-journal">'+days.map(k=>'<article class="journal-card"><div class="rhythm-record-head"><time datetime="'+esc(k)+'">'+esc(journalDateLabel(k))+'</time><button type="button" class="ghost" onclick="removeStart(\''+k+'\')">删除</button></div></article>').join('')+'</div>':'<p class="journal-empty">暂无历史记录。</p>';
}
