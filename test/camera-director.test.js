import test from 'node:test';
import assert from 'node:assert/strict';
import {createCameraDirector} from '../src/camera-director.js';
test('quiet river cycles through bank, bend, physical signs, VIP and water without continuous cutting',()=>{
 let time=100000;const director=createCameraDirector({now:()=>time,random:()=>.5});const kinds=[];
 assert.equal(director.tick({}),null);
 for(let i=0;i<6;i++){time+=30000;const shot=director.tick({topId:'top'});kinds.push(shot.kind);const same=director.tick({topId:'top'});assert.equal(same.startedAt,shot.startedAt);}
 assert.deepEqual(kinds,['bank','bend','signs','vip','water','bend']);
});
test('big-fish/manual-find priority interrupts ambient; stale arrivals expire and cannot interrupt fights',()=>{
 let time=100000;const director=createCameraDirector({now:()=>time});director.join('new');
 const first=director.tick({});assert.equal(first.kind,'arrival');
 assert.equal(director.tick({busy:true}),null);assert.equal(director.current,null);
 director.join('spam');time+=35000;assert.equal(director.tick({busy:true}),null);time+=1000;assert.equal(director.tick({}),null);
});
test('new TOP outranks arrival; room-heart celebration and arrival visits have cooldowns',()=>{
 let time=100000;const director=createCameraDirector({now:()=>time});director.tick({topId:'a'});director.join('new');
 let shot=director.tick({topId:'b',heartBonus:10});assert.equal(shot.kind,'top');assert.equal(shot.playerId,'b');
 time+=6000;shot=director.tick({topId:'b',heartBonus:10});assert.equal(shot.kind,'room');
 time+=6000;shot=director.tick({topId:'b',heartBonus:10});assert.equal(shot.kind,'arrival');
 director.reset();assert.equal(director.current,null);assert.equal(director.tick({topId:'b'}),null);
});
