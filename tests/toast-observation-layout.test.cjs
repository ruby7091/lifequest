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

test('observation metric and change share title and value grid rows',()=>{
  assert.match(css,/\.behavior-compact-toggle\{display:grid;grid-template-columns:auto minmax\(0,1fr\) auto;grid-template-rows:auto auto;row-gap:3px\}/);
  assert.match(css,/\.behavior-compact-copy,\.behavior-compact-change\{grid-row:1 \/ span 2;grid-template-rows:subgrid;align-self:stretch;align-items:baseline;row-gap:3px\}/);
  assert.match(css,/\.behavior-compact-copy\{grid-column:2\}/);
  assert.match(css,/\.behavior-compact-change\{grid-column:3\}/);
});
