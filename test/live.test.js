import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {DirectLive,liveUsername,wireId,livePayload,connectionProblem} from '../src/direct-live.mjs';
import {createManager} from '../src/live-manager.js';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fake(){const client=new EventEmitter();client.connect=async()=>({roomId:'1234567890123456789'});client.disconnect=async()=>{client.disconnected=(client.disconnected||0)+1;};return client;}

test('V2 username parser accepts LIVE links and rejects non-TikTok URLs before connecting',()=>{
  for(const input of ['li.bae2008','@li.bae2008','https://www.tiktok.com/@li.bae2008/live'])assert.equal(liveUsername(input),'li.bae2008');
  for(const input of ['', '@a b','https://evil.example/@name/live','https://tiktok.com/elsewhere'])assert.throws(()=>liveUsername(input));
});
test('wire IDs preserve protobuf Long precision and live gift metadata without guessing a price',()=>{
  assert.equal(wireId({low:-1,high:1}),'8589934591');
  const value=livePayload({user:{id:{low:-1,high:1},nickname:'Thử'},msgId:{low:2,high:2},giftId:{low:5655,high:0},gift:{type:1,diamondCount:1},repeatEnd:'false',repeatCount:4});
  assert.equal(value.user.userId,'8589934591');assert.equal(value.msgId,'8589934594');assert.equal(value.giftId,'5655');assert.equal(value.repeatEnd,false);assert.equal(value.diamondCount,1);
  assert.equal(livePayload({giftId:999}).diamondCount,undefined);
});
test('direct LIVE distinguishes waiting from actual interaction and deduplicates gift frames by streak count',async()=>{
  const client=fake(),statuses=[],events=[],live=new DirectLive('test.live',{factory:()=>client});
  live.on('status',s=>statuses.push(s));live.on('event',e=>events.push(e));
  await live.connect();assert.equal(statuses.at(-1).state,'waiting');assert.equal(statuses.at(-1).roomId,'1234567890123456789');
  const comment={msgId:'1',user:{userId:'u'},comment:'câu'};client.emit('chat',comment);client.emit('chat',comment);
  assert.equal(events.length,1);assert.equal(statuses.at(-1).state,'connected');
  for(const count of [1,1,3])client.emit('gift',{msgId:'gift-1',giftId:5655,repeatCount:count,repeatEnd:false});
  client.emit('gift',{msgId:'gift-1',giftId:5655,repeatCount:3,repeatEnd:true});
  assert.equal(events.length,4);await live.disconnect();client.emit('chat',{msgId:'late'});assert.equal(events.length,4);assert.equal(live.timer,null);
});
test('transient failures retry and manual disconnect cancels retry without stale reconnect',async()=>{
  let attempts=0;const statuses=[];
  const live=new DirectLive('test.live',{retryMs:10,factory:()=>{const c=fake();if(++attempts===1)c.connect=async()=>{throw Error('429 too many requests');};return c;}});
  live.on('status',s=>statuses.push(s.state));await live.connect();assert.equal(statuses.at(-1),'retry');
  await pause(30);assert.equal(statuses.at(-1),'waiting');assert.equal(attempts,2);await live.disconnect();await pause(25);assert.equal(attempts,2);
});
test('signing/Business rejection stops retrying; transport silence is distinguished from quiet chat',async()=>{
  assert.equal(connectionProblem(Error('PremiumFeature requires Business plan')).retry,false);
  const c=fake();c.connect=async()=>{throw Error('401 unauthorized signing api');};
  const live=new DirectLive('test.live',{retryMs:10,factory:()=>c});const states=[];live.on('status',s=>states.push(s.state));
  await live.connect();assert.equal(states.at(-1),'error');assert.equal(live.timer,null);await live.disconnect();
  const quiet=fake();quiet.connect=async()=>{quiet.emit('websocketConnected');return {roomId:'1'};};
  const watched=new DirectLive('test.live',{factory:()=>quiet,transportTimeoutMs:20,retryMs:100});const seen=[];watched.on('status',s=>seen.push(s.state));
  await watched.connect();await pause(45);assert.equal(seen.at(-1),'retry');await watched.disconnect();
});
test('changing channel releases the previous adapter and prevents old events contaminating current room',async()=>{
  const clients=[],events=[],statuses=[];
  const manager=createManager({onStatus:s=>statuses.push(s),onEvent:e=>events.push(e),directFactory:()=>{const c=fake();clients.push(c);return c;}});
  await manager.connect('@first.live');clients[0].emit('chat',{msgId:'a',user:{userId:'1'},comment:'câu'});
  await manager.connect('https://www.tiktok.com/@second.live/live','auto');
  clients[0].emit('chat',{msgId:'late',comment:'câu'});clients[1].emit('chat',{msgId:'new',user:{userId:'2'},comment:'kéo'});
  assert.equal(clients[0].disconnected,1);assert.equal(events.length,2);assert.equal(events.at(-1).text,'kéo');assert.equal(statuses.at(-1).username,'second.live');
  await manager.stop();assert.equal(manager.status.state,'idle');
});
