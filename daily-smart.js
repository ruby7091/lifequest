/* V0.6: daily check-in, quick tasks and feedback calibration. */
'use strict';
const dailyModes=['充沛','日常','温和','休养'];
const dailyIcons=['☀️','🌿','🍃','🌙'];
const dailyDescriptions=['精力充足','按平常节奏','放缓一点','以恢复为主'];
function dailyChosen(){return Number.isInteger(state.rhythm.days[date()]?.mode)&&state.rhythm.days[date()].mode>=0&&state.rhythm.days[date()].mode<4}
function dailyCheckin(){
 const chosen=dailyChosen(),d=dayRecord(),presets=state.rhythm.energySettings.presets;
 if(chosen)return '<div class="card flex between"><div><strong>'+dailyIcons[d.mode]+' 今日状态 · '+dailyModes[d.mode]+'</strong><p>起始 '+d.initial+' EP</p></div><button class="ghost" onclick="dailyModeForm()">调整状态 ›</button></div>';
 return '<div class="card"><h2 style="margin:0">今天感觉怎么样？</h2><p>选择状态，开启今天的能量预算。每天只需选择一次。</p>'+dailyModeButtons(presets)+(state.rhythm.days[date()]?'<button class="ghost full" onclick="keepDailyRecord()">沿用今日已记录的能量</button>':'')+'</div>';
}
function dailyModeButtons(presets){return '<div class="two" style="margin-top:12px">'+dailyModes.map((n,i)=>'<button style="text-align:left;min-height:70px" onclick="chooseDailyMode('+i+')">'+dailyIcons[i]+' '+n+' · '+presets[i]+' EP<br><small>'+dailyDescriptions[i]+'</small></button>').join('')+'</div>'}
function dailyModeForm(){modal('调整今日状态','<p>更改今日起始能量与恢复上限，已完成的任务、奖励和实际 EP 流水不会撤销。</p>'+dailyModeButtons(state.rhythm.energySettings.presets))}
function chooseDailyMode(i){if(!Number.isInteger(i)||i<0||i>3)return;let v=state.rhythm.energySettings.presets[i];state.rhythm.days[date()]={...dayRecord(),mode:i,initial:v,cap:Math.max(1,v),checkedAt:Date.now()};save();closeModal();render()}
function keepDailyRecord(){let d=dayRecord(),p=state.rhythm.energySettings.presets;let i=p.reduce((best,v,j)=>Math.abs(v-d.initial)<Math.abs(p[best]-d.initial)?j:best,0);state.rhythm.days[date()]={...d,mode:i,checkedAt:Date.now()};save();render()}
const normalizeTaskName=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const smartRules=[
 [/(午休|小睡|睡觉|睡眠|nap|sleep)/i,2,2,30],
 [/(散步|冥想|休息|陪猫|放松|rest|walk|meditat)/i,5,1,30],
 [/(上课|授课|补课|讲课|试讲|teaching|teach class)/i,0,-3,90],
 [/(备课|出题|批改|教研|会议|课件|工作|meeting|lesson plan)/i,0,-2,60],
 [/(精听|跟读|背单词|百词斩|speakout|英语学习|口语|study|vocabulary)/i,1,-2,30],
 [/(读书|阅读|reading|read|泛读)/i,1,-1,30],
 [/(健身|力量|运动|跑步|尊巴|锻炼|gym|workout)/i,2,-2,45],
 [/(做饭|家务|购物|打扫|洗衣|cook|clean)/i,4,-1,30],
 [/(游戏|电影|画画|音乐|game|movie)/i,3,-1,30],
 [/(独处|日记|写字|journal)/i,5,1,20],
 [/(探索|尝试|研究|explore)/i,6,-2,30]
];
function smartMatch(name){
 let key=normalizeTaskName(name),old=state.tasks.find(t=>normalizeTaskName(t.name)===key);
 if(key&&old)return {cat:old.cat,level:old.energyLevel??-1,minutes:old.minutes??30,source:'同名任务',energyMode:old.energyMode||'auto',energy:old.energy||0,coins:old.coins,xp:old.xp};
 const rule=smartRules.find(r=>r[0].test(name));
 if(rule)return {cat:rule[1],level:rule[2],minutes:rule[3],source:'任务关键词',energyMode:'auto',energy:0,coins:10,xp:10};
 const existing=state.calendar.rules.find(r=>r.keywords.split(/[,，]/).some(k=>k.trim()&&key.includes(normalizeTaskName(k))));
 if(existing)return {cat:existing.cat,level:existing.level,minutes:30,source:'日历关键词规则',energyMode:'auto',energy:0,coins:10,xp:10};
 return {cat:6,level:-1,minutes:30,source:'默认估算（可改）',energyMode:'auto',energy:0,coins:10,xp:10};
}
function taskSamples(t){if(!t.smartEstimate)return [];let key=normalizeTaskName(t.name);return state.log.filter(l=>l.type==='task'&&l.calibrate===true&&Number.isFinite(l.energy)&&((t.id&&l.taskId===t.id)||(key&&normalizeTaskName(l.text)===key&&l.cat===t.cat))).slice(0,5)}
function calibratedEnergy(t){let samples=taskSamples(t);if(!samples.length)return null;let values=samples.map(l=>Number.isFinite(l.minutes)&&l.minutes>0&&Number.isFinite(t.minutes)&&t.minutes>0?l.energy*t.minutes/l.minutes:l.energy).sort((a,b)=>a-b);let mid=Math.floor(values.length/2),v=values.length%2?values[mid]:(values[mid-1]+values[mid])/2;return epRound(Math.max(-200,Math.min(200,v)))}
function quickTaskDraft(name,minutes,repeat='once'){let m=smartMatch(name);return {name:name.trim(),minutes,repeat,cat:m.cat,energyMode:m.energyMode,energyLevel:m.level,energy:m.energy,coins:m.coins,xp:m.xp,rewardMode:'auto',smartEstimate:true,source:m.source}}
function quickTaskForm(){modal('快速新建任务','<form id="quicktask"><label class="field">想做什么？<input name="name" maxlength="100" required placeholder="如：备课、午休、Speakout" oninput="quickTaskPreview(true)"></label><label class="field">预计时长（分钟）<input name="minutes" type="number" min="0" max="1440" step="1" value="30" required oninput="this.dataset.changed=\'1\';quickTaskPreview(false)"></label><div class="tabs">'+[15,30,45,60,90,180].map(n=>'<button type="button" onclick="quickMinutes('+n+')">'+n+' 分</button>').join('')+'</div>'+repeatSelect({repeat:'once'},'quick')+weekdayFields({},'quick')+repeatExtraFields({},'quick')+tagField({})+'<div id="quickpreview" class="card"></div><button class="primary full">添加任务</button><button class="ghost full" type="button" onclick="advancedQuickTask()">高级设置 ›</button></form>');el('quicktask').onsubmit=e=>{e.preventDefault();const f=e.target,name=f.elements.name.value.trim(),m=Number(f.elements.minutes.value);if(!name||!Number.isFinite(m)||m<0||m>1440)return;let schedule=readRepeat(f);if(!schedule)return;let t={...quickTaskDraft(name,m,schedule.repeat),...schedule,tags:cleanTags(f.elements.tags.value)};delete t.source;state.tasks.push(applyRepeatSettings({id:uid(),...t,done:''},schedule));save();closeModal();render();toast('任务已添加，预计值可在完成时修正。')};quickTaskPreview(false)}
function advancedQuickTask(){let f=el('quicktask');let schedule=readRepeat(f);if(!schedule)return;let t={...quickTaskDraft(f.elements.name.value,+f.elements.minutes.value,schedule.repeat),...schedule,tags:cleanTags(f.elements.tags.value)};taskForm(null,t)}
function quickMinutes(n){let f=el('quicktask');f.elements.minutes.value=n;f.elements.minutes.dataset.changed='1';quickTaskPreview(false)}
function quickTaskPreview(changeDuration){let f=el('quicktask');if(!f)return;let name=f.elements.name.value,m=smartMatch(name);if(changeDuration&&!f.elements.minutes.dataset.changed)f.elements.minutes.value=m.minutes;let t=quickTaskDraft(name,+f.elements.minutes.value),r=rewardAmount(t);el('quickpreview').innerHTML='<strong>自动匹配 · '+esc(state.cats[t.cat])+'</strong><p>预计 '+epText(energyOf(t))+' EP · ' +r.coins+' 金币 · '+r.xp+' XP</p><small>'+esc(taskSamples(t).length?'参考最近 '+taskSamples(t).length+' 次同名任务反馈':m.source)+'；可保存后编辑，完成时按真实感受修正。</small>'}
function taskCompletionForm(id){let t=state.tasks.find(x=>x.id===id);if(!t||done(t)||!scheduledToday(t)||t.calendarKey&&state.log.some(l=>l.calendarKey===t.calendarKey))return;let ep=energyOf(t),d=correctionDraft(t),m=d.minutes??t.minutes??0,actual=Number.isFinite(d.energy)?d.energy:ep,r=taskReward(t,m);modal('完成任务','<p>'+esc(t.name)+'</p><div class="card flex between"><span>预计能量变化</span><strong>'+epText(ep)+' EP</strong></div><form id="taskcompletion"><label class="field">实际耗时（分钟，可修正）<input name="minutes" type="number" min="0" max="1440" step="1" value="' +m+'" oninput="completionReward(\''+id+'\')" required></label><label class="field">实际能量变化（负数消耗，正数恢复）<input name="energy" type="number" min="-200" max="200" step="0.1" value="'+actual+'" required></label><div class="tabs"><button type="button" onclick="completionEnergy('+ep+')">与预计一致</button><button type="button" onclick="completionEnergy(0)">中性 0</button><button type="button" onclick="completionEnergy('+Math.max(-200,ep-1)+')">更累 −1</button><button type="button" onclick="completionEnergy('+Math.min(200,ep+1)+')">更轻松 +1</button></div><label class="flex"><input type="checkbox" name="learn" '+((d.calibrate??(t.energyMode==='auto'||t.smartEstimate))?'checked':'')+'> 以后参考这次实际消耗</label><label class="field">此刻的想法（可选）<textarea name="note" rows="4" maxlength="10000" style="width:100%" placeholder="灵感、感受、疑问或下一步行动">'+esc(d.note||'')+'</textarea></label><button class="primary full" id="completeReward">确认完成 · +'+r.coins+' 金币 · +'+r.xp+' XP</button><p class="muted">不修改数值即可直接确认；本次只结算一次，笔记可在历史中补充。</p></form>');
 el('taskcompletion').onsubmit=e=>{e.preventDefault();let f=e.target,actual=+f.elements.energy.value,mins=+f.elements.minutes.value;if(!Number.isFinite(actual)||actual<-200||actual>200||!Number.isInteger(mins)||mins<0||mins>1440)return;complete(id,{energy:epRound(actual),minutes:mins,note:f.elements.note.value,calibrate:f.elements.learn.checked});closeModal();render()};
}
function completionEnergy(n){el('taskcompletion').elements.energy.value=n}
let taskArchiveQuery='';
function taskArchive(){let q=normalizeTaskName(taskArchiveQuery),ls=state.log.filter(l=>l.type==='task'&&[l.text,l.date,l.note,state.cats[l.cat],...cleanTags(l.tags)].some(v=>normalizeTaskName(v).includes(q)));
 modal('任务记录与想法','<form id="tasksearch" class="flex"><input name="q" value="'+esc(taskArchiveQuery)+'" placeholder="搜索任务、日期、标签或笔记" style="flex:1;min-width:0;padding:10px"><button>搜索</button></form>'+ls.slice(0,200).map(l=>'<div class="card"><strong>'+esc(l.text)+'</strong><p>'+esc(l.date)+' · '+(Number.isFinite(l.minutes)?l.minutes+' 分钟 · ':'')+'实际 '+epText(l.energy||0)+' EP'+(Number.isFinite(l.estimatedEnergy)?' / 预计 '+epText(l.estimatedEnergy)+' EP':'')+'</p><div class="meta">'+taskTagBadges(l)+'</div><p style="white-space:pre-wrap">'+esc(l.note||'暂无想法')+'</p>'+(/^[a-z0-9]+$/.test(l.id||'')?'<button class="ghost full" onclick="editTaskNote(\''+l.id+'\')">编辑想法 ›</button><button class="ghost full" onclick="editCompletionForm(\''+l.id+'\')">修改完成记录 ›</button>':'')+'</div>').join('')+(!ls.length?'<p>没有匹配的记录。</p>':'')+(ls.length>200?'<p>最多展示200条，搜索可查找更早记录。</p>':''));
 el('tasksearch').onsubmit=e=>{e.preventDefault();taskArchiveQuery=e.target.elements.q.value.slice(0,200);taskArchive()};
}
function editTaskNote(id){let l=state.log.find(x=>x.type==='task'&&x.id===id);if(!l)return;modal('任务想法','<p>'+esc(l.text)+' · '+esc(l.date)+'</p><form id="tasknote"><textarea name="note" rows="6" maxlength="10000" style="width:100%">'+esc(l.note||'')+'</textarea><button class="primary full">保存</button></form>');el('tasknote').onsubmit=e=>{e.preventDefault();l.note=e.target.elements.note.value.slice(0,10000);save();taskArchive()}}
let rewardTab='shop';
function rewardView(){let count=state.inventory.filter(x=>!x.used).length;return '<div class="tabs" style="margin:8px 0 16px"><button class="'+(rewardTab==='shop'?'active':'')+'" onclick="chooseRewardTab(\'shop\')">心愿商店</button><button class="'+(rewardTab==='bag'?'active':'')+'" onclick="chooseRewardTab(\'bag\')">我的仓库 · '+count+'</button></div>'+(rewardTab==='bag'?bagView():shopView())}
function chooseRewardTab(tab){rewardTab=tab==='bag'?'bag':'shop';render()}
function exportSmartBackup(){let v=localStorage.getItem(KEY+'-pre-v06');if(!v)return;let u=URL.createObjectURL(new Blob([v],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='lifequest-before-v06.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
