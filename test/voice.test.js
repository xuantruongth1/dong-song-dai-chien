import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createVoice, createVietnameseSynthesizer } from '../src/voice.js';

const until = async predicate => { for (let i = 0; i < 80; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } throw new Error('MC timeout'); };

test('MC caches audio, deduplicates events and retains selected voice/rate/volume', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-mc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const output = []; let calls = 0;
  const voice = createVoice({ dir, getSettings: () => ({ voiceName: 'vi-VN-HoaiMyNeural', voiceRate: .9, voiceVolume: .65 }), onReady: event => output.push(event), synthesize: async () => { calls++; return Buffer.alloc(1024, 3); } });
  t.after(() => voice.close());
  assert.equal(voice.speak('Kéo để giúp, hụt để phá!', { key: 'bite-1' }), true);
  assert.equal(voice.speak('Kéo để giúp, hụt để phá!', { key: 'bite-1' }), false);
  await until(() => output.some(e => e.status === 'ready'));
  voice.speak('Kéo để giúp, hụt để phá!', { key: 'bite-2' });
  await until(() => output.filter(e => e.status === 'ready').length === 2);
  assert.equal(calls, 1);
  const ready = output.filter(e => e.status === 'ready');
  assert.equal(ready[0].voice, 'vi-VN-HoaiMyNeural');
  assert.equal(ready[0].rate, .9); assert.equal(ready[0].volume, .65);
  assert.match(ready[0].url, /^\/tts\/[a-f0-9]{32}\.mp3$/);
});

test('MC service failure emits Vietnamese fallback without changing chosen settings', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-mc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const output = []; const settings = { voiceName: 'vi-VN-NamMinhNeural', voiceEnabled: true };
  const voice = createVoice({ dir, getSettings: () => settings, onReady: event => output.push(event), synthesize: async () => { throw new Error('offline'); } });
  t.after(() => voice.close());
  voice.speak('Cá lớn cắn câu!');
  await until(() => output.some(e => e.status === 'fallback'));
  assert.equal(settings.voiceName, 'vi-VN-NamMinhNeural');
  assert.equal(output.find(e => e.status === 'fallback').url, null);
  assert.equal(voice.status.lastError, 'offline');
});

test('turning MC off while synthesizing prevents late audio', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-mc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = { voiceEnabled: true }; const output = []; let finish;
  const voice = createVoice({ dir, getSettings: () => settings, onReady: event => output.push(event), synthesize: () => new Promise(resolve => { finish = resolve; }) });
  t.after(() => voice.close());
  voice.speak('Cá lớn cắn câu!');
  settings.voiceEnabled = false;
  finish(Buffer.alloc(500));
  await until(() => voice.status.state !== 'preparing');
  assert.equal(output.filter(e => e.status === 'ready').length, 0);
});

test('MC synthesis retries a truncated socket once, reuses healthy voice connection and closes the pool',async()=>{
  const options=[];let made=0,closed=0;
  const service=createVietnameseSynthesizer({makeClient:config=>{options.push(config);const id=++made;return {async setMetadata(){},toStream(){return {audioStream:id===1?new Readable({read(){this.destroy(new Error('no turn.end'));}}):Readable.from([Buffer.alloc(1024)])};},close(){closed++;}};}});
  assert.equal((await service.synthesize('Cá lớn','vi-VN-NamMinhNeural')).length,1024);
  assert.equal((await service.synthesize('Kéo giúp nào','vi-VN-NamMinhNeural')).length,1024);
  assert.equal(made,2);assert.equal(closed,1);assert.equal(options[0].synthesisTimeoutMs,15000);assert.equal(options[0].connectionTimeoutMs,10000);
  service.close();assert.equal(closed,2);await assert.rejects(service.synthesize('Đã đóng','vi-VN-NamMinhNeural'),/đã dừng/);
});

test('warm jobs survive age limit while urgent commentary jumps ahead of pending warm jobs',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'river-mc-warm-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let time=100000,release;const calls=[],output=[];
  const voice=createVoice({dir,now:()=>time,onReady:event=>output.push(event),synthesize:async text=>{calls.push(text);if(calls.length===1)await new Promise(resolve=>{release=resolve;});return Buffer.alloc(1024);}});t.after(()=>voice.close());
  voice.warm(['warm one','warm two','warm three']);time+=30000;voice.speak('urgent live event',{priority:true});release();
  await until(()=>calls.length===4&&voice.status.state!=='preparing');assert.deepEqual(calls,['warm one','urgent live event','warm two','warm three']);assert.equal(output.filter(e=>e.status==='ready').length,1);
});

test('failed named commentary plays cached generic audio in the exact selected voice',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'river-mc-fallback-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const output=[],settings={voiceName:'vi-VN-HoaiMyNeural',voiceRate:.9,voiceVolume:.7};
  const voice=createVoice({dir,getSettings:()=>settings,onReady:event=>output.push(event),synthesize:async text=>{if(text==='Chúc mừng cần thủ!')return Buffer.alloc(1024);throw Error('upstream close');}});t.after(()=>voice.close());
  voice.warm(['Chúc mừng cần thủ!']);await until(()=>voice.status.state!=='preparing');
  voice.speak('Chúc mừng Nam vừa câu được cá chép!',{fallbackText:'Chúc mừng cần thủ!'});
  await until(()=>output.some(e=>e.status==='ready'));
  const event=output.find(e=>e.status==='ready');assert.equal(event.text,'Chúc mừng Nam vừa câu được cá chép!');assert.equal(event.audioText,'Chúc mừng cần thủ!');assert.equal(event.fallback,true);assert.equal(event.voice,settings.voiceName);assert.equal(event.rate,.9);assert.match(event.url,/\.mp3$/);assert.equal(output.some(e=>e.status==='fallback'),false);
});
