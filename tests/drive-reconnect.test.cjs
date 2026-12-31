'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const base='a'.repeat(32),file={id:'f',appProperties:{rev:base,p:''}};
const ok={access_token:'mock-in-memory',expires_in:3600};
function app(bound=true){
 const disk=new Map(bound?[['lifequest-v1-drive-base',base]]:[]);
 const prompts=[],calls=[],clients=[];
 let timeout,html;
 const api={hasGrantedAllScopes:(_,scope)=>scope==='https://www.googleapis.com/auth/drive.appdata',
  initTokenClient(opts){clients.push(opts);return {requestAccessToken:({prompt})=>prompts.push(prompt)}}};
 const c={KEY:'lifequest-v1',GOOGLE_CLIENT_ID:'test',google:{accounts:{oauth2:api}},URLSearchParams,
  localStorage:{getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v)},setTimeout:f=>{timeout=f},clearTimeout(){},
  esc:String,el:id=>id==='drive-panel'?{}:null,modal:(_,body)=>{html=body},document:{},driveRecoveryMarkup:()=>'',
  fetch:async (url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>({files:[file]})}}};
 c.window=c;vm.createContext(c);
 const run=s=>vm.runInContext(s,c);
 for(const f of ['drive-sync.js','drive-auto.js'])run(fs.readFileSync(require.resolve('../'+f),'utf8'));
 return {c,run,prompts,clients,calls,disk,html:()=>html,timeout:()=>timeout()};
}
test('initial connection and explicit switch show picker; verified reconnect does not force it',async()=>{
 const a=app(false);
 a.run('driveView()');assert.match(a.html(),/>连接 Google Drive</);assert.deepEqual(a.prompts,[]);
 a.run('driveConnect()');assert.deepEqual(a.prompts,['select_account']);
 a.clients[0].error_callback();
 a.run("driveSetBase('a'.repeat(32));driveView()");
 assert.match(a.html(),/>一键续连</);assert.match(a.html(),/>切换账号</);
 a.run('driveConnect();driveConnect()');assert.deepEqual(a.prompts,['select_account','']);
 const client=a.clients[1];assert.equal(client.include_granted_scopes,false);
 assert.equal(client.scope,'https://www.googleapis.com/auth/drive.appdata');
 await client.callback(ok);
 assert.equal(a.run('driveConnected()'),true);assert.match(a.html(),/>检查云端版本</);
 assert.equal(a.calls.length,1);assert.equal(a.calls[0].opts.cache,'no-store');
 assert.equal(a.calls[0].opts.headers.Authorization,'Bearer '+ok.access_token);
 assert.deepEqual([...a.disk],[['lifequest-v1-drive-base',base]]);
 a.run('driveSession.expires=1;driveExpireIfNeeded()');
 assert.equal(a.run('driveConnected()'),false);assert.match(a.html(),/一键续连/);
 assert.equal(a.prompts.length,2);
 a.run('driveConnect(true)');assert.equal(a.prompts[2],'select_account');
 a.clients[2].error_callback();assert.equal(a.run('driveBase()'),base);
});
test('wrong cloud, failed listing or changed baseline never activates token or starts sync',async()=>{
 for(const reason of ['wrong','changed','unauthorized','partial']){
  const a=app();a.disk.set('lifequest-v1-drive-auto','1');
  const requests=[];
  a.c.fetch=async(url,opts)=>{
   requests.push([url,opts.method]);
   if(reason==='changed')a.run("driveSetBase('b'.repeat(32))");
   return {ok:reason!=='unauthorized',json:async()=>({files:reason==='wrong'?[]:[file],incompleteSearch:reason==='partial'})};
  };
  a.run('driveConnect()');await a.clients[0].callback(ok);
  assert.equal(requests.length,1);assert.equal(requests[0][1],undefined);
  assert.match(requests[0][0],/files\?spaces=appDataFolder/);
  assert.equal(a.run("driveSession.token===''&&!driveSession.busy&&!driveSession.checked"),true);
  assert.match(a.html(),/切换账号/);assert.doesNotMatch(a.html(),/>上传本机存档</);
 }
});
test('timeout, cancel, malformed expiry and stale callback leave data and session untouched',async()=>{
 const a=app();
 a.run('driveConnect()');a.timeout();
 a.run('driveConnect(true)');await a.clients[0].callback(ok);
 assert.equal(a.run('driveSession.busy'),true);a.clients[1].error_callback();
 a.run('driveConnect()');await a.clients[2].callback({...ok,expires_in:0});
 assert.equal(a.calls.length,0);assert.equal(a.run('driveConnected()'),false);
 a.run('driveConnect()');
 let release;a.c.fetch=()=>new Promise(r=>{release=r});
 const wait=a.clients[3].callback(ok);a.run('driveDisconnect()');
 release({ok:true,json:async()=>({files:[file]})});await wait;
 assert.equal(a.run('driveConnected()||driveSession.checked'),false);assert.equal(a.run('driveBase()'),base);
});
