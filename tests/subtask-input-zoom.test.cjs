const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('subtask draft input avoids iOS autofocus zoom without disabling viewport zoom', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const rule = html.match(/\.task-subtask-draft-row input\s*\{([^}]+)\}/);
  assert.ok(rule, 'subtask input CSS exists');
  const size = rule[1].match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/);
  assert.ok(size && Number(size[1]) >= 16, 'editable text must be at least 16 CSS px');
  const viewport = html.match(/<meta name="viewport" content="([^"]+)"/);
  assert.ok(viewport);
  assert.doesNotMatch(viewport[1], /user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\.0+)?(?:,|$)/i);
});
