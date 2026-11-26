const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const fmt = value => nf.format(Number(value) || 0);
const set = (id, text) => { const el = $(id); if (el && el.textContent !== String(text)) el.textContent = text; };
let state = null;
let actualCameraMode='tour';
let giftSignature = '';
let leaderSignature = '';
let resultId = null;
let visibleHeroId = null;
let noticeId = null;
let noticeUntil = 0;
let receivedAt = 0;
let voiceUntil = 0;
let lastMode = null;
let feedSignature = '';
let ambientHero = null;
let pendingHero = null;
let nextAmbientHeroAt = 0;
const seenCatches = new Map();
const shownHeroes = new Set();
const rodLabel = name => /^cần /i.test(name || '') ? name : `Cần ${name || 'Gỗ'}`;

function elapsedNow() { return state ? Number(state.now || Date.now()) + Date.now() - receivedAt : Date.now(); }
function listLeaders(s) {
  const leaders = (s.leaders?.weight || []).slice(0, 3);
  const signature = leaders.map(p => `${p.id}:${p.name}:${p.kg}`).join('|');
  if (signature === leaderSignature) return;
  leaderSignature = signature;
  const list = $('leader-list');
  if (!list) return;
  list.replaceChildren();
  if (!leaders.length) {
    const row = document.createElement('li'); row.className = 'leader-empty'; row.textContent = 'Gõ CÂU để chiếm vị trí đầu tiên'; list.append(row);
  }
  for (const [i, p] of leaders.entries()) {
    const row = document.createElement('li');
    const rank = document.createElement('span'); rank.className = 'leader-rank'; rank.textContent = ['1', '2', '3'][i];
    const name = document.createElement('span'); name.className = 'leader-name'; name.textContent = p.name;
    const kg = document.createElement('strong'); kg.textContent = `${fmt(p.kg)} kg`;
    row.append(rank, name, kg); list.append(row);
  }
}

function renderGifts(s) {
  const board = Array.isArray(s.giftBoard) ? s.giftBoard : [];
  const pages = Math.max(1, Math.ceil(board.length / 3));
  const page = Math.floor(elapsedNow() / 8000) % pages;
  const gifts = board.slice(page * 3, page * 3 + 3);
  const signature = JSON.stringify(gifts);
  const mirror = $('gift-board');
  if (!mirror) return;
  mirror.hidden = true;
  mirror.setAttribute('aria-hidden', 'true');
  set('gift-page', `${page + 1} / ${pages}`);
  if (signature === giftSignature) return;
  giftSignature = signature;
  const rows = $('gift-rows'); rows.replaceChildren();
  if (!gifts.length) {
    const empty = document.createElement('p'); empty.className = 'waiting-copy'; empty.textContent = 'Chủ phòng đang chọn quà hiển thị'; rows.append(empty);
  }
  for (const gift of gifts) {
    const row = document.createElement('div'); row.className = 'gift-row';
    const icon = document.createElement('img'); icon.src = gift.icon || ''; icon.alt = ''; icon.width = 54; icon.height = 54;
    const details = document.createElement('div'); details.className = 'gift-details';
    const name = document.createElement('strong'); name.textContent = gift.name;
    const effect = document.createElement('span'); effect.textContent = gift.effect || (gift.coins == null ? 'Tác dụng theo quà nhận được' : `+${fmt(gift.coins)} điểm nâng cần`);
    const cost = document.createElement('b'); cost.className = 'gift-cost'; cost.textContent = gift.coins == null ? 'Giá bị che' : `${fmt(gift.coins)} xu`;
    details.append(name, effect); row.append(icon, details, cost); rows.append(row);
  }
}

function renderPlayer(s) {
  const id = s.encounter?.playerId || (s.result && elapsedNow() < s.result.until ? s.result.playerId : null) || s.camera?.playerId;
  const p = (s.players || []).find(x => x.id === id);
  const card = $('angler-card');
  if (!card) return;
  card.hidden = !p || !!s.encounter || (!!s.result && elapsedNow() < s.result.until) || !!(ambientHero && elapsedNow() < ambientHero.until);
  if (p) {
    set('angler-context', s.camera?.mode === 'follow' && !s.encounter ? 'ĐÃ TÌM THẤY CẦN THỦ' : 'CAMERA ĐANG THEO');
    set('angler-monogram', String(p.name || '?').trim().charAt(0).toUpperCase());
    set('angler-name', p.name); set('angler-stats', `${rodLabel(p.rodName)} · ${fmt(p.kg)} kg · ${fmt(p.count)} cá`);
    const baitCounts = (s.baitTypes || []).filter(b => Number(p.baits?.[b.id]) > 0).map(b => `${b.name}: ${fmt(p.baits[b.id])}`).join(' · ');
    set('angler-baits', baitCounts || 'Mồi miễn phí · sẵn sàng câu');
    if (Number(p.brokenUntil) > elapsedNow()) set('angler-stats', `GÃY CẦN · TỰ SỬA CÒN ${Math.ceil((p.brokenUntil - elapsedNow()) / 1000)} GIÂY`);
  }
  const rods = s.rods || [];
  if (!p) {
    set('rod-progress-label', '1 xu quà = 1 điểm nâng cần');
    set('rod-progress-count', 'GỖ → LONG VƯƠNG');
    $('rod-progress-fill').style.width = '100%';
    return;
  }
  const current = rods.find(r => Number(r.level) === Number(p.rodLevel)) || rods[0];
  const next = rods.find(r => Number(r.level) === Number(p.rodLevel) + 1);
  set('rod-progress-label', next ? `${p.name} → ${rodLabel(next.name)}` : `${p.name} · Cần Long Vương`);
  set('rod-progress-count', next ? `${fmt(p.upgradePoints??p.coins)} / ${fmt(next.minCoins)}` : 'CẤP TỐI ĐA');
  const min = Number(current?.minCoins) || 0;
  const ratio = next ? (Number(p.upgradePoints??p.coins) - min) / Math.max(1, Number(next.minCoins) - min) : 1;
  $('rod-progress-fill').style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
}

function renderEncounter(s) {
  const encounter = s.encounter;
  const active = !!encounter && Number(encounter.endsAt) > elapsedNow();
  $('stage')?.classList.toggle('is-fighting', active);
  if ($('fight-alert')) $('fight-alert').hidden = !active;
  if ($('fight-meter')) $('fight-meter').hidden = !active;
  if (!active) return;
  const rare = Number(encounter.fish?.rarity || 0);
  set('fight-kicker', rare >= 3 ? 'HUYỀN THOẠI ĐANG DƯỚI DÂY CÂU' : 'CẢ PHÒNG CÙNG TRỢ LỰC');
  set('fight-title', rare >= 3 ? 'CÁ KHỦNG CẮN CÂU!' : rare >= 2 ? 'CÁ LỚN CẮN CÂU!' : 'PHAO CHÌM RỒI!');
  set('fight-target', `Trợ lực cho ${encounter.playerName}${encounter.bait?.name ? ` · ${encounter.bait.name}` : ''}`);
  set('vote-player', encounter.playerName);
  set('giat-count', fmt(encounter.giat)); set('hut-count', fmt(encounter.hut));
  const chance = Number(encounter.chance) || 0;
  set('catch-chance', `Cơ hội ${Math.round(chance <= 1 ? chance * 100 : chance)}%${Number(s.roomBoost?.bonus) > 0 ? ` · ♥ +${fmt(s.roomBoost.bonus)}%` : ''}`);
  const g = Number(encounter.giat) || 0; const h = Number(encounter.hut) || 0;
  $('vote-fill').style.width = `${(g + 1) / (g + h + 2) * 100}%`;
  set('fight-clock', `${Math.max(0, Math.ceil((Number(encounter.endsAt) - elapsedNow()) / 1000))} GIÂY`);
}

function renderResult(s) {
  const now = elapsedNow();
  if (s.result?.id && Number(s.result.until) > now) shownHeroes.add(s.result.id);
  if (ambientHero && Number(ambientHero.until) <= now) { ambientHero = null; nextAmbientHeroAt = now + 8000; }
  if (!s.encounter && !(s.result && Number(s.result.until) > now) && !ambientHero && pendingHero && now >= nextAmbientHeroAt) {
    if (!shownHeroes.has(pendingHero.id) && now - Number(pendingHero.at) < 10000) {
      ambientHero = { ...pendingHero, until: now + 4000 }; shownHeroes.add(pendingHero.id);
    }
    pendingHero = null;
  }
  const result = s.result && Number(s.result.until) > now ? s.result : ambientHero;
  const visible = !!result && Number(result.until) > now && !s.encounter;
  visibleHeroId = visible ? result.id : null;
  const card = $('catch-result');
  $('stage')?.classList.toggle('is-result', visible);
  $('stage')?.classList.toggle('is-broken', visible && !!result?.broken);
  if (!card) return;
  card.hidden = !visible;
  if (!visible) return;
  if (result.id !== resultId) {
    resultId = result.id; card.classList.remove('result-enter'); void card.offsetWidth; card.classList.add('result-enter');
  }
  card.classList.toggle('is-miss', !result.success);
  const rarity = Number(result.fish?.rarity) || 0;
  card.classList.toggle('rarity-large', result.success && rarity === 2);
  card.classList.toggle('rarity-legendary', result.success && rarity >= 3);
  if ($('result-record')) $('result-record').hidden = !result.newRecord || !result.success;
  set('result-symbol', result.broken ? 'ϟ' : result.success ? rarity >= 3 ? '♛' : '✦' : '≈');
  set('result-kicker', result.broken ? 'GÃY CẦN · ĐANG TỰ SỬA' : result.success ? rarity >= 3 ? 'CHIẾN TÍCH HUYỀN THOẠI' : rarity >= 2 ? 'CHIẾN LỢI PHẨM DÒNG SÔNG' : 'KÉO LÊN THÀNH CÔNG' : 'CÁ ĐÃ THOÁT KHỎI LƯỠI CÂU');
  set('result-name', result.success ? result.fish?.name || 'Chiến lợi phẩm' : 'TIẾC QUÁ!');
  set('result-weight', result.success ? `${fmt(result.fish?.kg)} KG` : result.broken ? 'Cần sẽ được sửa miễn phí' : 'Lần sau lại kéo!');
  set('result-owner', result.success ? `Cần thủ ${result.playerName}` : `${result.playerName}, cá khỏe quá!`);
}

function ingestCatch(item) {
  if (!item?.id || !item.fish || seenCatches.has(item.id)) return;
  seenCatches.set(item.id, item);
  if (seenCatches.size > 80) seenCatches.delete(seenCatches.keys().next().value);
  if (Number(item.fish.rarity) >= 2 && !item.spotlight && !shownHeroes.has(item.id) && (!pendingHero || Number(item.fish.rarity) >= Number(pendingHero.fish.rarity))) pendingHero = item;
  if (shownHeroes.size > 150) shownHeroes.delete(shownHeroes.values().next().value);
}
function renderCatchFeed() {
  const now = elapsedNow();
  const recent = [...seenCatches.values()].filter(c => c.id !== visibleHeroId && now - Number(c.at) < 6500).sort((a,b) => Number(b.at) - Number(a.at)).slice(0,2);
  const signature = recent.map(c => c.id).join('|');
  if (signature === feedSignature) return; feedSignature = signature;
  const feed = $('catch-feed'); if (!feed) return; feed.replaceChildren();
  for (const item of recent) {
    const row = document.createElement('div'); row.className = 'catch-feed-row'; row.classList.toggle('is-big', Number(item.fish.rarity) >= 2);
    const mark = document.createElement('span'); mark.className = 'feed-fish-mark'; mark.textContent = Number(item.fish.rarity) >= 2 ? '✦' : '›';
    const copy = document.createElement('span'); const name = document.createElement('b'); name.textContent = item.playerName; const text = document.createTextNode(` đã câu được ${item.fish.name} · ${fmt(item.fish.kg)} kg`); copy.append(name,text); row.append(mark,copy); feed.append(row);
  }
}
function renderRoomBoost(s) {
  const boost = s.roomBoost || {}; const goal = Number(boost.goal) || 1000;
  set('heart-bonus', `+${fmt(boost.bonus)}% trợ lực`);
  set('heart-count', `${fmt(boost.likes60s)} / ${fmt(goal)} tim trong ${Number(boost.windowSeconds)||60} giây`);
  $('heart-fill').style.width = `${Math.min(100, Math.max(0,Number(boost.likes60s)||0)/goal*100)}%`;
}
function render(s) {
  if (!s) return;
  state = s; receivedAt = Date.now();
  if (lastMode !== s.mode) { seenCatches.clear(); shownHeroes.clear(); pendingHero = null; ambientHero = null; nextAmbientHeroAt = 0; feedSignature = ''; lastMode = s.mode; }
  for (const item of s.recentCatches || []) ingestCatch(item);
  const mode = $('mode-chip');
  if (mode) {
    mode.classList.toggle('is-demo', s.mode === 'demo'); mode.classList.toggle('is-live', s.mode === 'live');
    mode.replaceChildren(); const dot = document.createElement('i'); const modeText = document.createTextNode(s.mode === 'demo' ? ' CHẾ ĐỘ THỬ' : s.mode === 'live' ? ' LIVE' : ' SẴN SÀNG'); mode.append(dot, modeText);
  }
  const shotNames={arrival:'ĐÓN CẦN THỦ MỚI',top:'CHÀO BÁ CHỦ MỚI',vip:'GHÉ GHẾ TOP',signs:'GHÉ BIỂN CÁCH CHƠI',water:'NGẮM DÒNG NƯỚC',bank:'DẠO DỌC BỜ SÔNG',bend:'KHÚC SÔNG YÊN BÌNH',room:'CẢ PHÒNG GỌI CÁ'};
  const camera = s.encounter ? 'ĐANG THEO CÁ' : s.camera?.mode === 'follow' ? 'TÌM CẦN THỦ' : s.camera?.mode === 'wide' ? 'TOÀN CẢNH DÒNG SÔNG' : shotNames[actualCameraMode]||'CAMERA DẠO SÔNG';
  set('camera-chip', camera);
  set('active-count', fmt(s.activeCount)); set('total-weight', fmt(s.totalKg));
  const record = s.leaders?.record;
  set('record-value', record ? `${record.name} · ${fmt(record.best)} kg` : 'Chờ cần thủ đầu tiên');
  if ($('play-guide')) { $('play-guide').hidden = true; $('play-guide').setAttribute('aria-hidden', 'true'); }
  if ($('leader-panel')) $('leader-panel').hidden = !!s.encounter || s.camera?.mode === 'follow';
  listLeaders(s); renderGifts(s); renderEncounter(s); renderResult(s); renderPlayer(s); renderCatchFeed(); renderRoomBoost(s);
  const latest = s.notices?.at(-1);
  if (latest && latest.id !== noticeId && Math.abs(elapsedNow() - Number(latest.at)) < 6000) {
    noticeId = latest.id; if (!/đã câu được/i.test(latest.text || '')) showNotice(latest.text);
  }
}

function showNotice(text) {
  if (!text) return;
  set('notice-toast', String(text).slice(0, 160)); $('notice-toast').hidden = false; noticeUntil = Date.now() + 4500;
}

function event(ev) {
  if (ev?.kind === 'upgrade') showNotice(`${ev.playerName || ev.name || 'Cần thủ'} vừa nâng cấp cần${ev.rodName ? ` ${ev.rodName}` : ''}!`);
  if (ev?.kind === 'notice' && !/đã câu được/i.test(ev.text || ev.message || '')) showNotice(ev.text || ev.message);
  if (ev?.kind === 'catch') { ingestCatch(ev); renderCatchFeed(); }
  if (ev?.kind === 'voice' && ev.text) { set('voice-caption-text', ev.text); $('voice-caption').hidden = false; voiceUntil = Date.now() + Math.min(12000, Math.max(4000, String(ev.text).length * 70)); }
}

function connection(connected) { if ($('connection-ribbon')) $('connection-ribbon').hidden = !!connected; }
setInterval(() => {
  if (!state) return;
  renderGifts(state); renderEncounter(state); renderResult(state); renderPlayer(state); renderCatchFeed();
  if (noticeUntil && Date.now() > noticeUntil) { $('notice-toast').hidden = true; noticeUntil = 0; }
  if (voiceUntil && Date.now() > voiceUntil) { $('voice-caption').hidden = true; voiceUntil = 0; }
}, 200);
if (new URLSearchParams(location.search).has('safe')) $('safe-frame').hidden = false;
window.RiverHUD = { render, event, connection, camera(mode){actualCameraMode=mode;} };
