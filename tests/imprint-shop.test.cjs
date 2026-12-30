'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function app(initial) {
  const storage=new Map(initial?[['lifequest-v1',JSON.stringify(initial)]]:[]),elements=new Map();
  const context={console,URL,URLSearchParams,Blob,Date,Intl,Math,JSON,Map,Set,Promise,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    document:{getElementById:id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',setAttribute:()=>{}});return elements.get(id);},addEventListener:()=>{}},
    navigator:{},location:{protocol:'http:'},setInterval:()=>{},setTimeout:()=>0,clearTimeout:()=>{},confirm:()=>true};
  context.window=context;context.globalThis=context;context.scrollTo=()=>{};
  vm.createContext(context);
  for(const file of ['calendar-core.js','calendar.js','journey.js','daily-smart.js','rewards.js','completion.js','schedule.js','smart-rules.js','random-rewards.js','season-theme.js','tag-library.js','journal-layout.js','journey-garden.js','manual-focus.js','behavior.js','behavior-links.js','patterns.js','reflection.js','reminders.js','reminder-rules.js','drive-sync.js','drive-auto.js'])vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),context);
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  let source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInContext(source,context);
  return {context,storage,run:code=>vm.runInContext(code,context),json:code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context))};
}
test('edited personal note invalidates previously confirmed keywords, including legacy and reload',()=>{
 const a=app();
 a.run("lifeSaveNote('',{day:date(),note:'今天很焦虑',title:'随笔',tags:[],cat:null});var id=state.lifeNotes[0].id;imprintSaveRecord(recordTraceRef('personal',id),['焦虑','自定义主题'])");
 const b=app(a.json('state'));
 b.run("var id=state.lifeNotes[0].id;lifeSaveNote(id,{day:date(),note:'今天很焦虑',title:'新标题',tags:[],cat:null})");
 assert.equal(b.run("imprintData('month').current.byTerm.has('自定义主题')"),true);
 b.run("lifeSaveNote(id,{day:date(),note:'今天很开心',title:'新标题',tags:[],cat:null})");
 assert.equal(b.run("imprintData('month').current.byTerm.has('焦虑')"),false);
 b.run("imprintAfterSave('personal',id)");
 assert.ok(b.json('imprintReviewDraft.words').includes('开心'));
 assert.ok(!b.json('imprintReviewDraft.words').includes('焦虑'));
 b.run("imprintReviewFinish(true)");
 const c=app(b.json('state'));
 assert.equal(c.run("imprintData('month').current.byTerm.has('开心')"),true);
 assert.equal(c.run("imprintData('month').current.byTerm.has('焦虑')"),false);
});
test('editing energy note clears old overrides before review, while unchanged notes retain explicit empty',()=>{
 const a=app();
 a.run("energyEventPut('meal',date(),'午饭',3,'custom',null,null,'焦虑');imprintSaveRecord(recordTraceRef('energy_event','meal'),['焦虑']);state.log.find(l=>l.id==='meal').energyNote='开心';save();imprintAfterSave('energy_event','meal')");
 assert.deepEqual(a.json('imprintReviewDraft.words'),['开心']);
 a.run("closeModal();imprintSaveRecord(recordTraceRef('energy_event','meal'),[]);state.log.find(l=>l.id==='meal').text='晚饭';save();imprintAfterSave('energy_event','meal')");
 assert.deepEqual(a.json('imprintReviewDraft.words'),[]);
 a.run("closeModal();state.log.find(l=>l.id==='meal').energyNote='';save()");
 assert.equal(a.run('Object.keys(state.imprintRecordKeywords).length'),0);
});
test('shop images render safely in shop and inventory, survive reload and preserve redeemed snapshot',()=>{
 const a=app(), image='data:image/png;base64,iVBORw0KGgo=';
 a.run("state.coins=100;state.shop=[{id:'gift',name:'心愿',icon:'🎁',image:"+JSON.stringify(image)+",price:10,desc:'说明'}];save();shopForm('gift')");
 assert.match(a.run("el('modal').innerHTML"),/type="file"[^>]*accept="image\/\*"/);
 assert.match(a.run("el('modal').innerHTML"),/更换图片/);
 assert.match(a.run('shopView()'),/class="shop-icon-image"/);
 assert.equal(a.run("buy('gift')"),true);
 assert.equal(a.run('state.coins'),90);
 a.run("delete state.shop[0].image;delete state.shop[0].imageRef;shopCompactImages();save()");
 assert.doesNotMatch(a.run('shopView()'),/shop-icon-image/);
 assert.match(a.run('bagView()'),/shop-icon-image/);
 const b=app(a.json('state'));
 assert.equal(b.run('valid(state)'),true);
 assert.equal(b.run("shopImageData(state.inventory[0])"),image);
 assert.match(b.run("shopIconMarkup({image:'data:image/svg+xml;base64,abcd',icon:'🎁'})"),/^🎁$/u);
 assert.match(b.run("shopIconMarkup({image:'https://example.com/p.png',icon:'🎁'})"),/^🎁$/u);
});
test('image upload compresses to bounded icon and rejects unsupported files',async()=>{
 const a=app();let canvas,drawn,revoked=false;
 a.context.URL={createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{revoked=true}};
 a.context.Image=class {naturalWidth=400;naturalHeight=300;set src(value){this.onload()}};
 a.context.document.createElement=()=>canvas={getContext:()=>({drawImage:(...args)=>{drawn=args}}),toDataURL:()=> 'data:image/webp;base64,AAAA'};
 const result=await a.run("shopImageFromFile({size:1000,type:'image/jpeg'})");
 assert.equal(result,'data:image/webp;base64,AAAA');assert.equal(canvas.width,128);assert.equal(canvas.height,128);assert.deepEqual(drawn.slice(1),[50,0,300,300,0,0,128,128]);assert.equal(revoked,true);
 await assert.rejects(a.run("shopImageFromFile({size:1000,type:'image/svg+xml'})"));
 await assert.rejects(a.run("shopImageFromFile({size:16000000,type:'image/png'})"));
});
test('task, focus, daily, rhythm, journey and behavior notes invalidate independently',()=>{
 const a=app();
 a.run("var d=date();state.log=[{id:'task1',type:'task',text:'阅读',date:d,note:'焦虑',coins:0,xp:0},{id:'focus1',type:'focus',text:'专注',date:d,note:'焦虑',coins:0,xp:0,minutes:10}];state.rhythm.days[d]={...dayRecord(),notes:'焦虑',journeyNote:'焦虑'};state.journeys=[{...journeyDefault('积累'),id:'j1',records:[{id:'r1',day:d,minutes:10,quantity:1,note:'焦虑',focusId:'focus1'},{id:'r2',day:d,minutes:10,quantity:1,note:'焦虑',focusId:''}]}];state.behaviors=[{...bdefault(),id:'b1',name:'运动',entries:[{id:'e1',day:d,note:'焦虑',count:1,minutes:10,quantity:0,energy:null}]}]");
 for(const [type,id,parent] of [['task','task1',''],['focus','focus1',''],['rhythm',a.run('d'),''],['daily',a.run('d'),''],['journey','r2','j1'],['behavior','e1','b1']]){
  assert.equal(a.run("imprintSaveRecord("+JSON.stringify({type,id,parent})+",['旧主题'])"),true);
 }
 a.run("state.log[0].note='开心';state.journeys[0].records[0].note='开心';state.rhythm.days[d].notes='开心';state.rhythm.days[d].journeyNote='开心';state.journeys[0].records[1].note='开心';state.behaviors[0].entries[0].note='开心';save()");
 assert.equal(a.run('Object.keys(state.imprintRecordKeywords).length'),0);
 assert.equal(a.run("imprintData('month').current.byTerm.has('旧主题')"),false);
});

test('image pool reuses identical redemptions and protects historical snapshots during replacement and deletion',()=>{
 const a=app(),first='data:image/png;base64,AAAA',second='data:image/png;base64,BBBB';
 a.run("state.coins=100;state.shop=[{id:'gift',name:'心愿',icon:'🎁',image:"+JSON.stringify(first)+",price:10,desc:''}];buy('gift');buy('gift')");
 assert.equal(a.run('Object.keys(state.shopImages).length'),1);
 assert.equal(a.run('state.shop[0].imageRef===state.inventory[0].imageRef&&state.inventory[0].imageRef===state.inventory[1].imageRef'),true);
 assert.equal(a.run('state.inventory.some(i=>i.image!==undefined)'),false);
 a.run("delete state.shop[0].imageRef;state.shop[0].image="+JSON.stringify(second)+";shopCompactImages();save()");
 assert.equal(a.run('Object.keys(state.shopImages).length'),2);
 assert.equal(a.run('shopImageData(state.inventory[0])'),first);
 assert.equal(a.run('shopImageData(state.shop[0])'),second);
 a.run("deleteShop('gift')");
 assert.equal(a.run('Object.keys(state.shopImages).length'),1);
 const b=app(a.json('state'));
 assert.equal(b.run('valid(state)'),true);
 assert.equal(b.run('shopImageData(state.inventory[1])'),first);
 assert.equal(b.run("state.inventory[0].imageRef='missing';valid(state)"),false);
});
test('crop geometry is bounded, supports zoom and pan, and encoding enforces a 20 KB encoded limit',()=>{
 const a=app();
 assert.deepEqual(a.json('shopCropRect({naturalWidth:400,naturalHeight:300},1,.5,.5)'),[50,0,300,300]);
 assert.deepEqual(a.json('shopCropRect({naturalWidth:400,naturalHeight:300},2,1,0)'),[250,0,150,150]);
 let attempts=[];a.context.document.createElement=()=>({getContext:()=>({drawImage(){},fillRect(){}}),toDataURL:(fmt,q)=>{attempts.push([fmt,q]);return 'data:'+fmt+';base64,'+'A'.repeat(q>.5?25000:8000)}});
 assert.ok(a.run('shopEncodeCrop({naturalWidth:400,naturalHeight:300})').length<=10000);
 assert.ok(attempts.length>1);
 a.context.document.createElement=()=>({getContext:()=>({drawImage(){},fillRect(){}}),toDataURL:()=> 'data:image/png;base64,'+'A'.repeat(30000)});
 assert.throws(()=>a.run('shopEncodeCrop({naturalWidth:400,naturalHeight:300})'),/压缩失败/);
});
test('image mode hides emoji input, includes crop controls and uses larger thumbnails only for photos',()=>{
 const a=app();
 a.run("state.shop=[{id:'gift',name:'心愿',icon:'🎁',image:'data:image/png;base64,AAAA',price:10,desc:''}];shopForm('gift')");
 const html=a.run("el('modal').innerHTML");
 assert.match(html,/id="shop-emoji-fields" hidden/);
 assert.match(html,/id="shop-mode-image" aria-pressed="true"/);
 assert.match(html,/id="shop-crop-zoom" type="range"/);
 assert.match(html,/确认裁切/);
 const src=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(src,/\.shopicon:has\(\.shop-icon-image\)\{width:56px;height:56px/);
});
test('life notes and focus archives use a shared compact header with appropriate controls',()=>{
 const a=app();a.run("lifeSaveNote('',{day:date(),title:'长标题',note:'第一行\u005cn第二行',tags:[],cat:null});var e=lifeEntries().find(e=>e.kind==='personal')");
 const html=a.run('lifeCard(e)');
 assert.match(html,/life-note-compact/);
 assert.match(html,/<div class="life-note-heading"><div class="life-note-title"><h3>长标题<\/h3>[\s\S]*?<div class="life-note-controls"><button[^>]*class="life-treasure-button"[\s\S]*?<button[^>]*class="life-card-edit"/);
 assert.doesNotMatch(html,/life-treasure-row/);
 assert.ok(html.indexOf('life-note-controls')<html.indexOf('journal-note'));
 assert.match(html,/第一行\s+第二行/);
 assert.match(a.run("focusJournalCard({id:'f',text:'专注',minutes:10,note:'内容'})"),/life-note-compact[^]*life-note-controls/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.journal-card\.life-note-compact\{padding:8px 12px;gap:3px\}/);
});

test('one-time shop item is removed only after redemption and the image and voucher survive reload',()=>{
 const a=app();a.run("state.coins=100;state.shop=[{id:'once',name:'耳机',icon:'🎁',image:'data:image/png;base64,AAAA',price:10,desc:'',once:true},{id:'repeat',name:'普通',icon:'🎁',price:10,desc:''}];save()");
 assert.match(a.run('shopView()'),/一次性商品/);
 a.run("shopForm('once')");assert.match(a.run("el('modal').innerHTML"),/name="once"[^>]*checked/);
 a.run("shopForm('repeat')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/name="once"[^>]*checked/);
 a.context.confirm=()=>false;assert.equal(a.run("buy('once')"),undefined);assert.equal(a.run('state.coins'),100);
 a.context.confirm=()=>true;assert.equal(a.run("buy('once')"),true);assert.equal(a.run("buy('once')"),undefined);
 assert.equal(a.run('state.coins'),90);assert.equal(a.run('state.inventory.length'),1);assert.equal(a.run('state.shop.length'),1);
 assert.equal(a.run("shopImageData(state.inventory[0])"),'data:image/png;base64,AAAA');
 const b=app(a.json('state'));assert.equal(b.run('valid(state)'),true);assert.equal(b.run("buy('once')"),undefined);
 assert.equal(b.run("buy('repeat')"),true);assert.equal(b.run("buy('repeat')"),true);assert.equal(b.run('state.shop.length'),1);
});
test('one-time redemption rolls back balance, item, voucher, log and image on save failure',()=>{
 const a=app();a.run("state.coins=100;state.shop=[{id:'once',name:'耳机',icon:'🎁',price:10,desc:'',once:true,image:'data:image/png;base64,AAAA'}];shopCompactImages();save()");
 const before=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("buy('once')"),false);assert.deepEqual(a.json('state'),before);
});
test('toast retains its bottom anchor when opening a modal in ordinary and focus contexts',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.toast\{position:fixed;z-index:30;bottom:calc\(133px/);
 assert.match(css,/body\.global-focus-visible\.task-screen \.toast\{bottom:calc\(228px/);
 assert.doesNotMatch(css,/#modal[^{}]*#toast[^{}]*\{[^}]*\btop:/);
 assert.match(css,/\.toast\{pointer-events:none\}/);assert.match(css,/\.toast \.task-delete-undo\{pointer-events:auto\}/);
});

test('update check uses inline progress instead of leaving a toast that jumps when the new-version dialog opens',async()=>{
 const a=app();a.run("switchPage('profile');profileSetTab('settings');profileExpanded.add('updates');render();el('toast').innerHTML='';var resolveUpdate;fetchAppVersion=()=>new Promise(resolve=>{resolveUpdate=resolve})");
 const before=a.json('state'),pending=a.run('checkForUpdate()');
 assert.equal(a.run('updateBusy'),'check');assert.match(a.run("el('main').innerHTML"),/disabled aria-busy="true" onclick="checkForUpdate\(\)">检查中…/);
 assert.equal(a.run("el('toast').innerHTML"),'');
 await a.run('checkForUpdate()'); // duplicate clicks are ignored
 a.run("resolveUpdate('99.0.0')");await pending;
 assert.equal(a.run('updateBusy'),false);assert.match(a.run("el('modal').innerHTML"),/发现新版本/);assert.equal(a.run("el('toast').innerHTML"),'');
 assert.match(a.run("el('main').innerHTML"),/onclick="checkForUpdate\(\)">检查更新/);
 assert.deepEqual(a.json('state'),before);
});
test('checking current version and failed checks retain their outcome toast and clear the button busy state',async()=>{
 const a=app();a.run("switchPage('profile');profileSetTab('settings');fetchAppVersion=async()=>APP_VERSION");
 await a.run('checkForUpdate()');assert.match(a.run("el('toast').innerHTML"),/已是最新版本/);assert.equal(a.run('updateBusy'),false);
 a.run("fetchAppVersion=async()=>{throw Error('offline')}");await a.run('checkForUpdate()');assert.match(a.run("el('toast').innerHTML"),/暂时无法检查更新/);assert.equal(a.run('updateBusy'),false);
 a.run("updateBusy='apply'");assert.match(a.run("profileView('settings')"),/disabled aria-busy="true" onclick="checkForUpdate\(\)">更新中…/);
});

test('rechecking clears only the previous update outcome before the new-version dialog',async()=>{
 const a=app();a.run("switchPage('profile');profileSetTab('settings');fetchAppVersion=async()=>APP_VERSION");
 await a.run('checkForUpdate()');assert.match(a.run("el('toast').innerHTML"),/已是最新版本/);
 a.run("var nextVersion;fetchAppVersion=()=>new Promise(resolve=>{nextVersion=resolve})");
 const pending=a.run('checkForUpdate()');assert.equal(a.run("el('toast').innerHTML"),'');
 a.run("nextVersion('99.0.0')");await pending;
 assert.match(a.run("el('modal').innerHTML"),/发现新版本/);assert.equal(a.run("el('toast').innerHTML"),'');
});
test('rechecking does not dismiss a newer unrelated toast or undo action',async()=>{
 const a=app();a.run("switchPage('profile');profileSetTab('settings');fetchAppVersion=async()=>APP_VERSION");
 await a.run('checkForUpdate()');
 a.run("toast('已删除任务','abc123');var nextVersion;fetchAppVersion=()=>new Promise(resolve=>{nextVersion=resolve})");
 const pending=a.run('checkForUpdate()');assert.match(a.run("el('toast').innerHTML"),/撤销/);
 a.run("nextVersion('99.0.0')");await pending;
 assert.match(a.run("el('modal').innerHTML"),/发现新版本/);assert.match(a.run("el('toast').innerHTML"),/撤销/);
});
