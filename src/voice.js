import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const VOICES = ['vi-VN-NamMinhNeural', 'vi-VN-HoaiMyNeural'];
const xml = text => text.replace(/[<>&"']/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch]));
const safe = text => String(text || '').replace(/https?:\/\/\S+/gi, '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);

/** One warm socket per selected voice, sequential requests, one fresh-connection retry. */
export function createVietnameseSynthesizer({ absoluteTimeoutMs = 25000, idleTimeoutMs = 15000, makeClient = options => new MsEdgeTTS(options) } = {}) {
  const clients = new Map();
  const pending = new Map();
  let closed = false;
  const drop = voice => { const client = clients.get(voice); clients.delete(voice); try { client?.close(); } catch {} };
  async function run(text, voice, totalTimeoutMs) {
    if (closed) throw new Error('MC đã dừng.');
    const deadline = Date.now() + totalTimeoutMs;
    let lastError;
    for (let attempt = 0; attempt < 2 && !closed; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      let client = clients.get(voice);
      if (!client) { client = makeClient({ connectionTimeoutMs: Math.min(10000, remaining), synthesisTimeoutMs: idleTimeoutMs }); clients.set(voice, client); }
      let timer;
      try {
        const buffer = await Promise.race([
          (async () => {
            await client.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
            if (closed) throw new Error('MC đã dừng.');
            const { audioStream } = client.toStream(xml(text));
            const chunks = []; let length = 0;
            await new Promise((resolve, reject) => {
              audioStream.on('data', chunk => { length += chunk.length; if (length > 3e6) { reject(new Error('Giọng đọc vượt giới hạn')); audioStream.destroy(); } else chunks.push(chunk); });
              audioStream.once('end', resolve); audioStream.once('error', reject);
            });
            if (length < 256) throw new Error('Chưa nhận được âm thanh tiếng Việt');
            return Buffer.concat(chunks);
          })(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Dịch vụ giọng đọc phản hồi quá chậm')), remaining); }),
        ]);
        return buffer;
      } catch (error) {
        lastError = error; drop(voice);
      } finally { clearTimeout(timer); }
    }
    throw lastError || new Error(closed ? 'MC đã dừng.' : 'Dịch vụ giọng đọc phản hồi quá chậm');
  }
  function synthesize(text, requestedVoice, timeoutMs = absoluteTimeoutMs) {
    const voice = VOICES.includes(requestedVoice) ? requestedVoice : VOICES[0];
    const previous = pending.get(voice) || Promise.resolve();
    const job = previous.catch(() => {}).then(() => run(text, voice, timeoutMs));
    pending.set(voice, job);
    job.finally(() => { if (pending.get(voice) === job) pending.delete(voice); }).catch(() => {});
    return job;
  }
  return { synthesize, close() { closed = true; for (const voice of clients.keys()) drop(voice); } };
}

/** Standalone calls close their socket; createVoice retains its own reusable pool. */
export async function synthesizeVietnamese(text, voice, timeoutMs = 25000) {
  const service = createVietnameseSynthesizer({ absoluteTimeoutMs: timeoutMs });
  try { return await service.synthesize(text, voice); } finally { service.close(); }
}

/** Bounded MC queue. Synthesised voice is cached; playback rate/volume stay local. */
export function createVoice({ dir, onReady = () => {}, onError = () => {}, getSettings = () => ({}), synthesize, now = Date.now } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const queue = [];
  const warmQueue = [];
  const service = synthesize ? null : createVietnameseSynthesizer();
  const synthesizeLine = synthesize || service.synthesize;
  const keys = new Map();
  let busy = false;
  let closed = false;
  let seq = 0;
  let failures = 0;
  let cooldownUntil = 0;
  let lastError = '';
  const status = () => ({ state: closed ? 'closed' : busy ? 'preparing' : failures ? 'fallback' : 'ready', queued: queue.length, warming: warmQueue.length, lastError });
  const emit = (item, extra) => {
    if (closed || getSettings().voiceEnabled === false) return;
    onReady({ kind: 'voice', id: item.id, text: item.text, voice: item.voice, rate: item.rate, volume: item.volume, at: now(), ...extra });
  };
  const prune = () => {
    const files = fs.readdirSync(dir).filter(name => /^[a-f0-9]{32}\.mp3$/.test(name));
    if (files.length <= 240) return;
    const oldest = files.map(name => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => a.time - b.time).slice(0, files.length - 240);
    for (const file of oldest) { try { fs.unlinkSync(path.join(dir, file.name)); } catch {} }
  };
  async function pump() {
    if (busy || closed) return;
    busy = true;
    try {
      while ((queue.length || warmQueue.length) && !closed) {
        const item = queue.shift() || warmQueue.shift();
        if (getSettings().voiceEnabled === false || !item.warm && now() - item.at > 16000) continue;
        const filename = crypto.createHash('sha256').update(`${item.voice}|${item.text}`).digest('hex').slice(0, 32) + '.mp3';
        const target = path.join(dir, filename);
        try {
          if (!fs.existsSync(target)) {
            if (cooldownUntil > now()) throw new Error(lastError || 'Dịch vụ giọng đọc đang thử lại');
            const buffer = await synthesizeLine(item.text, item.voice);
            if (closed) break;
            fs.writeFileSync(target + '.tmp', buffer);
            fs.renameSync(target + '.tmp', target);
            prune();
          }
          failures = 0; lastError = '';
          if (!item.warm) emit(item, { status: 'ready', url: `/tts/${filename}` });
        } catch (error) {
          if (!item.warm) failures++;
          lastError = safe(error?.message || error);
          if (failures >= 2) cooldownUntil = now() + 30000;
          if (!item.warm) {
            const fallbackName = item.fallbackText ? crypto.createHash('sha256').update(`${item.voice}|${item.fallbackText}`).digest('hex').slice(0, 32) + '.mp3' : '';
            if (fallbackName && fs.existsSync(path.join(dir, fallbackName))) emit(item, { status: 'ready', url: `/tts/${fallbackName}`, audioText: item.fallbackText, fallback: true });
            else emit(item, { status: 'fallback', url: null });
            onError(lastError);
          }
        }
      }
    } finally { busy = false; }
  }
  function speak(rawText, { priority = false, key = '', warm = false, fallbackText = '' } = {}) {
    const text = safe(rawText);
    const settings = getSettings();
    if (closed || !text || settings.voiceEnabled === false) return false;
    const time = now();
    for (const [k, at] of keys) if (time - at > 60000) keys.delete(k);
    if (key && keys.has(key)) return false;
    if (!priority && !warm && queue.length >= 2) return false;
    const item = { id: `mc-${time}-${++seq}`, text, fallbackText: safe(fallbackText), voice: VOICES.includes(settings.voiceName) ? settings.voiceName : VOICES[0], rate: Number(settings.voiceRate) || 1, volume: settings.voiceVolume ?? .85, at: time, priority, warm };
    if (key) keys.set(key, time);
    if (!warm) emit(item, { status: 'preparing', url: null });
    if (warm) { if (warmQueue.length >= 12) return false; warmQueue.push(item); }
    else { if (queue.length >= 6) queue.pop(); if (priority) { const i = queue.findIndex(q => !q.priority); queue.splice(i < 0 ? queue.length : i, 0, item); } else queue.push(item); }
    void pump();
    return true;
  }
  return { speak, warm(texts) { for (const text of texts.slice(0, 12)) speak(text, { warm: true, key: `warm:${getSettings().voiceName || VOICES[0]}:${text}` }); }, close() { closed = true; queue.length = 0; warmQueue.length = 0; service?.close(); }, get status() { return status(); } };
}
