/* Life Quest V0.5: rolling journeys and focus notes. Local data only. */
'use strict';
const JDAY=86400000;
const jnum=(n,d=0)=>Number.isFinite(Number(n))?Number(n):d;
const jround=n=>Math.round(n*100)/100;
const jclamp=(n,a,b)=>Math.min(b,Math.max(a,jnum(n,a)));
const jdate=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const jord=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return NaN;const v=Date.parse(d+'T00:00:00Z');return Number.isFinite(v)&&new Date(v).toISOString().slice(0,10)===d?v/JDAY:NaN};
const jfrom=n=>new Date(n*JDAY).toISOString().slice(0,10);
const jid=x=>typeof x==='string'&&/^[a-z0-9]{1,80}$/.test(x);
const jtxt=(x,n=1000)=>String(x??'').slice(0,n);
function journeyDefault(name='Speakout 3rd Edition'){return {id:uid(),name,cat:1,unit:'小节',total:0,baseline:0,start:date(),target:'',unitMinutes:45,sessionMinutes:45,frequency:3,weekdays:[],cap:2,level:-2,records:[],plant:'sunflower',gardenSince:date(),paused:false}}
function journeyMigrate(s){
 if(!Array.isArray(s.journeys))s.journeys=[journeyDefault()];
 const seen=new Set();
 s.journeys=s.journeys.filter(p=>p&&typeof p==='object').slice(0,200).map(p=>{
  let id=jid(p.id)&&!seen.has(p.id)?p.id:uid();seen.add(id);
  let total=jclamp(p.total,0,100000),baseline=jclamp(p.baseline,0,total),ids=new Set();
  let records=(Array.isArray(p.records)?p.records:[]).filter(r=>r&&typeof r==='object'&&Number.isFinite(jord(r.day))).map(r=>{
   let rid=jid(r.id)&&!ids.has(r.id)?r.id:uid();ids.add(rid);
   return {id:rid,day:r.day,minutes:jclamp(r.minutes,0,1440),quantity:jclamp(r.quantity,0,100000),note:jtxt(r.note,10000),focusId:jid(r.focusId)?r.focusId:'',energy:jnum(r.energy),rewarded:!!r.rewarded};
  });
  return {id,name:jtxt(p.name||'未命名旅程',100),cat:Math.round(jclamp(p.cat,0,6)),unit:jtxt(p.unit||'小节',30),total,baseline,start:Number.isFinite(jord(p.start))?p.start:date(),target:Number.isFinite(jord(p.target))?p.target:'',unitMinutes:jclamp(p.unitMinutes,1,1440),sessionMinutes:Math.round(jclamp(p.sessionMinutes,1,180)),frequency:Math.round(jclamp(p.frequency,1,7)),weekdays:Array.isArray(p.weekdays)?[...new Set(p.weekdays.filter(d=>Number.isInteger(d)&&d>=0&&d<=6))]:[],cap:jclamp(p.cap,.1,100000),level:[-3,-2,-1,0].includes(p.level)?p.level:-2,records,...gardenFields(p)};
 });
 let logIds=new Set();
 for(const l of s.log||[]){if(!l||l.type!=='focus')continue;if(!jid(l.id)||logIds.has(l.id))l.id=uid();logIds.add(l.id);l.note=jtxt(l.note,10000);l.tags=jtxt(l.tags,300);l.focusMood=jtxt(l.focusMood,20);l.journeyId=jid(l.journeyId)?l.journeyId:'';l.notePending=!!l.notePending;}
 if(s.timer){s.timer.journeyId=jid(s.timer.journeyId)?s.timer.journeyId:'';s.timer.noteDraft=jtxt(s.timer.noteDraft,10000)}
 s.journeyModel=1;return s;
}
function jproject(id){return state.journeys.find(p=>p.id===id)}
function jdone(p){return jround(p.baseline+p.records.reduce((a,r)=>a+r.quantity,0))}
function jweekdays(p){if(p.weekdays.length)return p.weekdays;return Array.from({length:p.frequency},(_,i)=>(1+Math.floor(i*7/p.frequency))%7)}
function jallowed(p,n){return jweekdays(p).includes(new Date(n*JDAY).getUTCDay())}
function jslots(p,from,to){if(!Number.isFinite(to)||to<from)return 0;let days=to-from+1,w=Math.floor(days/7),n=w*jweekdays(p).length;for(let k=0;k<days%7;k++)if(jallowed(p,from+w*7+k))n++;return n}
function jforecast(p,today=date()){
 let now=jord(today),start=jord(p.start),from=Math.max(now+(p.records.some(r=>r.day===today)?1:0),start),end=jord(p.target),remaining=Math.max(0,jround(p.total-jdone(p))),records=p.records.filter(r=>jord(r.day)>=start&&jord(r.day)<=now),minutes=records.reduce((a,r)=>a+r.minutes,0);
 let unitQty=records.reduce((a,r)=>a+r.quantity,0),perUnit=unitQty>0&&minutes>0?minutes/unitQty:p.unitMinutes;
 let cap=Math.floor(Math.min(p.cap,p.sessionMinutes/perUnit)*100)/100,days=Math.min(28,Math.max(1,now-start+1)),recent=records.filter(r=>jord(r.day)>=now-days+1),recentQty=recent.reduce((a,r)=>a+r.quantity,0),observed=days>=7&&recent.length>=2,pace=observed?recentQty/days*7:cap*jweekdays(p).length,slots=jslots(p,from,end),required=slots?remaining/slots:remaining===0?0:Infinity;
 let next=remaining===0?0:Math.min(remaining,cap,Number.isFinite(end)&&slots?Math.ceil(required*100)/100:cap);
 let nextDay=from;while(!jallowed(p,nextDay))nextDay++;
 let finish='',finishKind=observed?'近 '+days+' 天实际节奏（含休息日）':'按设定计划估算';
 if(!p.total){finishKind='请先设置教材总量'}else if(remaining===0){finish=records.filter(r=>r.quantity>0).map(r=>r.day).sort().pop()||today;finishKind='已完成'}else if(pace>0&&observed){let n=Math.ceil(remaining/(pace/7));if(n<36500)finish=jfrom(from+n-1)}else if(pace>0&&cap>0){let count=Math.ceil(remaining/cap),n=nextDay;if(count<=36500){let weeks=Math.floor((count-1)/jweekdays(p).length);n+=weeks*7;count-=weeks*jweekdays(p).length;while(count>1){n++;if(jallowed(p,n))count--}finish=jfrom(n)}}
 let needWeekly=Number.isFinite(end)&&end>=from?remaining*7/(end-from+1):null;
 return {remaining,done:jdone(p),perUnit,minutes,remainingMinutes:remaining*perUnit,pace,observed,finish,finishKind,slots,required,next,nextDay:jfrom(nextDay),cap,needWeekly,infeasible:remaining>0&&Number.isFinite(end)&&(slots===0||required>cap+1e-8)};
}
function journeyPlan(p,f){if(!p.total||f.remaining<=0||f.cap<=0)return '';let n=jord(f.nextDay),end=jord(p.target),remaining=f.remaining,rows=[];while(remaining>0&&rows.length<7){if(jallowed(p,n)){let slots=jslots(p,n,end),q=Math.min(remaining,f.cap,slots?Math.ceil(remaining/slots*100)/100:f.cap);if(q<=0)break;rows.push('<div class="statline"><span>'+jfrom(n)+'</span><strong>'+jf(q)+' '+esc(p.unit)+' · '+jf(q*f.perUnit)+' 分</strong></div>');remaining=jround(remaining-q)}n++}return '<details class="journey-plan"><summary>查看接下来 '+rows.length+' 次计划</summary>'+rows.join('')+'<p class="muted">实际记录后自动重排；尚未占用 Google 日历时段。</p></details>'}
const jf=n=>Number.isFinite(n)?Number(n.toFixed(2)).toString():'—';
function journeyView(){
 let items=state.journeys;
 return '<section class="journey-page"><div class="subtle">JOURNEY</div><h1>我的旅程</h1><p class="journey-intro">每一段旅程，都是一株等待滋养的植物。</p><div class="flex between journey-heading"><h2>长期项目</h2><button class="primary" onclick="journeyForm()">＋ 新旅程</button></div>'+gardenSection(items,p=>{
 let f=jforecast(p),percent=p.total?Math.min(100,f.done/p.total*100):0;
 let complete=p.total&&f.remaining===0;
 return '<article class="card journey-card"><div class="flex between journey-card-head"><div class="grow"><h3>'+esc(p.name)+'</h3><p>'+esc(state.cats[p.cat])+' · '+(p.total?jf(f.done)+' / '+jf(p.total)+' '+esc(p.unit):'等待设置总量')+'</p></div><button class="ghost" onclick="journeyForm(\''+p.id+'\')">设置 ›</button></div>'+gardenCard(p)+
 '<div class="journey-progress"><div class="bar"><span style="width:'+percent+'%"></span></div><div class="journey-progress-caption"><strong>'+jf(percent)+'%</strong><small>已记录 '+jf(f.minutes/60)+' h</small></div></div>'+
 (p.paused&&!complete?'<p class="garden-rest-note">计划暂时休眠，恢复后继续按实际进度预测。</p>':p.total?'<div class="journey-metrics"><div class="journey-metric"><small>剩余耗时</small><strong class="journey-hours">'+jf(f.remainingMinutes/60)+' <span>h</span></strong></div><div class="journey-metric"><small>'+(complete?'完成日期':'预计完成')+'</small><strong class="journey-date">'+esc(f.finish||'暂无法预测')+'</strong><small class="journey-estimate">'+esc(f.finishKind)+'</small></div></div>'+
 '<div class="journey-facts"><div class="journey-fact"><span>目标日期</span><strong class="journey-date-inline">'+esc(p.target||'未设定')+'</strong></div><div class="journey-fact"><span>'+(f.observed?'实际节奏':'计划节奏')+'</span><strong>每周 '+jf(f.pace)+' '+esc(p.unit)+'</strong></div>'+(f.needWeekly===null?'':'<div class="journey-fact"><span>达标所需</span><strong>每周 '+jf(f.needWeekly)+' '+esc(p.unit)+'</strong></div>')+'</div>'+
 (complete?'<p class="journey-done">✓ 旅程已完成</p>':'<div class="journey-next"><div class="journey-next-head"><strong>下一次学习</strong><time>'+esc(f.nextDay)+'</time></div><p><strong>'+jf(f.next)+' '+esc(p.unit)+'</strong><span>约 '+jf(f.next*f.perUnit)+' 分钟</span></p></div>')+
 (f.infeasible?'<p class="journey-warning">现有频率与舒适上限无法按期完成。可增加学习机会或延后目标；不会自动超量。</p>':'')+
 (complete?'':'<div class="journey-actions"><button class="primary" onclick="journeyStart(\''+p.id+'\')" '+(f.next<=0?'disabled':'')+'>开始本次学习</button><button onclick="journeyRecordForm(\''+p.id+'\')">手动记进度</button></div>'+journeyPlan(p,f)):'<p class="journey-unset">请先设置项目总量和已完成量。</p>')+
 '<button class="ghost full journey-history" onclick="journeyHistory(\''+p.id+'\')">学习记录与笔记 ›</button>'+gardenPauseButton(p)+'</article>';
 })+journeyReview()+ '<button class="full journey-archive" onclick="focusArchive()">专注档案与想法记录 ›</button></section>';
}
function journeyForm(id){
 let p=id?jproject(id):journeyDefault('');if(!p)return;let seedSeason=gardenSeedSeason();
 modal(id?'旅程设置':'新建旅程','<form id="jform">'+field('项目名称','name',p.name,'text','maxlength="100"')+'<label class="field">元素<select name="cat">'+opts(p.cat)+'</select></label>'+gardenPlantField(p,!!id,seedSeason)+'<div class="fieldgrid">'+field('计量单位','unit',p.unit,'text','maxlength="30"')+field('总量（请核实）','total',p.total||'','number','min="0.1" max="100000" step="0.01"')+field('初始已完成量','baseline',p.baseline,'number','min="0" max="100000" step="0.01"')+field('每单位预计分钟','unitMinutes',p.unitMinutes,'number','min="1" max="1440" step="0.1"')+field('开始日期','start',p.start,'date')+'<label class="field">目标完成日期（可选）<input type="date" name="target" value="'+esc(p.target)+'"></label>'+field('每次计划分钟','sessionMinutes',p.sessionMinutes,'number','min="1" max="180" step="1"')+field('每周学习次数','frequency',p.frequency,'number','min="1" max="7" step="1"')+field('单次舒适上限（单位）','cap',p.cap,'number','min="0.1" max="100000" step="0.01"')+'</div><label class="field">指定学习日（可选，优先于频率）</label><div class="flex" style="flex-wrap:wrap">'+[1,2,3,4,5,6,0].map(d=>'<label><input type="checkbox" name="weekday" value="'+d+'" '+(p.weekdays.includes(d)?'checked':'')+'> 周'+['日','一','二','三','四','五','六'][d]+'</label>').join('')+'</div><label class="field">能量等级<select name="level">'+levels.filter(l=>l[0]<=0).map(l=>'<option value="'+l[0]+'" '+(l[0]===p.level?'selected':'')+'>'+l[1]+'</option>').join('')+'</select></label><p class="muted">未指定星期时按每周次数均匀分配；预测优先采用近28天真实速度（至少7天跨度、2次记录），不足时按计划估算。时长上限与单位量上限同时生效。</p><button class="primary full">保存旅程</button></form>');
 el('jform').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),v={name:f.get('name').trim(),cat:+f.get('cat'),unit:f.get('unit').trim(),total:+f.get('total'),baseline:+f.get('baseline'),unitMinutes:+f.get('unitMinutes'),start:f.get('start'),target:f.get('target'),sessionMinutes:+f.get('sessionMinutes'),frequency:+f.get('frequency'),weekdays:f.getAll('weekday').map(Number),cap:+f.get('cap'),level:+f.get('level'),plant:id?p.plant:f.get('plant'),seedSeason:id?gardenSpeciesRow(p.plant)[3]:seedSeason};
 if(!id&&!gardenSeedChoices(seedSeason).some(row=>row[0]===v.plant)){toast('请选择本季开放的种子。');return}if(!v.name||!v.unit||v.baseline+p.records.reduce((a,r)=>a+r.quantity,0)>v.total||v.target&&jord(v.target)<jord(v.start)){toast('请检查总量、已完成量和日期。');return}Object.assign(p,v);if(!id)state.journeys.push(p);save();closeModal();render()};
}
function journeyStart(id){
 let p=jproject(id);if(!p||p.paused||!p.total||jdone(p)>=p.total)return;
 if(state.timer.end||state.timer.remaining!==state.timer.duration*60){toast('请先完成或重置当前专注。');return}
 let f=jforecast(p),m=Math.min(p.sessionMinutes,Math.max(1,Math.ceil(f.next*f.perUnit)));
 if(!(f.next>0))return;
 state.timer.journeyId=p.id;state.timer.task='';state.timer.cat=p.cat;state.timer.duration=m;state.timer.remaining=m*60;state.timer.noteDraft='';save();switchPage('focus');toast('已设置本次学习，点击开始专注。');
}
function journeyRecordForm(id){let p=jproject(id);if(!p||p.paused||!p.total)return;let f=jforecast(p);modal('手动学习记录','<form id="jrform">'+field('学习日期','day',date(),'date','max="'+date()+'" min="'+p.start+'"')+field('实际时长（分钟）','minutes',Math.ceil(f.next*f.perUnit),'number','min="1" max="1440" step="1"')+field('实际完成量（'+esc(p.unit)+'）','quantity',f.next,'number','min="0" max="'+f.remaining+'" step="0.01"')+'<label class="field">想法与内容<textarea name="note" rows="4" maxlength="10000" style="width:100%"></textarea></label><p class="muted">手动记录只统计学习时长与进度，不补发金币、经验或 EP；若已经用关联番茄钟计时，请从专注记录补填进度。</p><button class="primary full">保存</button></form>');el('jrform').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),q=+f.get('quantity'),m=+f.get('minutes'),d=f.get('day');if(p.paused||!Number.isFinite(q)||q<0||q>p.total-jdone(p)+1e-8||!Number.isFinite(m)||m<1||m>1440||jord(d)<jord(p.start)||jord(d)>jord(date()))return;p.records.push({id:uid(),day:d,minutes:m,quantity:q,note:jtxt(f.get('note'),10000),focusId:'',energy:0,rewarded:false});save();closeModal();render();toast('进度已更新，建议任务量已重新计算。')}}
function journeyHistory(id){let p=jproject(id);if(!p)return;modal(p.name+' · 学习记录','<div class="journal-list">'+journalGroups(p.records,r=>r.day,r=>journeyJournalCard(p,r))+'</div>'+(!p.records.length?'<p class="journal-empty">暂无学习记录。</p>':'')+'<p class="journal-empty">历史进度可以修订；修订不会重新结算奖励。</p><button class="full" onclick="closeModal()">关闭</button>','journal-sheet')}
function journeyEditRecord(id,rid){let p=jproject(id),r=p?.records.find(x=>x.id===rid);if(!r||r.focusId)return;modal('编辑手动记录','<form id="jedit">'+field('实际分钟','minutes',r.minutes,'number','min="1" max="1440" step="1"')+field('实际完成量','quantity',r.quantity,'number','min="0" max="'+jround(p.total-jdone(p)+r.quantity)+'" step="0.01"')+'<label class="field">想法<textarea name="note" rows="5" maxlength="10000" style="width:100%">'+esc(r.note)+'</textarea></label><button class="primary full">保存</button><button class="danger full" type="button" onclick="journeyDeleteRecord(\''+id+'\',\''+rid+'\')">删除手动记录</button></form>');el('jedit').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),q=+f.get('quantity');if(q<0||q>p.total-jdone(p)+r.quantity+1e-8)return;Object.assign(r,{minutes:+f.get('minutes'),quantity:q,note:jtxt(f.get('note'),10000)});save();closeModal();render()}}
function journeyDeleteRecord(id,rid){let p=jproject(id);if(!p||!confirm('删除此手动记录？'))return;p.records=p.records.filter(r=>r.id!==rid||r.focusId);save();closeModal();render()}
function journeyReview(){let n=jord(date()),mon=n-(new Date(n*JDAY).getUTCDay()+6)%7,month=jord(date().slice(0,7)+'-01');function sum(from){let rs=state.journeys.flatMap(p=>p.records).filter(r=>jord(r.day)>=from&&jord(r.day)<=n);return {m:rs.reduce((a,r)=>a+r.minutes,0),n:rs.length}}let w=sum(mon),m=sum(month);return '<h2>学习复盘</h2><div class="two"><div class="card"><small>本周学习</small><div class="big">'+jf(w.m/60)+' h</div><small>'+w.n+' 次记录</small></div><div class="card"><small>本月学习</small><div class="big">'+jf(m.m/60)+' h</div><small>'+m.n+' 次记录</small></div></div>'}
function journeyFocusPanel(){let t=state.timer,pending=state.log.filter(l=>l.type==='focus'&&l.notePending),draft=t.noteDraft||'';return '<div class="focus-notes"><details class="focus-note-fold" '+(draft?'open':'')+'><summary><span>'+journalIcon('pencil')+' 专注随手记</span><small>'+(draft?'已有草稿':'选填 · 自动保存')+'</small></summary><textarea aria-label="专注随手记" rows="4" maxlength="10000" oninput="focusDraft(this.value)" placeholder="记录想法、灵感或下一步行动">'+esc(draft)+'</textarea></details>'+(pending.length?'<button class="focus-pending" onclick="focusNoteForm(\''+pending[0].id+'\')">补充最近的专注记录 <span>'+pending.length+' 待填写 ›</span></button>':'')+'</div>'}
function detachJourney(){let t=state.timer;if(t.end||t.remaining!==t.duration*60)return;t.journeyId='';save();render()}
function focusDraft(v){state.timer.noteDraft=jtxt(v,10000);save()}
function journeyTimerFinished(l,t,m){
 l.focusTitle=jproject(t.journeyId)?.name||state.tasks.find(x=>x.id===t.task)?.name||'自由专注';l.cat=t.cat;l.sessionStartedAt=t.sessionStartedAt||null;l.sessionEndedAt=t.sessionEndedAt||Date.now();t.sessionStartedAt=null;t.sessionEndedAt=null;l.journeyId=t.journeyId||'';l.note=jtxt(t.noteDraft,10000);l.tags='';l.focusMood='';l.notePending=true;
 let p=jproject(l.journeyId);
 if(p){l.text='专注 '+m+' 分钟 · '+p.name;if(!state.rhythm.days[date()])state.rhythm.days[date()]=dayRecord();l.energy=energyOf({energyMode:'auto',minutes:m,energyLevel:p.level});if(!p.records.some(r=>r.focusId===l.id))p.records.push({id:uid(),day:date(),minutes:m,quantity:0,note:'',focusId:l.id,energy:l.energy,rewarded:true});}
 t.noteDraft='';t.journeyId='';
}
function focusNoteForm(id){
 let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(!l)return;let p=jproject(l.journeyId),r=p?.records.find(x=>x.focusId===id),max=p&&r?Math.max(0,jround(p.total-jdone(p)+r.quantity)):0;
 modal('专注记录',focusRecordHeader(l)+'<form id="fnform" class="focus-record-form">'+(p&&r?field('实际完成量（'+esc(p.unit)+'）','quantity',r.quantity,'number','min="0" max="'+max+'" step="0.01"'):'')+'<label class="field">此刻的想法<textarea name="note" rows="6" maxlength="10000" style="width:100%;font:inherit;padding:9px" oninput="saveFocusDraft(\''+id+'\',this.value)">'+esc(l.note||'')+'</textarea></label>'+tagEditor(l,'focus')+'<label class="field">专注状态<select name="mood">'+['','心流','专注','分心','疲惫'].map(v=>'<option value="'+v+'" '+(l.focusMood===v?'selected':'')+'>'+(v||'不记录')+'</option>').join('')+'</select></label><p class="muted">奖励已结算。保存或修改想法、进度不会重复获得奖励或扣除 EP。</p><button class="primary full">保存记录</button>'+(l.notePending?'<div class="journal-actions focus-record-actions"><button class="journal-action journal-action-primary" type="button" onclick="closeModal()">稍后填写</button><button class="journal-action" type="button" onclick="skipFocusNote(\''+id+'\')">跳过本次笔记</button></div>':'')+'</form>','journal-sheet');
 el('fnform').onsubmit=e=>{e.preventDefault();let tags=tagEditorValue(e.target,'focus');if(!tags)return;let f=new FormData(e.target);if(p&&r){let q=+f.get('quantity');if(!Number.isFinite(q)||q<0||q>max+1e-8)return;r.quantity=q}l.note=jtxt(f.get('note'),10000);rememberTags(tags,l.tags);l.tags=tags.join('，');l.focusMood=jtxt(f.get('mood'),20);l.notePending=false;save();closeModal();render();toast('专注记录已保存。')};
}
function skipFocusNote(id){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(l){l.notePending=false;save();closeModal();render()}}function saveFocusDraft(id,v){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(l){l.note=jtxt(v,10000);save()}}
let focusQuery='';
function focusArchive(){
 let q=focusQuery.toLowerCase(),ls=state.log.filter(l=>l.type==='focus'&&[l.text,focusRecordTitle(l),l.note,l.tags,l.date,state.cats[l.cat],jproject(l.journeyId)?.name].some(x=>String(x||'').toLowerCase().includes(q)));
 modal('专注档案',journalSearch('fnsearch',focusQuery,'搜索日期、想法、标签、项目')+'<div class="journal-toolbar focus-archive-toolbar"><small>'+ls.length+' 次 · '+jf(ls.reduce((sum,l)=>sum+(Number.isFinite(l.minutes)?l.minutes:0),0)/60)+' h</small><button class="journal-action" onclick="exportFocusNotes()">'+journalIcon('export')+'<span>导出全部 Markdown 笔记</span></button></div><div class="journal-list">'+journalGroups(ls.slice(0,200),l=>l.date,focusJournalCard)+'</div>'+(!ls.length?'<p class="journal-empty">没有匹配的记录。</p>':'')+(ls.length>200?'<p class="journal-empty">仅展示前200条，可搜索或导出全部。</p>':''),'journal-sheet');
 el('fnsearch').onsubmit=e=>{e.preventDefault();focusQuery=jtxt(new FormData(e.target).get('q'),200);focusArchive()};
}
function focusNoteTask(id){let l=state.log.find(x=>x.type==='focus'&&x.id===id);if(!l||!l.note)return;let name=l.note.trim().split('\n')[0].slice(0,100);if(!name)return;if(!confirm('将笔记第一行转为待办？'))return;state.tasks.push({id:uid(),name,cat:Number.isInteger(l.cat)?l.cat:1,repeat:'once',coins:10,xp:10,rewardMode:'auto',energyMode:'manual',energy:0,minutes:null,energyLevel:-1,done:''});save();closeModal();switchPage('tasks');toast('已添加待办，可编辑。')}
function exportJourneyBackup(){let v=localStorage.getItem(KEY+'-pre-v05');if(!v)return;let u=URL.createObjectURL(new Blob([v],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='lifequest-before-v05.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function exportFocusNotes(){let body='# 七境专注笔记\n\n'+state.log.filter(l=>l.type==='focus'&&l.note).map(l=>'## '+l.date+' · '+l.text+'\n\n'+(l.tags?'标签：'+l.tags+'\n\n':'')+l.note+'\n\n').join('');let u=URL.createObjectURL(new Blob([body],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='lifequest-focus-notes-'+date()+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
