import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const base=process.argv[2]||'http://127.0.0.1:3969';
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
const health=await(await fetch(base+'/api/health')).json();assert.equal(health.version,pkg.version);
const endpoints=['/control','/','/control-blue.css','/river-overlay.css','/scene.js','/characters.js','/river-landscape.js','/river-vip.js','/shared/rules.js','/shared/river-layout.js','/vendor/three/three.module.js','/vendor/three/three.core.js','/vendor/three/addons/loaders/GLTFLoader.js','/vendor/three/addons/utils/SkeletonUtils.js','/vendor/three/addons/utils/BufferGeometryUtils.js','/assets/characters/angler-male.glb','/assets/characters/angler-female.glb','/assets/river/riverbed-stones-v1.png','/assets/river/forest-boulders-v1.png'];
for(const endpoint of endpoints){const response=await fetch(base+endpoint);assert.equal(response.status,200,endpoint);assert.ok((await response.arrayBuffer()).byteLength>100,endpoint);}
const catalog=await(await fetch(base+'/api/catalog')).json();assert.equal(catalog.length,96);
for(const gift of catalog){const response=await fetch(base+gift.icon);assert.equal(response.status,200,gift.id);await response.arrayBuffer();}
const state=await(await fetch(base+'/api/state')).json();assert.ok(state.giftBoard.every(g=>g.coins>0&&g.coins<=10));
const voiceNames=fs.readdirSync('resources/voice').filter(name=>name.endsWith('.mp3'));
for(const name of voiceNames){const response=await fetch(base+'/tts/'+name);assert.equal(response.status,200,name);assert.ok((await response.arrayBuffer()).byteLength>1000);}
const report={at:new Date().toISOString(),version:health.version,mode:health.mode,endpoints:endpoints.length,gifts:catalog.length,voiceFiles:voiceNames.length,allReadable:true};
fs.mkdirSync('.qa',{recursive:true});fs.writeFileSync(path.resolve('.qa/packaged-runtime-20261126.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
