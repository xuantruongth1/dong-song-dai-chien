const $ = id => document.getElementById(id);
const $$ = query => [...document.querySelectorAll(query)];
const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const fmt = value => nf.format(Number(value) || 0);
const rodLabel = name => /^cần /i.test(name || '') ? name : `Cần ${name || 'Gỗ'}`;
const titles = { live: 'Tổng quan dòng sông', test: 'Phòng kiểm thử', gifts: 'Biển quà & mồi câu', settings: 'Luật chơi & camera', voice: 'MC dẫn tự động', ranks: 'Cần thủ & thành tích' };
let enteringTestRoom=false,connectionInitialized=false;
let socket = null, retry = 750, reconnectTimer = null, state = null, catalog = [], selectedGifts = new Set(), boardInitialized = false;
let settingsInitialized = false, settingsDirty = false, voiceDirty = false, toastTimer = null, lastPlayerSignature = '', lastRankSignature = '', lastRodsSignature = '';
let lastSettingsSignature = '';
const events = [];
for (const toggle of $$('.toggle-row')) {
  const input = toggle.querySelector('input[type="checkbox"]');
  const name = toggle.querySelector('strong')?.textContent;
  if (input && name) input.setAttribute('aria-label', name);
}
const field = (id, value) => { const el = $(id); if (el && el.textContent !== String(value)) el.textContent = value; };

function toast(message, error = false) {
  if (!message) return;
  field('control-toast', String(message)); $('control-toast').classList.toggle('is-error', error); $('control-toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('control-toast').hidden = true; }, error ? 7000 : 4500);
}
function log(text) {
  if (!text) return;
  events.unshift({ at: Date.now(), text: String(text) }); if (events.length > 35) events.pop();
  const list = $('event-log'); list.replaceChildren();
  for (const e of events) { const line = document.createElement('div'); line.className = 'event-line'; const time = document.createElement('time'); time.textContent = new Date(e.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); const copy = document.createElement('span'); copy.textContent = e.text; line.append(time, copy); list.append(line); }
}
function send(command, payload = {}) {
  if (socket?.readyState !== WebSocket.OPEN) { toast('Chưa kết nối tới game. Đang thử nối lại…', true); return false; }
  socket.send(JSON.stringify({ type: 'command', command, ...payload })); return true;
}
function connectSocket() {
  clearTimeout(reconnectTimer);
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  socket.addEventListener('open', () => { retry = 750; socket.send(JSON.stringify({ type: 'hello', role: 'control' })); $('control-connection').className = 'connection-tag is-connected'; field('control-connection', '● Đã nối game'); });
  socket.addEventListener('message', ({ data }) => {
    let message; try { message = JSON.parse(data); } catch { return; }
    if (message.type === 'state') render(message.state);
    else if (message.type === 'event') handleEvent(message.event);
    else if (message.type === 'error') { enteringTestRoom=false; toast(message.message || 'Thao tác chưa thực hiện được.', true); log(message.message); }
    else if (message.type === 'ack') { if (message.message) toast(message.message); if (message.command === 'demo' && enteringTestRoom) { enteringTestRoom=false; send('settings',{values:{demoAuto:false}}); } if (message.command === 'settings') { settingsDirty = false; voiceDirty = false; settingsInitialized = false; } log(message.message); }
  });
  socket.addEventListener('close', () => { $('control-connection').className = 'connection-tag is-error'; field('control-connection', 'Đang nối lại…'); reconnectTimer = setTimeout(connectSocket, retry); retry = Math.min(10000, retry * 1.7); });
  socket.addEventListener('error', () => socket.close());
}
function handleEvent(event) {
  if (!event) return;
  const who = event.playerName || event.name || 'Cần thủ';
  const text = event.text || event.message || (event.kind === 'gift' ? `${who} vừa tặng quà.` : event.kind === 'upgrade' ? `${who} nâng cấp ${event.rodName || ''}.` : event.kind === 'catch' ? `${who} đã câu được ${event.fish?.name || 'cá'} · ${fmt(event.fish?.kg)} kg.` : event.kind === 'miss' ? `${who} vừa kéo hụt cá.` : event.kind === 'bite' ? `${who} đang kéo cá!` : event.kind === 'find' ? `Camera đang tìm ${who}.` : '');
  // A successful catch emits both a notice and its structured catch event.
  // Keep the structured entry so the owner's log shows one catch once.
  if (text && event.kind !== 'voice' && !(event.kind==='notice'&&/đã câu được/i.test(text))) log(text);
  if (event.kind === 'voice') { field('voice-status', `Đang đọc: ${event.text || ''}`); }
}
function updatePlayerSelects(s) {
  const players = s.players || [];
  const signature = players.map(p => `${p.id}:${p.name}:${p.rodName}`).join('|');
  if (signature === lastPlayerSignature) return;
  lastPlayerSignature = signature;
  for (const select of $$('.player-selector')) {
    const previous = select.value; select.replaceChildren();
    if (!players.length) { const option = new Option('Chưa có người — thêm cần thủ thử trước', ''); select.add(option); }
    for (const p of players) select.add(new Option(`${p.name} · ${rodLabel(p.rodName)}`, p.id));
    if (players.some(p => p.id === previous)) select.value = previous;
  }
}
function renderSettings(settings) {
  const signature = JSON.stringify(settings);
  if (settingsInitialized && signature === lastSettingsSignature) return;
  if (settingsInitialized && (settingsDirty || voiceDirty)) return;
  for (const input of $$('[data-setting], [data-voice-setting]')) {
    const key = input.dataset.setting || input.dataset.voiceSetting;
    if (settings[key] === undefined) continue;
    if (input.type === 'checkbox') input.checked = Boolean(settings[key]);
    else {
      const value = String(settings[key]);
      if (input.tagName === 'SELECT' && ![...input.options].some(option => option.value === value)) input.add(new Option(`Tùy chỉnh · ${value}`, value));
      input.value = value;
    }
  }
  if (!$('setting-voiceName').value) $('setting-voiceName').value = 'vi-VN-NamMinhNeural';
  if (!$('setting-voiceRate').value) $('setting-voiceRate').value = '1';
  if (settings.voiceVolume === undefined) $('setting-voiceVolume').value = '.85';
  if (settings.voiceEnabled === undefined) $('setting-voiceEnabled').checked = true;
  field('voice-volume-label', `${Math.round(Number($('setting-voiceVolume').value) * 100)}%`);
  settingsInitialized = true;
  lastSettingsSignature = signature;
}
function renderRanks(s) {
  const players = s.players || [];
  const weight = [...players].sort((a, b) => Number(b.kg) - Number(a.kg)).slice(0, 30);
  const gifts = [...players].sort((a, b) => Number(b.coins) - Number(a.coins)).slice(0, 15);
  const signature = JSON.stringify([weight.map(p => [p.id,p.name,p.rodName,p.kg,p.best,p.count]), gifts.map(p => [p.id,p.name,p.coins,p.rodName])]);
  if (signature === lastRankSignature) return;
  lastRankSignature = signature;
  field('rank-player-count', `${players.length} CẦN THỦ`);
  const row = (cells, strongIndex = 1) => { const tr = document.createElement('tr'); for (const [i, value] of cells.entries()) { const td = document.createElement('td'); if (i === strongIndex) { const strong = document.createElement('strong'); strong.textContent = value; td.append(strong); } else td.textContent = value; tr.append(td); } return tr; };
  $('weight-table').replaceChildren(...weight.map((p, i) => row([i + 1, p.name, p.rodName || 'Tre', `${fmt(p.kg)} kg`, `${fmt(p.best)} kg`, fmt(p.count)])));
  $('gift-table').replaceChildren(...gifts.map((p, i) => row([i + 1, p.name, `${fmt(p.coins)} xu`, p.rodName || 'Tre'])));
  if (!players.length) for (const id of ['weight-table', 'gift-table']) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.className = 'empty-message'; td.textContent = 'Chưa có cần thủ trong chế độ hiện tại.'; tr.append(td); $(id).append(tr); }
}
function renderRods(rods) {
  const signature = JSON.stringify(rods || []); if (signature === lastRodsSignature) return; lastRodsSignature = signature;
  $('rod-grid').replaceChildren();
  for (const [i, rod] of (rods || []).entries()) {
    const tile = document.createElement('div'); tile.className = 'rod-tile'; const level = document.createElement('span'); level.textContent = `CẤP ${i + 1}`; const name = document.createElement('strong'); name.textContent = rodLabel(rod.name); const points = document.createElement('p'); points.textContent = Number(rod.minCoins) ? `${fmt(rod.minCoins)} điểm tích lũy` : 'Miễn phí khi tham gia'; const outfit=document.createElement('small');outfit.textContent=state?.outfits?.[i]?.name||'';tile.append(level, name, points,outfit); $('rod-grid').append(tile);
  }
}
function render(s) {
  if (!s) return; state = s;
  if(!connectionInitialized&&s.connection){if(s.connection.username)$('username').value=s.connection.username;$('provider').value=s.connection.provider||'connector';connectionInitialized=true;}
  field('metric-players', fmt(s.activeCount)); field('metric-weight', fmt(s.totalKg)); field('metric-fish', fmt(s.totalCaught));
  field('source-mode', s.mode === 'demo' ? 'CHẾ ĐỘ THỬ' : s.mode === 'live' ? 'LIVE THẬT' : 'ĐANG CHỜ');
  $('demo-enabled').checked = s.mode === 'demo';
  $('test-demo-auto').checked = s.settings?.demoAuto !== false;
  field('test-room-status',s.mode==='demo'?'PHÒNG THỬ ĐANG MỞ':s.mode==='live'?'ĐANG NHẬN LIVE':'ĐÃ DỪNG');
  field('enter-test-room',s.mode==='live'?'Ngắt LIVE & mở phòng thử':'Mở phòng kiểm thử');
  $('leave-test-room').disabled=s.mode!=='demo';
  const liveLabels = { idle: 'Chưa kết nối TikTok', connecting: 'Đang kết nối…', waiting: 'Đã nối · chờ tương tác LIVE', connected: 'Đang nhận tương tác LIVE', retry: 'Đang thử kết nối lại…', offline: 'Phiên LIVE đã kết thúc', reconnecting: 'Đang thử kết nối lại…', error: 'Nguồn dữ liệu gặp lỗi' };
  field('live-status-text', liveLabels[s.live?.state] || s.live?.state || 'Chưa kết nối TikTok');
  field('live-message', s.live?.message || (s.live?.username ? `Kênh @${s.live.username} · ${s.live.provider || ''}` : 'Dùng chế độ thử để kiểm tra trước khi phát.'));
  if (!document.activeElement?.matches('#username') && !$('username').value && s.live?.username) $('username').value = s.live.username;
  const isLive = s.mode === 'live' || ['connecting', 'reconnecting', 'connected'].includes(s.live?.state);
  $('test-banner').replaceChildren(); const label = document.createElement('b'); label.textContent = isLive ? 'ĐANG DÙNG LIVE THẬT' : 'CHẾ ĐỘ THỬ'; $('test-banner').append(label, document.createTextNode(isLive ? ' · Dừng kết nối và bật chế độ thử để dùng quà giả.' : ' · Những thao tác ở đây dùng dữ liệu giả để bạn xem game.'));
  for (const id of ['send-gift','force-bite','send-chat','test-break','test-new-join']) $(id).disabled = s.mode!=='demo';
  for (const button of $$('[data-seed], [data-chat]')) button.disabled = isLive;
  for (const button of $$('[data-test-likes]')) button.disabled = isLive;
  $('test-demo-auto').disabled = isLive;
  updatePlayerSelects(s); renderSettings(s.settings || {}); renderRanks(s); renderRods(s.rods);
  if (!boardInitialized && Array.isArray(s.giftBoard)) { selectedGifts = new Set(s.giftBoard.map(g => g.id)); boardInitialized = true; renderLibrary(); }
  renderSelectedPlayer();
}
function renderSelectedPlayer() {
  if (!state) return;
  const player = state.players?.find(p => p.id === $('test-player').value);
  const details = $('test-player-details');
  if (!details) return;
  if (!player) { details.hidden = true; return; }
  details.hidden = false;
  const baits = state.baitTypes || [{id:'basic',name:'Mồi thường'},{id:'fragrant',name:'Mồi thơm'},{id:'premium',name:'Mồi cao cấp'},{id:'legendary',name:'Mồi huyền thoại'}];
  details.textContent = `${player.outfitName||'Áo vải ven sông'} · ${fmt(player.upgradePoints??player.coins)} điểm nâng cần · `+baits.map(b => `${b.name}: ${fmt(player.baits?.[b.id])}`).join(' · ');
  if (Number(player.brokenUntil) > Number(state.now)) details.textContent += ` · Cần đang tự sửa (${Math.max(1, Math.ceil((player.brokenUntil-state.now)/1000))} giây)`;
}
function renderGiftSummary() {
  field('selected-gift-count', selectedGifts.size); field('selected-page-count', Math.max(1, Math.ceil(selectedGifts.size / 3)));
  const preview = $('selected-gifts-preview'); preview.replaceChildren();
  for (const id of [...selectedGifts].slice(0, 12)) { const gift = catalog.find(g => g.id === id); if (!gift) continue; const chip = document.createElement('span'); chip.className = 'selected-gift-chip'; const icon = document.createElement('img'); icon.src = gift.icon; icon.alt = ''; const name = document.createElement('span'); name.textContent = gift.name; chip.append(icon, name); preview.append(chip); }
  if (selectedGifts.size > 12) { const more = document.createElement('span'); more.className = 'selected-gift-chip'; more.textContent = `+${selectedGifts.size - 12} món`; preview.append(more); }
}
function renderLibrary() {
  const query = $('gift-search').value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
  const gifts = catalog.filter(g=>g.coins>0&&g.coins<=10).filter(g => `${g.name} ${g.tiktokGiftId}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d').toLowerCase().includes(query));
  const list = $('gift-library'); list.replaceChildren(); field('gift-library-count', `${gifts.length} quà 1–10 xu · bộ MT`);
  for (const gift of gifts) {
    const label = document.createElement('label'); label.className = 'gift-tile';
    const input = document.createElement('input'); input.type = 'checkbox'; input.checked = selectedGifts.has(gift.id); input.setAttribute('aria-label', `Hiển thị ${gift.name}`);
    input.addEventListener('change', () => { if (input.checked) selectedGifts.add(gift.id); else selectedGifts.delete(gift.id); renderGiftSummary(); });
    const icon = document.createElement('img'); icon.src = gift.icon; icon.alt = ''; icon.loading = 'lazy';
    const name = document.createElement('strong'); name.textContent = gift.name;
    const cost = document.createElement('span'); cost.textContent = gift.coins == null ? 'Giá bị che' : `${fmt(gift.coins)} xu`;
    const id = document.createElement('small'); id.textContent = `ID ${gift.tiktokGiftId}`;
    label.append(input, icon, name, cost, id); list.append(label);
  }
  if (!gifts.length) { const empty = document.createElement('p'); empty.className = 'empty-message'; empty.textContent = 'Không tìm thấy quà phù hợp.'; list.append(empty); }
  renderGiftSummary();
}
async function loadCatalog() {
  try { const response = await fetch('/api/catalog'); if (!response.ok) throw new Error('Không tải được thư viện quà.'); const data = await response.json(); catalog = Array.isArray(data) ? data : data.gifts || []; catalog = catalog.filter(g => g.tiktokGiftId); const select = $('test-gift'); select.replaceChildren(); for (const gift of catalog) { const option = new Option(`${gift.name} · ${gift.coins == null ? 'Giá bị che' : `${fmt(gift.coins)} xu`}`, gift.id); option.disabled = gift.coins == null; select.add(option); } renderLibrary(); }
  catch (error) { toast(error.message, true); }
  renderTestGift();
}
function renderTestGift(){
  const gift=catalog.find(g=>g.id===$('test-gift').value),container=$('test-gift-preview');container.replaceChildren();if(!gift)return;
  const image=document.createElement('img');image.src=gift.icon;image.alt=gift.name;
  const copy=document.createElement('div'),name=document.createElement('strong'),details=document.createElement('span');name.textContent=gift.name;
  const count=Math.min(1000,Math.max(1,Math.floor(Number($('gift-count').value)||1)));
  const bait=gift.coins>=1000?'mồi Long Vương':gift.coins>=100?'mồi cao cấp':gift.coins>=10?'mồi thơm':'mồi thường';
  details.textContent=gift.coins==null?'Giá bị che · chưa thử cộng điểm':`${fmt(gift.coins)} xu × ${fmt(count)} = ${fmt(gift.coins*count)} điểm nâng cần · +${fmt(count)} ${bait}`;
  const id=document.createElement('small');id.textContent=`ID TikTok ${gift.tiktokGiftId} · Bộ quà Đám Cưới MT`;copy.append(name,details,id);container.append(image,copy);
}
function selectedPlayer() { const id = $('test-player').value; if (!id) { toast('Thêm cần thủ thử và chọn một người trước.', true); return null; } return id; }
function sendChat(text) { const playerId = selectedPlayer(); if (playerId) send('simulateChat', { playerId, text }); }
function settingsValues(attribute) { const values = {}; for (const input of $$(`[${attribute}]`)) { const key = attribute === 'data-setting' ? input.dataset.setting : input.dataset.voiceSetting; values[key] = input.type === 'checkbox' ? input.checked : input.dataset.valueType === 'number' ? Number(input.value) : input.value; } return values; }

for (const button of $$('[data-page]')) button.addEventListener('click', () => { for (const item of $$('[data-page]')) item.classList.toggle('active', item === button); for (const section of $$('[data-view]')) section.classList.toggle('active', section.dataset.view === button.dataset.page); field('page-title', titles[button.dataset.page]); });
$('connect-live').addEventListener('click', () => send('connect', { username: $('username').value.trim().replace(/^@/, ''), provider: $('provider').value }));
$('disconnect-live').addEventListener('click', () => send('disconnect'));
$('enter-test-room').addEventListener('click',()=>{enteringTestRoom=true;if(!send('demo',{enabled:true}))enteringTestRoom=false;});
$('leave-test-room').addEventListener('click',()=>send('demo',{enabled:false}));
$('test-gift').addEventListener('change',renderTestGift);
$('gift-count').addEventListener('input',renderTestGift);
$('demo-enabled').addEventListener('change', e => send('demo', { enabled: e.target.checked }));
$('test-demo-auto').addEventListener('change', e => send('settings', { values: { demoAuto: e.target.checked } }));
for (const button of $$('[data-test-likes]')) button.addEventListener('click', () => { const playerId = selectedPlayer(); if (playerId) send('simulateLike', { playerId, count: Number(button.dataset.testLikes) }); });
for (const button of $$('[data-seed]')) button.addEventListener('click', () => send('seed', { count: Number(button.dataset.seed) }));
$('send-gift').addEventListener('click', () => { const playerId = selectedPlayer(); const count = Math.min(1000, Math.max(1, Math.floor(Number($('gift-count').value) || 1))); if (playerId) send('simulateGift', { playerId, giftId: $('test-gift').value, count }); });
$('force-bite').addEventListener('click', () => { const playerId = selectedPlayer(); if (playerId) send('forceBite', { playerId, rarity: Number($('test-rarity').value) }); });
$('test-break').addEventListener('click',()=>{const playerId=selectedPlayer();if(playerId)send('simulateBreak',{playerId});});
$('send-chat').addEventListener('click', () => sendChat($('test-chat').value.trim()));
$('test-chat').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(e.currentTarget.value.trim()); });
for (const button of $$('[data-chat]')) button.addEventListener('click', () => sendChat(button.dataset.chat));
$('find-player').addEventListener('click', () => { const playerId = selectedPlayer(); if (playerId) send('find', { playerId }); });
$('follow-player').addEventListener('click', () => { const playerId = selectedPlayer(); if (playerId) send('camera', { mode: 'follow', playerId }); });
for (const button of $$('[data-camera]')) button.addEventListener('click', () => send('camera', { mode: button.dataset.camera }));
$('test-player').addEventListener('change', renderSelectedPlayer);
$('gift-search').addEventListener('input', renderLibrary);
$('save-gift-board').addEventListener('click', () => { if (!selectedGifts.size) { toast('Chọn ít nhất một quà giá 1–10 xu cho biển.', true); return; } send('giftBoard', { giftIds: [...selectedGifts] }); });
for (const input of $$('[data-setting]')) input.addEventListener('change', () => { settingsDirty = true; });
for (const input of $$('[data-voice-setting]')) input.addEventListener('change', () => { voiceDirty = true; });
$('save-settings').addEventListener('click', () => send('settings', { values: settingsValues('data-setting') }));
$('save-room-settings').addEventListener('click', () => send('settings', { values: settingsValues('data-setting') }));
$('save-voice').addEventListener('click', () => send('settings', { values: settingsValues('data-voice-setting') }));
$('setting-voiceVolume').addEventListener('input', e => field('voice-volume-label', `${Math.round(Number(e.target.value) * 100)}%`));
$('test-voice').addEventListener('click', () => { if (voiceDirty) send('settings', { values: settingsValues('data-voice-setting') }); send('testVoice', { text: $('voice-test-text').value.trim() }); });
$('refresh-preview').addEventListener('click', () => { $('overlay-preview').src = '/?preview'; });
$('reset-session').addEventListener('click', () => { $('reset-confirm').hidden = false; $('reset-session').hidden = true; });
$('cancel-reset').addEventListener('click', () => { $('reset-confirm').hidden = true; $('reset-session').hidden = false; });
$('confirm-reset').addEventListener('click', () => { send('resetSession'); $('reset-confirm').hidden = true; $('reset-session').hidden = false; });
connectSocket(); loadCatalog();

$('test-new-join').addEventListener('click',()=>send('simulateJoin',{name:$('test-new-name').value}));
