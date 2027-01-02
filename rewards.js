/* V0.7: rewards are independent of subjective energy feedback. */
'use strict';
const legacyRewardTypes=[
 ['hard','高强度工作',1.5,1],['work','普通工作',1,1],['study','主动学习',1.2,1.2],['life','日常事务',.8,.5],['sport','身体锻炼',1,1],['rest','休息恢复',.5,.3],['fun','娱乐活动',.2,.2],['explore','探索',1,1]
];
const balancedRewardDefaults=()=>({globalCoins:.5,globalXp:.5,coins:[1.5,1.3,.8,1.3,1.3,.8,1],xp:[.8,1.6,1.2,1.6,1.6,1.2,1.4]});
// Stable IDs for the existing seven core types; creation/living may adopt an existing custom ID.
const legacyBalancedActivityRows=[['hard','职责工作',1.5,.8],['work','自主工作',1.2,1.2],['study','日常学习',1,1.2],['life','日常事务',.8,.5],['sport','身体锻炼',1.2,1.4],['rest','身心恢复',.5,.8],['fun','休闲娱乐',.3,.1],['explore','自由探索',1,1.3],['deep','深度学习',1.2,1.5],['accumulate','长期积累',1,1.5],['social','社交互动',1,1.2],['design','创意设计',1.2,1.5],['interest','兴趣体验',1,1.2],['reflect','自我反思',.8,1.2],['create','创造表达',1.2,1.5]];
const defaultRewardTypes=[['hard','职责工作',1.5,.8],['work','自主项目',1.2,1.2],['study','学习积累',1,1.2],['customcreate','创造表达',1.2,1.5],['sport','身体锻炼',1.2,1.4],['life','日常事务',.8,.5],['customliving','生活经营',1.2,1],['rest','身心恢复',.5,.8],['fun','休闲娱乐',.3,.1]];
const balancedActivityRows=defaultRewardTypes;
const rewardDefaults=balancedRewardDefaults;
function rewardMultiplier(v,fallback=1){return typeof v==='number'&&Number.isFinite(v)?Math.round(Math.min(3,Math.max(0,v))*10)/10:fallback}
function typeNameKey(v){return String(v).trim().normalize('NFKC').toLowerCase()}
function activityDefaultRows(s=state){return defaultRewardTypes.map(r=>[s.activityDefaultIds?.[r[0]]||r[0],...r.slice(1)])}
function activityTypeIdValid(id){return typeof id==='string'&&(/^(hard|work|study|life|sport|rest|fun|explore)$/.test(id)||/^custom[a-z0-9]+$/.test(id))}
function activitySchemePrepare(s){
 const raw=Array.isArray(s.activityTypes)?s.activityTypes.filter(r=>Array.isArray(r)&&activityTypeIdValid(r[0])&&typeof r[1]==='string'):[],used=new Set(raw.map(r=>r[0])),chosen=new Set(),ids={};
 for(const base of defaultRewardTypes.filter(r=>r[0]==='customcreate'||r[0]==='customliving')){
  let id=s.activityDefaultIds?.[base[0]];
  if(!/^custom[a-z0-9]+$/.test(id||'')||chosen.has(id)||!used.has(id))id=raw.find(r=>/^custom[a-z0-9]+$/.test(r[0])&&!chosen.has(r[0])&&typeNameKey(r[1])===typeNameKey(base[1]))?.[0];
  if(!id){id=base[0];let n=1;while(used.has(id)||chosen.has(id))id=base[0]+(++n)}
  ids[base[0]]=id;chosen.add(id);used.add(id);
 }
 s.activityDefaultIds=ids;
 if(s.activityTypeModel!==2){
  const arr=v=>Array.isArray(v)?v:[];
  const oldExplore=[...s.tasks,...s.log,...arr(s.matchRules),...arr(s.matchMemory),...arr(s.calendar?.rules),...arr(s.reminderRules?.rules),...arr(s.journeys).flatMap(p=>arr(p.records)),s.matchFallback,s.reminderRules?.fallback].some(r=>r&&(r.rewardType==='explore'||r.activityType==='explore'));
  if(oldExplore&&!raw.some(r=>r[0]==='explore'))raw.push(legacyBalancedActivityRows[7].slice());
  // Rename only stock names, without changing IDs or a user's own coefficients.
  const oldNames={hard:['高强度工作'],work:['普通工作','自主工作'],study:['主动学习','日常学习'],rest:['休息恢复'],fun:['娱乐活动']};
  s.activityTypes=raw.map(r=>{const base=defaultRewardTypes.find(x=>x[0]===r[0]);return base&&oldNames[r[0]]?.includes(r[1])&&!raw.some(x=>x[0]!==r[0]&&typeNameKey(x[1])===typeNameKey(base[1]))?[r[0],base[1],r[2],r[3]]:r.slice()});
 }
}
function normalizeActivityTypes(input,defaults=defaultRewardTypes){
 const raw=Array.isArray(input)?input:[],out=[],ids=new Set(),names=new Set();
 for(const base of defaults){
  const r=raw.find(x=>Array.isArray(x)&&x[0]===base[0]);
  let n=typeof r?.[1]==='string'?r[1].trim().slice(0,30):base[1];
  if(!n||names.has(typeNameKey(n)))n=base[1];
  // Never take the name of an unrelated existing type merely to introduce a default.
  if(names.has(typeNameKey(n))||!r&&raw.some(x=>x[0]!==base[0]&&typeof x[1]==='string'&&typeNameKey(x[1])===typeNameKey(n)))n=base[1]+'（默认）';
  let seq=1;while(names.has(typeNameKey(n)))n=base[1]+'（默认'+(++seq)+'）';
  out.push([base[0],n,rewardMultiplier(r?.[2],base[2]),rewardMultiplier(r?.[3],base[3])]);ids.add(base[0]);names.add(typeNameKey(n));
 }
 // Existing valid rows are retained, including retired explore. Migration may exceed the 40 new-type limit.
 for(const r of raw){if(!Array.isArray(r)||!activityTypeIdValid(r[0])||ids.has(r[0])||typeof r[1]!=='string')continue;let n=r[1].trim().slice(0,30);if(!n)continue;const label=n;let seq=1;while(names.has(typeNameKey(n)))n=label.slice(0,24)+'（'+(++seq)+'）';out.push([r[0],n,rewardMultiplier(r[2]),rewardMultiplier(r[3])]);ids.add(r[0]);names.add(typeNameKey(n))}
 return out;
}
function activityTypes(){return state.activityTypes||activityDefaultRows()}
function rewardMigrate(s){activitySchemePrepare(s);s.activityTypes=normalizeActivityTypes(s.activityTypes,activityDefaultRows(s));let d=rewardDefaults(),r=s.rewardSettings||{};s.rewardSettings={globalCoins:rewardMultiplier(r.globalCoins,d.globalCoins),globalXp:rewardMultiplier(r.globalXp,d.globalXp),coins:d.coins.map((v,i)=>rewardMultiplier(r.coins?.[i],v)),xp:d.xp.map((v,i)=>rewardMultiplier(r.xp?.[i],v))};for(const t of s.tasks){if(t.rewardMode!=='auto')t.rewardMode='manual';if(!s.activityTypes.some(x=>x[0]===t.rewardType))delete t.rewardType}return s}
function inferLegacyRewardType(t){let name=String(t.name||''),cat=t.cat;if(cat===0)return /上课|授课|补课|讲课|试讲|备课|出题|批改|teaching|teach class/i.test(name)||t.energyLevel===-3?'hard':'work';if(cat===1)return state.activityDefaultIds.customcreate;if(cat===4)return 'study';if(cat===3)return state.activityDefaultIds.customcreate;if(cat===2)return /午休|小睡|睡觉|睡眠|休息|冥想|nap|sleep|rest/i.test(name)||t.energyLevel>0?'rest':'sport';if(cat===5)return 'rest';return 'work'}
function inferRewardType(t){return keywordMatch(t.name)?.rewardType||inferLegacyRewardType(t)}
function rewardType(t){return activityTypes().find(x=>x[0]===t.rewardType)||activityTypes().find(x=>x[0]===inferRewardType(t))||activityTypes().find(x=>x[0]==='work')||defaultRewardTypes[1]}
function rewardAmount(t,minutes=t.minutes){if(t.rewardMode!=='auto')return {coins:Math.max(0,Math.min(100000,Math.round(Number(t.coins)||0))),xp:Math.max(0,Math.min(100000,Math.round(Number(t.xp)||0)))};let r=state.rewardSettings,k=rewardType(t),m=Math.max(0,Math.min(1440,Number(minutes)||0)),i=Number.isInteger(t.cat)&&t.cat>=0&&t.cat<7?t.cat:6;return {coins:Math.round(m*k[2]*r.globalCoins*r.coins[i]),xp:Math.round(m*k[3]*r.globalXp*r.xp[i])}}
function taskReward(t,minutes=t.minutes){let r=rewardAmount(t,minutes);let credited=state.log.filter(l=>l.type==='focus'&&l.taskId===t.id&&t.id&&(!recurring(t)||l.date===date()));return {coins:Math.max(0,r.coins-credited.reduce((a,l)=>a+(l.coins||0),0)),xp:Math.max(0,r.xp-credited.reduce((a,l)=>a+(l.xp||0),0))}}
function displayTaskReward(t){return done(t)?state.log.find(l=>l.type==='task'&&l.taskId===t.id&&l.date===t.done)||rewardAmount(t):taskReward(t)}
function timerReward(t,m=t.duration){let task=state.tasks.find(x=>x.id===t.task);if(task&&!t.journeyId)return {coins:0,xp:0};return rewardAmount(timerRewardTask(t),m)}
function rewardSettingsView(){return '<div class="card">'+profileFold('multipliers','奖励倍率','全局与七元素','<p>全局倍率控制总体成长速度；元素倍率只调整对应领域。自动保存，仅影响今后结算，手动固定及区间随机奖励不乘倍率。</p><details class="reward-detail"><summary>全局倍率 <small id="reward-global-summary">'+rewardSummary(-1)+'</small></summary>'+rewardSliders(-1)+'</details>'+state.cats.map((n,i)=>'<details class="reward-detail"><summary>'+esc(n)+' <small id="reward-summary-'+i+'">'+rewardSummary(i)+'</small></summary>'+rewardSliders(i)+'</details>').join('')+'<button class="full" style="margin-top:12px" onclick="balancedRewardPresetForm()">应用推荐倍率 ›</button><button class="ghost full" onclick="resetRewardSettings()">恢复全局与元素默认倍率</button>')+'<button class="full" style="margin-top:8px" onclick="activityTypesForm()">活动类型管理 ›</button><button class="full" style="margin-top:8px" onclick="randomSettingsForm()">随机奖励设置 ›</button>'+profileFold('reward-tools','奖励管理','批量转换','<p class="muted">默认采用当前推荐倍率。已有自定义设置与固定奖励任务保持原值。</p><button class="ghost full" onclick="convertLegacyRewards()">将现有固定奖励任务批量改为自动 ›</button><p class="muted">可通过全局倍率控制未来奖励产出。</p>')+'</div>'}
function rewardSummary(i){let r=state.rewardSettings;return resourceIcon('coin')+' ×'+(i<0?r.globalCoins:r.coins[i]).toFixed(1)+' · XP ×'+(i<0?r.globalXp:r.xp[i]).toFixed(1)}
function rewardSliders(i){let r=state.rewardSettings;return ['coins','xp'].map(k=>{let v=i<0?r[k==='coins'?'globalCoins':'globalXp']:r[k][i],id='reward-'+k+'-'+(i+1);return '<label class="reward-slider"><span>'+(k==='coins'?'金币倍率':'经验倍率')+' <strong id="'+id+'-value">×'+v.toFixed(1)+'</strong></span><input id="'+id+'" type="range" min="0" max="3" step="0.1" value="'+v+'" oninput="setRewardMultiplier('+i+',\''+k+'\',Number(this.value))"><span class="range-marks"><small>0</small><small>1.0</small><small>2.0</small><small>3.0</small></span></label>'}).join('')+'<button class="ghost full" onclick="resetRewardElement('+i+')">重置此项</button>'}
function setRewardMultiplier(i,k,v){if(!['coins','xp'].includes(k)||!Number.isInteger(i)||i< -1||i>6||!Number.isFinite(v))return;let r=state.rewardSettings,n=rewardMultiplier(v);if(i<0)r[k==='coins'?'globalCoins':'globalXp']=n;else r[k][i]=n;let id='reward-'+k+'-'+(i+1);if(el(id))el(id).value=n;if(el(id+'-value'))el(id+'-value').textContent='×'+n.toFixed(1);el(i<0?'reward-global-summary':'reward-summary-'+i).innerHTML=rewardSummary(i);save()}
function resetRewardElement(i){if(!Number.isInteger(i)||i< -1||i>6)return;let d=rewardDefaults();setRewardMultiplier(i,'coins',i<0?d.globalCoins:d.coins[i]);setRewardMultiplier(i,'xp',i<0?d.globalXp:d.xp[i])}
function resetRewardSettings(){if(!confirm('恢复全局与七元素推荐默认倍率？活动类型及历史结算不变。'))return;state.rewardSettings=rewardDefaults();save();render();toast('已恢复推荐默认倍率')}
function convertLegacyRewards(){if(!confirm('将现有固定奖励任务改为自动？仅未来结算变化，历史金币、经验和记录不变。已完成的一次性任务不修改。'))return;let n=0;for(const t of state.tasks){if(t.rewardMode==='manual'&&t.randomMode!=='range'&&(!done(t)||recurring(t))){t.rewardMode='auto';if(t.minutes==null&&!t.calendarAllDay)t.minutes=30;n++}}save();render();toast('已转换 '+n+' 项任务；请核对预计时长。')}
function rewardTypeField(t){
 const parent=taskParent(t),inherit=parent&&taskGroupInherits(t,parent,'rewardType'),parentType=parent?.rewardType||'';
 return '<label class="field" id="rewardTypeField">活动类型<select name="rewardType" onchange="previewReward()"><option value="" '+(!inherit&&!t.rewardType?'selected':'')+'>智能匹配（'+esc(rewardType({...t,rewardType:''})[1])+'）</option>'+(parent?'<option data-group-inherit value="'+esc(parentType)+'" '+(inherit?'selected':'')+'>继承项目（'+esc(parentType?rewardType(parent)[1]:'智能匹配')+'）</option>':'')+activityTypes().map(x=>'<option value="'+x[0]+'" '+(!inherit&&t.rewardType===x[0]?'selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select></label>';
}
function rewardTaskFields(t,includeType=true){return (includeType?rewardTypeField(t):'')+taskEditorRewardPreview()+'<details class="reward-settings"><summary>高级奖励设置</summary>'+rewardChoiceFields(t)+'<div class="fieldgrid" id="fixedRewardFields">'+field('金币奖励','coins',t.coins,'number','min="0" max="100000" step="1" oninput="previewReward()"')+field('经验奖励','xp',t.xp,'number','min="0" max="100000" step="1" oninput="previewReward()"')+'</div></details>'}
function taskEditorRewardPreview(){return '<section class="quick-reward-summary task-editor-reward"><div class="quick-reward-values"><div><span>'+resourceIcon('coin')+' 预计金币</span><strong class="quick-reward-coin" id="rewardCoinsPreview">—</strong></div><div><span>'+resourceIcon('xp')+' 预计经验</span><strong><span id="rewardXpPreview">—</span> <small>XP</small></strong></div></div><small>能量变化在完成任务时确认</small><small id="rewardPreview" role="status"></small></section>'}

function compactRewardPreview(r,error='',ep=null){el('rewardCoinsPreview').textContent=r?rangeText(r.coins):'—';el('rewardXpPreview').textContent=r?rangeText(r.xp):'—';el('rewardPreview').textContent=error}
function previewReward(){let f=el('taskform');if(!f?.elements?.rewardChoice)return;let e=f.elements;toggleRewardFields(e);let choice=readRewardChoice(e);if(!choice){compactRewardPreview(null,'请检查奖励范围');return}let auto=choice.rewardMode==='auto',t={id:f.dataset.taskId,name:e.name.value,cat:+e.cat.value,repeat:e.repeat.value,minutes:readTaskMinutes(f),energyLevel:state.tasks.find(x=>x.id===f.dataset.taskId)?.energyLevel??smartMatch(e.name.value).level,rewardType:e.rewardType.value,coins:+e.coins.value,xp:+e.xp.value,...choice};let saved=state.tasks.find(x=>x.id===t.id);if(saved)t.completionDraft=saved.completionDraft;Object.assign(t,taskEnergyDefaults(editEnergyBasis||saved||{},t.name,editEnergyKeep||!!saved));let r=taskEstimateReward(t);if(e.rewardType.options?.[0])e.rewardType.options[0].textContent='智能匹配（'+rewardType({...t,rewardType:''})[1]+'）';compactRewardPreview(r,'',taskEstimateEnergy(t))}
function completionReward(id){let t=state.tasks.find(x=>x.id===id),f=el('taskcompletion');if(!t||!f?.elements)return;let m=f.elements.minutes.value,r=m===''?(actualTimeFormDay(f)===date()?taskEstimateReward(t):null):taskRewardRange(t,+m,actualTimeFormDay(f));el('completeReward').textContent=r?'确认完成 · '+rewardRangeText(r):'确认完成 · 待填写时长'}

// One source of truth for the reference counts and the reassignment picker.
function activityTypeReferenceRows(id){
 const rows=[],tasks=state.tasks.filter(t=>t.rewardType===id),taskIds=new Set(tasks.map(t=>t.id)),logIds=new Set(state.log.filter(l=>l.type==='focus'&&l.activityType===id).map(l=>l.id));
 const add=(group,key,ref,title,detail='',field='activityType',locked=false)=>rows.push({group,key:JSON.stringify([group,...key]),ref,title,detail,field,locked});
 for(const t of tasks)add('tasks',[t.id],t,t.name||'任务',isTaskGroup(t)?'项目':done(t)?'已完成':t.planDay||'','rewardType',Boolean(focusLocked()&&state.timer.task===t.id||anyPendingActual(t)||t.completionDraft));
 for(const [index,l] of state.log.entries()){
  const logKey=l.id?[l.id]:['legacy',index,l.date,l.text??'',l.time??null];
  const detail=[l.date,l.type==='energy_event'?energyEventDuration(l):l.minutes].filter(x=>x!==undefined&&x!==null&&x!=='').map((x,i)=>i===1?x+' 分钟':x).join(' · ');
  if(l.activityType===id){
   if(l.type==='task')add('taskRecords',logKey,l,l.text||'任务完成记录',detail);
   else if(l.type==='focus')add('focusRecords',logKey,l,focusRecordTitle(l),detail);
   else if(l.type==='energy_event')add('energyRecords',logKey,l,l.text||'能量时间段',detail);
  }else if(!l.activityType&&l.type==='focus'&&taskIds.has(l.taskId))add('legacyFocus',logKey,l,focusRecordTitle(l),detail+' · 原类型未记录');
 }
 // A journey's mirrored focus link is not an independent source.
 for(const [i,p] of (state.journeys||[]).entries())for(const [j,r] of (p.records||[]).entries())if(r.activityType===id&&(!r.focusId||!logIds.has(r.focusId)))add('journeyRecords',[p.id??i,r.id??j],r,p.name||'旅程记录',r.day||'');
 const rule=(scope,key,r,title)=>{if(r?.rewardType===id)add('rules',[scope,...key],r,title,'','rewardType')};
 for(const r of state.matchRules)rule('match',[r.id],r,'关键词 · '+r.keywords);
 rule('fallback',[],state.matchFallback,'全局默认匹配');
 for(const [i,r] of state.calendar.rules.entries())rule('calendar',[i,r.keywords],r,'日历 · '+r.keywords);
 for(const r of state.reminderRules?.rules||[])rule('reminder',[r.id],r,'提醒事项 · '+(r.keywords||r.list));
 rule('reminderFallback',[],state.reminderRules?.fallback,'提醒事项默认匹配');
 for(const r of state.matchMemory||[])rule('memory',[normalizeTaskName(r.name)],r,'匹配记忆 · '+r.name);
 return rows;
}
function activityTypeReferences(id){
 const r={tasks:0,taskRecords:0,focusRecords:0,legacyFocus:0,energyRecords:0,journeyRecords:0,activeFocus:0,rules:0};
 for(const row of activityTypeReferenceRows(id))r[row.group]++;
 r.activeFocus=focusLocked()&&(state.tasks.some(t=>t.id===state.timer.task&&rewardType(t)[0]===id)||!state.timer.task&&rewardType(timerRewardTask(state.timer))[0]===id)?1:0;
 return r;
}
function activityTypeUsed(id){const r=activityTypeReferences(id);return Object.entries(r).reduce((n,[k,v])=>n+(k==='rules'?0:v),0)}
function activityTypeReferenceSummary(r){
 return [['tasks','项任务'],['taskRecords','条任务完成记录'],['focusRecords','条专注记录'],['legacyFocus','条旧专注（关联当前任务）'],['energyRecords','条能量时间段'],['journeyRecords','条旅程记录'],['activeFocus','项进行中专注'],['rules','项匹配规则或记忆']].filter(([k])=>r[k]).map(([k,label])=>r[k]+' '+label).join(' · ')||'暂无引用';
}
function activityTypeReferenceMarkup(id){const r=activityTypeReferences(id);return '<p class="muted">引用情况：'+esc(activityTypeReferenceSummary(r))+'</p>'+(activityTypeReferenceRows(id).length?'<button type="button" class="ghost full" onclick="activityTypeReassignForm(\''+id+'\')">调整关联 ›</button>':'')}
function activityTypeChangeConfirm(id){const r=activityTypeReferences(id);return !Object.values(r).some(Boolean)||confirm('此类型已被引用：\n'+activityTypeReferenceSummary(r)+'。\n名称将同步显示，新倍率仅影响未来结算，已结算金币和经验不变。是否继续？')}

const activityReassignGroups=[['tasks','任务'],['taskRecords','任务完成记录'],['focusRecords','专注记录'],['legacyFocus','旧专注（未记录类型）'],['energyRecords','能量时间段'],['journeyRecords','旅程记录'],['rules','匹配规则与记忆']];
function activityTypeReassign(source,target,keys){
 const types=activityTypes(),ids=new Set(types.map(t=>t[0]));
 if(source===target||!ids.has(source)||!ids.has(target)||!Array.isArray(keys)||!keys.length||new Set(keys).size!==keys.length)return false;
 const rows=activityTypeReferenceRows(source),byKey=new Map(rows.map(r=>[r.key,r]));
 if(byKey.size!==rows.length)return false;
 const picked=keys.map(k=>byKey.get(k));if(picked.some(r=>!r||r.locked))return false;
 const selectedTasks=new Set(picked.filter(r=>r.group==='tasks').map(r=>r.ref));
 // Preserve unselected children's classification instead of silently moving them with the parent.
 const inheritance=[];
 for(const parent of selectedTasks)if(isTaskGroup(parent))for(const child of taskGroupChildren(parent))if(taskGroupInherits(child,parent,'rewardType')&&!selectedTasks.has(child))inheritance.push({child,type:child.rewardType||source});
 const isInherited=new Map([...selectedTasks].map(t=>[t,taskGroupInherits(t,taskParent(t),'rewardType')]));
 const before=JSON.stringify(state);
 for(const {child,type} of inheritance){child.rewardType=type;child.inheritParentRewardType=false}
 for(const row of picked){
  const r=row.ref;
  r[row.field]=target;
  if(row.group==='tasks'){
   const parent=taskParent(r);if(parent)r.inheritParentRewardType=Boolean(isInherited.get(r)&&selectedTasks.has(parent));
   r.matchUpdatedAt=Date.now();
  }
  // Keep mirrored journey links synchronized, only if they had this same stored type.
  if(r.id&&(row.group==='focusRecords'||row.group==='legacyFocus'))for(const p of state.journeys||[])for(const j of p.records||[])if(j.focusId===r.id&&j.activityType===source)j.activityType=target;
 }
 return saveStateOrRollback(before);
}
function activityTypeReassignForm(id){
 const type=activityTypes().find(t=>t[0]===id);if(!type)return;
 const rows=activityTypeReferenceRows(id);
 const groups=activityReassignGroups.map(([key,name])=>{
  const items=rows.filter(r=>r.group===key);if(!items.length)return '';
  return '<details class="activity-reassign-group"'+(key==='tasks'?' open':'')+'><summary>'+name+' <small>'+items.length+'</small></summary><button type="button" class="ghost" onclick="activityTypeSelectGroup(this)">全选 / 取消</button>'+items.map(r=>'<label class="activity-reassign-row"><input type="checkbox" name="activityRef" value="'+esc(r.key)+'" '+(r.locked?'disabled':'')+'><span><strong>'+esc(r.title)+'</strong>'+(r.detail||r.locked?'<small>'+esc([r.detail,r.locked?'请先结束专注或处理待确认记录':''].filter(Boolean).join(' · '))+'</small>':'')+'</span></label>').join('')+'</details>';
 }).join('');
 const opts=activityTypes().filter(t=>t[0]!==id).map(t=>'<option value="'+esc(t[0])+'">'+esc(t[1])+'</option>').join('');
 modal('调整关联 · '+esc(type[1]),'<form id="activity-reassign-form"><label class="field">新的活动类型<select name="target" required><option value="">请选择</option>'+opts+'</select></label>'+groups+(groups?'':'<p class="muted">暂无可调整的引用。</p>')+'<p class="muted">仅调整勾选记录的活动类型，保留时长、元素、EP 与已结算奖励。</p><button type="submit" class="primary full" '+(!groups||!opts?'disabled':'')+'>确认调整</button></form><button class="ghost full" onclick="activityTypeEdit(\''+id+'\')">返回活动类型</button>','journal-sheet');
 const form=el('activity-reassign-form');
 form.onsubmit=e=>{e.preventDefault();const target=e.target.elements.target.value,keys=Array.from(e.target.querySelectorAll('input[name="activityRef"]:checked:not(:disabled)')).map(x=>x.value);if(!keys.length||!target){toast('请选择记录与新的活动类型。');return}if(!confirm('将 '+keys.length+' 条关联调整为「'+matchTypeName(target)+'」？历史奖励不变。'))return;if(!activityTypeReassign(id,target,keys)){if(!storageIssue)toast('关联已变化或暂不能调整，请重新选择。');return}render();activityTypeReassignForm(id);toast('已调整 '+keys.length+' 条关联')};
}
function activityTypeSelectGroup(button){const items=Array.from(button.closest('details').querySelectorAll('input[name="activityRef"]:not(:disabled)')),checked=items.some(x=>!x.checked);for(const input of items)input.checked=checked}


function activityTypeNameValid(name,id){return typeof name==='string'&&name.trim().length>0&&name.trim().length<=30&&!activityTypes().some(x=>x[0]!==id&&typeNameKey(x[1])===typeNameKey(name))}
function activityTypeFactorValid(n){return Number.isFinite(n)&&n>=0&&n<=3}
function saveActivityType(id,name,c,x){if(!activityTypeNameValid(name,id)||!activityTypeFactorValid(c)||!activityTypeFactorValid(x))return false;let list=activityTypes().map(t=>t.slice()),i=list.findIndex(t=>t[0]===id);if(id&&i<0)return false;if(!id&&list.length>=40)return false;const before=JSON.stringify(state);let row=[id||'custom'+uid(),name.trim(),rewardMultiplier(c),rewardMultiplier(x)];if(i>=0)list[i]=row;else list.push(row);state.activityTypes=list;return saveStateOrRollback(before)}
function restoreActivityType(id){let d=activityDefaultRows().find(x=>x[0]===id);if(!d||!activityTypeNameValid(d[1],id))return false;return saveActivityType(id,d[1],d[2],d[3])}
function deleteActivityType(id){let list=activityTypes();if(activityDefaultRows().some(x=>x[0]===id)||!list.some(x=>x[0]===id)||activityTypeUsed(id)||matchRuleUsed(id))return false;const before=JSON.stringify(state);state.activityTypes=list.filter(x=>x[0]!==id);return saveStateOrRollback(before)}
function activityTypesForm(){let list=activityTypes();modal('活动类型管理','<p>基础系数与全局、七元素倍率相乘。修改只影响以后自动结算，固定奖励和已完成记录不变。</p><div class="card">'+list.map(x=>'<div class="statline"><div class="grow"><strong>'+esc(x[1])+'</strong><br><small>金币 ×'+x[2].toFixed(1)+' · XP ×'+x[3].toFixed(1)+(activityDefaultRows().some(d=>d[0]===x[0])?' · 默认':(x[0]==='explore'||legacyBalancedActivityRows.slice(8).some(r=>r[1]===x[1])?' · 旧分类':' · 自定义'))+'</small></div><button class="ghost" onclick="activityTypeEdit(\''+x[0]+'\')">编辑 ›</button></div>').join('')+'</div><button class="primary full" '+(list.length>=40?'disabled':'')+' onclick="activityTypeEdit()">＋ 新增活动类型</button><button class="ghost full" onclick="balancedRewardPresetForm()">应用推荐活动与倍率 ›</button><p class="muted">九种默认类型可编辑；旧类型与自定义类型清空引用后可删除。总数达到40种时不可新增。</p>')}
function activityFactorField(key,label,v){return '<label class="reward-slider"><span>'+label+' <strong id="activity-'+key+'-value">×'+v.toFixed(1)+'</strong></span><input type="range" name="'+key+'" min="0" max="3" step="0.1" value="'+v+'" oninput="el(\'activity-'+key+'-value\').textContent=\'×\'+Number(this.value).toFixed(1)"><span class="range-marks"><small>0</small><small>1.0</small><small>2.0</small><small>3.0</small></span></label>'}
function activityTypeEdit(id=''){let t=id?activityTypes().find(x=>x[0]===id):['','',1,1];if(!t)return;let built=activityDefaultRows().some(x=>x[0]===id);modal(id?'编辑活动类型':'新增活动类型','<form id="activityform">'+(id?activityTypeReferenceMarkup(id):'')+field('名称','name',t[1],'text','maxlength="30"')+activityFactorField('coins','金币基础系数',t[2])+activityFactorField('xp','经验基础系数',t[3])+'<button class="primary full" type="submit">保存</button></form>'+(built?'<button class="ghost full" onclick="resetActivityTypeUI(\''+id+'\')">恢复此类型默认设置</button>':id?'<button class="danger full" style="margin-top:10px" onclick="deleteActivityTypeUI(\''+id+'\')">删除此类型</button>':'')+'<button class="ghost full" onclick="activityTypesForm()">返回活动类型管理</button>');el('activityform').onsubmit=e=>{e.preventDefault();let f=e.target.elements,name=f.name.value,coins=Number(f.coins.value),xp=Number(f.xp.value);if(!activityTypeNameValid(name,id)||!activityTypeFactorValid(coins)||!activityTypeFactorValid(xp)){toast('名称不能为空或重复，系数须为0–3。');return}if(id&&(name.trim()!==t[1]||rewardMultiplier(coins)!==t[2]||rewardMultiplier(xp)!==t[3])&&!activityTypeChangeConfirm(id))return;if(!saveActivityType(id,name,coins,xp)){if(!storageIssue)toast('活动类型未保存。');return}render();activityTypesForm();toast('活动类型已保存')}}
function resetActivityTypeUI(id){if(!confirm('恢复该活动类型原来的名称与基础系数？\n'+activityTypeReferenceSummary(activityTypeReferences(id))+'。\n历史奖励不变。'))return;if(!restoreActivityType(id)){toast('默认名称已被使用，请先修改重名类型。');return}render();activityTypesForm();toast('已恢复默认')}
function deleteActivityTypeUI(id){const r=activityTypeReferences(id);if(Object.values(r).some(Boolean)){toast('暂不能删除：'+activityTypeReferenceSummary(r)+'。请先处理引用。');if(activityTypeReferenceRows(id).length)activityTypeReassignForm(id);return}if(!confirm('暂无引用。删除此自定义活动类型？历史奖励不会改变。'))return;if(!deleteActivityType(id)){toast('无法删除此类型。');return}render();activityTypesForm();toast('已删除')}

function resourceIcon(k){const shapes={ep:'<g transform="scale(1.333333)"><path d="M24 3 C37 17 42 24 34 36 C28 45 13 43 9 31 C5 20 19 18 24 3Z" fill="#CFC2E8" stroke="#9985BD" stroke-width="1.6" stroke-linejoin="round"/><path d="M24 15 C30 25 32 29 27 35 C20 40 13 32 18 26Z" fill="#F1EAF9"/></g>',coin:'<circle cx="32" cy="34" r="26" fill="#C39A47"/><circle cx="32" cy="30" r="26" fill="#E9C575" stroke="#C39A47" stroke-width="1.5"/><circle cx="32" cy="30" r="20" fill="none" stroke="#F5DC9C" stroke-width="2"/><path d="M32 17Q34 27 45 30Q34 33 32 43Q30 33 19 30Q30 27 32 17Z" fill="#F5DC9C" stroke="#C39A47"/>',xp:'<path d="M32 5 40 22 59 32 40 40 32 59 22 40 5 32 22 22Z" fill="#8FBBB9"/><path d="M32 5V32H5L22 22Z" fill="#C4DED8"/><path d="M32 32H59L40 40 32 59Z" fill="#719E9E"/><path d="M32 5 40 22 59 32 40 40 32 59 22 40 5 32 22 22Z" fill="none" stroke="#739E9D" stroke-width="1.8" stroke-linejoin="round"/><circle cx="32" cy="32" r="4.5" fill="#E5F0EC"/>'};return '<svg class="resource-icon resource-'+k+'" viewBox="0 0 64 64" aria-hidden="true" focusable="false">'+(shapes[k]||'')+'</svg>'}
function energyPreviewTone(ep){return ep>0?'positive':ep<0?'negative':'neutral'}
function resourcePreviewMarkup(r=null,ep=null,ids=true){let cells=[['coin','预计金币','金币',r?rangeText(r.coins):'—','rewardCoinsPreview','coin'],['xp','预计经验','XP',r?rangeText(r.xp):'—','rewardXpPreview','xp']];return '<section class="reward-estimate"><strong class="resource-heading">任务预览</strong>'+cells.map(([k,label,unit,value,id,tone])=>'<div class="resource-cell">'+resourceIcon(k)+'<small>'+label+'</small><strong '+(ids?'id="'+id+'" ':'')+'class="resource-value '+tone+'">'+esc(value)+'</strong><small>'+unit+'</small></div>').join('')+'<small class="resource-note">实际能量在完成任务时确认</small>'+(ids?'<small id="rewardPreview" role="status"></small>':'')+'</section>'}
let editEnergyBasis=null,editEnergyKeep=false;


/* Explicit detailed reward policy; reuse IDs and preserve unrelated custom types. */
function balancedRewardPresetData(){
 const defaults=activityDefaultRows(),types=activityTypes().map(r=>r.slice()),affected=[],ids={};
 for(const [id,name,coins,xp] of defaults){
  const row=types.find(r=>r[0]===id);if(!row)return null;
  row[2]=coins;row[3]=xp;affected.push(row);ids[id]=id;
 }
 return {settings:balancedRewardDefaults(),types,affected,rules:state.matchRules.map(r=>({...r})),ids};
}
function applyBalancedRewardPreset(){const p=balancedRewardPresetData();if(!p)return false;const before=JSON.stringify(state);state.rewardSettings=p.settings;state.activityTypes=p.types;return saveStateOrRollback(before)}
function balancedRewardPresetForm(){const p=balancedRewardPresetData();if(!p){modal('推荐活动与倍率','<p>活动类型已达上限，无法补齐全部推荐类型。请先清理未使用的自定义类型。</p>');return}const s=p.settings;modal('推荐活动与倍率','<p class="muted">金币奖励付出，经验奖励成长。木、火、土优先；全局均为 ×0.5。</p><h3>七元素倍率</h3><div class="journal-card balanced-reward-table">'+state.cats.map((n,i)=>'<div><span>'+esc(n)+'</span><small>'+resourceIcon('coin')+' ×'+s.coins[i].toFixed(1)+'</small><small>XP ×'+s.xp[i].toFixed(1)+'</small></div>').join('')+'</div><h3>活动类型</h3><div class="journal-card balanced-reward-table">'+p.affected.map(x=>'<div><span>'+esc(x[1])+'</span><small>'+resourceIcon('coin')+' ×'+x[2].toFixed(1)+'</small><small>XP ×'+x[3].toFixed(1)+'</small></div>').join('')+'</div><p class="muted">仅更新九种默认类型与全局、七元素倍率。现有任务、自定义类型、匹配规则及历史奖励不变。</p><button class="primary full" onclick="applyBalancedRewardPresetUI()">应用推荐倍率与活动类型</button>','journal-sheet')}
function applyBalancedRewardPresetUI(){if(!confirm('应用九类推荐倍率？既有任务、历史奖励与匹配规则保留。'))return;if(!applyBalancedRewardPreset()){toast('方案未保存，请检查类型上限或重试保存。');return}closeModal();render();toast('推荐活动与倍率已应用')}

function taskClassificationSuggestion(t){
 if(!t||(!recurring(t)&&done(t))||state.timer.task===t.id&&focusLocked())return null;
 const r=rememberedTaskMatch(t.name)||keywordMatch(t.name);if(!r||!activityTypes().some(x=>x[0]===r.rewardType))return null;
 if(r.cat===t.cat&&r.rewardType===rewardType(t)[0])return null;return {id:t.id,name:t.name,cat:t.cat,type:rewardType(t)[0],nextCat:r.cat,nextType:r.rewardType}
}
function taskClassificationRows(){return state.tasks.map(taskClassificationSuggestion).filter(Boolean)}
function taskClassificationReview(){const rows=taskClassificationRows();modal('任务分类检查','<p class="muted">根据当前匹配规则检查未完成任务和重复任务。逐项确认，仅修改未来归属，不改历史奖励、记录和能量。</p>'+(rows.map(r=>'<div class="journal-card statline"><div class="grow"><strong>'+esc(r.name)+'</strong><br><small>'+esc(state.cats[r.cat]+' · '+matchTypeName(r.type))+'</small><br><small>建议：'+esc(state.cats[r.nextCat]+' · '+matchTypeName(r.nextType))+'</small></div><button class="ghost" data-id="'+esc(r.id)+'" onclick="applyTaskClassificationUI(this.dataset.id)">调整</button></div>').join('')||'<p class="journal-empty">暂无需要检查的任务。</p>'),'journal-sheet')}
function applyTaskClassification(id){const t=state.tasks.find(x=>x.id===id),r=taskClassificationSuggestion(t);if(!r)return false;if(isTaskGroup(t))return taskGroupUpdate(id,{name:t.name,deadline:t.deadline||'',cat:r.nextCat,rewardType:r.nextType});if(taskParent(t)){if(t.cat!==r.nextCat)t.inheritParentCat=false;if(t.rewardType!==r.nextType)t.inheritParentRewardType=false}t.cat=r.nextCat;t.rewardType=r.nextType;t.matchUpdatedAt=Date.now();return save()}
function applyTaskClassificationUI(id){if(!confirm('按建议调整该任务的未来元素及活动类型？历史记录不变。'))return;if(!applyTaskClassification(id))return;render();taskClassificationReview();toast('任务分类已调整')}
