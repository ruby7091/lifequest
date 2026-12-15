const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('seven element progress uses shared fixed gradient tokens including distinct dark and chaos',()=>{
 const h=read('index.html'),r=read('reflection.js'),j=read('journey.js');
 for(let i=0;i<7;i++)assert.ok(h.includes('[data-element="'+i+'"]{--element-gradient:linear-gradient('));
 assert.ok(h.includes('[data-element="5"]{--element-gradient:linear-gradient(90deg,var(--element-stop-start),var(--element-stop-mid) 50%,var(--element-stop-end));--element-stop-start:#a29bae;--element-stop-mid:color-mix(in srgb,#a29bae 50%,#51485f);--element-stop-end:#51485f}'));
 assert.ok(h.includes('[data-element="6"]{--element-gradient:linear-gradient(90deg,var(--element-stop-start),var(--element-stop-mid) 50%,var(--element-stop-end));--element-stop-start:#a4cdbb;--element-stop-mid:#91b6d0;--element-stop-end:#c8abd9}'));
 assert.ok(h.includes('[data-element="7"]{--element-gradient:#a0a0a0;--element-stop-start:#a0a0a0;--element-stop-mid:#a0a0a0;--element-stop-end:#a0a0a0}'));
 assert.ok(h.includes('.attr[data-element] .bar>span,.reflect-bar-row[data-element] .reflect-bar>span,.review-share-track>i[data-element]{background:var(--element-gradient)}'));
 assert.ok(h.includes('class="attr" data-element="${i}"'));
 assert.ok(h.includes('width:${x%100}%'));
 assert.ok(r.includes('<linearGradient id="'));assert.ok(r.includes('stop-color="var(--element-stop-start)"'));assert.ok(r.includes('stroke="url(#'));
 assert.ok(r.includes('<i data-element="'));
 assert.ok(j.includes('class="card journey-card journey-fold-card" data-element="'));
});
