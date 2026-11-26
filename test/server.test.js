import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {WebSocket} from 'ws';
import {createApp} from '../src/server.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function setup(t,options={}){
  const qa=path.join(ROOT,'.qa');fs.mkdirSync(qa,{recursive:true});const dir=fs.mkdtempSync(path.join(qa,'server-test-'));
  const app=await createApp({port:0,dataDir:dir,autoTick:false,...options});
  t.after(async()=>{await app.close();const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.resolve(qa)+path.sep));fs.rmSync(resolved,{recursive:true,force:true});});return app;
}
function open(app){return new Promise((resolve,reject)=>{const ws=new WebSocket(app.url.replace('http:','ws:')+'/ws');ws.once('open',()=>resolve(ws));ws.once('error',reject);});}
function ask(ws,message,type='ack'){
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.off('message',listener);reject(new Error('WebSocket reply timeout'));},2500);function listener(raw){const data=JSON.parse(raw);if(data.type===type&&(type==='state'||!data.command||data.command===(message.command||message.type))){clearTimeout(timer);ws.off('message',listener);resolve(data);}}ws.on('message',listener);ws.send(JSON.stringify(message));});
}

test('HTTP serves actual verified catalog, icons, local Three modules and shared rules',async t=>{
  const app=await setup(t);let response=await fetch(app.url+'/api/health');assert.equal(response.status,200);const health=await response.json();assert.equal(health.status,'ok');assert.equal(health.mode,'demo');
  const catalog=await (await fetch(app.url+'/api/catalog')).json();assert.equal(catalog.length,96);assert.ok(catalog.every(g=>/^\d+$/.test(g.tiktokGiftId)));assert.ok(catalog.some(g=>g.coins===null));
  for(const endpoint of ['/gifts/rose.webp','/shared/rules.js','/vendor/three/three.module.js','/vendor/three/three.core.js','/vendor/three/addons/loaders/GLTFLoader.js','/vendor/three/addons/utils/SkeletonUtils.js','/vendor/three/addons/utils/BufferGeometryUtils.js','/river-signs.js','/characters.js']){response=await fetch(app.url+endpoint);assert.equal(response.status,200,endpoint);assert.ok(Number(response.headers.get('content-length'))>100);}
  assert.equal((await (await fetch(app.url+'/api/state')).json()).voice.state,'disabled');
});

test('HTTP path traversal, untrusted Host and unsupported methods cannot expose local files',async t=>{
  const app=await setup(t);
  for(const endpoint of ['/gifts/../../package.json','/tts/..%2f..%2fpackage.json','/vendor/three/..%2f..%2fpackage.json','/vendor/three/addons/..%2f..%2f..%2f..%2fpackage.json','/%5c..%5cpackage.json']){const response=await fetch(app.url+endpoint);assert.ok(response.status>=400,endpoint);}
  assert.equal((await fetch(app.url+'/api/state',{method:'POST'})).status,405);
  const status=await new Promise((resolve,reject)=>{const req=http.get(app.url+'/api/state',{headers:{Host:'evil.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});assert.equal(status,403);
});

test('websocket rejects cross-origin browser commands',async t=>{
  const app=await setup(t);
  const status=await new Promise((resolve,reject)=>{const ws=new WebSocket(app.url.replace('http:','ws:')+'/ws',{headers:{Origin:'https://evil.example'}});ws.on('unexpected-response',(_req,res)=>{res.resume();resolve(res.statusCode);});ws.on('open',()=>{ws.close();reject(new Error('cross-origin socket opened'));});ws.on('error',()=>{});});assert.equal(status,403);
});

test('overlay sockets are read-only; explicit local control role can change settings and board',async t=>{
  const app=await setup(t),ws=await open(app);t.after(()=>ws.terminate());
  let reply=await ask(ws,{type:'command',command:'settings',values:{fightSeconds:12}},'error');assert.match(reply.message,/bảng điều khiển/);assert.equal(app.game.settings.fightSeconds,8);
  await ask(ws,{type:'hello',role:'control'},'state');reply=await ask(ws,{type:'command',command:'settings',values:{fightSeconds:12}});assert.equal(reply.type,'ack');assert.equal(app.game.settings.fightSeconds,12);
  await ask(ws,{type:'command',command:'giftBoard',giftIds:['rose','rosa']});assert.deepEqual(app.game.snapshot().giftBoard.map(g=>g.id),['rose','rosa']);
  reply=await ask(ws,{type:'command',command:'giftBoard',giftIds:['unverified']},'error');assert.match(reply.message,/xác minh/);
});

test('live mode forbids simulated gifts and disabled demo data never pollutes persisted live state',async t=>{
  const app=await setup(t),ws=await open(app);t.after(()=>ws.terminate());await ask(ws,{type:'hello',role:'control'},'state');
  app.game.setMode('live');app.game.ingest({kind:'chat',user:{id:'real-1',name:'Thật'},text:'cau'});app.game.ingest({kind:'gift',user:{id:'real-1',name:'Thật'},gift:{id:'8913',unitCoins:10,repeatCount:3}});
  const response=await ask(ws,{type:'command',command:'simulateGift',playerId:'real-1',giftId:'rose',count:100},'error');assert.match(response.message,/DEMO/);assert.equal(app.game.snapshot().players[0].coins,30);
  app.save();const persisted=JSON.parse(fs.readFileSync(path.join(app.dataDir,'river-live.json'),'utf8'));assert.equal(persisted.players.length,1);assert.equal(persisted.players[0].id,'real-1');assert.equal(persisted.players[0].baits.fragrant,3);
  await ask(ws,{type:'command',command:'demo',enabled:true});await ask(ws,{type:'command',command:'simulateGift',playerId:'demo:0',giftId:'rose',count:9});app.save();const after=JSON.parse(fs.readFileSync(path.join(app.dataDir,'river-live.json'),'utf8'));assert.equal(after.players.length,1);assert.equal(after.players[0].coins,30);
});

test('malformed commands report bounded errors without crashing server',async t=>{
  const app=await setup(t),ws=await open(app);t.after(()=>ws.terminate());await ask(ws,{type:'hello',role:'control'},'state');
  let response=await ask(ws,{type:'command',command:'__proto__'},'error');assert.match(response.message,/hỗ trợ/);
  response=await ask(ws,{type:'command',command:'settings',values:[]},'error');assert.match(response.message,/không hợp lệ/);
  response=await ask(ws,{type:'command',command:'connect',provider:'connector',username:'../../secret'},'error');assert.match(response.message,/TikTok hợp lệ/);assert.equal(app.game.mode,'demo');
  assert.equal((await fetch(app.url+'/api/health')).status,200);
});

test('owner can test heart boost in DEMO and cannot add simulated hearts to LIVE',async t=>{
  const app=await setup(t),ws=await open(app);t.after(()=>ws.terminate());
  await ask(ws,{type:'hello',role:'control'},'state');
  await ask(ws,{type:'command',command:'simulateLike',playerId:'demo:0',count:1000});
  assert.equal(app.game.snapshot().roomBoost.bonus,10);
  app.game.setMode('live');
  const reply=await ask(ws,{type:'command',command:'simulateLike',count:1000},'error');
  assert.match(reply.message,/DEMO/);
  assert.equal(app.game.snapshot().roomBoost.bonus,0);
});

test('entire control test room: gift, bait, hearts, small/big fish, votes, camera, break/repair, session and isolation',async t=>{
  let clock=1_000_000;
  const app=await setup(t,{gameOptions:{now:()=>clock,random:()=>0.1,saved:{settings:{demoAuto:false}}}}),ws=await open(app);t.after(()=>ws.terminate());
  await ask(ws,{type:'hello',role:'control'},'state');
  const command=(command,payload={})=>ask(ws,{type:'command',command,...payload});
  await command('demo',{enabled:false});
  let reply=await ask(ws,{type:'command',command:'simulateBreak',playerId:'demo:6'},'error');assert.match(reply.message,/DEMO/);
  await command('demo',{enabled:true});await command('settings',{values:{demoAuto:false,repairSeconds:3}});await command('seed',{count:60});
  const before=app.game.snapshot().players.find(p=>p.id==='demo:6');
  await command('simulateGift',{playerId:'demo:6',giftId:'rosa',count:20});
  let player=app.game.snapshot().players.find(p=>p.id==='demo:6');assert.equal(player.coins,before.coins+200);assert.equal(player.baits.fragrant,before.baits.fragrant+20);
  await command('simulateLike',{count:1000});assert.equal(app.game.snapshot().roomBoost.bonus,10);
  await command('forceBite',{playerId:'demo:6',rarity:0});assert.equal(app.game.snapshot().encounter,null);assert.equal(app.game.snapshot().camera.mode,'tour');
  await command('forceBite',{playerId:'demo:6',rarity:3});assert.equal(app.game.snapshot().encounter.fish.rarity,3);
  await command('simulateChat',{playerId:'demo:1',text:'kéo'});await command('simulateChat',{playerId:'demo:2',text:'hụt'});await command('simulateChat',{playerId:'demo:1',text:'kéo'});
  assert.equal(app.game.snapshot().encounter.giat,1);assert.equal(app.game.snapshot().encounter.hut,1);
  reply=await ask(ws,{type:'command',command:'find',playerId:'demo:6'},'error');assert.match(reply.message,/bận/);
  clock+=9000;app.game.tick();assert.ok(app.game.snapshot().result);
  clock+=5000;app.game.tick();await command('camera',{mode:'wide'});assert.equal(app.game.snapshot().camera.mode,'wide');
  await command('find',{playerId:'demo:6'});assert.equal(app.game.snapshot().camera.playerId,'demo:6');
  await command('simulateBreak',{playerId:'demo:6'});assert.ok(app.game.snapshot().players.find(p=>p.id==='demo:6').brokenUntil>clock);
  clock+=4000;app.game.tick();assert.equal(app.game.snapshot().players.find(p=>p.id==='demo:6').brokenUntil,0);
  const paid=app.game.snapshot().players.find(p=>p.id==='demo:6');await command('resetSession');player=app.game.snapshot().players.find(p=>p.id==='demo:6');assert.equal(player.kg,0);assert.equal(player.coins,paid.coins);assert.deepEqual(player.baits,paid.baits);
  await command('demo',{enabled:false});assert.equal(app.game.serialize().players.length,0);
});

test('all 96 MT gifts include readable real icon files; blue controls and font are served offline',async t=>{
 const app=await setup(t);
 for(const gift of app.catalog){const res=await fetch(app.url+gift.icon);assert.equal(res.status,200,gift.id);assert.ok(Number(res.headers.get('content-length'))>100,gift.id);await res.arrayBuffer();}
 for(const endpoint of ['/control-blue.css','/river-overlay.css','/assets/fonts/noto-sans-vietnamese.ttf'])assert.equal((await fetch(app.url+endpoint)).status,200);
});

test('a busy desktop port fails cleanly so desktop can retry an isolated free port',async t=>{
 const app=await setup(t);const port=app.server.address().port;
 await assert.rejects(createApp({port,dataDir:app.dataDir,autoTick:false}),{code:'EADDRINUSE'});
 assert.equal((await fetch(app.url+'/api/health')).status,200);
});

test('saved LIVE channel is restored for the owner without automatically reconnecting',async t=>{
 const app=await setup(t);await app.close();
 fs.writeFileSync(path.join(app.dataDir,'river-live.json'),JSON.stringify({mode:'idle',settings:{voiceName:'vi-VN-HoaiMyNeural',voiceRate:0.9,voiceVolume:0.61},connection:{username:'li.bae2008',provider:'connector'},players:[]}));
 const resumed=await createApp({port:0,dataDir:app.dataDir,autoTick:false});t.after(()=>resumed.close());
 const response=await fetch(resumed.url+'/api/state'),state=await response.json();
 assert.equal(state.connection.username,'li.bae2008');assert.equal(state.mode,'idle');assert.equal(state.live.state,'idle');assert.equal(state.settings.voiceName,'vi-VN-HoaiMyNeural');assert.equal(state.settings.voiceRate,0.9);assert.equal(state.settings.voiceVolume,0.61);
 assert.match(response.headers.get('content-security-policy'),/object-src 'none'/);
});

test('test-room likes preserve the selected angler name and test join stays separate from LIVE',async t=>{
 const app=await setup(t),ws=await open(app);t.after(()=>ws.terminate());await ask(ws,{type:'hello',role:'control'},'state');
 const original=app.game.snapshot().players.find(p=>p.id==='demo:6').name;
 await ask(ws,{type:'command',command:'simulateLike',playerId:'demo:6',count:200});
 const upgraded=app.game.snapshot().players.find(p=>p.id==='demo:6');assert.equal(upgraded.name,original);assert.equal(upgraded.rodLevel,1);assert.equal(upgraded.outfitLevel,1);assert.equal(upgraded.coins,0);
 await ask(ws,{type:'command',command:'simulateJoin',name:'Bạn mới'});assert.ok(app.game.snapshot().players.some(p=>p.name==='Bạn mới'&&p.rodLevel===0));
 app.game.setMode('live');const reply=await ask(ws,{type:'command',command:'simulateJoin',name:'Sai chế độ'},'error');assert.match(reply.message,/DEMO/);assert.equal(app.game.serialize().players.length,0);
});
