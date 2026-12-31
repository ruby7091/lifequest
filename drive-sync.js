/* Google Drive appDataFolder: explicit, append-only cloud snapshots. */
'use strict';
const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.appdata';
const DRIVE_NAME='lifequest-snapshot-v1.json';
const driveSession={token:'',expires:0,busy:false,files:[],checked:false,message:'尚未连接 Google Drive。',generation:0};
const driveRev=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
function driveBase(){try{let r=localStorage.getItem(KEY+'-drive-base');return driveRev(r)?r:''}catch{return ''}}
function driveSetBase(r){try{localStorage.setItem(KEY+'-drive-base',r);const stored=localStorage.getItem(KEY+'-drive-base');return r===''?(stored===null||stored===''):stored===r}catch{return false}}
// Detach the old version before replacing local data. On a crash or failed
// final binding the new data remains unbound, never a change to the old head.
function drivePrepareReplacement(){
 let old;try{old=localStorage.getItem(KEY+'-drive-base')}catch{throw Error('无法读取本机云版本标记，本机未被覆盖。')}
 if(old!==null&&old!==''&&!driveSetBase(''))throw Error('无法安全解除旧云版本绑定，本机未被覆盖。');
 return driveRev(old)?old:'';
}
function driveRollbackReplacement(old){
 try{if(old&&localStorage.getItem(KEY)===persistedRaw&&[null,''].includes(localStorage.getItem(KEY+'-drive-base')))driveSetBase(old)}catch{}
}
function driveAssertGeneration(g){if(g!==driveSession.generation)throw Error('连接已改变。')}
function driveConnected(){return !!driveSession.token&&Date.now()<driveSession.expires}
function driveDisconnect(){driveHistoryExpanded=false;driveSession.generation++;Object.assign(driveSession,{token:'',expires:0,busy:false,files:[],checked:false,message:'已断开本次连接，云存档与本地数据不受影响。'});driveAutoReset();driveRefresh()}
function driveInvalidate(){driveSetBase('');driveDisconnect()}
function driveRefresh(){driveAutoIndicator();if(el('drive-panel'))driveView()}
// Load the library on opening this panel, never open an OAuth popup on a timer.
let driveLoadingGIS=false;
function drivePrepareGIS(){
 if(driveLoadingGIS||window.google?.accounts?.oauth2||!document.head)return;
 driveLoadingGIS=true;
 loadGIS().then(()=>{
  driveSession.message=driveBase()?'点「一键续连」核对原存档，也可以手动切换账号。':'请选择用于七境云存档的 Google 账号。';
 }).catch(()=>{driveSession.message='授权组件加载失败，请检查网络后重试。'}).finally(()=>{
  driveLoadingGIS=false;
  if(el('drive-panel'))driveView(false);
 });
}
function driveExpireIfNeeded(){
 if(!driveSession.busy&&driveSession.token&&!driveConnected()){
  driveSession.token='';driveSession.expires=0;driveSession.files=[];driveSession.checked=false;
  driveSession.message='授权已过期，云同步已暂停。本机记录保留。';
  driveRefresh();
 }
}
function driveConnect(switchAccount=false){
 if(driveSession.busy||driveLoadingGIS)return;
 const api=window.google?.accounts?.oauth2;
 if(!api){drivePrepareGIS();driveView(false);return}
 const expected=switchAccount?'':driveBase();
 driveDisconnect();
 const g=driveSession.generation;
 driveSession.busy=true;
 driveSession.message=expected?'正在续连 Google Drive…':'请在 Google 弹窗中选择账号。';
 driveRefresh();
 const current=()=>g===driveSession.generation&&driveSession.busy;
 const timeout=setTimeout(()=>fail('连接超时，请重试。'),90000);
 function fail(message){
  clearTimeout(timeout);
  if(!current())return;
  driveSession.generation++;
  driveSession.busy=false;
  driveSession.message=message;
  driveRefresh();
 }
 const cancelled=()=>fail(expected?'续连未完成，可重试或点「切换账号」重新选择。':'授权未完成，请重试。');
 let received=false;
 async function accept(r){
  if(!current()||received)return;
  received=true;
  try{
   const expires=Date.now()+Number(r?.expires_in)*1000-30000;
   if(!r?.access_token||r.error||!Number.isFinite(expires)||expires<=Date.now()||!api.hasGrantedAllScopes(r,DRIVE_SCOPE))return cancelled();
   // A Google default account is not proof of the last sync. Use only a
   // read-only index until the previously bound random revision is found.
   let index;
   if(expected){
    index=await driveReadIndex(g,r.access_token);
    if(!current())return;
    if(expected!==driveBase()||!index.graph.all.some(f=>f.rev===expected)){
     return fail('未匹配到上次同步的存档，已停止续连。请点「切换账号」确认。');
    }
   }
   if(!current()||expires<=Date.now())return cancelled();
   clearTimeout(timeout);
   Object.assign(driveSession,{token:r.access_token,expires,busy:false});
   if(index){
    driveSession.files=index.files;driveSession.checked=true;
    driveDescribeIndex(index.graph);
    driveSession.message='已续连。'+driveSession.message;
    if(driveAutoEnabled()&&el('drive-panel'))driveSession.message+='关闭面板后将按原设置检查同步。';
    driveRefresh();
    driveAutoSchedule(0);
   }else driveCheck().then(()=>{if(g===driveSession.generation)driveAutoSchedule(0)});
  }catch{fail('无法核对云存档，请检查网络后重试或切换账号。')}
 }
 try{
  const client=api.initTokenClient({client_id:GOOGLE_CLIENT_ID,scope:DRIVE_SCOPE,include_granted_scopes:false,
   callback:accept,error_callback:()=>{if(!received)cancelled()}});
  client.requestAccessToken({prompt:expected?'':'select_account'});
 }catch{cancelled()}
}
async function driveFetch(path,options={},generation=driveSession.generation){if(!driveConnected()||generation!==driveSession.generation)throw Error('请重新连接 Google Drive。');let res=await fetch('https://www.googleapis.com'+path,{...options,cache:'no-store',headers:{...options.headers,Authorization:'Bearer '+driveSession.token}});if(generation!==driveSession.generation)throw Error('连接已改变。');if(res.status===401){driveSession.token='';driveSession.expires=0;throw Error('Google 授权已过期，请重新连接。')}if(res.status===403)throw Error('Drive 访问被拒绝，请确认 Drive API 已启用且已授予应用数据权限。');if(!res.ok)throw Error('Drive 请求失败（'+res.status+'），本地数据未因此删除。');return res}
function driveGraph(files){
 let by=new Map(),referenced=new Set();
 for(let f of files){let p=f.appProperties||{},r=p.rev,parents=typeof p.p==='string'&&p.p?p.p.split(','):[],cut=typeof p.cut==='string'&&p.cut?p.cut.split(','):[];
 if(!driveRev(r)||typeof f.id!=='string'||!f.id||by.has(r)||parents.length>3||new Set(parents).size!==parents.length||parents.some(x=>!driveRev(x)||x===r)||new Set(cut).size!==cut.length||cut.some(x=>!parents.includes(x)))throw Error('云存档索引异常，已停止写入。');
 by.set(r,{...f,rev:r,parents,cut});
 }
 for(let f of by.values())for(let x of f.parents){if(by.has(x))referenced.add(x);else if(!f.cut.includes(x))throw Error('云存档缺少历史版本，已停止写入。')}
 let color=new Map();function visit(r){if(color.get(r)===1)throw Error('云存档版本链异常。');if(color.get(r)===2)return;color.set(r,1);for(let p of by.get(r).parents)if(by.has(p))visit(p);color.set(r,2)}for(let r of by.keys())visit(r);
 let all=[...by.values()].sort((a,b)=>String(b.createdTime).localeCompare(String(a.createdTime))||b.rev.localeCompare(a.rev));return {all,heads:all.filter(f=>!referenced.has(f.rev))}
}
function drivePlan(graph,base){if(!graph.heads.length)return base?'missing':'first';if(graph.heads.length>1)return 'conflict';return graph.heads[0].rev===base?'ready':'different'}
// The candidate token can only list metadata; it is never installed before verification.
async function driveReadIndex(g,candidate=''){
 let files=[],next='',seen=new Set();
 do{
  driveAssertGeneration(g);
  const q=new URLSearchParams({spaces:'appDataFolder',q:"name = '"+DRIVE_NAME+"' and trashed = false",fields:'nextPageToken,incompleteSearch,files(id,name,createdTime,size,appProperties)',pageSize:'1000'});
  if(next)q.set('pageToken',next);
  const path='/drive/v3/files?'+q;
  const res=candidate?await fetch('https://www.googleapis.com'+path,{cache:'no-store',headers:{Authorization:'Bearer '+candidate}}):await driveFetch(path,{},g);
  if(candidate&&!res.ok)throw Error('无法核对云存档');
  const v=await res.json();driveAssertGeneration(g);
  if(v.incompleteSearch||!Array.isArray(v.files))throw Error('Drive 返回了不完整的文件列表。');
  files.push(...v.files);next=v.nextPageToken||'';
  if(files.length>3000||next&&seen.has(next))throw Error('云存档索引超过安全检查范围，请勿覆盖数据。');
  seen.add(next);
 }while(next);
 return {files,graph:driveGraph(files)};
}
async function driveList(g){
 const {files,graph}=await driveReadIndex(g);driveAssertGeneration(g);
 driveSession.files=files;driveSession.checked=true;return graph;
}
function driveTimerActive(s=state){return !!s.timer.end||s.timer.remaining!==s.timer.duration*60||!!s.timer.sessionStartedAt}
function driveSnapshot(s,rev,parents){return {format:'lifequest-drive',version:1,appVersion:APP_VERSION,rev,parents,createdAt:new Date().toISOString(),state:s}}
function driveParse(raw,f){let v=JSON.parse(raw);if(!v||v.format!=='lifequest-drive'||v.version!==1||v.rev!==f.rev||JSON.stringify(v.parents)!==JSON.stringify(f.parents)||typeof v.appVersion!=='string'||!/^\d+\.\d+\.\d+$/.test(v.appVersion)||compareAppVersion(v.appVersion,APP_VERSION)>0||!valid(v.state)||driveTimerActive(v.state))throw Error('云存档格式不兼容或存在未结束的专注，请勿恢复。');return v.state}
async function driveRead(f,g){let res=await driveFetch('/drive/v3/files/'+encodeURIComponent(f.id)+'?alt=media',{},g),raw=await res.text();driveAssertGeneration(g);if(raw.length>20000000)throw Error('云存档过大，已停止恢复。');return driveParse(raw,f)}
function driveMakeRev(){let bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
async function driveWrite(s,parents,g){let rev=driveMakeRev(),snap=driveSnapshot(s,rev,parents),body=JSON.stringify(snap);if(body.length>20000000)throw Error('存档超过本版安全大小限制。');let boundary='lifequest_'+driveMakeRev(),meta={name:DRIVE_NAME,mimeType:'application/json',parents:['appDataFolder'],appProperties:{rev,p:parents.join(',')}};let payload='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+body+'\r\n--'+boundary+'--';let res=await driveFetch('/upload/drive/v3/files?uploadType=multipart&fields=id,appProperties',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload},g),v=await res.json();driveAssertGeneration(g);if(!v.id||v.appProperties?.rev!==rev)throw Error('未能确认上传结果，请重新检查云端版本，不要盲目重试。');return rev}
async function driveRun(fn){if(driveSession.busy||!driveConnected())return;let g=driveSession.generation;driveSession.busy=true;driveSession.message='正在与 Google Drive 通信…';driveRefresh();try{await fn(g)}catch(e){if(g===driveSession.generation){driveSession.message=String(e.message||'云端操作失败。').slice(0,180);driveAutoStatus='同步失败'}}finally{if(g===driveSession.generation){driveSession.busy=false;driveRefresh()}}}
function driveCheck(){return driveRun(async g=>{const graph=await driveList(g);driveAssertGeneration(g);driveDescribeIndex(graph)})}
function driveDescribeIndex(graph){let p=drivePlan(graph,driveBase());if(p==='conflict'||p==='missing')driveAutoStatus='待处理';else if(p==='different')driveAutoStatus='版本不同';else if(p==='first')driveAutoStatus='待上传';else if(!driveAutoCache||driveAutoCache.rev!==driveBase())driveAutoStatus='待检查';else driveAutoStatus=driveAutoCanonical(state)===driveAutoCache.canonical?'已同步':'待同步';driveSession.message=({first:'尚无云存档，可从本机创建第一份。',ready:'本机基于当前云端版本，可上传新的存档。',different:'云端已有不同版本，请先查看并选择恢复，避免覆盖。',conflict:'检测到多个云端分支，所有版本均已保留。',missing:'当前账户没有本机对应的云版本，请确认是否切换了账户。'})[p]}
function drivePublish(choose=false){return driveRun(async g=>{let graph=await driveList(g);driveAssertGeneration(g);const base=driveBase();let p=drivePlan(graph,base);if(!el('drive-panel'))return;if(storageIssue||driveOtherTab||!localStorageCurrent()||JSON.stringify(state)!==persistedRaw)throw Error('本机存档存在冲突或未保存修改，请先导出备份。');if(driveTimerActive())throw Error('请先结束当前专注，再上传存档。');if(p==='missing')throw Error('云端没有本机对应版本，请确认账户，不能直接上传。');if(driveBase()&&!graph.all.some(f=>f.rev===driveBase())&&!choose)throw Error('本机基准不存在或已清理，请先导出本机 JSON 并手动选择正确版本。');if(!choose&&!['first','ready'].includes(p))throw Error('云端版本已变化，请恢复正确版本或明确选择保留本机为新版本。');if(graph.heads.length>3)throw Error('超过3个冲突分支，已停止上传；请先分别恢复并导出备份。');let question=choose?'将本机完整数据选为新的云端版本？现有云端记录不会被合并，旧存档会保留。':'将本机完整数据保存到当前 Google 账户的七境云存档？';if(!confirm(question)){driveSession.message='已取消上传。';return}let local=JSON.parse(JSON.stringify(state));if(!valid(local))throw Error('本机数据校验失败，请先导出 JSON。');let rev=await driveWrite(local,graph.heads.map(x=>x.rev),g);if(g!==driveSession.generation)return;if(driveOtherTab||!localStorageCurrent()||driveBase()!==base||storageIssue){driveAutoStop('上传已保留为历史版本，本机存档或基准发生变化，请手动检查。');return}let stored=driveSetBase(rev);if(stored)driveAutoManualDone(rev,local);try{await driveList(g);driveAssertGeneration(g)}catch{if(g!==driveSession.generation)return;driveSession.checked=false}driveSession.message=stored?'已上传独立云存档；历史版本仍保留。':'已上传，但未能保存本机版本标记，请重新检查云端。'})}
// Device-local recovery history. Stage the new snapshot before touching the live state or pruning.
const DRIVE_RECOVERY_LIMIT=3;
function driveRecoveryHistory(){
 const raw=localStorage.getItem(KEY+'-drive-recovery-history'),legacy=localStorage.getItem(KEY+'-drive-recovery');
 let entries=raw===null?[]:JSON.parse(raw);
 if(!Array.isArray(entries)||entries.some(e=>!e||typeof e.id!=='string'||!/^[a-z0-9-]+$/.test(e.id)||typeof e.raw!=='string'||!['manual','auto','legacy'].includes(e.source)||!(e.createdAt===null||Number.isFinite(e.createdAt)))||new Set(entries.map(e=>e.id)).size!==entries.length)throw Error('本机恢复备份目录异常。');
 if(legacy!==null&&!entries.some(e=>e.raw===legacy)){
  let id='legacy';while(entries.some(e=>e.id===id))id+='-old';
  entries.push({id,raw:legacy,source:'legacy',createdAt:null});
 }
 return entries;
}
function driveWriteRecoveryHistory(entries){
 const raw=JSON.stringify(entries),key=KEY+'-drive-recovery-history';
 try{localStorage.setItem(key,raw);return localStorage.getItem(key)===raw}catch{return false}
}
function driveStoreRecovery(raw,source='manual',rev=''){
 try{
  const entries=driveRecoveryHistory();
  // A retry of an unsuccessful restore must not push older snapshots out of history.
  if(entries[0]?.raw!==raw){
   let id=uid();while(entries.some(e=>e.id===id))id+='-new';
   entries.unshift({id,raw,source:source==='auto'?'auto':'manual',createdAt:Date.now(),rev:driveRev(rev)?rev:''});
  }
  if(!driveWriteRecoveryHistory(entries))return false;
  // Legacy bytes are already in the verified history. If removal fails, retain both.
  try{localStorage.removeItem(KEY+'-drive-recovery')}catch{}
  return true;
 }catch{return false}
}
function drivePruneRecovery(){
 try{
  if(localStorage.getItem(KEY+'-drive-recovery')!==null)return false;
  const entries=driveRecoveryHistory();
  return entries.length<=DRIVE_RECOVERY_LIMIT||driveWriteRecoveryHistory(entries.slice(0,DRIVE_RECOVERY_LIMIT));
 }catch{return false}
}
function driveDownloadRecovery(raw,name){
 let u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)
}
function driveExportRecovery(id){
 try{const entries=driveRecoveryHistory(),e=id===undefined?entries[0]:entries.find(e=>e.id===id);if(!e){toast('该备份已不在本机历史中，请重新打开云存档。');return}driveDownloadRecovery(e.raw,'lifequest-before-cloud-restore-'+e.id+'.json')}
 catch{toast('恢复备份目录无法读取，请导出原始备份文件。')}
}
function driveExportRawRecovery(){
 try{const raw=localStorage.getItem(KEY+'-drive-recovery-history');if(raw!==null)driveDownloadRecovery(raw,'lifequest-cloud-recovery-history-raw.json');else toast('没有恢复备份目录。')}catch{toast('无法读取恢复备份目录。')}
}
function driveExportLegacyRecovery(){
 try{const raw=localStorage.getItem(KEY+'-drive-recovery');if(raw!==null)driveDownloadRecovery(raw,'lifequest-before-cloud-restore-legacy.json');else toast('没有旧版恢复备份。')}catch{toast('无法读取旧版恢复备份。')}
}
function driveRecoveryMarkup(){
 let entries;try{entries=driveRecoveryHistory()}catch{return '<div class="card"><strong>本机恢复备份</strong><p>备份目录无法读取，已禁止覆盖。请先导出原始文件。</p><button class="full" onclick="driveExportRawRecovery()">导出原始备份目录</button><button class="full" onclick="driveExportLegacyRecovery()">导出旧版备份（如有）</button></div>'}
 if(!entries.length)return '';
 return '<details class="profile-fold drive-recovery-history"><summary><strong class="profile-fold-label">本机恢复备份</strong><small class="profile-fold-hint">'+entries.length+' 份</small><span class="profile-fold-chevron">›</span></summary><div class="profile-fold-body"><p class="muted">通常保留最近三份不同的本机存档。存储不足时停止恢复；清理失败时保留更多备份。备份仅保存在当前浏览器，可逐份导出 JSON。</p>'+entries.map(e=>{let count='';try{const s=JSON.parse(e.raw);if(Array.isArray(s.log))count=' · '+s.log.length+' 条流水'}catch{}const when=e.createdAt===null?'时间未知':new Date(e.createdAt).toLocaleString(),source=({manual:'手动恢复前',auto:'自动同步前',legacy:'旧版备份'})[e.source];return '<div class="card flex between"><div class="grow"><strong>'+esc(when)+'</strong><p class="muted">'+esc(source+count)+'</p></div><button class="ghost" onclick="driveExportRecovery(\''+e.id+'\')">导出 ›</button></div>'}).join('')+'</div></details>'
}
function driveApplyRestore(next,rev,source='manual'){const quarantined=source==='manual'&&storageQuarantined;if(quarantined?!importStorageCurrent():storageIssue||!localStorageCurrent())throw Error('本机存档存在冲突或未保存修改，请先导出备份。');if(driveTimerActive()||driveTimerActive(next)||!valid(next))throw Error('请先结束专注，并检查备份格式。');let candidate=migrate(JSON.parse(JSON.stringify(next)));candidate.smartModel=1;if(!valid(candidate))throw Error('恢复数据校验失败。');let before=quarantined?persistedRaw:JSON.stringify(state),raw=JSON.stringify(candidate);if(!driveStoreRecovery(before,source,rev))throw Error('无法安全保存恢复前备份，请先导出本机 JSON 与已有备份；本机未被覆盖。');const oldBase=drivePrepareReplacement();if(quarantined)storageConflict=false;if(!writePrimaryState(raw)){if(quarantined)storageConflict=true;driveRollbackReplacement(oldBase);throw Error('无法写入本地存档，已保留恢复前备份。')}storageQuarantined=false;state=candidate;driveAutoSaved(raw);let ok=driveSetBase(rev);if(ok)drivePruneRecovery();else driveAutoStop('已恢复存档，但云端版本标记未保存；自动同步已暂停，请重新检查。');resetCalendarSession('云存档已恢复，请重新连接日历。');appleCalendarClear('云存档已恢复，请重新读取苹果日历。');googleCalendarExpanded=false;reminderSession={rows:[],scope:'',message:'云存档已恢复，请重新读取提醒事项。',raw:''};render();tick();return ok}
function driveRestore(rev){return driveRun(async g=>{let graph=await driveList(g),f=graph.all.find(x=>x.rev===rev);if(!f)throw Error('该云端版本不存在。');let next=await driveRead(f,g);driveAssertGeneration(g);if(!el('drive-panel'))return;if(driveTimerActive())throw Error('请先结束本机专注。');if(!confirm('恢复 '+String(f.createdTime||'所选时间')+' 的完整云存档？本机当前数据将替换，并自动保留恢复前备份（通常保留最近三份）。任务与奖励不会自动合并。')){driveSession.message='已取消恢复。';return}let ok=driveApplyRestore(next,rev);if(ok)driveAutoManualDone(rev,state);driveSession.message=ok?'恢复成功，恢复前的本机数据可导出。':'恢复成功，但本机版本标记未保存，请重新检查云端。'})}

// Cleanup is explicit, root-first and limited to a verified single chain.
// A child retains its original parents in both metadata and payload; a cut only
// authorizes a missing ancestor after that child has been verified.
const DRIVE_KEEP_COUNT=20,DRIVE_KEEP_DAYS=7,DRIVE_PRUNE_LIMIT=50;
function driveCleanupPlan(graph,base,now=Date.now()){
 if(graph.heads.length!==1||graph.heads[0].rev!==base)return {rows:[],reason:'仅在本机基准与唯一最新分支一致时清理。'};
 const by=new Map(graph.all.map(f=>[f.rev,f])),chain=[],seen=new Set();let node=graph.heads[0];
 while(node){if(seen.has(node.rev))return {rows:[],reason:'版本链异常。'};seen.add(node.rev);chain.push(node);const parents=node.parents.filter(r=>by.has(r));if(parents.length>1)return {rows:[],reason:'包含合并历史，暂不自动裁剪。'};node=parents.length?by.get(parents[0]):null}
 if(chain.length!==graph.all.length)return {rows:[],reason:'存在其他历史分支，暂不清理。'};
 const keep=Math.max(DRIVE_KEEP_COUNT,chain.findIndex(f=>Number.isFinite(Date.parse(f.createdTime))&&Date.parse(f.createdTime)<now-DRIVE_KEEP_DAYS*86400000));
 const rows=[];for(let i=chain.length-1;i>=keep&&rows.length<DRIVE_PRUNE_LIMIT;i--){const f=chain[i],child=chain[i-1],time=Date.parse(f.createdTime);if(!child||!Number.isFinite(time)||time>=now-DRIVE_KEEP_DAYS*86400000)break;rows.push({rev:f.rev,child:child.rev})}
 return {rows,reason:rows.length?'':'最近20份及最近7天存档保留，暂无可清理版本。'};
}
function driveCleanupGuard(raw,base){return !!base&&driveBase()===base&&!storageIssue&&!driveOtherTab&&!driveTimerActive()&&localStorageCurrent()&&JSON.stringify(state)===raw}
async function driveMarkCut(child,parent,g){
 const cut=[...new Set([...child.cut,parent])];if(!child.parents.includes(parent))throw Error('版本连接已变化，停止清理。');
 const res=await driveFetch('/drive/v3/files/'+encodeURIComponent(child.id)+'?fields=id,appProperties',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{rev:child.rev,p:child.parents.join(','),cut:cut.join(',')}})},g);
 const v=await res.json();driveAssertGeneration(g);if(v.id!==child.id||v.appProperties?.rev!==child.rev||v.appProperties?.p!==child.parents.join(',')||v.appProperties?.cut!==cut.join(','))throw Error('未能验证历史检查点，未删除该旧存档。');
}
function driveStoreCleanupRecovery(raw){try{localStorage.setItem(KEY+'-drive-cleanup-recovery',raw);return localStorage.getItem(KEY+'-drive-cleanup-recovery')===raw}catch{return false}}
function driveExportCleanupRecovery(){const raw=localStorage.getItem(KEY+'-drive-cleanup-recovery');if(!raw)return;const u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='lifequest-before-cloud-cleanup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function driveCleanup(){return driveRun(async g=>{
 const base=driveBase(),raw=JSON.stringify(state);let graph=await driveList(g),plan=driveCleanupPlan(graph,base);
 if(!el('drive-panel'))return;
 if(!plan.rows.length){driveSession.message=plan.reason;return}
 if(!driveCleanupGuard(raw,base))throw Error('本机存在未保存数据或正在专注，请先同步并结束专注。');
 const latest=await driveRead(graph.heads[0],g);
 if(!driveCleanupGuard(raw,base)||driveAutoCanonical(driveAutoNormalize(latest))!==driveAutoCanonical(JSON.parse(raw)))throw Error('本机与云端内容不同，请先同步。');
 if(!driveStoreCleanupRecovery(raw))throw Error('无法保留本机安全副本，停止清理。');
 if(!confirm('永久删除 '+plan.rows.length+' 份旧云存档？\n最近20份、最近7天、最新版本与本机基准将保留。\n请先让其他设备同步并更新到新版。离线设备若使用已清理的基准，将停止自动同步，必须先导出本机 JSON，再选择恢复或保留。\n旧云存档无法从回收站找回。')){driveSession.message='已取消清理，未删除云存档。';return}
 let removed=0;
 try{
 for(const row of plan.rows){
  graph=await driveList(g);const allowed=driveCleanupPlan(graph,base).rows[0];
  if(!driveCleanupGuard(raw,base)||allowed?.rev!==row.rev||allowed?.child!==row.child)throw Error('云端或本机有变化，已停止清理。');
  let root=graph.all.find(f=>f.rev===row.rev),child=graph.all.find(f=>f.rev===row.child);
  await driveRead(child,g);await driveMarkCut(child,root.rev,g);
  graph=await driveList(g);const check=driveCleanupPlan(graph,base).rows[0],verified=graph.all.find(f=>f.rev===child.rev);
  if(!driveCleanupGuard(raw,base)||check?.rev!==root.rev||check?.child!==child.rev||!verified?.cut.includes(root.rev))throw Error('版本链有变化，未删除当前存档。');
  await driveFetch('/drive/v3/files/'+encodeURIComponent(root.id),{method:'DELETE'},g);removed++;
  graph=await driveList(g);
  if(graph.heads.length!==1||graph.heads[0].rev!==base||graph.all.some(f=>f.rev===root.rev))throw Error('清理后版本索引发生变化，已暂停。');
 }
 }catch(e){if(g!==driveSession.generation)return;driveSession.checked=false;driveAutoStop('已清理 '+removed+' 份；'+String(e.message||'清理中断')+' 请重新检查云端。');return}
 driveAssertGeneration(g);driveSession.message='已安全清理 '+removed+' 份历史存档；本机数据与最新云存档未修改。';driveAutoStatus='已同步';
 })}
function driveCleanupMarkup(graph,disabled=''){
 const plan=driveCleanupPlan(graph,driveBase());
 return '<div class="card"><h3>存档管理</h3><p class="muted">保留最近20份及最近7天的历史版本；每次最多清理50份。仅手动清理，不自动永久删除。</p><button type="button" class="danger full" '+(disabled||!plan.rows.length?'disabled':'')+' onclick="driveCleanup()">清理旧存档'+(plan.rows.length?' · '+plan.rows.length+' 份':'')+'</button><small>'+esc(plan.reason||'清理前将检查云端版本链与本机数据。')+'</small></div>';
}

let driveHistoryExpanded=false;
function driveHistoryMarkup(graph,disabled=''){
 const recent=graph.all.slice(0,3),older=graph.all.slice(3),headRevs=new Set(graph.heads.map(f=>f.rev));
 const important=older.filter(f=>headRevs.has(f.rev)),history=older.filter(f=>!headRevs.has(f.rev));
 const renderCard=f=>'<div class="card"><div class="flex between"><div class="grow"><strong>'+esc(f.createdTime?new Date(f.createdTime).toLocaleString():'未知时间')+'</strong><p>'+esc(f.rev.slice(0,8))+(graph.heads.some(x=>x.rev===f.rev)?' · 最新分支':' · 历史')+(f.rev===driveBase()?' · 本机基准':'')+'</p></div><button class="ghost" '+disabled+' onclick="driveRestore(\''+f.rev+'\')">恢复 ›</button></div></div>';
 return recent.map(renderCard).join('')+(important.length?'<h4 class="drive-history-note">其他最新分支（需保留可见）</h4>'+important.map(renderCard).join(''):'')+(history.length?'<details class="drive-history-fold" '+(driveHistoryExpanded?'open ':'')+'ontoggle="rememberDriveHistory(this)"><summary><span>更早的历史存档</span><small>'+history.length+' 份</small><span class="drive-history-chevron" aria-hidden="true">›</span></summary><div>'+history.map(renderCard).join('')+'</div></details>':'');
}
function rememberDriveHistory(node){if(node.isConnected)driveHistoryExpanded=node.open}
function driveView(prepare=true){
 if(prepare&&!driveConnected())drivePrepareGIS();
 const connected=driveConnected(),bound=!!driveBase(),busy=driveSession.busy||driveLoadingGIS;
 const status=driveLoadingGIS?'正在加载 Google 授权组件…':!connected&&driveSession.token?'授权已过期，云同步已暂停。':driveSession.message;
 let graph=null;try{if(driveSession.checked)graph=driveGraph(driveSession.files)}catch{}let p=graph?drivePlan(graph,driveBase()):'',disabled=busy?'disabled':'';modal('Google Drive 云存档','<div id="drive-panel"><p>使用应用专属数据空间，支持智能同步及手动上传与恢复完整存档；不访问其他网盘文件。每次上传保留独立历史版本，不会覆盖旧文件。</p><div class="card"><strong>'+(connected?'已授权本次会话':bound?'云同步待续连':'尚未连接')+'</strong><p role="status">'+esc(status)+'</p>'+
 (connected?'<button class="full" '+disabled+' onclick="driveCheck()">检查云端版本</button>':'<button class="primary full" '+disabled+' onclick="driveConnect()">'+(bound?'一键续连':'连接 Google Drive')+'</button>')+
 (connected||bound?'<button class="ghost full" '+disabled+' onclick="driveConnect(true)">切换账号</button>':'')+
 (connected?'<button class="ghost full" '+disabled+' onclick="driveDisconnect()">断开本次连接</button>':'')+'</div><div class="card"><label class="flex"><input type="checkbox" '+(driveAutoEnabled()?'checked':'')+' '+disabled+' onchange="driveAutoSet(this.checked)"> 前台自动同步</label><p class="muted">本机变化静置约10秒后上传，前台每45秒检查；两端有变化时暂停，不自动合并。</p>'+(connected?'<button class="primary full" '+disabled+' onclick="driveAutoSync(true)">立即智能同步</button>':'')+'</div>'+(connected&&graph?'<div class="card"><strong>云端 '+graph.all.length+' 份存档 · '+graph.heads.length+' 个最新分支</strong><p class="muted">本机基准：'+(driveBase()?esc(driveBase().slice(0,8)):'未建立')+'</p>'+(['first','ready'].includes(p)?'<button class="primary full" '+disabled+' onclick="drivePublish()">上传本机存档</button>':(['different','conflict'].includes(p)?'<button class="full" '+disabled+' onclick="drivePublish(true)">明确保留本机为新的云端版本 ›</button>':'<p class="muted">请确认 Google 账户或选择恢复。</p>'))+'</div>'+driveCleanupMarkup(graph,disabled)+'<h3>云端历史存档</h3>'+driveHistoryMarkup(graph,disabled):'')+'<button class="full" onclick="exportData()">导出本机 JSON</button>'+driveRecoveryMarkup()+(localStorage.getItem(KEY+'-drive-cleanup-recovery')?'<button class="full" onclick="driveExportCleanupRecovery()">导出最近一次清理前备份</button>':'')+'<p class="muted">首次请在数据最完整的设备上传，再用同一 Google 账户在其他设备恢复。刷新或授权到期后，点「一键续连」核对原存档，Google 可能仍需确认；可启用前台自动同步；不在后台持续运行、不自动合并；历史云存档仅在确认后手动清理。云端为 Google 托管的普通应用数据，并非额外端到端加密。请先结束专注再同步。</p></div>')}
