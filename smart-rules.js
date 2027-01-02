/* V0.7.5: editable, ordered keyword matching. */
'use strict';
const matchLevels=[2,1,0,-1,-2,-3];
const legacyMatchDefaults=(ids={})=>[
 ['nap','午休,小睡,睡觉,睡眠,nap,sleep',2,'rest',2,30],
 ['rest','散步,休息,放松,陪伴宠物,rest,walk',2,'rest',1,30],
 ['teach','上课,授课,补课,讲课,试讲,teaching,teach class',0,'hard',-3,90],
 ['work','备课,出题,批改,教研,会议,课件,工作,meeting,lesson plan',0,'work',-2,60],
 ['deep','精听,跟读,精读,口语,系统学习,deep learning',4,ids.deep||'study',-2,45],
 ['study','背单词,语言学习,复习,study,vocabulary,学习,learning',4,'study',-2,30],
 ['read','看书,读书,阅读,reading,泛读,通识,read',4,ids.accumulate||'study',-1,30],
 ['sport','健身,力量训练,运动,跑步,尊巴,锻炼,跳舞,gym,workout',3,'sport',-2,45],
 ['life','做饭,家务,收纳,整理房间,打扫,洗衣,cook,clean',2,ids.living||'life',-1,30],
 ['chores','拖地,扫地',2,'life',-1,30],
 ['errand','购物,缴费,取快递,办事',2,'life',-1,30],
 ['reflect','独处,日记,复盘,冥想,journal,meditat',5,ids.reflect||'rest',1,20],
 ['interest','写字,书法,画画,绘画,音乐,摄影',3,ids.interest||'fun',-1,30],
 ['fun','游戏,电影,追剧,刷视频,game,movie',3,'fun',-1,30],
 ['explore','探索,尝试,研究,explore',6,'explore',-2,30]
].map(([id,keywords,cat,rewardType,level,minutes])=>({id,keywords,cat,rewardType,level,minutes,enabled:true}));
const oldFallbackMatchDefault=()=>({cat:6,rewardType:'explore',level:-1,minutes:30});
const fallbackMatchDefault=()=>({cat:6,rewardType:'work',level:-1,minutes:30});
function matchDefaults(ids=state.activityDefaultIds){
 const create=ids?.customcreate||'customcreate',living=ids?.customliving||'customliving';
 return [
  ['nap','午休,小睡,睡觉,睡眠,nap,sleep',2,'rest',2,30],
  ['rest','散步,休息,放松,rest,walk',2,'rest',1,30],
  ['meal','吃饭,早饭,午饭,晚饭,早餐,午餐,晚餐',2,'rest',1,30],
  ['teach','上课,授课,补课,讲课,试讲,teaching,teach class',0,'hard',-3,90],
  ['work','备课,出题,批改,教研,会议,课件,工作,meeting,lesson plan',0,'hard',-2,60],
  ['project','个人项目,自主项目,项目设计,网站开发,软件开发,程序开发,开发',3,'work',-2,45],
  ['deep','精听,跟读,精读,口语,系统学习,deep learning',4,'study',-2,45],
  ['study','背单词,语言学习,复习,study,vocabulary,学习,learning',4,'study',-2,30],
  ['read','看书,读书,阅读,reading,泛读,通识,read',4,'study',-1,30],
  ['sport','健身,力量训练,运动,跑步,尊巴,锻炼,跳舞,gym,workout,八段锦',3,'sport',-2,45],
  ['life','做饭,家务,收纳,整理房间,打扫,洗衣,cook,clean,通勤',2,'life',-1,30],
  ['chores','拖地,扫地',2,'life',-1,30],
  ['errand','购物,缴费,取快递,办事',2,'life',-1,30],
  ['living','探望家人,探望父母,陪伴家人,陪伴宠物,照顾小猫,家庭规划,回家探亲',2,living,0,30],
  ['social','社交,朋友聚会,同学聚会,聚餐,拜访朋友,和朋友聊天',3,living,0,60],
  ['reflect','独处,冥想,meditat',5,'rest',1,20],
  ['journal','日记,复盘,journal,人生手记',5,create,0,20],
  ['interest','写字,书法,画画,绘画,音乐,摄影',3,create,-1,30],
  ['create','原创写作,英文创作,写文章,绘画创作,个人作品,创作文章,创造表达',1,create,-2,45],
  ['design','设计,UI设计,创作,界面优化',3,create,-2,45],
  ['fun','游戏,电影,追剧,刷视频,game,movie',3,'fun',-1,30],
  ['explore','探索,尝试,研究,explore',6,'work',-2,30]
 ].map(([id,keywords,cat,rewardType,level,minutes])=>({id,keywords,cat,rewardType,level,minutes,enabled:true}));
}
function migrateNineMatchRules(s,raw){
 const next=matchDefaults(s.activityDefaultIds),old=legacyMatchDefaults(),byId=new Map(next.map(r=>[r.id,r]));
 const oldNames={deep:['深度学习'],read:['长期积累'],life:['生活经营'],reflect:['自我反思'],interest:['兴趣体验'],social:['社交互动'],design:['创意设计'],create:['创造表达']};
 const oldExtras=[
  {id:'social',keywords:'社交,朋友聚会,同学聚会,聚餐,拜访朋友,和朋友聊天',cat:3,level:0,minutes:60,enabled:true},
  {id:'design',keywords:'设计,七境开发,UI设计,创作,界面优化',cat:3,level:-2,minutes:45,enabled:true},
  {id:'create',keywords:'原创写作,英文创作,写文章,绘画创作,个人作品,创作文章,创造表达',cat:1,level:-2,minutes:45,enabled:true}
 ];
 const same=(a,b)=>['keywords','cat','level','minutes'].every(k=>a[k]===b[k])&&a.enabled!==false;
 const stock=(r,b)=>same(r,b)&&(r.rewardType===b.rewardType||oldNames[r.id]?.some(n=>s.activityTypes.some(t=>t[0]===r.rewardType&&(t[1]===n||t[1].startsWith(n+'（推荐')))));
 const baseline=r=>old.find(x=>x.id===r.id)||oldExtras.find(x=>x.id===r.id);
 const custom=raw.filter(r=>!baseline(r)||!stock(r,baseline(r))).filter(r=>r.enabled!==false);
 const conflicts=k=>custom.some(r=>matchKeywords(r.keywords).some(c=>k.includes(c)||c.includes(k)));
 const filtered=(r,prior,existing=[])=>{
  const before=new Set(matchKeywords(prior?.keywords)),keywords=r.keywords.split(',').filter(k=>{const key=normalizeTaskName(k);return before.has(key)||!conflicts(key)&&!existing.some(x=>matchKeywords(x.keywords).includes(key))}).join(',');
  return keywords?{...r,keywords}:null;
 };
 let rows=raw.map(r=>{const b=baseline(r),n=byId.get(r.id);return n&&b&&stock(r,b)?filtered(n,r)||r:r});
 // New rules fill gaps without overriding a custom keyword or reintroducing a removed old default.
 const oldIds=new Set([...old,...oldExtras].map(r=>r.id));
 for(const r of next)if(rows.length<60&&!rows.some(x=>x.id===r.id)&&(!oldIds.has(r.id)||['social','design','create'].includes(r.id))){const n=filtered(r,null,rows);if(n)rows.push(n)}
 return rows;
}
function matchKeywords(s){return [...new Set(String(s??'').split(/[,，、;\n；]+/).map(normalizeTaskName).filter(Boolean))]}
function matchConfigValid(r,types=activityTypes()){return r&&Number.isInteger(r.cat)&&r.cat>=0&&r.cat<7&&types.some(x=>x[0]===r.rewardType)&&matchLevels.includes(r.level)&&Number.isInteger(r.minutes)&&r.minutes>=0&&r.minutes<=1440}
function validMatchRule(r,types=activityTypes()){return matchConfigValid(r,types)&&typeof r.keywords==='string'&&r.keywords.length<=300&&matchKeywords(r.keywords).length>0&&typeof r.id==='string'&&/^[a-z0-9]+$/.test(r.id)}
function correctLearningRule(r,types){
 const d=legacyMatchDefaults().find(x=>x.id===r.id&&(x.id==='deep'||x.id==='study'));if(!d||![1,4].includes(r.cat)||!['level','minutes','enabled'].every(k=>r[k]===d[k])||!(r.keywords===d.keywords||r.id==='study'&&['背单词,百词斩,英语学习,复习,study,vocabulary','背单词,百词斩,英语学习,复习,study,vocabulary,学习,learning'].includes(r.keywords)||r.id==='deep'&&r.keywords==='精听,跟读,speakout,精读,口语,系统学习'))return r;
 const specialized=r.id==='deep'&&types.some(x=>x[0]===r.rewardType&&/^深度学习(?:（推荐\d*）)?$/.test(x[1]));return r.rewardType===d.rewardType||specialized?{...r,cat:4}:r
}
function matchMigrate(s){
 let types=s.activityTypes,raw=Array.isArray(s.matchRules)?s.matchRules:matchDefaults(s.activityDefaultIds),seen=new Set();
 s.matchRules=raw.filter(r=>validMatchRule(r,types)&&!seen.has(r.id)&&seen.add(r.id)).slice(0,60).map(r=>({id:r.id,keywords:r.keywords,cat:r.cat,rewardType:r.rewardType,level:r.level,minutes:r.minutes,enabled:r.enabled!==false}));
 if(s.activityHistoryModel!==1&&s.matchRules.length<60&&!s.matchRules.some(r=>r.id==='chores'||matchKeywords(r.keywords).some(k=>['拖地','扫地'].includes(k)))&&s.matchRules.some(r=>r.id==='life'&&r.cat===2&&r.enabled&&r.keywords==='做饭,家务,收纳,整理房间,打扫,洗衣,cook,clean'))s.matchRules.push(matchDefaults(s.activityDefaultIds).find(r=>r.id==='chores'));
 s.activityHistoryModel=1;
 if(s.learningMatchModel!==1){s.matchRules=s.matchRules.map(r=>correctLearningRule(r,types));s.learningMatchModel=1}
 if(s.activityTypeModel!==2){if(Array.isArray(s.matchRules))s.matchRules=migrateNineMatchRules(s,s.matchRules);const isOldDefault=f=>f&&Object.entries(oldFallbackMatchDefault()).every(([k,v])=>f[k]===v);if(isOldDefault(s.matchFallback))s.matchFallback=fallbackMatchDefault();if(isOldDefault(s.reminderRules?.fallback)&&!(s.reminderRules.fallback.tags||[]).length)s.reminderRules.fallback={...fallbackMatchDefault(),tags:[]};s.activityTypeModel=2}
 if(Array.isArray(s.cats)){for(const [i,oldName,newName] of [[1,'木 · 学习','木 · 创造'],[3,'火 · 兴趣','火 · 活力'],[4,'土 · 生活','土 · 积淀']])if(s.cats[i]===oldName)s.cats[i]=newName}
 const oldCalendarDefaults=LifeCalendar.defaults().map(r=>r.keywords==='学习,阅读,study,learning'?{...r,keywords:'学习,阅读,speakout,study',cat:1}:r);
 if(JSON.stringify(s.calendar.rules)===JSON.stringify(oldCalendarDefaults))s.calendar.rules=LifeCalendar.defaults();
 let f=s.matchFallback;s.matchFallback=matchConfigValid(f,types)?{cat:f.cat,rewardType:f.rewardType,level:f.level,minutes:f.minutes}:fallbackMatchDefault();
 s.matchMemory=matchMemoryClean(s.matchMemory,types);
 s.calendar.rules=s.calendar.rules.map(r=>({keywords:r.keywords,cat:r.cat,level:r.level,...(types.some(x=>x[0]===r.rewardType)?{rewardType:r.rewardType}:{})}));
 if(typeof s.matchCalendarOverrides!=='boolean')s.matchCalendarOverrides=JSON.stringify(s.calendar.rules)!==JSON.stringify(LifeCalendar.defaults());
 return s
}
function keywordMatch(name,rules=state.matchRules){const key=normalizeTaskName(name);if(!key)return;let best,score=0;for(const r of rules){if(r.enabled===false)continue;const length=Math.max(0,...matchKeywords(r.keywords).filter(k=>key.includes(k)).map(k=>k.length));if(length>score){best=r;score=length}}return best}
function matchMemoryClean(rows,types=activityTypes()){const out=[],seen=new Set();for(const r of Array.isArray(rows)?rows:[]){const name=typeof r?.name==='string'?r.name.trim().slice(0,100):'',key=normalizeTaskName(name);if(!key||seen.has(key)||!Number.isInteger(r.cat)||r.cat<0||r.cat>6||!types.some(t=>t[0]===r.rewardType))continue;seen.add(key);out.push({name,cat:r.cat,rewardType:r.rewardType})}return out.slice(0,300)}
function rememberedTaskMatch(name){const key=normalizeTaskName(name);return key?(state.matchMemory||[]).find(r=>normalizeTaskName(r.name)===key&&activityTypes().some(t=>t[0]===r.rewardType)):undefined}
// Only stored classifications are evidence; an inferred legacy type is not a confirmed match.
function historicalActivityMatch(name){
 const key=normalizeTaskName(name);if(!key)return;
 const types=activityTypes(),rule=keywordMatch(name),valid=(cat,type)=>Number.isInteger(cat)&&cat>=0&&cat<7&&types.some(t=>t[0]===type);
 const rows=[];
 for(const t of state.tasks)if(normalizeTaskName(t.name)===key&&valid(t.cat,t.rewardType))rows.push({cat:t.cat,rewardType:t.rewardType,time:t.matchUpdatedAt||0,source:'同名任务'});
 for(const l of state.log)if(normalizeTaskName(l.text)===key&&valid(l.cat,l.activityType)){
  if(l.type==='task')rows.push({cat:l.cat,rewardType:l.activityType,time:l.recordedAt??l.time??0,source:'同名历史任务'});
  else if(l.type==='energy_event'&&!l.energyFeedbackOnly&&energyEventDuration(l)>0)rows.push({cat:l.cat,rewardType:l.activityType,time:l.recordedAt??l.time??0,source:'同名能量事件'});
 }
 return rows.filter(r=>!(r.source!=='同名能量事件'&&r.cat===1&&rule?.cat===4&&['study','deep','read'].includes(rule.id))).sort((a,b)=>b.time-a.time)[0];
}
function rememberTaskMatch(name,cat,rewardType){const row=matchMemoryClean([{name,cat,rewardType}])[0];if(!row)return false;state.matchMemory=matchMemoryClean([row,...(state.matchMemory||[])]);return true}
function forgetTaskMatch(index){if(!Number.isInteger(index)||!state.matchMemory?.[index])return;state.matchMemory.splice(index,1);save();smartRulesForm()}
function rememberedMatchMarkup(){const rows=state.matchMemory||[];return '<details class="match-memory-list"><summary>已记住的匹配 · '+rows.length+'</summary>'+(rows.map((r,i)=>'<div class="statline"><div class="grow"><strong>'+esc(r.name)+'</strong><br><small>'+esc(state.cats[r.cat])+' · '+esc(matchTypeName(r.rewardType))+'</small></div><button type="button" class="ghost" onclick="forgetTaskMatch('+i+')">忘记</button></div>').join('')||'<p class="muted">新建任务时可记住确认后的元素与活动类型。</p>')+'</details>'}
function calendarMatch(e){let title=e.title,key=normalizeTaskName(title);if(state.matchCalendarOverrides){let r=state.calendar.rules.find(r=>matchKeywords(r.keywords).some(k=>key.includes(k)));if(r)return {cat:r.cat,energyLevel:r.level,rewardType:activityTypes().some(x=>x[0]===r.rewardType)?r.rewardType:inferLegacyRewardType({name:title,cat:r.cat,energyLevel:r.level})}}
 let r=keywordMatch(title);return r?{cat:r.cat,energyLevel:r.level,rewardType:r.rewardType}:{cat:state.matchFallback.cat,energyLevel:0,rewardType:state.matchFallback.rewardType}
}
function matchRuleUsed(id){return state.matchRules.filter(r=>r.rewardType===id).length+(state.matchFallback.rewardType===id?1:0)+reminderRuleUsed(id)+state.calendar.rules.filter(r=>r.rewardType===id).length+(state.matchMemory||[]).filter(r=>r.rewardType===id).length}
function matchRuleSave(id,v){let list=state.matchRules;if(!id&&list.length>=60)return false;let i=list.findIndex(x=>x.id===id);if(id&&i<0)return false;let r={...v,id:id||uid(),enabled:v.enabled!==false};if(!validMatchRule(r))return false;if(i>=0)list[i]=r;else list.push(r);save();return true}
function matchRuleMove(id,d){let i=state.matchRules.findIndex(r=>r.id===id),j=i+d;if(i<0||![-1,1].includes(d)||j<0||j>=state.matchRules.length)return false;let rs=state.matchRules;[rs[i],rs[j]]=[rs[j],rs[i]];save();return true}
function matchRuleDelete(id){if(!state.matchRules.some(r=>r.id===id))return false;state.matchRules=state.matchRules.filter(r=>r.id!==id);save();return true}
function matchTypeName(id){return activityTypes().find(x=>x[0]===id)?.[1]||'未设置'}
function matchConfigFields(r){return '<div class="fieldgrid"><label class="field">归属元素<select name="cat">'+opts(r.cat)+'</select></label><label class="field">活动类型<select name="rewardType">'+activityTypes().map(x=>'<option value="'+x[0]+'" '+(x[0]===r.rewardType?'selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select></label></div>'+field('默认时长（分钟）','minutes',r.minutes,'number','min="0" max="1440" step="1"')+'<label class="field">每30分钟能量变化<select name="level">'+levels.map(x=>'<option value="'+x[0]+'" '+(x[0]===r.level?'selected':'')+'>'+x[1]+' ('+epText(x[0])+' EP)</option>').join('')+'</select></label>'}
function matchFormValues(f){return {cat:Number(f.cat.value),rewardType:f.rewardType.value,level:Number(f.level.value),minutes:Number(f.minutes.value)}}
function smartRulesForm(){let rs=state.matchRules;modal('智能匹配规则','<p>手动记住的同名匹配优先，其次是最近保存的同名任务或独立能量时间段，再按最长命中关键词匹配（同长度按规则顺序）；中文、英文逗号分隔关键词。修改规则不自动修改已保存记录。</p><label class="field">试试匹配效果<input id="matchTest" placeholder="如：阅读文章" oninput="matchTest(this.value)"></label><div id="matchTestResult" class="card muted">输入任务名称查看匹配结果。</div>'+rememberedMatchMarkup()+rs.map((r,i)=>'<div class="card"><div class="flex between"><div class="grow"><strong>'+esc(r.keywords)+'</strong><p>'+esc(state.cats[r.cat])+' · '+esc(matchTypeName(r.rewardType))+' · '+r.minutes+' 分钟 · '+epText(r.level)+' EP/30分'+(r.enabled?'':' · 已停用')+'</p></div><button class="ghost" onclick="matchRuleEdit(\''+r.id+'\')">编辑 ›</button></div><div class="flex"><button class="ghost" '+(i===0?'disabled':'')+' onclick="moveMatchUI(\''+r.id+'\',-1)">↑ 上移</button><button class="ghost" '+(i===rs.length-1?'disabled':'')+' onclick="moveMatchUI(\''+r.id+'\',1)">↓ 下移</button></div></div>').join('')+'<button class="primary full" '+(rs.length>=60?'disabled':'')+' onclick="matchRuleEdit()">＋ 新增规则</button><button class="full" style="margin-top:10px" onclick="matchRuleEdit(\'fallback\')">未匹配时的默认设置 ›</button><label class="flex" style="margin:16px 0"><input type="checkbox" '+(state.matchCalendarOverrides?'checked':'')+' onchange="state.matchCalendarOverrides=this.checked;save();render()"> 优先使用日历专属关键词规则</label><p class="muted">日历使用真实日程时长；未匹配日程保持中性 EP。已有日历专属规则可在日历中编辑。</p><button class="ghost full" onclick="balancedRewardPresetForm()">应用推荐活动方案 ›</button><button class="ghost full" onclick="resetMatchRules()">恢复初始匹配规则</button>')}
function matchTest(name){let m=smartMatch(name),t=quickTaskDraft(name,m.minutes);el('matchTestResult').textContent=name.trim()?state.cats[t.cat]+' · '+rewardType(t)[1]+' · '+t.minutes+' 分钟 · '+epText(energyOf(t))+' EP（'+m.source+'）':'输入任务名称查看匹配结果。'}
function moveMatchUI(id,d){if(matchRuleMove(id,d))smartRulesForm()}
function matchRuleEdit(id=''){let fallback=id==='fallback',r=fallback?state.matchFallback:id?state.matchRules.find(x=>x.id===id):{...fallbackMatchDefault(),keywords:'',enabled:true};if(!r)return;modal(fallback?'未匹配时的默认设置':id?'编辑匹配规则':'新增匹配规则','<form id="matchform">'+(fallback?'':field('关键词（逗号分隔）','keywords',r.keywords,'text','maxlength="300"')+'<label class="flex"><input name="enabled" type="checkbox" '+(r.enabled?'checked':'')+'> 启用规则</label>')+matchConfigFields(r)+'<button class="primary full">保存规则</button></form>'+(id&&!fallback?'<button class="danger full" style="margin-top:10px" onclick="deleteMatchUI(\''+id+'\')">删除规则</button>':'')+'<button class="ghost full" onclick="smartRulesForm()">返回</button>');el('matchform').onsubmit=e=>{e.preventDefault();let f=e.target.elements,v=matchFormValues(f);if(fallback){if(!matchConfigValid(v))return;state.matchFallback=v;save()}else if(!matchRuleSave(id,{...v,keywords:f.keywords.value.trim(),enabled:f.enabled.checked})){toast('请输入有效关键词、时长和活动类型。');return}render();smartRulesForm();toast('已保存匹配规则')}}
function deleteMatchUI(id){if(confirm('删除这条匹配规则？已保存任务不受影响。')&&matchRuleDelete(id))smartRulesForm()}
function resetMatchRules(){if(!confirm('替换全部智能匹配规则及未匹配默认设置？活动类型和已保存任务不会删除。'))return;state.matchRules=matchDefaults();state.matchFallback=fallbackMatchDefault();save();render();smartRulesForm()}
function personalPresetForm(){balancedRewardPresetForm()}
function applyPersonalPreset(){return save()}
function applyPersonalPresetUI(){if(!confirm('应用九类推荐倍率？自定义活动类型、匹配规则和历史奖励保留。'))return;if(!applyPersonalPreset()){toast('活动类型数量已达上限，请先清理未使用的类型。');return}render();smartRulesForm();toast('推荐方案已应用')}
