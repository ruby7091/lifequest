/* V0.19: shared read-only observation helpers. */
'use strict';
const patternMinimum=3;
const patternSlots=[['morning','上午','05:00–12:00'],['afternoon','下午','12:00–18:00'],['evening','晚上','18:00–24:00'],['night','凌晨','00:00–05:00']];
const patternBands=[['low','较低','≤ 1/3 上限'],['middle','中等','1/3–2/3 上限'],['high','较高','> 2/3 上限']];
function patternClock(at,day){return Number.isFinite(at)&&at>0&&date(at)===day?at:null}
function patternActivityTime(l){
 const day=l.date,unknown={start:null,at:null,end:null,kind:'unknown'};
 if(l.type==='energy_event'){const end=patternClock(l.time,day),start=patternClock(energyEventStart(l),day);return end===null?unknown:{start,at:start??end,end,kind:start===null?'point':'range'}}
 if(l.type==='task'){const p=recordedActual(l);if(p&&patternClock(p.start,day)!==null)return {start:p.start,at:p.start,end:p.end,kind:'range'}}
 if(l.type==='focus'&&l.source!=='manual'&&!(Number.isFinite(l.focusCountedMinutes)&&l.focusCountedMinutes>l.minutes)){const start=patternClock(l.sessionStartedAt,day),end=patternClock(l.sessionEndedAt,day);if(start!==null&&end!==null&&end>=start)return {start,at:start,end,kind:'range'}}
 return unknown;
}
function patternSlot(at){if(!Number.isFinite(at))return null;const h=new Date(at).getHours();return h<5?'night':h<12?'morning':h<18?'afternoon':'evening'}
function patternStats(samples){
 const v=samples.map(s=>s.energy).filter(Number.isFinite).sort((a,b)=>a-b),count=v.length,mid=Math.floor(count/2);
 return {count,average:count?epRound(v.reduce((a,b)=>a+b,0)/count):null,median:count?epRound(count%2?v[mid]:(v[mid-1]+v[mid])/2):null,min:v[0]??null,max:v[count-1]??null,recovery:v.filter(x=>x>0).length,neutral:v.filter(x=>x===0).length,drain:v.filter(x=>x<0).length};
}
function patternLedgerAt(l){return Number.isFinite(l.actualPlacement?.end)?l.actualPlacement.end:l.type==='focus'&&Number.isFinite(l.sessionEndedAt)?l.sessionEndedAt:Number.isFinite(l.time)?l.time:null}
function patternLedgerDay(day,logs=state.log){
 const d=state.rhythm.days[day];if(!d||!Number.isFinite(d.initial)||!Number.isFinite(d.cap)||d.cap<=0)return null;
 const cap=Math.max(1,Math.min(200,d.cap)),initial=epRound(Math.min(cap,Math.max(0,Math.min(cap,d.initial))+(Number(d.adjust)||0))),entries=energyLedgerOrder(day,logs).map(l=>({at:patternLedgerAt(l),energy:l.energy}));
 if(entries.some(e=>patternClock(e.at,day)===null))return null;
 let raw=initial;return {cap,initial,points:entries.map(e=>{raw=epRound(Math.min(cap,raw+e.energy));return {at:e.at,raw}})};
}
function patternBefore(s,ledger){
 if(!ledger||!Number.isFinite(s.start)||s.timeKind!=='range'||ledger.points.some(p=>p.at===s.start))return null;
 let raw=ledger.initial;for(const p of ledger.points){if(p.at>=s.start)break;raw=p.raw}
 return {raw,cap:ledger.cap,band:raw<=ledger.cap/3?'low':raw<=ledger.cap*2/3?'middle':'high'};
}
function patternActivityAnalysis(samples,logs=state.log){
 const dayLogs=new Map(),ledgers=new Map(),contexts=[],timed=samples.filter(s=>Number.isFinite(s.at));
 for(const l of logs){if(!dayLogs.has(l.date))dayLogs.set(l.date,[]);dayLogs.get(l.date).push(l)}
 for(const s of samples){if(!Number.isFinite(s.start)||s.timeKind!=='range')continue;if(!ledgers.has(s.day))ledgers.set(s.day,patternLedgerDay(s.day,dayLogs.get(s.day)||[]));const before=patternBefore(s,ledgers.get(s.day));if(before)contexts.push({...s,before})}
 return {stats:patternStats(samples),timedCount:timed.length,contextCount:contexts.length,slots:patternSlots.map(([key,label,detail])=>({key,label,detail,...patternStats(timed.filter(s=>patternSlot(s.at)===key))})),bands:patternBands.map(([key,label,detail])=>({key,label,detail,...patternStats(contexts.filter(s=>s.before.band===key))}))};
}
