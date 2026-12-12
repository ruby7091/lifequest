'use strict';
const GOOGLE_CLIENT_ID = '1055195350919-kbufvpms62hfr89ufji6m6kerbq5t28b.apps.googleusercontent.com';
let gisLoading;
const appleCalendarShortcut='七境·读取日历';
const appleCalendarSession={rows:[],day:'',calendar:'',message:'尚未读取苹果日历。',loadedAt:0};
function appleCalendarClear(message='已清除苹果日历预览。'){Object.assign(appleCalendarSession,{rows:[],day:'',calendar:'',message,loadedAt:0})}
function appleCalendarDate(v){if(typeof v!=='string')return null;let d=v.trim();if(/^\d{4}-\d{2}-\d{2}$/.test(d))return Number.isFinite(jord(d))?d:null;if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(d)||!Number.isFinite(Date.parse(d)))return null;return d}
function appleCalendarParse(raw){
 if(typeof raw!=='string'||raw.length>2000000)throw Error('数据过大或格式不正确。');
 let parsed;try{parsed=JSON.parse(raw.trim())}catch{throw Error('请粘贴快捷指令输出的 JSON 数组。')}
 const items=Array.isArray(parsed)?parsed:parsed?.source==='apple-calendar'&&parsed.version===1&&Array.isArray(parsed.items)?parsed.items:null;
 if(!items||items.length>1000)throw Error('需要日程数组，每次最多1000项。');
 const rows=[],seen=new Set();let skipped=0;
 for(const x of items){
  if(!x||typeof x!=='object'||x.cancelled===true){skipped++;continue}
  const title=typeof x.title==='string'?x.title.trim().slice(0,500):'',calendar=typeof x.calendar==='string'?x.calendar.trim().slice(0,200):'未命名日历',a=appleCalendarDate(x.start),b=appleCalendarDate(x.end),allDay=x.allDay===true||x.allDay===1||['true','1','yes','是'].includes(String(x.allDay).trim().toLowerCase())||(a?.length===10&&b?.length===10);
  if(!title||!a||!b||!allDay&&(a.length===10||b.length===10)){skipped++;continue}
  const localDay=v=>v.length===10?v:date(Date.parse(v)),start=allDay?+new Date(localDay(a)+'T00:00:00'):Date.parse(a);let end=allDay?+new Date(localDay(b)+'T00:00:00'):Date.parse(b);if(allDay&&b.length!==10&&Date.parse(b)>end)end=+new Date(addPlanDays(localDay(b),1)+'T00:00:00');
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start){skipped++;continue}
  const stable=typeof x.id==='string'?x.id.trim().slice(0,300):'',occ=appleCalendarDate(x.originalStart)||a;
  const key=JSON.stringify(['apple',calendar,stable||title,stable?occ:start,stable?'':end,allDay]);
  if(seen.has(key)){skipped++;continue}seen.add(key);
  rows.push({key,calendarId:'apple:'+calendar,calendar,title,start,end,allDay,source:'apple',notes:typeof x.notes==='string'?x.notes.slice(0,10000):''});
 }
 if(items.length&&!rows.length)throw Error('没有有效日程，请检查标题与开始、结束日期格式。');
 return {rows,skipped};
}
function appleCalendarEvents(day=date(),scope=''){
 const b=LifeCalendar.bounds(new Date(day+'T12:00:00'));return appleCalendarSession.rows.filter(e=>(!scope||e.calendar===scope)&&e.start<b.end&&e.end>b.start).map(e=>({...e,day,minutes:e.allDay?0:Math.round((Math.min(e.end,b.end)-Math.max(e.start,b.start))/60000)})).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start-b.start||a.key.localeCompare(b.key));
}
function appleCalendarPreviewDay(rows,preferred=date()){const b=LifeCalendar.bounds(new Date(preferred+'T12:00:00'));if(!rows.length||rows.some(e=>e.start<b.end&&e.end>b.start))return preferred;const future=rows.filter(e=>e.start>=b.end).sort((a,b)=>a.start-b.start)[0];if(future)return date(future.start);const latest=rows.slice().sort((a,b)=>b.end-a.end)[0];return date(latest.end-1)}
function appleCalendarLoad(raw){const p=appleCalendarParse(raw);Object.assign(appleCalendarSession,{rows:p.rows,day:appleCalendarPreviewDay(p.rows),calendar:'',loadedAt:Date.now(),message:'读取 '+p.rows.length+' 项日程'+(p.skipped?' · 忽略 '+p.skipped+' 项无效或重复日程':'')+'。'});return p.rows.length}
function calendarFingerprint(e){return JSON.stringify([String(e.title||'').normalize('NFKC').trim().toLowerCase(),e.start,e.end,!!e.allDay])}
function calendarSourceLabel(e){if(e?.source==='apple'||e?.calendarSource==='apple')return '苹果日历';try{if(JSON.parse(e?.calendarKey||e?.key||'null')?.[0]==='apple')return '苹果日历'}catch{}return 'Google 日历'}
function calendarAlreadyImported(e){
 if(state.calendar.imported.includes(e.key)||state.tasks.some(t=>t.calendarKey===e.key)||state.log.some(l=>l.calendarKey===e.key))return true;
 const fingerprint=calendarFingerprint(e);
 return state.tasks.some(t=>t.calendarKey&&calendarSourceLabel(t)!==calendarSourceLabel(e)&&t.calendarFingerprint===fingerprint)||state.log.some(l=>l.calendarKey&&calendarSourceLabel(l)!==calendarSourceLabel(e)&&l.calendarFingerprint===fingerprint);
}
function appleCalendarRun(){window.location.href='shortcuts://run-shortcut?name='+encodeURIComponent(appleCalendarShortcut)}
function appleCalendarPreview(raw){try{appleCalendarLoad(raw);appleCalendarView();calendarRefresh()}catch(e){appleCalendarSession.message=e.message;const status=el('apple-calendar-status');if(status)status.textContent=e.message;toast(e.message)}}
async function appleCalendarClipboard(){try{if(!navigator.clipboard?.readText)throw Error();appleCalendarPreview(await navigator.clipboard.readText())}catch{toast('剪贴板读取受限，请手动粘贴。');const details=el('apple-calendar-manual');if(details)details.open=true;el('apple-calendar-raw')?.focus?.()}}
async function appleCalendarFile(file){if(!file)return;try{if(file.size>2000000)throw Error();appleCalendarPreview(await file.text())}catch{toast('无法读取日程文件，请检查格式和大小。')}}
function appleCalendarSetup(){modal('苹果日历 · 快捷指令配置','<p>在 iPhone 快捷指令中创建「'+esc(appleCalendarShortcut)+'」，首次运行时允许读取日历。</p><ol><li>添加「查找日历事件」，设置需要的日历及日期范围。跨午夜的日程也应纳入查询。</li><li>添加「重复每一项」，在循环中从日历事件提取标题、日历、开始日期、结束日期、全天与备注。</li><li>将开始及结束日期格式化为 ISO 8601（包含时区，例如 2026-12-12T09:00:00+08:00）。全天事件可用 yyyy-MM-dd，结束为排他日期。</li><li>建立字典：title、calendar、start、end、allDay、notes。可取得稳定事件 ID 与原始开始日期时额外提供 id、originalStart。将字典转为 JSON 文本。</li><li>循环结束后，以英文逗号合并重复结果；在合并结果外加英文方括号，形成 JSON 数组。复制到剪贴板。</li><li>返回七境，读取剪贴板并查看预览。</li></ol><p class="muted">具体动作名称随系统语言变化。若不能取得稳定 ID，标题或时间变化可能被视为新日程。不要导出不需要的日历。</p><button class="full" onclick="appleCalendarView()">返回苹果日历</button>')}
function appleCalendarSelectScope(scope){const a=appleCalendarSession;a.calendar=scope;a.day=appleCalendarPreviewDay(a.rows.filter(e=>!scope||e.calendar===scope),a.day||date());appleCalendarView();calendarRefresh()}
function appleCalendarView(){
 const a=appleCalendarSession,day=a.day||date(),calendars=[...new Set(a.rows.map(e=>e.calendar))].sort(),rows=appleCalendarEvents(day,a.calendar),total=a.rows.length;
 const filter='<div class="apple-calendar-filters"><label>预览日期<span class="apple-calendar-date"><span>'+esc(day.replaceAll('-','/'))+'</span><input type="date" aria-label="预览日期" value="'+esc(day)+'" onchange="if(validPlanDay(this.value)){appleCalendarSession.day=this.value;appleCalendarView()}"></span></label><label>日历<select aria-label="日历" onchange="appleCalendarSelectScope(this.value)"><option value="">全部日历</option>'+calendars.map(n=>'<option value="'+esc(n)+'" '+(a.calendar===n?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label></div>';
 const list=rows.map((e,i)=>'<div class="card calendarEvent apple-calendar-event"><div class="grow"><small>'+esc(eventTimeForDay(e,day))+' · '+esc(e.calendar)+'</small><div class="tasktitle">'+esc(e.title)+'</div><small>'+esc(state.cats[calendarMatch(e).cat])+' · '+esc(matchTypeName(calendarMatch(e).rewardType))+' · '+(e.allDay?'全天':e.minutes+' 分钟')+'</small>'+(e.notes?'<details><summary>备注</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(e.notes)+'</p></details>':'')+'</div><button '+(calendarAlreadyImported(e)?'disabled':'')+' onclick="appleCalendarImport('+i+')">'+(calendarAlreadyImported(e)?'已导入':'导入待办')+'</button></div>').join('');
 modal('苹果日历','<section class="apple-calendar-panel"><div class="apple-calendar-actions"><button class="primary" onclick="appleCalendarRun()">运行快捷指令</button><button onclick="appleCalendarClipboard()">读取剪贴板</button></div><div class="apple-calendar-tools"><div class="flex between"><button class="ghost" onclick="appleCalendarSetup()">快捷指令配置 ›</button><button class="ghost" onclick="calendarRulesForm(true)">匹配规则 ›</button></div><details id="apple-calendar-manual"><summary>手动粘贴 / 文件</summary><textarea id="apple-calendar-raw" rows="3" maxlength="2000000" placeholder="粘贴日历事件 JSON"></textarea><div class="calendarActions"><button onclick="appleCalendarPreview(el(\'apple-calendar-raw\').value)">解析预览</button><button onclick="el(\'apple-calendar-file\').click()">选择文件</button></div><input id="apple-calendar-file" type="file" accept=".json,.txt,application/json,text/plain" hidden onchange="appleCalendarFile(this.files[0])"></details></div><p id="apple-calendar-status" role="status" class="muted">'+esc(a.message)+'</p>'+(a.loadedAt?filter+'<div class="flex between apple-calendar-results"><strong>日程预览</strong><small class="muted">'+rows.length+' 项 / 共 '+total+' 项</small></div>'+list+(!rows.length?'<p class="muted">该日无日程，可切换预览日期。</p>':'')+'<button class="ghost full" onclick="appleCalendarClear();appleCalendarView();calendarRefresh()">清除日程预览</button>':'')+'<p class="muted apple-calendar-hint">只读预览，刷新后需重新读取。导入的任务会保存；再次读取不修改已导入任务。</p></section>','journal-sheet');
}
function appleCalendarImport(i){const a=appleCalendarSession,e=appleCalendarEvents(a.day||date(),a.calendar)[i];if(e&&importCalendarRecord(e))appleCalendarView()}
function eventTimeForDay(e,day=e.day||date()){if(e.allDay)return '全天';const fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}),b=LifeCalendar.bounds(new Date(day+'T12:00:00'));return (e.start<b.start?'前日 ':'')+fmt(e.start)+'–'+(e.end>=b.end?'次日 ':'')+fmt(e.end)}

function loadGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
    const timer = setTimeout(()=>{script.remove();reject(Error('Google 授权组件加载超时，请检查网络后重试。'));},15000);
    script.onload = ()=>{clearTimeout(timer);resolve();};
    script.onerror = ()=>{clearTimeout(timer);script.remove();reject(Error('无法加载 Google 授权组件，请检查网络。'));};
    document.head.appendChild(script);
  }).catch(e=>{gisLoading=null;throw e;});
  return gisLoading;
}
function calendarRefresh() { if (page==='calendar'||page==='tasks'||page==='rhythm') render(); }
function todayCalendarEvents(){return appleCalendarEvents(date(),appleCalendarSession.calendar)}
function plannedActivities(){return LifeCalendar.plan(state.tasks.filter(t=>plannedForDay(t)||pendingActual(t)).map(t=>{let p=pendingActual(t);return {...t,minutes:p?.minutes??t.minutes,scheduledDay:t.calendarKey?date():t.scheduledDay,scheduledStart:p?.start??localPlanStart(t)}}),todayCalendarEvents().filter(e=>!calendarAlreadyImported(e)),state.calendar.imported,state.calendar.rules,done,new Date(),calendarMatch);}
function calendarForecastList() {
  let balance=energyToday().raw;
  return plannedActivities().map(t=>{
    const ep=taskEstimateEnergy(t);if(ep!==null)balance=epRound(Math.min(dayCap(),balance+ep));
    const time=Number.isFinite(t.order)?new Date(t.order).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'无定时 / 全天';
    return `<div class="statline"><div class="grow"><small>${esc(time)}</small><br>${esc(t.name)}</div><span>${ep===null?'EP 待估算':epText(ep)+' EP'}<br><small>${ep===null?'未计入预测':'已知预计余 '+balance}</small></span></div>`;
  }).join('')||'<p>今天没有待估算的活动。</p>';
}
function importCalendarEvent(index) {
  const e=todayCalendarEvents()[index];if(!e)return;
  return importCalendarRecord(e);
}
function importCalendarRecord(e){
  if(!e||!validPlanDay(e.day))return false;
  if(calendarAlreadyImported(e)){toast('此日程已导入，不会重复创建或奖励。');return false;}
  const t={id:uid(),name:e.title.slice(0,100),...calendarMatch(e),coins:10,xp:10,rewardMode:'auto',
    energyMode:'auto',energy:0,smartEstimate:true,minutes:e.minutes,repeat:'once',done:'',calendarKey:e.key,
    scheduledDay:e.day,scheduledStart:e.allDay?null:e.start,scheduledEnd:e.end,calendarAllDay:e.allDay,calendarSource:e.source||'apple',calendarFingerprint:calendarFingerprint(e),...(e.notes?{calendarNotes:e.notes}: {})};
  state.tasks.push(t);state.calendar.imported.push(e.key);save();render();toast('已导入待办。手动完成后才结算奖励与 EP。');return true;
}
function eventTime(e) {
  if(e.allDay)return '全天 · 不推算时长';
  const fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  const b=LifeCalendar.bounds();return (e.start<b.start?'前日 ': '')+fmt(e.start)+'–'+(e.end>=b.end?'次日 ':'')+fmt(e.end);
}
function calendarView(){return '<div class="subtle">CALENDAR · READ ONLY</div><h1>苹果日历</h1><button class="primary full" onclick="appleCalendarView()">读取日历 ›</button>'}
function calendarRuleTypeOptions(selected=''){return '<option value="">自动推断（原规则）</option>'+activityTypes().map(x=>'<option value="'+esc(x[0])+'" '+(selected===x[0]?'selected':'')+'>'+esc(x[1])+'</option>').join('')}
function calendarRuleSaveAll(rows){if(!Array.isArray(rows)||rows.length>30||rows.some(r=>!LifeCalendar.validRule(r)||!matchKeywords(r.keywords).length||r.rewardType&&!activityTypes().some(x=>x[0]===r.rewardType)))return false;state.calendar.rules=rows.map(r=>({keywords:r.keywords,cat:r.cat,level:r.level,...(r.rewardType?{rewardType:r.rewardType}:{})}));state.matchCalendarOverrides=true;save();return true}
function calendarRulesForm(returnToApple=false) {
  modal('日程关键词规则',`<p class="muted">仅匹配标题，不区分大小写；英文或中文逗号分隔。按从上到下首个匹配生效；活动类型可手动选择；旧规则默认自动推断。未命中专属规则时沿用全局智能匹配。保存后优先使用这些日历专属规则；其余日程使用智能匹配规则。修改只影响预览及以后导入的任务。</p><form id="calendarRules">${[...state.calendar.rules,...Array.from({length:Math.min(3,30-state.calendar.rules.length)},()=>({keywords:'',cat:6,level:0}))].map((r,i)=>`<div class="card"><label class="field">关键词 ${i+1}（留空删除）<input name="keywords${i}" maxlength="300" value="${esc(r.keywords)}"></label><div class="fieldgrid"><label class="field">元素<select name="cat${i}">${opts(r.cat)}</select></label><label class="field">活动类型<select name="rewardType${i}">${calendarRuleTypeOptions(r.rewardType)}</select></label></div><label class="field">默认能量感受<select name="level${i}">${levels.map(l=>`<option value="${l[0]}" ${r.level===l[0]?'selected':''}>${l[1]}</option>`).join('')}</select></label></div>`).join('')}<button class="primary full" type="submit">保存规则</button></form>`);
  el('calendarRules').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),rules=[];for(let i=0;f.has('keywords'+i);i++){const keywords=f.get('keywords'+i).trim();if(keywords)rules.push({keywords,cat:+f.get('cat'+i),level:+f.get('level'+i),rewardType:f.get('rewardType'+i)||''});}if(!calendarRuleSaveAll(rules)){toast('请检查关键词、活动类型及能量设置。');return}closeModal();render();if(returnToApple)appleCalendarView();};
}
