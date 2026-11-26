import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../src/game.js';
import {FISH,OUTFITS,RODS,fishingTempo,baitProbabilities,topSeatBonus} from '../shared/rules.js';
import {createWelcomePicker,WELCOME_TEMPLATES} from '../src/welcome.js';
const catalog=[{id:'rose',tiktokGiftId:'5655',name:'Hoa hồng',coins:1},{id:'rosa',tiktokGiftId:'8913',name:'Rosa',coins:10},{id:'big',tiktokGiftId:'1234567',name:'Quà kiểm thử',coins:1000}];
test('new angler starts with wooden rod; likes upgrade rod/outfit without creating gift coins, capped per minute',()=>{
 let clock=100000;const game=createGame({mode:'live',catalog,now:()=>clock});
 const user={id:'new',name:'Bạn mới'};game.ingest({kind:'chat',user,text:'câu'});
 let p=game.snapshot().players[0];assert.equal(p.rodName,'Cần Gỗ');assert.equal(p.outfitLevel,0);
 game.ingest({kind:'like',user,likeCount:199});p=game.snapshot().players[0];assert.equal(p.activityPoints,9);assert.equal(p.rodLevel,0);
 game.ingest({kind:'like',user,likeCount:1});p=game.snapshot().players[0];assert.equal(p.rodLevel,1);assert.equal(p.outfitName,OUTFITS[1].name);assert.equal(p.coins,0);
 game.ingest({kind:'like',user,likeCount:20000});assert.equal(game.snapshot().players[0].activityPoints,10);
 clock+=60001;game.ingest({kind:'like',user,likeCount:20});assert.equal(game.snapshot().players[0].activityPoints,11);
 game.ingest({kind:'gift',user,gift:{id:'5655',repeatCount:39,unitCoins:1}});p=game.snapshot().players[0];assert.equal(p.coins,39);assert.equal(p.upgradePoints,50);assert.equal(p.outfitLevel,2);assert.equal(p.baits.basic,39);
 const saved=game.serialize();assert.equal(saved.players[0].activityPoints,11);
 const resumed=createGame({mode:'live',catalog,saved,now:()=>clock});resumed.ingest({kind:'chat',user,text:'câu'});assert.equal(resumed.snapshot().players[0].outfitLevel,2);
});
test('fast fishing shifts odds to small fish and gear/bait reduce waiting and pull time',()=>{
 const fast=baitProbabilities(3,'basic','fast'),big=baitProbabilities(3,'basic','big');assert.ok(fast[0]>big[0]);assert.ok(big[2]+big[3]>fast[2]+fast[3]);
 assert.ok(fishingTempo(5,'legendary','fast')<fishingTempo(0,'basic','balanced'));
 let clock=100000;const game=createGame({mode:'demo',catalog,now:()=>clock,random:()=>.25,saved:{settings:{demoAuto:false}}});
 game.simulateChat('demo:7','câu nhanh');assert.equal(game.snapshot().players.find(p=>p.id==='demo:7').style,'fast');
 game.forceBite('demo:7',2);const slowTime=game.snapshot().encounter.endsAt-clock;clock+=20000;game.tick();clock+=5000;game.tick();
 game.simulateGift('demo:6','big',3);game.simulateChat('demo:6','câu nhanh');game.forceBite('demo:6',2);
 assert.ok(game.snapshot().encounter.endsAt-clock<slowTime);assert.ok(game.snapshot().encounter.endsAt-clock>=5000);
});
test('catches award activity points while gift accounting stays unchanged; live cannot invoke test join',()=>{
 const game=createGame({mode:'demo',catalog,random:()=>0,saved:{settings:{demoAuto:false}}});const before=game.snapshot().players.find(p=>p.id==='demo:7');
 game.forceBite('demo:7',0);const after=game.snapshot().players.find(p=>p.id==='demo:7');assert.equal(after.activityPoints,before.activityPoints+1);assert.equal(after.coins,before.coins);
 game.simulateJoin('Bạn vừa tới');assert.ok(game.snapshot().players.some(p=>p.name==='Bạn vừa tới'&&p.rodLevel===0));
 game.setMode('live');assert.throws(()=>game.simulateJoin('Sai phòng'),/DEMO/);
});
test('TOP pavilion advantages are +8/+5/+3, resolve ties consistently and are captured at bite',()=>{
 const players=[10,8,6,4].map((kg,seat)=>({id:String(seat),seat,kg,best:1,active:true}));
 assert.deepEqual(players.map(p=>topSeatBonus(p,players).bonus),[8,5,3,0]);
 assert.equal(topSeatBonus({...players[0],kg:0},players).bonus,0);
 const game=createGame({mode:'demo',catalog,saved:{settings:{demoAuto:false}}});game.forceBite('demo:0',2);let e=game.snapshot().encounter;assert.equal(e.topBonus,8);
 game.simulateChat('demo:1','kéo');e=game.snapshot().encounter;assert.equal(e.topBonus,8);assert.ok(e.chance<=95);
});
test('TOP catch bonus survives snapshots, timer updates and votes until the actual catch result',()=>{
 let clock=1000000;
 const game=createGame({mode:'demo',catalog,now:()=>clock,random:()=>.75,saved:{settings:{demoAuto:false}}});
 game.forceBite('demo:0',2);
 assert.equal(game.snapshot().encounter.chance,79);
 clock+=100;game.tick();assert.equal(game.snapshot().encounter.chance,79);
 game.simulateChat('demo:1','kéo');assert.equal(game.snapshot().encounter.chance,80.82);
 clock+=100;game.tick();assert.equal(game.snapshot().encounter.chance,80.82);
 clock=game.snapshot().encounter.endsAt;game.tick();
 assert.equal(game.snapshot().result.success,true,'75% roll wins only when the reserved TOP bonus remains in the final chance');
});
test('real fish ranges exclude mythical names and oversized ordinary fish; cheap signs omit expensive/unknown gifts',()=>{
 assert.ok(FISH.every(f=>f.species&&f.minKg>0&&f.maxKg>=f.minKg&&f.maxKg<=150&&f.maxCm>0));
 assert.ok(FISH.find(f=>f.id==='ro').maxKg<=.4);assert.ok(FISH.find(f=>f.id==='long-tong').maxKg<=.1);assert.ok(FISH.find(f=>f.id==='chep').maxKg<=4);
 assert.ok(FISH.every(f=>!/^Thủy Quái$|Long Vương|Ngân Long|Hoàng Kim/.test(f.name)));
 for(const rod of RODS)assert.ok(rod.probabilities[3]<=1.5);
 const game=createGame({catalog,saved:{giftBoard:['big','rose','rosa']}});assert.deepEqual(game.snapshot().giftBoard.map(g=>g.id),['rose','rosa']);
 assert.throws(()=>game.setGiftBoard(['big']),/1–10/);
 const fallback=createGame({catalog:[catalog[2],{id:'hidden',tiktokGiftId:'9999',coins:null},...catalog.slice(0,2)]});
 assert.deepEqual(fallback.snapshot().giftBoard.map(g=>g.id),['rose','rosa']);
 assert.deepEqual(createGame({catalog:[catalog[2]]}).snapshot().giftBoard,[]);
});
test('MC welcome bag uses every line before repeating, including the cycle boundary',()=>{
 const pick=createWelcomePicker(()=>.37),first=Array.from({length:WELCOME_TEMPLATES.length},()=>pick('Bảo Anh'));
 assert.equal(new Set(first).size,WELCOME_TEMPLATES.length);assert.ok(first.every(line=>line.includes('Bảo Anh')));assert.notEqual(pick('Bảo Anh'),first.at(-1));
});
