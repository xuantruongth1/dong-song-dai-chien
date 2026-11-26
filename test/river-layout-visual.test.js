import test from 'node:test';
import assert from 'node:assert/strict';
import {riverTourZ,seatZ} from '../shared/river-layout.js';

test('small-room camera stays around occupied seats rather than touring an empty downstream stretch',()=>{
  const players=Array.from({length:24},(_,seat)=>({seat,active:true}));
  const samples=Array.from({length:2000},(_,i)=>riverTourZ(players,i));
  assert.ok(Math.min(...samples)>=seatZ(23)-.1);
  assert.ok(Math.max(...samples)<=seatZ(0)+.1);
  assert.ok(Math.max(...samples)-Math.min(...samples)>30);
});
test('empty and single-angler cameras remain finite with a short scenic sweep',()=>{
  for(const players of [[],[{seat:0,active:true}],[{seat:398,active:true}]]){
    const samples=Array.from({length:200},(_,i)=>riverTourZ(players,i));
    assert.ok(samples.every(Number.isFinite));
    assert.ok(Math.max(...samples)-Math.min(...samples)<=36.1);
  }
});
