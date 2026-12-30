/* V0.7.9: local-only appearance; no change to the cycle or energy model. */
'use strict';
const themeChoices=[
 ['white','暖瓷米白（默认）','◻️','#69645a','#f5f3ef','#eae6dd'],
 ['classic','常青松绿（经典）','🌿','#3d6955','#f5f4ed','#e6eee3'],
 ['winter','冬日雾蓝','❄️','#54718a','#f0f4f7','#dfe8ef','#4e6982','#54718a','#ffffff'],
 ['spring','春日新芽','🌱','#5c7948','#f4f7ee','#e5edd8','#537044','#5c7948','#ffffff'],
 ['summer','盛夏玫瑰','🌹','#d64354','#fff8f8','#fbe1e5','#ae3445','#ae3445','#ffffff'],
 ['autumn','金秋银杏','🍂','#92633f','#f8f3eb','#efe3d3','#865b39','#deba68','#493519','#deba68']
];
function themeModeValid(v){return v==='auto'||themeChoices.some(t=>t[0]===v)}
function themeMigrate(s){if(!themeModeValid(s.themeMode))s.themeMode='white';return s}
function activeTheme(mode=state.themeMode,season=cycleInfo().i){if(mode==='auto')return Number.isInteger(season)&&season>=0&&season<4?['winter','spring','summer','autumn'][season]:'white';return themeModeValid(mode)?mode:'white'}
function seasonThemeRow(i){return themeChoices.find(t=>t[0]===['winter','spring','summer','autumn'][i])||themeChoices[0]}
function themeRow(mode=state.themeMode){return themeChoices.find(t=>t[0]===activeTheme(mode))||themeChoices[0]}
function applyTheme(){let t=themeRow();document.documentElement?.setAttribute('data-theme',t[0]);document.querySelector?.('meta[name="theme-color"]')?.setAttribute('content',t[4]);return t[0]}
function setThemeMode(mode){if(!themeModeValid(mode))return false;state.themeMode=mode;save();render();return true}
function themeSettingsForm(){let mode=state.themeMode,t=themeRow();modal('主题外观','<p>选择固定配色，或随内在四季自动切换。仅改变界面颜色，不改变任何能量或奖励规则。</p><form id="themeform"><label class="theme-option"><input type="radio" name="theme" value="auto" '+(mode==='auto'?'checked':'')+' onchange="themePreview(this.value)"><span class="grow"><strong>随内在四季</strong><small>按实际经期记录及周期估算切换</small></span><span class="theme-swatches">'+themeChoices.filter(x=>['winter','spring','summer','autumn'].includes(x[0])).map(x=>'<i style="background:'+(x[9]||x[3])+'"></i>').join('')+'</span></label>'+themeChoices.map(x=>'<label class="theme-option"><input type="radio" name="theme" value="'+x[0]+'" '+(mode===x[0]?'checked':'')+' onchange="themePreview(this.value)"><span class="grow"><strong>'+x[2]+' '+x[1]+'</strong></span><span class="theme-swatches"><i style="background:'+x[4]+'"></i><i style="background:'+x[5]+'"></i><i style="background:'+(x[9]||x[3])+'"></i></span></label>').join('')+'<div id="theme-preview" class="theme-preview">'+themePreviewHtml(mode)+'</div><button class="primary full" type="submit">保存主题</button></form><p class="muted">周期未开启、没有有效记录、经期结束超期未确认或超过预计周期时，自动模式使用暖瓷米白主题。固定主题不依赖周期。</p>');el('themeform').onsubmit=e=>{e.preventDefault();if(setThemeMode(e.target.elements.theme.value)){closeModal();toast('主题已保存')}}}
function themePreviewHtml(mode){let t=themeRow(mode),ink=t[6]||t[3],action=t[7]||t[3],actionInk=t[8]||'white';return '<div style="background:'+t[4]+';padding:14px;border-radius:12px"><strong style="color:'+ink+'">'+t[2]+' '+t[1]+'</strong><div class="theme-preview-row"><span style="background:'+t[5]+';color:'+ink+'">次要操作</span><span style="background:'+action+';color:'+actionInk+'">主要操作</span></div><small style="color:'+ink+'">'+(mode==='auto'?'当前自动匹配':'固定主题预览')+'</small></div>'}
function themePreview(mode){if(themeModeValid(mode))el('theme-preview').innerHTML=themePreviewHtml(mode)}
