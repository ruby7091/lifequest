'use strict';
const GOOGLE_CLIENT_ID = '1055195350919-kbufvpms62hfr89ufji6m6kerbq5t28b.apps.googleusercontent.com';
const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events.readonly'];
// Session memory only. Never attach this object to state, storage, logs or backups.
const calendarSession = { token:'', expires:0, calendars:[], events:[], syncedAt:0, syncedDay:'', busy:false, message:'尚未连接。', generation:0 };
let gisLoading;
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
function calendarError(e) { calendarSession.message=e.message || '连接失败，请重试。'; calendarRefresh(); }
function calendarConnected() { return !!calendarSession.token && Date.now()<calendarSession.expires; }
function resetCalendarSession(message='已断开连接并清除日程预览。') {
  calendarSession.generation++;
  Object.assign(calendarSession,{token:'',expires:0,calendars:[],events:[],syncedAt:0,syncedDay:'',busy:false,message});
}
function connectCalendar() {
  if (calendarSession.busy) return;
  // Load first, then require another direct click so popup isn't lost across an await on iOS.
  if (!window.google?.accounts?.oauth2) {
    calendarSession.busy=true;calendarSession.message='正在加载 Google 授权组件…';calendarRefresh();
    loadGIS().then(()=>{calendarSession.message='组件已就绪，请点击「连接 Google 日历」授权。';})
      .catch(calendarError).finally(()=>{calendarSession.busy=false;calendarRefresh();});
    return;
  }
  resetCalendarSession('请在弹窗中选择账号并授予两项只读权限。');
  const generation=calendarSession.generation;
  calendarSession.busy=true;calendarRefresh();
  const fail=message=>{if(generation!==calendarSession.generation)return;calendarSession.busy=false;calendarSession.message=message;calendarRefresh();};
  try {
    const client=google.accounts.oauth2.initTokenClient({
      client_id:GOOGLE_CLIENT_ID,scope:CALENDAR_SCOPES.join(' '),include_granted_scopes:false,
      callback:async response=>{
        if(generation!==calendarSession.generation)return;
        if(response.error||!response.access_token) {fail('未获得授权，可再次连接。');return;}
        if(!google.accounts.oauth2.hasGrantedAllScopes(response,...CALENDAR_SCOPES)) {fail('需要同时勾选日历列表与日程两项只读权限，请重新连接。');return;}
        calendarSession.token=response.access_token;
        calendarSession.expires=Date.now()+Math.max(0,Number(response.expires_in)*1000-30000);
        try {
          const items=await calendarPages('users/me/calendarList',{maxResults:'250'},generation);
          if(generation!==calendarSession.generation)return;
          calendarSession.calendars=items.filter(c=>!c.deleted && c.accessRole!=='freeBusyReader');
          const available=new Set(calendarSession.calendars.map(c=>c.id));
          state.calendar.selected=state.calendar.selected.filter(id=>available.has(id));
          if(!state.calendar.selected.length){const primary=calendarSession.calendars.find(c=>c.primary);if(primary)state.calendar.selected=[primary.id];}
          save();calendarSession.message='已连接。选择日历后点击「同步今天」。';
        } catch(e) {if(generation===calendarSession.generation)calendarError(e);}
        finally {if(generation===calendarSession.generation){calendarSession.busy=false;calendarRefresh();}}
      },
      error_callback:()=>fail('授权弹窗被关闭或拦截，请允许弹窗后重试。')
    });
    client.requestAccessToken({prompt:'select_account'});
  } catch {fail('无法打开授权弹窗，请重试。');}
}
async function calendarPages(path, params, generation) {
  const items=[];let pageToken='';
  do {
    if(generation!==calendarSession.generation)throw Error('连接已取消。');
    if(!calendarConnected()){calendarSession.token='';throw Error('授权已过期，请点击连接重新授权。');}
    const query=new URLSearchParams({...params,...(pageToken?{pageToken}: {})});
    const response=await fetch('https://www.googleapis.com/calendar/v3/'+path+'?'+query,{
      method:'GET',headers:{Authorization:'Bearer '+calendarSession.token},cache:'no-store',referrerPolicy:'no-referrer'
    });
    if(generation!==calendarSession.generation)throw Error('连接已取消。');
    if(!response.ok){
      if(response.status===401){calendarSession.token='';calendarSession.expires=0;throw Error('授权已失效，请重新连接。');}
      throw Error(response.status===403?'读取被拒绝，请检查 Calendar API、测试用户与只读权限。':response.status===429?'请求过于频繁，请稍后再同步。':'同步失败，请检查网络或日历权限后重试。');
    }
    const data=await response.json();items.push(...(data.items||[]));pageToken=data.nextPageToken||'';
  } while(pageToken);
  return items;
}
function selectCalendar(index,checked) {
  if(calendarSession.busy)return;
  const c=calendarSession.calendars[index];if(!c)return;
  state.calendar.selected=state.calendar.selected.filter(id=>id!==c.id);
  if(checked)state.calendar.selected.push(c.id);
  calendarSession.events=[];calendarSession.syncedAt=0;calendarSession.syncedDay='';
  calendarSession.message='选择已更新，请点击「同步今天」。';save();render();
}
async function syncCalendar() {
  if(calendarSession.busy)return;
  if(!calendarConnected()){calendarSession.message='请先连接 Google 日历；过期授权需要重新连接。';calendarRefresh();return;}
  if(!state.calendar.selected.length){calendarSession.message='请至少选择一个日历。';calendarRefresh();return;}
  const generation=calendarSession.generation,b=LifeCalendar.bounds();
  calendarSession.busy=true;calendarSession.message='正在读取今天的日程…';calendarRefresh();
  try {
    const groups=[];
    for(const id of state.calendar.selected){
      const items=await calendarPages('calendars/'+encodeURIComponent(id)+'/events',{
        timeMin:new Date(b.start).toISOString(),timeMax:new Date(b.end).toISOString(),
        timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone, singleEvents:'true',orderBy:'startTime',showDeleted:'false',maxResults:'2500'
      },generation);groups.push({calendarId:id,items});
    }
    if(generation!==calendarSession.generation)return;
    if(date()!==b.day)throw Error('日期已变化，请重新同步今天。');
    // Atomic replacement: a failed calendar/page never leaves a partial successful snapshot.
    calendarSession.events=LifeCalendar.normalizeAll(groups);
    calendarSession.syncedAt=Date.now();calendarSession.syncedDay=b.day;
    calendarSession.message='同步完成，共 '+calendarSession.events.length+' 项日程。日历未被修改。';
  } catch(e) {if(generation===calendarSession.generation)calendarError(e);}
  finally {if(generation===calendarSession.generation){calendarSession.busy=false;calendarRefresh();}}
}
function disconnectCalendar() {
  const token=calendarSession.token;resetCalendarSession();
  state.calendar.selected=[];save();render();
  if(token && window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(token,()=>{});
}
function todayCalendarEvents(){return calendarSession.syncedDay===date()?calendarSession.events:[];}
function plannedActivities(){return LifeCalendar.plan(state.tasks.filter(t=>plannedForDay(t)||pendingActual(t)).map(t=>{let p=pendingActual(t);return {...t,minutes:p?.minutes??t.minutes,scheduledDay:t.calendarKey?date():t.scheduledDay,scheduledStart:p?.start??localPlanStart(t)}}),todayCalendarEvents(),state.calendar.imported,state.calendar.rules,done,new Date(),calendarMatch);}
function calendarForecastList() {
  let balance=energyToday().raw;
  return plannedActivities().map(t=>{
    const ep=taskEstimateEnergy(t);if(ep!==null)balance=epRound(Math.min(dayCap(),balance+ep));
    const time=Number.isFinite(t.order)?new Date(t.order).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'无定时 / 全天';
    return `<div class="statline"><div class="grow"><small>${esc(time)}</small><br>${esc(t.name)}</div><span>${ep===null?'EP 待估算':epText(ep)+' EP'}<br><small>${ep===null?'未计入预测':'已知预计余 '+balance}</small></span></div>`;
  }).join('')||'<p>今天没有待估算的活动。</p>';
}
function importCalendarEvent(index) {
  const e=todayCalendarEvents()[index];if(!e||calendarSession.busy)return;
  if(state.calendar.imported.includes(e.key)||state.tasks.some(t=>t.calendarKey===e.key)||state.log.some(l=>l.calendarKey===e.key)){toast('此日程已导入，不会重复创建或奖励。');return;}
  const t={id:uid(),name:e.title.slice(0,100),...calendarMatch(e),coins:10,xp:10,rewardMode:'auto',
    energyMode:'auto',energy:0,smartEstimate:true,minutes:e.minutes,repeat:'once',done:'',calendarKey:e.key,
    scheduledDay:e.day,scheduledStart:e.allDay?null:e.start,scheduledEnd:e.end,calendarAllDay:e.allDay};
  state.tasks.push(t);state.calendar.imported.push(e.key);save();render();toast('已导入待办。手动完成后才结算奖励与 EP。');
}
function eventTime(e) {
  if(e.allDay)return '全天 · 不推算时长';
  const fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  const b=LifeCalendar.bounds();return (e.start<b.start?'前日 ': '')+fmt(e.start)+'–'+(e.end>=b.end?'次日 ':'')+fmt(e.end);
}
function calendarView() {
  const events=todayCalendarEvents(),busy=calendarSession.busy;
  const message=calendarSession.syncedDay&&calendarSession.syncedDay!==date()?'日期已变化，请重新同步今天。':calendarSession.message;
  return `<div class="subtle">GOOGLE CALENDAR · READ ONLY</div><h1>今日时间线</h1><p>按设备本地时间查看日程，自己决定何时行动。</p>
  <div class="card"><p id="calendarStatus" role="status" aria-live="polite">${esc(message)}</p>
  <div class="calendarActions"><button class="primary" ${busy?'disabled':''} onclick="connectCalendar()">${calendarConnected()?'切换账号 / 重新授权':'连接 Google 日历'}</button><button ${busy||!calendarConnected()?'disabled':''} onclick="syncCalendar()">同步今天</button><button class="ghost" onclick="disconnectCalendar()">断开并清除预览</button></div>
  <p class="muted">只读访问；只在点击同步时读取。授权令牌仅保留在当前页面内存中，刷新后需要重新连接。日程预览不写入本地备份；主动导入的任务会保存并随备份导出。</p>
  <p class="muted">若主屏幕 PWA 无法弹出授权，请在 Safari / Chrome 中打开本站授权使用。</p></div>
  ${calendarSession.calendars.length?`<h2>选择日历</h2><div class="card">${calendarSession.calendars.map((c,i)=>`<label class="calendarChoice"><input type="checkbox" ${state.calendar.selected.includes(c.id)?'checked':''} ${busy?'disabled':''} onchange="selectCalendar(${i},this.checked)"><span>${esc(c.summary||'未命名日历')}</span></label>`).join('')}</div>`:''}
  <div class="flex between"><h2>今天的日程</h2><button class="ghost" onclick="calendarRulesForm()">关键词规则 ›</button></div>
  <p class="muted">${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)} · ${date()}${calendarSession.syncedAt&&calendarSession.syncedDay===date()?' · 上次同步 '+new Date(calendarSession.syncedAt).toLocaleTimeString('zh-CN'):''}</p>
  ${events.length?events.map((e,i)=>{const mapping=calendarMatch(e),imported=state.calendar.imported.includes(e.key),task=state.tasks.find(t=>t.calendarKey===e.key);return `<div class="card calendarEvent"><div class="grow"><small>${esc(eventTime(e))}</small><div class="tasktitle">${esc(e.title)}</div><div class="meta"><span class="tag">${esc(state.cats[mapping.cat])}</span><span>${e.minutes} 分钟 · ${epText(energyOf({energyMode:'auto',minutes:e.minutes,energyLevel:mapping.energyLevel}))} EP 预计</span></div></div><button ${imported||busy?'disabled':''} onclick="importCalendarEvent(${i})">${imported?(task&&done(task)?'已完成':task?'已导入':'曾导入'):'导入待办'}</button></div>`;}).join(''):`<div class="card empty">${calendarSession.syncedDay===date()?'今天没有日程。':'连接后选择日历，点击「同步今天」查看。'}</div>`}
  <p class="muted">全天日程单列在前，定时日程按开始时间排序。跨日活动只估算今日重叠时长；每次日程只导入一次。改期、取消或删除不会自动改动已导入任务，请手动调整。</p>
  <h2>能量预估</h2>${rhythmCard()}<div class="card">${energyCurve(energyToday())}${calendarForecastList()}<p class="muted">未导入日程也参与预估；导入后使用任务设置，不重复计算。全天默认 0 分钟 / 0 EP，可导入后调整。未完成的今日定时任务按时间排序，过时仍保留；无时间任务随后按清单顺序估算。</p></div>`;
}
function calendarRulesForm() {
  modal('日程关键词规则',`<p class="muted">仅匹配标题，不区分大小写；英文或中文逗号分隔。按从上到下首个匹配生效；未匹配日程使用智能匹配默认元素、中性 EP。保存后优先使用这些日历专属规则；其余日程使用智能匹配规则。修改只影响预览及以后导入的任务。</p><form id="calendarRules">${[...state.calendar.rules,...Array.from({length:Math.min(3,30-state.calendar.rules.length)},()=>({keywords:'',cat:6,level:0}))].map((r,i)=>`<div class="card"><label class="field">关键词 ${i+1}（留空删除）<input name="keywords${i}" maxlength="300" value="${esc(r.keywords)}"></label><div class="fieldgrid"><label class="field">元素<select name="cat${i}">${opts(r.cat)}</select></label><label class="field">每 30 分钟 EP<select name="level${i}">${levels.map(l=>`<option value="${l[0]}" ${r.level===l[0]?'selected':''}>${l[1]}</option>`).join('')}</select></label></div></div>`).join('')}<button class="primary full" type="submit">保存规则</button></form>`);
  el('calendarRules').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),rules=[];for(let i=0;f.has('keywords'+i);i++){const keywords=f.get('keywords'+i).trim();if(keywords)rules.push({keywords,cat:+f.get('cat'+i),level:+f.get('level'+i)});}state.calendar.rules=rules;state.matchCalendarOverrides=true;save();closeModal();render();};
}
