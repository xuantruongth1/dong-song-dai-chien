import './hud.js';
import { createRiverScene } from './scene.js';

const canvas = document.getElementById('river');
const stage = document.getElementById('stage');
const hud = window.RiverHUD;
let scene;
let snapshot = null;
let receivedAt = 0;
let socket;
let retryMs = 600;
let reconnect;
let closed = false;
let frames = 0;
let fps = 0;
let lastMeasure = performance.now();
let graphicsQuality;
const query = new URLSearchParams(location.search);
const previewMuted = query.has('mute') || query.has('preview');

const mc = {
  queue: [], current: null, busy: false, blocked: false, seen: new Set(),
  enabled: !previewMuted,
  button: null,
  hint() {
    if (this.button) return;
    const button = document.createElement('button');
    button.textContent = '♫ BẬT TIẾNG MC';
    button.setAttribute('aria-label', 'Bật tiếng MC tự động');
    Object.assign(button.style, { position: 'absolute', left: '100px', top: '333px', padding: '8px 13px', border: '1px solid #b89554', borderRadius: '6px', background: '#281d15ed', color: '#ffe1a6', font: '700 21px system-ui', cursor: 'pointer', pointerEvents: 'auto', zIndex: '100' });
    button.addEventListener('click', () => { this.blocked = false; this.button?.remove(); this.button = null; audio.unlock(); void this.pump(); });
    stage.append(button); this.button = button;
  },
  stop() {
    this.queue.length = 0;
    if (this.current instanceof Audio) { this.current.pause(); this.current.dispatchEvent(new Event('ended')); }
    window.speechSynthesis?.cancel();
    this.current = null; this.busy = false;
    this.button?.remove(); this.button = null;
  },
  enqueue(event) {
    if (!this.enabled || event.status === 'preparing' || this.seen.has(event.id)) return;
    this.seen.add(event.id);
    if (this.seen.size > 100) this.seen.delete(this.seen.values().next().value);
    if (this.queue.length >= 3) this.queue.shift();
    this.queue.push(event);
    void this.pump();
  },
  async pump() {
    if (this.busy || this.blocked || !this.enabled) return;
    const item = this.queue.shift();
    if (!item) return;
    this.busy = true;
    try {
      if (item.url && /^\/tts\/[a-f0-9]{32}\.mp3$/.test(item.url)) {
        const clip = new Audio(item.url);
        clip.volume = Math.max(0, Math.min(1, item.volume ?? .85));
        clip.playbackRate = Math.max(.6, Math.min(1.5, item.rate || 1));
        this.current = clip;
        clip.addEventListener('playing', () => { canvas.dataset.mcPlayed = item.id; }, { once: true });
        clip.addEventListener('ended', () => { canvas.dataset.mcCompleted = item.id; }, { once: true });
        const done = new Promise(resolve => { clip.addEventListener('ended', resolve, { once: true }); clip.addEventListener('error', resolve, { once: true }); });
        try { await clip.play(); await done; }
        catch (error) {
          if (error.name === 'NotAllowedError') { this.queue.unshift(item); this.blocked = true; this.hint(); }
          else console.warn('[MC audio]', error.message);
        }
      } else if (window.speechSynthesis) {
        const voices = window.speechSynthesis.getVoices().filter(v => /^vi[-_]/i.test(v.lang));
        const voice = voices.find(v => item.voice?.includes('HoaiMy') ? /hoai|female|an /i.test(v.name) : /nam|minh|male/i.test(v.name)) || voices[0];
        if (voice) {
          const line = new SpeechSynthesisUtterance(item.text);
          line.voice = voice; line.lang = 'vi-VN'; line.rate = item.rate || 1; line.volume = item.volume ?? .85;
          this.current = line;
          await new Promise(resolve => { line.onend = resolve; line.onerror = resolve; window.speechSynthesis.speak(line); });
        } else console.warn('[MC] Dịch vụ giọng đọc chưa sẵn sàng; máy chưa có giọng tiếng Việt dự phòng.');
      }
    } finally { this.current = null; this.busy = false; if (this.queue.length && !this.blocked) void this.pump(); }
  },
};

function reportError(error) {
  console.error('[Dòng sông]', error);
  let box = document.getElementById('render-error');
  if (!box) {
    box = document.createElement('div');
    box.id = 'render-error';
    Object.assign(box.style, { position: 'absolute', top: '650px', left: '120px', right: '120px', padding: '32px', color: '#fff', background: '#17352fec', border: '2px solid #d4ad62', borderRadius: '24px', font: '28px/1.5 system-ui', zIndex: '99' });
    stage.append(box);
  }
  box.textContent = 'Chưa dựng được cảnh 3D. Hãy mở bằng Chrome/Edge mới và bật tăng tốc đồ họa. ' + String(error?.message || error).slice(0, 120);
}

try { scene = createRiverScene(canvas); } catch (error) { reportError(error); }

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const scale = Math.min(width / 1080, height / 1920);
  Object.assign(stage.style, { position: 'absolute', left: '50%', top: '50%', width: '1080px', height: '1920px', transformOrigin: 'center center', transform: `translate(-50%, -50%) scale(${scale})` });
  scene?.resize(width, height);
}
window.addEventListener('resize', resize, { passive: true });
resize();

const audio = {
  context: null,
  enabled: !previewMuted,
  last: 0,
  unlock() {
    if (!this.enabled) return;
    try {
      this.context ||= new (window.AudioContext || window.webkitAudioContext)();
      this.context.resume().catch(() => {});
    } catch { /* Scene stays playable when audio is unavailable. */ }
  },
  tone(frequency, start, duration, volume = 0.06) {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, ctx.currentTime + start);
    gain.gain.setValueAtTime(0, ctx.currentTime + start);
    gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + start);
    osc.stop(ctx.currentTime + start + duration + 0.03);
  },
  splash(size = 1) {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') return;
    const duration = .5 + Math.min(3, size) * .12;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < samples.length; i++) { low = (low + Math.random() * .16 - .08) / 1.06; samples[i] = low * 4 + (Math.random() * 2 - 1) * .16; }
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.setValueAtTime(2200, ctx.currentTime); filter.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + duration);
    const gain = ctx.createGain(); const volume = mc.busy ? .025 : .06;
    gain.gain.setValueAtTime(.001, ctx.currentTime); gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + .035); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(ctx.destination); source.start(); source.stop(ctx.currentTime + duration);
  },
  event(event) {
    if (!['catch', 'bite', 'miss', 'upgrade', 'break'].includes(event.kind)) return;
    if (['catch', 'miss', 'break'].includes(event.kind) && !event.spotlight) return;
    if (!this.enabled || Date.now() - this.last < 600) return;
    this.last = Date.now();
    if (['catch', 'bite', 'miss'].includes(event.kind)) this.splash(Number(event.fish?.rarity) || 1);
    if (event.kind === 'catch') [523, 659, 784, 1047].forEach((n, i) => this.tone(n, i * 0.11, 0.45));
    else if (event.kind === 'bite') [392, 523].forEach((n, i) => this.tone(n, i * 0.16, 0.3));
    else if (event.kind === 'upgrade') [659, 784, 988].forEach((n, i) => this.tone(n, i * 0.13, 0.5));
    else if (event.kind === 'miss') [330, 247].forEach((n, i) => this.tone(n, i * 0.17, 0.35, 0.035));
    else if (event.kind === 'break') [900, 180, 75].forEach((n, i) => this.tone(n, i * 0.055, 0.12, .1));
  },
};
window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });
window.addEventListener('keydown', () => audio.unlock());

function connect() {
  if (closed) return;
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
  socket.addEventListener('open', () => {
    retryMs = 600;
    hud?.connection(true);
    socket.send(JSON.stringify({ type: 'hello', role: 'overlay' }));
  });
  socket.addEventListener('message', ({ data }) => {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === 'state' && message.state) {
      if (snapshot && snapshot.mode !== message.state.mode) mc.stop();
      snapshot = message.state;
      canvas.setAttribute('aria-description', `Gõ CÂU để vào bến, KÉO để giúp, HỤT để phá, TÌM TÔI để gọi máy quay. Biển quà cắm ven bờ: ${(snapshot.giftBoard || []).map(g => `${g.name}, ${g.coins == null ? 'giá bị che' : `${g.coins} xu`}, ${g.effect || ''}`).join('; ')}`);
      if (snapshot.settings?.quality !== graphicsQuality) { graphicsQuality = snapshot.settings?.quality; scene?.setQuality?.(graphicsQuality); }
      mc.enabled = !previewMuted && snapshot.settings?.voiceEnabled !== false;
      if (!mc.enabled && mc.busy) mc.stop();
      receivedAt = performance.now();
      try { scene?.update(snapshot); } catch (error) { reportError(error); }
      hud?.render(snapshot);
    } else if (message.type === 'event' && message.event) {
      hud?.event(message.event);
      scene?.event?.(message.event);
      audio.event(message.event);
      if (message.event.kind === 'voice') mc.enqueue(message.event);
    }
  });
  socket.addEventListener('close', () => {
    hud?.connection(false);
    clearTimeout(reconnect);
    reconnect = setTimeout(connect, retryMs);
    retryMs = Math.min(10000, retryMs * 1.7);
  });
  socket.addEventListener('error', () => socket.close());
}
connect();

let previous = performance.now();
const started = previous;
let lastPaint = previous;
function frame(time) {
  if (closed) return;
  requestAnimationFrame(frame);
  if (time - lastPaint < 1000 / 30 - 1) return;
  const dt = Math.min(0.1, Math.max(0, (time - previous) / 1000));
  previous = time;
  lastPaint = time;
  if (scene) {
    try { scene.tick(dt, (time - started) / 1000); } catch (error) { reportError(error); scene.dispose?.(); scene = null; }
  }
  frames++;
  if (time - lastMeasure >= 2000) {
    fps = Math.round(frames * 1000 / (time - lastMeasure)); frames = 0; lastMeasure = time;
    canvas.dataset.fps = String(fps);
    hud?.camera?.(scene?.getCameraMode?.()||'tour');
    canvas.dataset.scene = JSON.stringify(scene?.getDebug?.() || {});
    canvas.dataset.mc = JSON.stringify({ enabled: mc.enabled, blocked: mc.blocked, queued: mc.queue.length, speaking: mc.busy });
  }
}
requestAnimationFrame(frame);

const clock = setInterval(() => {
  if (snapshot && document.visibilityState === 'visible') hud?.render({ ...snapshot, now: snapshot.now + performance.now() - receivedAt });
}, 250);

window.RiverApp = {
  get state() { return snapshot; },
  get debug() { return { connected: socket?.readyState === WebSocket.OPEN, fps, players: snapshot?.players?.length || 0, graphics: scene?.getDebug?.() || null }; },
  get mc() { return { enabled: mc.enabled, blocked: mc.blocked, queued: mc.queue.length, speaking: mc.busy }; },
};
window.addEventListener('pagehide', () => {
  closed = true;
  clearTimeout(reconnect);
  clearInterval(clock);
  socket?.close();
  mc.stop();
  scene?.dispose?.();
}, { once: true });
