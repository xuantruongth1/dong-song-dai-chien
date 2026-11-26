import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../src/game.js';
const catalog=[{id:'rose',tiktokGiftId:'5655',name:'Hoa hồng',coins:1,icon:'/gifts/rose.webp'}];
test('identical gift message ID can advance a combo without duplicating its final frame',()=>{
 const game=createGame({mode:'live',catalog});
 const gift=(count,end=false)=>({kind:'gift',eventId:'same-tiktok-id',user:{id:'real',name:'Thử'},gift:{id:'5655',unitCoins:1,repeatCount:count,repeatEnd:end,streakable:true,groupId:'combo-1'}});
 for(const event of [gift(1),gift(3),gift(3,true),gift(3,true)])game.ingest(event);
 assert.equal(game.snapshot().players[0].coins,3);assert.equal(game.snapshot().players[0].baits.basic,3);
 game.ingest({kind:'like',eventId:'same-tiktok-id',user:{id:'real'},likeCount:100});assert.equal(game.snapshot().roomBoost.likes60s,100);
});
test('test-room broken rod automatically repairs, preserves inventory and cannot affect real data',()=>{
 let clock=100000;const events=[];const game=createGame({mode:'demo',catalog,now:()=>clock,onEvent:e=>events.push(e),saved:{settings:{demoAuto:false,repairSeconds:3}}});
 const before=game.snapshot().players.find(p=>p.id==='demo:0');game.simulateBreak('demo:0');
 assert.equal(game.snapshot().players.find(p=>p.id==='demo:0').brokenUntil,clock+3000);assert.throws(()=>game.forceBite('demo:0',2),/sửa/);
 clock+=3001;game.tick();const after=game.snapshot().players.find(p=>p.id==='demo:0');
 assert.equal(after.brokenUntil,0);assert.equal(after.coins,before.coins);assert.deepEqual(after.baits,before.baits);assert.ok(events.some(e=>e.kind==='repair'));
 game.setMode('live');assert.throws(()=>game.simulateBreak('demo:0'),/DEMO/);assert.equal(game.serialize().players.length,0);
});

test('zero message IDs do not discard independent likes and manual test players never expire',()=>{
 let clock=100000;const live=createGame({mode:'live',catalog,now:()=>clock});
 for(let i=0;i<3;i++)live.ingest({kind:'like',eventId:'0',user:{id:'viewer'},likeCount:100});assert.equal(live.snapshot().roomBoost.likes60s,300);
 const demo=createGame({mode:'demo',catalog,now:()=>clock,saved:{settings:{demoAuto:false}}});
 clock+=600000;demo.tick();assert.equal(demo.snapshot().activeCount,24);assert.equal(demo.snapshot().encounter,null);
});
