/* V0.7.1: reversible task settlements; keep historical reward rates. */
'use strict';
function completionReceipt(t,day=date()){
 const r=state.rewardSettings,k=rewardType(t),i=t.cat;
 const credited=state.log.filter(l=>l.type==='focus'&&t.id&&l.taskId===t.id&&(!recurring(t)||l.date===day));
 return {mode:t.rewardMode==='auto'?'auto':'manual',coins:Math.max(0,Math.min(100000,Math.round(Number(t.coins)||0))),xp:Math.max(0,Math.min(100000,Math.round(Number(t.xp)||0))),
  coinFactors:[k[2],r.globalCoins,r.coins[i]??1],xpFactors:[k[3],r.globalXp,r.xp[i]??1],
  creditCoins:credited.reduce((a,l)=>a+(l.coins||0),0),creditXp:credited.reduce((a,l)=>a+(l.xp||0),0)};
}
function receiptValid(r){return r&&['auto','manual'].includes(r.mode)&&[r.coins,r.xp,r.creditCoins,r.creditXp].every(x=>Number.isSafeInteger(x)&&x>=0)&&[r.coinFactors,r.xpFactors].every(a=>Array.isArray(a)&&a.length===3&&a.every(x=>Number.isFinite(x)&&x>=0&&x<=3))&&(!r.random||randomDrawValid(r.random))}
function receiptAmount(r,m){let b=baseReceiptAmount(r,m),q=r.random;return {coins:Math.max(0,randomValue(q,'coins',b.coins,q?.coinDraw)-r.creditCoins),xp:Math.max(0,randomValue(q,'xp',b.xp,q?.xpDraw)-r.creditXp)}}
function completionRecord(t){return t&&done(t)?state.log.find(l=>l.type==='task'&&l.taskId===t.id&&l.date===(recurring(t)?date():t.done)&&/^[a-z0-9]+$/.test(l.id||'')):null}
function correctionRecord(id){return state.log.find(l=>l.type==='task'&&l.id===id)}
function correctionCat(l){return Number.isInteger(l.cat)&&l.cat>=0&&l.cat<7?l.cat:null}
function correctionAllowed(l,c,x,count=0){let cat=correctionCat(l);return Number.isSafeInteger(c)&&Number.isSafeInteger(x)&&state.coins+c>=0&&state.xp+x>=0&&state.completions+count>=0&&(x===0||(cat!==null&&(state.attr[cat]||0)+x>=0))}
function applyCorrectionDelta(l,c,x,count=0){state.coins+=c;state.xp+=x;let cat=correctionCat(l);if(x&&cat!==null)state.attr[cat]+=x;state.completions+=count}
function correctionDraft(t){let d=t.completionDraft;return d&&typeof d==='object'?d:{}}
function completedTaskOptions(id){let t=state.tasks.find(x=>x.id===id),l=completionRecord(t);if(!l){toast('找不到对应的完整结算记录，暂不能安全撤销。');return}
 modal('已完成任务','<p>'+esc(l.text)+' · '+esc(l.date)+'</p><div class="card"><p>实际 '+(l.minutes??0)+' 分钟 · '+epText(l.energy||0)+' EP</p><strong>'+resourceIcon('coin')+' +'+l.coins+' · +'+l.xp+' XP</strong></div><button class="primary full" onclick="editCompletionForm(\''+l.id+'\')">修改完成记录</button><button class="danger full" style="margin-top:10px" onclick="undoCompletionForm(\''+id+'\')">撤销完成</button><button class="ghost full" onclick="closeModal()">关闭</button>');
}
function undoCompletionForm(id){let t=state.tasks.find(x=>x.id===id),l=completionRecord(t);if(!l)return;let ok=correctionAllowed(l,-l.coins,-l.xp,-1);
 modal('撤销任务完成？','<p>'+esc(l.text)+'</p><div class="card"><div class="statline"><span>金币</span><strong>−'+l.coins+'</strong></div><div class="statline"><span>经验及对应元素经验</span><strong>−'+l.xp+' XP</strong></div><div class="statline"><span>移除原能量变化</span><strong>'+epText(l.energy||0)+' EP</strong></div><div class="statline"><span>任务状态</span><strong>待完成</strong></div></div><p>想法、实际时长和能量输入会保留为草稿。若有随机奖励，同一次任务重新完成仍沿用原抽取结果。能量按原流水顺序重新计算，撤销的反馈不再参与估算。</p>'+(!ok?'<p style="color:#a24b41">当前余额、经验或原始记录不足以安全回滚，暂不能撤销。已兑换的奖励不会被强制收回。</p>':'')+'<button class="danger full" '+(ok?'':'disabled')+' onclick="undoCompletion(\''+id+'\',\''+l.id+'\')">确认撤销</button><button class="ghost full" onclick="completedTaskOptions(\''+id+'\')">返回</button>');
}
function undoCompletion(id,recordId){let t=state.tasks.find(x=>x.id===id),l=completionRecord(t);if(!l||l.id!==recordId)return false;if(!correctionAllowed(l,-l.coins,-l.xp,-1)){toast('余额或原始记录不足，未撤销。');return false}
 applyCorrectionDelta(l,-l.coins,-l.xp,-1);t.completionDraft={minutes:l.minutes??t.minutes??0,energy:Number.isFinite(l.energy)?l.energy:energyOf(t),note:String(l.note||'').slice(0,10000),calibrate:l.calibrate===true,actualPlacement:recordedActual(l)};if(receiptValid(l.rewardReceipt)&&randomDrawValid(l.rewardReceipt.random)){t.completionDraft.randomReceipt=l.rewardReceipt;t.completionDraft.randomDay=l.date}
 state.log=state.log.filter(x=>x!==l);t.done='';save();closeModal();render();toast('已撤销完成，想法已保留。');return true
}
function correctedReward(l,m){return receiptValid(l.rewardReceipt)?receiptAmount(l.rewardReceipt,m):{coins:l.coins,xp:l.xp}}
function editCompletionForm(id){let l=correctionRecord(id);if(!l)return;let m=Number.isInteger(l.minutes)?l.minutes:0,p=recordedActual(l),plan=l.planSnapshot||(l.agendaPlacement?.kind==='plan'?{...l.agendaPlacement,day:l.date}:null);
 modal('修改完成记录','<p>'+esc(l.text)+' · '+esc(l.date)+'</p><form id="correctionform" data-record-id="'+esc(id)+'">'+completionTimeFields(l.date,plan,p,m,p?'custom':'unknown','correctionform')+'<label class="field">实际能量变化（EP）<input name="energy" type="number" min="-200" max="200" step="0.1" value="'+(Number.isFinite(l.energy)?l.energy:0)+'" required></label><label class="flex"><input name="learn" type="checkbox" '+(l.calibrate===true?'checked':'')+'> 以后参考这次实际消耗</label><label class="field">想法<textarea name="note" rows="4" maxlength="10000" style="width:100%">'+esc(l.note||'')+'</textarea></label><div class="card" id="correctionPreview">原奖励 '+l.coins+' 金币 · '+l.xp+' XP</div><p class="muted">'+(receiptValid(l.rewardReceipt)?'使用完成时的奖励规则与随机结果，当前倍率不会追溯应用。':'此旧记录没有保存原奖励倍率，修改时长不会重算其金币和经验。')+' 记录日期及原始元素不变。</p><button class="primary full">保存修改</button></form>');
 el('correctionform').onsubmit=e=>{e.preventDefault();let form=e.target,f=form.elements,v=actualTimeRead(form);if(!v)return;if(p&&v.actualPlacement?.start===p.start&&v.actualPlacement?.end===p.end)v.actualPlacement.kind=p.kind;editCompletion(id,{...v,energy:Number(f.energy.value),note:f.note.value,calibrate:f.learn.checked})};
}
function correctionPreview(id){let l=correctionRecord(id),f=el('correctionform');if(!l||!f?.elements)return;let m=Number(f.elements.minutes.value),r=correctedReward(l,m);el('correctionPreview').textContent='修改后 '+r.coins+' 金币 · '+r.xp+' XP（差额 '+epText(r.coins-l.coins)+' 金币 / '+epText(r.xp-l.xp)+' XP）'}
function editCompletion(id,v){let l=correctionRecord(id);if(!l||!Number.isInteger(v.minutes)||v.minutes<0||v.minutes>1440||!Number.isFinite(v.energy)||Math.abs(v.energy)>200)return false;
 let p=v.actualPlacement!==undefined?v.actualPlacement:recordedActual(l);if(v.actualPlacement===undefined&&v.minutes!==l.minutes)p=null;if(p&&!validActualPlacement(p,l.date,v.minutes)){toast('请检查实际起止时间。');return false}let r=correctedReward(l,v.minutes),c=r.coins-l.coins,x=r.xp-l.xp;if(!correctionAllowed(l,c,x)){toast('余额或经验不足，修改未保存。');return false}
 applyCorrectionDelta(l,c,x);l.coins=r.coins;l.xp=r.xp;l.minutes=v.minutes;if(v.actualPlacement!==undefined||p||l.actualPlacement!==undefined||l.agendaPlacement?.kind==='backfill')l.actualPlacement=p?{start:p.start,end:p.end,kind:p.kind==='backfill'?'backfill':'actual'}:null;l.energy=epRound(v.energy);l.note=String(v.note||'').slice(0,10000);l.calibrate=v.calibrate===true;l.editedAt=Date.now();let t=state.tasks.find(t=>t.id===l.taskId);if(t&&l.calibrate)t.smartEstimate=true;
 save();closeModal();render();toast('完成记录已更新');return true
}
