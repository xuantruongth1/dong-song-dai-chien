import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer,WebSocket} from 'ws';
import {createGame} from './game.js';
import {createManager} from './live-manager.js';
import {liveUsername} from './direct-live.mjs';
import {createWelcomePicker} from './welcome.js';
import {cleanText} from '../shared/rules.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg','.woff2':'font/woff2','.glb':'model/gltf-binary'};
export const MC_LINES=Object.freeze({
  bite:'Cá lớn cắn câu! Cả phòng gõ kéo để giúp, hụt để phá nào!',
  miss:'Ôi, cá chạy mất rồi! Chuẩn bị lượt tiếp theo nào!',
  break:'Cần câu đang được sửa miễn phí. Mọi người tiếp tục thả tim nhé!',
  catch:'Chúc mừng cần thủ đã câu được cá! Cả phòng tiếp tục thả tim và gõ kéo để giúp các cần thủ nhé.',
  upgrade:'Cần câu đã được nâng cấp! Chúc cả phòng câu được cá lớn!',
  find:'Máy quay đã tìm thấy cần thủ! Cả phòng tiếp tục thả tim và gõ kéo để giúp các cần thủ nhé.',
  join:'Chào mừng cần thủ mới đã ra câu! Chúc bạn câu được cá lớn!',
});
const isInside=(target,base)=>target===base||target.startsWith(base+path.sep);
const readJson=(file,fallback={})=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}};

export async function createApp({port=Number(process.env.PORT)||3969,dataDir=process.env.KIT_DATA_DIR||path.join(ROOT,'data'),catalogPath=fs.existsSync(path.join(ROOT,'resources/gifts/catalog.json'))?path.join(ROOT,'resources/gifts/catalog.json'):path.resolve(ROOT,'../shared/tiktok-gift-icons/catalog.json'),autoTick=true,gameOptions={},onGameEvent=()=>{}}={}){
  const DATA=path.resolve(dataDir),PUBLIC=path.join(ROOT,'public');
  const catalogRoot=path.dirname(catalogPath),rawCatalog=readJson(catalogPath,{icons:[]});
  const giftFiles=new Map();
  const catalog=(rawCatalog.icons||[]).filter(g=>/^[a-z0-9-]+$/.test(g.id||'')&&/^\d+$/.test(String(g.tiktokGiftId||''))).map(g=>{
    const img=path.resolve(catalogRoot,g.transparentFile||g.file||'');
    if(isInside(img,catalogRoot)&&fs.existsSync(img))giftFiles.set(g.id,img);
    return {id:g.id,tiktokGiftId:String(g.tiktokGiftId),name:cleanText(g.name,80),coins:typeof g.coins==='number'&&Number.isFinite(g.coins)&&g.coins>=0?g.coins:null,icon:`/gifts/${g.id}.webp`};
  });
  const saveFile=path.join(DATA,'river-live.json');
  const loaded=readJson(saveFile);
  const saved=loaded&&typeof loaded==='object'&&!Array.isArray(loaded)?loaded:{};
  let connectionPrefs={username:'',provider:'connector'},connectionDirty=false;
  try{if(saved.connection?.username)connectionPrefs={username:liveUsername(saved.connection.username),provider:saved.connection.provider==='tikfinity'?'tikfinity':'connector'};}catch{}
  let wss,voice=null,closed=false,lastGuideAt=Date.now(),lastMCAt=0,writeFailure='',welcomes=[];
  const welcomeLine=createWelcomePicker();
  const send=(ws,data)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));};
  const broadcast=data=>{if(wss)for(const ws of wss.clients)send(ws,data);};
  const broadcastEvent=event=>broadcast({type:'event',event});
  const mcEvent=event=>{
    if(!voice||!game.settings.voiceEnabled)return;
    if(event.kind==='join'){welcomes.push({id:event.playerId,name:event.playerName,at:Date.now()});welcomes=welcomes.slice(-5);return;}
    let text='',priority=false;
    const fallbackText=MC_LINES[event.kind]||'';
    if(event.kind==='bite'){text=MC_LINES.bite;priority=true;}
    else if(event.kind==='catch'&&event.spotlight){text=`Chúc mừng ${event.playerName}! ${event.fish.name}, nặng ${event.fish.kg.toLocaleString('vi-VN')} ký!`;priority=true;}
    else if(event.kind==='miss'&&event.spotlight){text=MC_LINES.miss;priority=true;}
    else if(event.kind==='break'&&event.spotlight){text=MC_LINES.break;priority=true;}
    else if(event.kind==='upgrade'){text=`Chúc mừng ${event.playerName} vừa nâng lên ${event.rodName}${event.outfitName?' và nhận bộ '+event.outfitName:''}!`;priority=true;}
    else if(event.kind==='find')text=`Đã tìm thấy ${event.playerName}! Đây là bến câu của bạn.`;
    if(text&&(priority||Date.now()-lastMCAt>=game.settings.voiceCooldownSeconds*1000)){lastMCAt=Date.now();voice.speak(text,{priority,fallbackText,key:`${event.kind}:${event.playerId||''}:${event.id||event.at}`});}
  };
  const game=createGame({catalog,saved,mode:saved.mode==='idle'||saved.mode==='live'?'idle':'demo',...gameOptions,onEvent:event=>{onGameEvent(event);broadcastEvent(event);mcEvent(event);}});
  const snapshot=()=>({...game.snapshot(),connection:{...connectionPrefs},voice:voice?.status||{state:'disabled',queued:0,lastError:''}});
  const config={tikfinityUrl:'ws://127.0.0.1:21213/',provider:'auto',watchdogSeconds:180};
  const manager=createManager({config,onEvent:ev=>game.ingest(ev),onStatus:status=>{game.setLiveStatus(status);broadcast({type:'state',state:snapshot()});},lastEventAt:()=>game.lastEventAt});
  function save(){
    if(!game.dirty&&!connectionDirty)return;
    try{fs.mkdirSync(DATA,{recursive:true});const temp=saveFile+'.tmp';fs.writeFileSync(temp,JSON.stringify({...game.serialize(),connection:connectionPrefs},null,2),'utf8');fs.renameSync(temp,saveFile);game.markSaved();connectionDirty=false;writeFailure='';}
    catch(error){writeFailure=String(error.message);console.warn('[lưu dữ liệu]',writeFailure);}
  }
  function allowedHost(req){
    try{const host=new URL(`http://${req.headers.host||''}`);return ['127.0.0.1','localhost','[::1]'].includes(host.hostname);}catch{return false;}
  }
  function allowedOrigin(req){
    if(!req.headers.origin)return true;
    try{const origin=new URL(req.headers.origin);return ['http:','https:'].includes(origin.protocol)&&origin.host===req.headers.host;}catch{return false;}
  }
  const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  function file(res,target,base){
    if(!isInside(target,base))return json(res,403,{error:'Không được truy cập đường dẫn này.'});
    let stat;try{stat=fs.statSync(target);}catch{return json(res,404,{error:'Không tìm thấy tài nguyên.'});}
    if(!stat.isFile())return json(res,404,{error:'Không tìm thấy tài nguyên.'});
    res.writeHead(200,{'Content-Type':MIME[path.extname(target)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':target.startsWith(PUBLIC)?'no-cache':'public, max-age=3600'});
    const stream=fs.createReadStream(target);stream.on('error',()=>res.destroy());stream.pipe(res);
  }
  const server=http.createServer((req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' blob: ws://127.0.0.1:*; font-src 'self' data:; media-src 'self' blob:; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
    if(!allowedHost(req))return json(res,403,{error:'Chỉ cho phép địa chỉ localhost.'});
    if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Chỉ hỗ trợ GET.'});
    let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{return json(res,400,{error:'Đường dẫn không hợp lệ.'});}
    if(pathname.includes('\0')||pathname.includes('\\'))return json(res,400,{error:'Đường dẫn không hợp lệ.'});
    if(pathname==='/api/health')return json(res,200,{status:'ok',app:'dong-song-dai-chien',version:readJson(path.join(ROOT,'package.json')).version,mode:game.mode,players:game.snapshot().activeCount,persistence:writeFailure?'error':'ok'});
    if(pathname==='/api/state')return json(res,200,snapshot());
    if(pathname==='/api/catalog')return json(res,200,catalog);
    if(pathname.startsWith('/gifts/')){const id=pathname.slice(7).replace(/\.webp$/,'');const target=giftFiles.get(id);return target?file(res,target,catalogRoot):json(res,404,{error:'Không có icon quà này.'});}
    if(pathname.startsWith('/tts/')){const name=pathname.slice(5);if(!/^[a-zA-Z0-9_-]+\.mp3$/.test(name))return json(res,404,{error:'Không có giọng đọc này.'});return file(res,path.join(DATA,'tts',name),path.join(DATA,'tts'));}
    if(pathname.startsWith('/vendor/three/addons/')){
      const name=pathname.slice('/vendor/three/addons/'.length);
      if(!/^[a-zA-Z0-9_./-]+\.js$/.test(name))return json(res,404,{error:'Không có module này.'});
      const packaged=path.join(ROOT,'resources','three-addons');
      const base=fs.existsSync(packaged)?packaged:path.join(ROOT,'node_modules','three','examples','jsm');return file(res,path.resolve(base,name),base);
    }
    if(pathname.startsWith('/vendor/three/')){const name=pathname.slice(14);if(!/^[a-zA-Z0-9_.-]+\.js$/.test(name))return json(res,404,{error:'Không có module này.'});const base=path.join(ROOT,'node_modules','three','build');return file(res,path.join(base,name),base);}
    if(['/shared/rules.js','/shared/river-layout.js'].includes(pathname))return file(res,path.join(ROOT,'shared',path.basename(pathname)),path.join(ROOT,'shared'));
    const page=pathname==='/'?'/index.html':pathname==='/control'||pathname==='/control/'?'/control.html':pathname;
    return file(res,path.resolve(PUBLIC,'.'+page),PUBLIC);
  });
  wss=new WebSocketServer({noServer:true,maxPayload:16384});
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/ws'||!allowedHost(req)||!allowedOrigin(req)){socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');socket.destroy();return;}
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
  async function command(ws,message){
    const cmd=message.command||message.type;
    if(cmd==='hello'){ws.role=message.role==='control'?'control':'overlay';send(ws,{type:'state',state:snapshot()});return;}
    if(ws.role!=='control')throw new Error('Lệnh này chỉ dùng trong bảng điều khiển.');
    let reply='Đã thực hiện.';
    switch(cmd){
      case 'demo':if(typeof message.enabled!=='boolean')throw new Error('Chế độ thử không hợp lệ.');await manager.stop();game.setMode(message.enabled?'demo':'idle');reply=message.enabled?'Đã bật DEMO. Dữ liệu thử được tách riêng.':'Đã tắt DEMO.';break;
      case 'seed':game.seed(message.count);reply='Đã thêm cần thủ thử.';break;
      case 'simulateGift':reply=game.simulateGift(String(message.playerId||''),String(message.giftId||''),message.count);break;
      case 'simulateChat':reply=game.simulateChat(String(message.playerId||''),cleanText(message.text,200));break;
      case 'simulateJoin':reply=game.simulateJoin(cleanText(message.name,60));break;
      case 'simulateBreak':reply=game.simulateBreak(String(message.playerId||''));break;
      case 'simulateLike':{
        if(game.mode!=='demo')throw new Error('Chỉ thử thả tim trong chế độ DEMO.');
        const n=Math.max(1,Math.min(10000,Math.round(Number(message.count)||100)));
        game.ingest({kind:'like',user:{id:String(message.playerId||'demo:heart')},likeCount:n},{simulated:true});
        reply=`Đã thêm ${n} tim thử nghiệm.`;break;
      }
      case 'forceBite':reply=game.forceBite(String(message.playerId||''),message.rarity);break;
      case 'camera':reply=game.setCamera(message.mode,String(message.playerId||''));break;
      case 'find':reply=game.find(String(message.playerId||''));break;
      case 'connect':{
        const provider=message.provider==='tikfinity'?'tikfinity':'connector';
        const username=provider==='tikfinity'?cleanText(message.username,64):liveUsername(message.username);
        connectionPrefs={username,provider};connectionDirty=true;
        game.setMode('live');game.setLiveStatus({state:'connecting',provider,username,message:''});
        manager.connect(username,provider).catch(error=>{game.setLiveStatus({state:'error',message:cleanText(error.message,250)});});
        reply='Đã tắt DEMO và đang kết nối nguồn LIVE.';break;
      }
      case 'disconnect':await manager.stop();game.setMode('idle');reply='Đã ngắt nguồn LIVE.';break;
      case 'settings':{
        if(!message.values||typeof message.values!=='object'||Array.isArray(message.values))throw new Error('Thiết lập không hợp lệ.');
        const previousVoice=game.settings.voiceName;
        reply=game.setSettings(message.values);
        if(voice&&game.settings.voiceEnabled&&previousVoice!==game.settings.voiceName)voice.warm?.(Object.values(MC_LINES));
        break;
      }
      case 'testVoice':if(!voice)throw new Error('MC chưa sẵn sàng.');voice.speak(cleanText(message.text||'Gõ kéo để giúp, hụt để phá. Chúc cả phòng câu được cá lớn!',200),{priority:true,key:'test:'+Date.now()});reply='MC đang chuẩn bị đọc thử.';break;
      case 'giftBoard':reply=game.setGiftBoard(message.giftIds);break;
      case 'resetSession':reply=game.resetSession();break;
      default:throw new Error('Lệnh không được hỗ trợ.');
    }
    send(ws,{type:'ack',command:cmd,message:reply});broadcast({type:'state',state:snapshot()});save();
  }
  wss.on('connection',ws=>{
    ws.role='overlay';ws.alive=true;ws.budget={at:Date.now(),n:0};
    send(ws,{type:'state',state:snapshot()});ws.on('pong',()=>{ws.alive=true;});
    ws.on('error',()=>{});
    ws.on('message',(raw,isBinary)=>{
      if(isBinary)return ws.close(1003,'text only');
      const at=Date.now();if(at-ws.budget.at>5000)ws.budget={at,n:0};if(++ws.budget.n>120)return ws.close(1008,'rate limit');
      let message;try{message=JSON.parse(raw.toString());}catch{return send(ws,{type:'error',message:'Dữ liệu không phải JSON hợp lệ.'});}
      if(!message||typeof message!=='object'||Array.isArray(message)||typeof message.type!=='string')return;
      command(ws,message).catch(error=>send(ws,{type:'error',command:cleanText(message.command||message.type,30),message:cleanText(error.message,250)}));
    });
  });
  const timer=autoTick?setInterval(()=>{game.tick();broadcast({type:'state',state:snapshot()});
    welcomes=welcomes.filter(item=>Date.now()-item.at<30000);
    if(voice&&welcomes.length&&!game.snapshot().encounter&&!game.snapshot().result&&Date.now()-lastMCAt>=game.settings.voiceCooldownSeconds*1000){const item=welcomes.shift();lastMCAt=Date.now();voice.speak(welcomeLine(item.name),{key:'join:'+item.id,fallbackText:MC_LINES.join});}
if(voice&&Date.now()-lastGuideAt>75000&&!game.snapshot().encounter){lastGuideAt=Date.now();voice.speak('Gõ câu để vào bến. Tặng quà nhận mồi và nâng cần. Thả tim để cả phòng dễ kéo cá lên. Gõ kéo để giúp, hụt để phá. Muốn máy quay ghé thăm, hãy gõ tìm tôi.',{key:'guide'});}},500):null;
  const saveTimer=setInterval(save,5000);saveTimer.unref();
  const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},30000);heartbeat.unref();
  // Root-owned voice module is optional during development; missing TTS never stops fishing.
  const voicePath=path.join(ROOT,'src','voice.js');
  if(autoTick&&fs.existsSync(voicePath)){
    try{const {createVoice}=await import(pathToFileURL(voicePath));voice=createVoice({dir:path.join(DATA,'tts'),getSettings:()=>game.settings,onReady:event=>broadcastEvent({kind:'voice',...event}),onError:message=>{console.warn('[MC]',cleanText(message,200));}});voice.warm?.(Object.values(MC_LINES));}catch(error){console.warn('[MC] Không khởi tạo được:',cleanText(error.message,200));}
  }
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});});}
  catch(error){clearInterval(timer);clearInterval(saveTimer);clearInterval(heartbeat);voice?.close();await manager.stop();await new Promise(resolve=>wss.close(resolve));throw error;}
  const address=server.address();const url=`http://127.0.0.1:${address.port}`;
  async function close(){if(closed)return;closed=true;clearInterval(timer);clearInterval(saveTimer);clearInterval(heartbeat);save();await manager.stop();voice?.close();for(const ws of wss.clients)ws.terminate();await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
  return {server,wss,game,catalog,dataDir:DATA,url,broadcastEvent,save,close};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=await createApp();
  console.log(`\n  DÒNG SÔNG ĐẠI CHIẾN\n  Overlay: ${app.url}/\n  Bảng điều khiển: ${app.url}/control\n  Chế độ: ${app.game.mode.toUpperCase()}\n`);
  const stop=()=>app.close().then(()=>process.exit(0));process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
