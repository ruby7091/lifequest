const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const css=html.split('</style>')[0];

test('toast retains the normal bottom anchor when a modal opens',()=>{
  assert.match(css,/\.toast\{position:fixed;z-index:30;bottom:calc\(/);
  assert.doesNotMatch(css,/#modal[^{}]*#toast[^{}]*\{[^}]*\btop:/);
  assert.match(css,/\.toast\{pointer-events:none\}/);
  assert.match(css,/\.toast \.task-delete-undo\{pointer-events:auto\}/);
});

test('update progress appears in existing button rather than a redundant toast',()=>{
  const check=html.match(/async function checkForUpdate\(\).*?(?=\nfunction waitForWorker)/s)[0];
  const apply=html.match(/async function applyAppUpdate\(\).*?(?=\nwindow\.addEventListener)/s)[0];
  assert.match(html,/updateBusy==='check'\?'检查中…':updateBusy==='apply'\?'更新中…'/);
  assert.doesNotMatch(check,/toast\('正在检查更新/);
  assert.doesNotMatch(apply,/toast\('正在准备新版/);
  assert.match(check,/modal\('发现新版本'/);
  assert.match(check,/toast\('暂时无法检查更新/);
  assert.match(apply,/toast\('更新暂未完成/);
});

test('observation keeps a compact flex button with two intrinsic text grid rows',()=>{
  const behavior=fs.readFileSync(path.join(__dirname,'../behavior.js'),'utf8');
  assert.match(css,/\.behavior-compact-toggle\{display:flex;align-items:center;gap:12px/);
  assert.match(css,/\.behavior-compact-lines\{display:grid;flex:1;min-width:0;grid-template-columns:minmax\(0,1fr\) minmax\(72px,max-content\);grid-template-rows:max-content max-content;align-content:center;align-items:baseline;gap:3px 12px\}/);
  assert.match(css,/\.behavior-compact-lines>\.behavior-compact-copy,\.behavior-compact-lines>\.behavior-compact-change\{display:contents\}/);
  assert.match(css,/\.behavior-compact-lines strong\{grid-row:1\}/);
  assert.match(css,/\.behavior-compact-lines small\{grid-row:2;line-height:1\.4\}/);
  assert.doesNotMatch(css,/grid-template-rows:subgrid/);
  assert.match(behavior,/<span class="behavior-compact-lines"><span class="behavior-compact-copy">/);
  assert.match(behavior,/behaviorChangeMarkup\(change\)\+'<\/span><\/button>/);
});
