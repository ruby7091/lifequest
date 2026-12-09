/* Journey Garden: visual progress and reversible, schedule-aware dormancy. */
'use strict';
const gardenSpecies=[['sunflower','向日葵','🌻'],['bamboo','竹子','🎋'],['cactus','仙人掌','🌵'],['tulip','郁金香','🌷'],['oak','橡树','🌳'],['lotus','莲花','🪷']];
function gardenSpeciesRow(id){return gardenSpecies.find(x=>x[0]===id)||gardenSpecies[0]}
function gardenFields(p){return {plant:gardenSpeciesRow(p.plant)[0],gardenSince:Number.isFinite(jord(p.gardenSince))?p.gardenSince:date(),paused:p.paused===true}}
function gardenComplete(p){return p.total>0&&jdone(p)>=p.total}
function gardenState(p,day=date()){
 let now=jord(day),start=jord(p.start),since=jord(p.gardenSince),species=gardenSpeciesRow(p.plant),percent=p.total?Math.max(0,Math.min(100,jdone(p)/p.total*100)):0;
 let stages=['种子','萌芽','生长','繁茂','花苞','盛放'],stage=percent>=100?5:percent>=80?4:percent>=50?3:percent>=20?2:percent>0?1:0;
 let last=p.records.filter(r=>jord(r.day)<=now&&jord(r.day)>=start&&(r.minutes>0||r.quantity>0)).map(r=>r.day).sort().pop()||'';
 let anchor=Math.max(start-1,Number.isFinite(since)?since-1:start-1,last?jord(last):start-1),missed=jslots(p,anchor+1,now-1);
 let health=gardenComplete(p)?'complete':p.paused?'paused':!p.total||now<start?'waiting':missed>=6?'dormant':missed>=4?'wilted':missed>=2?'dry':'healthy';
 let label={complete:'盛放 · 已完成',paused:'休养中',waiting:'等待种植',dormant:'进入休眠',wilted:'叶片枯黄',dry:'略显干渴',healthy:missed?'健康':'生机盎然'}[health];
 return {species:species[1],icon:stage===0?'🫘':stage===1?'🌱':stage===2?'🌿':stage===3?'🪴':species[2],stage:stages[stage],percent,missed:health==='paused'||health==='complete'||health==='waiting'?0:missed,health,label,last};
}
function gardenCard(p){let g=gardenState(p);return '<div class="garden-plant garden-'+g.health+'"><div class="garden-illustration" role="img" aria-label="'+esc(g.species+' · '+g.stage+' · '+g.label)+'"><span aria-hidden="true">'+g.icon+'</span></div><div class="garden-copy"><strong>'+esc(g.species)+' · '+esc(g.stage)+'</strong><small>'+esc(g.label)+(g.missed?' · 错过 '+g.missed+' 次计划':'')+'</small><small>'+ (g.last?'最近滋养 '+esc(g.last):'尚无学习记录')+'</small></div></div>'}
function gardenPlantField(p){return '<label class="field">旅程植物<select name="plant">'+gardenSpecies.map(([id,n,e])=>'<option value="'+id+'" '+(gardenSpeciesRow(p.plant)[0]===id?'selected':'')+'>'+e+' '+n+'</option>').join('')+'</select></label><p class="muted">累计进度决定生长阶段，学习记录滋养植物。错过计划才会逐渐干渴、休眠；恢复学习即可复苏，不扣除进度或奖励。</p>'}
function gardenTogglePause(id){
 let p=jproject(id);if(!p||gardenComplete(p))return false;
 let t=state.timer;if(t.journeyId===id&&(t.end||t.remaining!==t.duration*60)){toast('请先完成或重置关联专注。');return false}
 if(!p.paused&&t.journeyId===id){t.journeyId='';t.noteDraft=''}
 p.paused=!p.paused;if(!p.paused)p.gardenSince=date();save();closeModal();render();toast(p.paused?'旅程已暂停，植物休养中。':'旅程已恢复，植物重新获得滋养。');return true;
}
function gardenPauseButton(p){return gardenComplete(p)?'':'<button class="ghost full garden-pause" onclick="gardenTogglePause(\''+p.id+'\')">'+(p.paused?'恢复旅程':'暂停旅程')+'</button>'}
function gardenSection(items,card){let active=items.filter(p=>!p.paused&&!gardenComplete(p)),paused=items.filter(p=>p.paused&&!gardenComplete(p)),done=items.filter(gardenComplete);return active.map(card).join('')+(!active.length?'<div class="empty">暂无进行中的旅程。</div>':'')+(paused.length?'<details class="garden-archive"><summary>休养中的旅程 · '+paused.length+'</summary>'+paused.map(card).join('')+'</details>':'')+(done.length?'<details class="garden-archive"><summary>成长花园 · '+done.length+' 株盛放植物</summary>'+done.map(card).join('')+'</details>':'')}
