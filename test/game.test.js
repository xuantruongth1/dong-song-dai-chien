import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../src/game.js';
import {RODS,BAIT_TYPES,baitProbabilities,sanitizeSettings} from '../shared/rules.js';
import {normalize} from '../vendor/tiktok-live-kit/src/core/normalize.js';

const CATALOG=[
  {id:'rose',tiktokGiftId:'5655',name:'Hoa hồng',coins:1,icon:'/gifts/rose.webp'},
  {id:'rosa',tiktokGiftId:'8913',name:'Rosa',coins:10,icon:'/gifts/rosa.webp'},
  {id:'gamepad',tiktokGiftId:'7569',name:'Tay cầm',coins:100,icon:'/gifts/gamepad.webp'},
  {id:'legend',tiktokGiftId:'9999999',name:'Quà thử có giá',coins:1000,icon:'/gifts/legend.webp'},
  {id:'hidden',tiktokGiftId:'8888888',name:'Giá bị che',coins:null,icon:'/gifts/hidden.webp'},
];
function harness(options={}){
  let time=1000000,roll=.5,queue=[];const events=[];
  const game=createGame({catalog:CATALOG,now:()=>time,random:()=>queue.length?queue.shift():roll,onEvent:event=>events.push(event),...options});
  return {game,events,time:()=>time,advance(ms,{tick=true}={}){time+=ms;if(tick)game.tick();},roll(value){roll=value;},rolls(...values){queue=values;},join(id='real-user',name='Minh'){game.ingest({kind:'chat',user:{id,name},text:'câu'});return game.snapshot().players.find(p=>p.id===id);}};
}

test('rod odds and bait-adjusted odds sum to 100; premium bait shifts fish toward large groups',()=>{
  for(const rod of RODS){assert.equal(rod.probabilities.reduce((a,b)=>a+b),100);for(const bait of BAIT_TYPES){const odds=baitProbabilities(rod.level,bait.id);assert.ok(Math.abs(odds.reduce((a,b)=>a+b)-100)<1e-9);assert.ok(odds.every(n=>n>=0));}const base=baitProbabilities(rod.level),best=baitProbabilities(rod.level,'legendary');assert.ok(best[2]+best[3]>base[2]+base[3]);}
});

test('provider leaves missing gift price unknown; only a verified catalog ID can resolve it',()=>{
  const h=harness({mode:'live'});
  const missing=normalize('gift',{user:{userId:'gift-user',nickname:'Minh'},giftId:'unverified-live-gift'});
  assert.equal(missing.gift.unitCoins,0);
  h.game.ingest(missing);
  assert.equal(h.game.snapshot().players[0].coins,0);
  assert.equal(h.game.snapshot().players[0].baits.basic,0);
  const verified=normalize('gift',{user:{userId:'gift-user',nickname:'Minh'},giftId:'8913',msgId:'known-id'});
  h.game.ingest(verified);
  assert.equal(h.game.snapshot().players[0].coins,10);
  assert.equal(h.game.snapshot().players[0].baits.fragrant,1);
});

test('normalized live gift streaks count only deltas, preserve quality per unit, and ignore final replay',()=>{
  const h=harness({mode:'live'}),{game}=h;
  function gift(repeatCount,repeatEnd,msgId){return normalize('gift',{user:{userId:'u1',nickname:'Minh'},giftId:'5655',diamondCount:1,giftType:1,repeatCount,repeatEnd,groupId:'streak-a',msgId});}
  game.ingest(gift(1,false,'a'));game.ingest(gift(2,false,'b'));game.ingest(gift(5,true,'c'));game.ingest(gift(5,true,'d'));game.ingest(gift(5,true,'c'));
  const p=game.snapshot().players[0];assert.equal(p.coins,5);assert.equal(p.baits.basic,5);assert.equal(p.baits.legendary,0);
  game.ingest({...gift(100,true,'e'),gift:{...gift(100,true,'e').gift,groupId:'new-streak'}});
  const after=game.snapshot().players[0];assert.equal(after.coins,105);assert.equal(after.baits.basic,105);assert.equal(after.baits.premium,0);
});

test('gift unit price determines bait class and one premium gift yields one portion',()=>{
  const h=harness({mode:'live'});h.join();
  for(const [i,id]of ['8913','7569','9999999'].entries())h.game.ingest({kind:'gift',eventId:'g'+i,user:{id:'real-user',name:'Minh'},gift:{id,unitCoins:[10,100,1000][i],repeatCount:1}});
  const p=h.game.snapshot().players[0];assert.equal(p.coins,1110);assert.deepEqual(p.baits,{basic:0,fragrant:1,premium:1,legendary:1});
});

test('unknown or hidden gift price does not create a guessed upgrade or bait',()=>{
  const h=harness({mode:'live'});h.join();h.game.ingest({kind:'gift',user:{id:'real-user'},gift:{id:'8888888',repeatCount:2}});
  assert.equal(h.game.snapshot().players[0].coins,0);assert.deepEqual(h.game.snapshot().players[0].baits,{basic:0,fragrant:0,premium:0,legendary:0});assert.throws(()=>h.game.simulateGift('real-user','hidden'),/DEMO/);
});

test('free user joins through accent-folded CÂU while join events alone do not enroll',()=>{
  const h=harness({mode:'live'});h.game.ingest({kind:'member',user:{id:'a',name:'A'}});assert.equal(h.game.snapshot().activeCount,0);
  h.game.ingest({kind:'chat',user:{id:'a',name:'A'},text:'CÂU'});assert.equal(h.game.snapshot().players[0].rodLevel,0);
});

test('one unique voter per encounter; KÉO helps, HỤT hinders, legacy giật is an alias',()=>{
  const h=harness({mode:'demo',saved:{settings:{demoAuto:false}}});h.game.forceBite('demo:6',2);const initial=h.game.snapshot().encounter.chance;
  h.game.simulateChat('demo:1','KÉO');const helped=h.game.snapshot().encounter;assert.equal(helped.giat,1);assert.ok(helped.chance>initial);
  h.game.simulateChat('demo:1','hụt');assert.equal(h.game.snapshot().encounter.hut,0);
  h.game.simulateChat('demo:2','HỤT');assert.equal(h.game.snapshot().encounter.hut,1);assert.equal(h.game.snapshot().encounter.chance,initial);
  h.game.simulateChat('demo:3','giat');assert.equal(h.game.snapshot().encounter.giat,2);
});

test('likes boost is bounded, applies to current fight and decays after a rolling 60 seconds',()=>{
  const h=harness({mode:'live'});h.join();const before=h.game.snapshot().roomBoost;
  assert.equal(before.bonus,0);h.game.ingest({kind:'like',user:{id:'spectator'},likeCount:500,eventId:'l1'});assert.equal(h.game.snapshot().roomBoost.bonus,5);
  h.game.ingest({kind:'like',user:{id:'spectator'},likeCount:100000,eventId:'l2'});assert.equal(h.game.snapshot().roomBoost.bonus,10);
  h.advance(60000,{tick:false});assert.equal(h.game.snapshot().roomBoost.bonus,0);
});

test('best available bait is consumed exactly once at bite and later gift upgrades do not rewrite bite snapshot',()=>{
  const h=harness({mode:'demo',saved:{settings:{demoAuto:false}}});
  h.game.simulateGift('demo:6','legend',1);const before=h.game.snapshot().players.find(p=>p.id==='demo:6');assert.equal(before.baits.legendary,1);
  h.game.forceBite('demo:6',3);let state=h.game.snapshot();assert.equal(state.encounter.bait.id,'legendary');assert.equal(state.players.find(p=>p.id==='demo:6').baits.legendary,0);const originalRod=state.encounter.rodLevel;
  h.game.simulateGift('demo:6','legend',2);state=h.game.snapshot();assert.equal(state.encounter.rodLevel,originalRod);assert.equal(state.players.find(p=>p.id==='demo:6').rodLevel,5);assert.equal(state.players.find(p=>p.id==='demo:6').baits.legendary,2);
});

test('failed big pull may break rod; free automatic repair preserves paid level and coin total',()=>{
  const h=harness({mode:'demo',saved:{settings:{demoAuto:false}}});h.game.forceBite('demo:0',3);const before=h.game.snapshot().players.find(p=>p.id==='demo:0');
  h.rolls(.999,0);h.advance(8001);let state=h.game.snapshot();const p=state.players.find(p=>p.id==='demo:0');assert.equal(state.result.broken,true);assert.ok(p.brokenUntil>h.time());assert.equal(p.coins,before.coins);assert.equal(p.rodLevel,before.rodLevel);
  h.advance(4501);assert.throws(()=>h.game.forceBite('demo:0',2),/sửa/);h.advance(8000);state=h.game.snapshot();assert.equal(state.players.find(p=>p.id==='demo:0').brokenUntil,0);assert.equal(state.players.find(p=>p.id==='demo:0').coins,before.coins);assert.ok(h.events.some(e=>e.kind==='repair'));
});

test('small and medium catches resolve ambiently without camera zoom; every catch reports name, fish, kg',()=>{
  const h=harness({mode:'demo',saved:{settings:{demoAuto:false}}});h.roll(0);
  for(const rarity of [0,1]){h.game.forceBite('demo:6',rarity);const state=h.game.snapshot();assert.equal(state.encounter,null);assert.equal(state.result,null);assert.equal(state.camera.mode,'tour');assert.ok(state.recentCatches.at(-1).fish.rarity===rarity);assert.match(state.notices.at(-1).text,/đã câu được .+ · .+ kg/);}
});

test('automatic small fish never become spotlight even when camera selection chance is 100%',()=>{
  const h=harness({mode:'demo',saved:{settings:{spotlightChance:1}}});h.roll(0);h.advance(80000);const state=h.game.snapshot();assert.equal(state.encounter,null);assert.equal(state.result,null);assert.equal(state.camera.mode,'tour');assert.ok(state.recentCatches.length>0);
});

test('automatic large fish spotlight respects random selection and post-result camera cooldown',()=>{
  const h=harness({mode:'demo',saved:{settings:{spotlightChance:1}}});h.roll(.8);h.advance(80000);assert.ok(h.game.snapshot().encounter);assert.ok(h.game.snapshot().encounter.fish.rarity>=2);
  h.roll(0);h.advance(8001);assert.ok(h.game.snapshot().result);h.advance(4501);assert.equal(h.game.snapshot().result,null);h.roll(.8);h.advance(4000);assert.equal(h.game.snapshot().encounter,null);
});

test('find camera is idle-only and has a per-player cooldown',()=>{
  const h=harness({mode:'demo',saved:{settings:{demoAuto:false}}});h.game.find('demo:6');assert.equal(h.game.snapshot().camera.playerId,'demo:6');assert.throws(()=>h.game.find('demo:7'),/bận/);h.advance(6000);assert.throws(()=>h.game.find('demo:6'),/giây/);h.game.find('demo:7');
});

test('demo and live stats remain isolated, and session reset preserves rods, bait and collection',()=>{
  const h=harness({mode:'live'});h.join();h.game.ingest({kind:'gift',eventId:'paid',user:{id:'real-user',name:'Real'},gift:{id:'7569',unitCoins:100,repeatCount:2}});
  h.game.setMode('demo');h.game.simulateGift('demo:6','legend',3);let saved=h.game.serialize();assert.equal(saved.players.length,1);assert.equal(saved.players[0].id,'real-user');assert.equal(saved.players[0].coins,200);assert.equal(saved.players[0].baits.premium,2);
  h.game.setMode('live');h.join('real-user');h.game.resetSession();saved=h.game.serialize();assert.equal(saved.players[0].coins,200);assert.equal(saved.players[0].baits.premium,2);assert.equal(saved.players[0].kg,0);assert.throws(()=>h.game.simulateGift('real-user','rose'),/DEMO/);assert.throws(()=>h.game.seed(400),/DEMO/);
  const restored=harness({mode:'live',saved});restored.join('real-user');assert.equal(restored.game.snapshot().players[0].rodLevel,3);assert.equal(restored.game.snapshot().players[0].baits.premium,2);
});

test('settings and gift-board inputs are bounded and do not apply prototype/unknown values',()=>{
  const settings=sanitizeSettings(JSON.parse('{"fightSeconds":999,"likeMaxBonus":999,"voiceName":"en-US-test","__proto__":{"polluted":true},"unknown":5}'));
  assert.equal(settings.fightSeconds,15);assert.equal(settings.likeMaxBonus,20);assert.equal(settings.voiceName,'vi-VN-NamMinhNeural');assert.equal(settings.unknown,undefined);assert.equal({}.polluted,undefined);
  const h=harness({mode:'demo'});assert.throws(()=>h.game.setGiftBoard(['unknown']),/1–10/);h.game.setGiftBoard(['rose','rose','hidden']);assert.deepEqual(h.game.snapshot().giftBoard.map(g=>g.id),['rose']);assert.throws(()=>h.game.setGiftBoard(['legend']),/1–10/);
});

test('400-player crowd has unique stable seats and bounded result history',()=>{
  const h=harness({mode:'demo'});h.game.seed(400);let state=h.game.snapshot();assert.equal(state.players.length,400);assert.equal(new Set(state.players.map(p=>p.seat)).size,400);h.roll(0);h.advance(120000);state=h.game.snapshot();assert.ok(state.recentCatches.length<=20);assert.ok(state.notices.length<=8);assert.equal(state.players.length,400);
});

test('untrusted display names remain inert text and bounded; no game command is evaluated',()=>{
  const h=harness({mode:'live'});h.join('evil','<img src=x onerror=alert(1)>');const state=h.game.snapshot();assert.equal(state.players[0].name,'<img src=x onerror=alert(1)>');h.game.ingest({kind:'chat',user:{id:'evil'},text:'__proto__'});assert.equal({}.polluted,undefined);
});
