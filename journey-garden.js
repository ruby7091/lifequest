/* Journey Garden: visual progress and reversible, schedule-aware dormancy. */
'use strict';
const gardenSeasonNames=['冬季','春季','夏季','秋季'];
const gardenSpecies=[
 ['sunflower','向日葵','🌻',2],['bamboo','竹子','🎋',-1],['cactus','仙人掌','🌵',-1],['tulip','郁金香','🌷',1],['oak','橡树','🌳',3],['lotus','莲花','🪷',2],
 ['cherry','樱花','🌸',1],['daisy','雏菊','🌼',1],['lavender','薰衣草','🪻',2],['maple','枫树','🍁',3],['chrysanthemum','菊花','🌼',3],
 ['plum','梅花','🌺',0],['camellia','山茶花','🌺',0],['snowdrop','雪滴花','🤍',0],['pine','松树','🌲',-1],['fern','蕨类','🌿',-1],['ivy','常春藤','🍃',-1]
];
function gardenSpeciesRow(id){return gardenSpecies.find(x=>x[0]===id)||gardenSpecies[0]}
function gardenSeedSeason(i=cycleInfo().i){return Number.isInteger(i)&&i>=0&&i<4?i:-1}
function gardenSeedChoices(i=gardenSeedSeason()){return gardenSpecies.filter(row=>row[3]===gardenSeedSeason(i))}
function gardenSeasonLabel(i){return i===-1?'常青':gardenSeasonNames[i]||'常青'}
function gardenFields(p){let row=gardenSpeciesRow(p.plant);return {plant:row[0],seedSeason:row[3],gardenSince:Number.isFinite(jord(p.gardenSince))?p.gardenSince:date(),paused:p.paused===true}}
function gardenComplete(p){return p.total>0&&jdone(p)>=p.total}
function gardenState(p,day=date()){
 let now=jord(day),start=jord(p.start),since=jord(p.gardenSince),species=gardenSpeciesRow(p.plant),percent=p.total?Math.max(0,Math.min(100,jdone(p)/p.total*100)):0;
 let stages=['种子','萌芽','生长','繁茂','花苞','盛放'],stage=percent>=100?5:percent>=80?4:percent>=50?3:percent>=20?2:percent>0?1:0;
 let last=p.records.filter(r=>jord(r.day)<=now&&jord(r.day)>=start&&(r.minutes>0||r.quantity>0)).map(r=>r.day).sort().pop()||'';
 let anchor=Math.max(start-1,Number.isFinite(since)?since-1:start-1,last?jord(last):start-1),missed=jslots(p,anchor+1,now-1);
 let health=gardenComplete(p)?'complete':p.paused?'paused':!p.total||now<start?'waiting':missed>=6?'dormant':missed>=4?'wilted':missed>=2?'dry':'healthy';
 let label={complete:'盛放 · 已完成',paused:'休养中',waiting:'等待种植',dormant:'进入休眠',wilted:'叶片枯黄',dry:'略显干渴',healthy:missed?'健康':'生机盎然'}[health];
 return {species:species[1],seedSeason:species[3],icon:stage===0?'🫘':stage===1?'🌱':stage===2?'🌿':stage===3?'🪴':species[2],stage:stages[stage],percent,missed:health==='paused'||health==='complete'||health==='waiting'?0:missed,health,label,last};
}
function gardenCard(p){let g=gardenState(p);return '<div class="garden-plant garden-'+g.health+'"><div class="garden-illustration" role="img" aria-label="'+esc(g.species+' · '+g.stage+' · '+g.label)+'"><span aria-hidden="true">'+g.icon+'</span></div><div class="garden-copy"><strong>'+esc(g.species)+' · '+esc(g.stage)+'</strong><small>'+esc(gardenSeasonLabel(g.seedSeason))+'种子 · '+esc(g.label)+(g.missed?' · 错过 '+g.missed+' 次计划':'')+'</small><small>'+ (g.last?'最近滋养 '+esc(g.last):'尚无学习记录')+'</small></div></div>'}
function gardenPlantField(p,existing=false,season=gardenSeedSeason()){
 if(existing){let row=gardenSpeciesRow(p.plant);return '<div class="seed-lock"><small>已种植 · '+esc(gardenSeasonLabel(row[3]))+'种子</small><strong>'+row[2]+' '+esc(row[1])+'</strong><p class="muted">种子在旅程创建时确定，不随季节更替而改变。</p></div>'}
 let rows=gardenSeedChoices(season),label=gardenSeasonLabel(season);return '<fieldset class="seed-picker"><legend>'+esc(label)+'专属种子</legend><div class="seed-grid">'+rows.map(([id,n,e],i)=>'<label class="seed-option"><input type="radio" name="plant" value="'+id+'" '+(i===0?'checked':'')+' required><span class="seed-face"><span class="seed-emoji" aria-hidden="true">'+e+'</span><span>'+esc(n)+'</span></span></label>').join('')+'</div><p class="muted">'+(season===-1?'未确定内在四季，开放常青种子。':'依据当前内在'+label+'开放。')+' 种植后不会换种；植物成长与健康仍由实际学习决定。</p></fieldset>'
}
function gardenTogglePause(id){
 let p=jproject(id);if(!p||gardenComplete(p))return false;
 let t=state.timer;if(t.journeyId===id&&(t.end||t.remaining!==t.duration*60)){toast('请先完成或重置关联专注。');return false}
 if(!p.paused&&t.journeyId===id){t.journeyId=''}
 p.paused=!p.paused;if(!p.paused)p.gardenSince=date();save();closeModal();render();toast(p.paused?'旅程已暂停，植物休养中。':'旅程已恢复，植物重新获得滋养。');return true;
}
function gardenPauseButton(p){return gardenComplete(p)?'':'<button class="ghost full garden-pause" onclick="gardenTogglePause(\''+p.id+'\')">'+(p.paused?'恢复旅程':'暂停旅程')+'</button>'}
function gardenSection(items,card){let active=items.filter(p=>!p.paused&&!gardenComplete(p)),paused=items.filter(p=>p.paused&&!gardenComplete(p)),done=items.filter(gardenComplete);return active.map(card).join('')+(!active.length?'<div class="empty">暂无进行中的旅程。</div>':'')+(paused.length?'<details class="garden-archive"><summary>休养中的旅程 · '+paused.length+'</summary>'+paused.map(card).join('')+'</details>':'')+(done.length?'<details class="garden-archive"><summary>成长花园 · '+done.length+' 株盛放植物</summary>'+done.map(card).join('')+'</details>':'')}
