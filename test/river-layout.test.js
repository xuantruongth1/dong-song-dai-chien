import test from 'node:test';
import assert from 'node:assert/strict';
import {seatZ,riverTourZ,nearestRiverPlayers} from '../shared/river-layout.js';
test('400 river seats remain distinct along both banks; camera tour reaches the occupied far bank',()=>{
 const players=Array.from({length:400},(_,seat)=>({id:String(seat),seat,active:true}));
 assert.equal(new Set(players.map(p=>`${p.seat%2}:${seatZ(p.seat)}`)).size,400);
 assert.ok(seatZ(399)>-850);assert.ok(seatZ(399)<-600);
 const tour=Array.from({length:1500},(_,time)=>riverTourZ(players,time));assert.ok(Math.min(...tour)<-630);assert.ok(Math.max(...tour)>60);
 const close=nearestRiverPlayers(players,seatZ(390),28,['0']);assert.equal(close.length,28);assert.ok(close.some(p=>p.id==='390'));assert.ok(close.some(p=>p.id==='0'));assert.ok(close.some(p=>p.seat>370));
});
