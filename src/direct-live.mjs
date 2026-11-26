import {EventEmitter} from 'node:events';

export function liveUsername(value){
 let name=String(value??'').trim();
 if(/^https?:\/\//i.test(name)){
  let url;try{url=new URL(name);}catch{throw Error('Đường dẫn TikTok không hợp lệ.');}
  if(!/^(www\.)?tiktok\.com$/i.test(url.hostname))throw Error('Nhập @username hoặc link LIVE TikTok.');
  name=url.pathname.match(/^\/@([^/]+)(?:\/live)?\/?$/)?.[1]||'';
 }
 name=name.replace(/^@/,'');
 if(!/^[a-zA-Z0-9_.]{2,40}$/.test(name))throw Error('Nhập @username TikTok hợp lệ, ví dụ: @ten_cua_ban.');
 return name;
}

// Keep raw gift unit value, count, streak state and message ID. Each tool's
// existing event processor remains responsible for its own business rules.
export function wireId(value){
 if(value===undefined||value===null)return '';
 if(typeof value==='object'){
  if(Number.isInteger(value.low)&&Number.isInteger(value.high))return ((BigInt(value.high>>>0)<<32n)|BigInt(value.low>>>0)).toString();
  const text=String(value);return text==='[object Object]'?'':text;
 }
 return String(value);
}
export function livePayload(data={}){
 const u=data.user||data,g=data.giftDetails||data.gift||{},ext=data.extendedGiftInfo||{};const giftId=[data.giftId,g.giftId,g.id,ext.id,ext.gift_id].map(wireId).find(id=>id&&id!=='0')||'';
 return {...data,user:{...u,userId:wireId(u.userId||u.idStr||u.id||u.uniqueId||'')},
  userId:wireId(u.userId||u.idStr||u.id||u.uniqueId||''),nickname:u.nickname||u.uniqueId,
  profilePictureUrl:u.profilePictureUrl||u.profilePicture?.urls?.[0]||u.profilePicture?.url?.[0]||u.avatarThumb?.urlList?.[0]||u.avatarThumb?.url?.[0]||'',
  msgId:wireId(data.msgId||data.common?.msgId||''),comment:data.comment??data.content??'',
  giftId,giftName:data.giftName||g.name||g.giftName||ext.name||ext.gift_name,
  giftType:g.giftType??g.gift_type??g.type??data.giftType??ext.type,
  diamondCount:g.diamondCount??g.diamond_count??ext.diamond_count??ext.diamondCount??data.diamondCount,
  groupId:wireId(data.groupId??data.group_id??''),
  repeatCount:data.repeatCount??1,
  repeatEnd:data.repeatEnd==null?data.repeatEnd:[true,1,'1','true'].includes(data.repeatEnd)};
}

export function connectionProblem(error){
 const text=String(error?.message||error?.info||error||'Không kết nối được TikTok LIVE');
 if(/offline|not.?live|UserOffline/i.test(text))return {retry:true,message:'Tài khoản chưa LIVE. Đang chờ phòng phát sóng…'};
 if(/rate.?limit|too many|429/i.test(text))return {retry:true,message:'TikTok hoặc dịch vụ kết nối đang giới hạn lượt. Sẽ thử lại sau.'};
 if(/business plan|requires.*plan|purchase.*plan|PremiumFeature/i.test(text))return {retry:false,message:'Dịch vụ kết nối từ chối thao tác vì yêu cầu gói Business. Đây là giới hạn của dịch vụ, không phải lỗi ID TikTok. Liên hệ chủ tool để kiểm tra bộ kết nối.'};
 if(/captcha|challenge|verify you are human/i.test(text))return {retry:false,message:'TikTok yêu cầu xác minh hoặc đang chặn yêu cầu kết nối. Kiểm tra phòng LIVE trên trình duyệt rồi thử lại.'};
 if(/premium|business plan|requires.*plan|purchase.*plan|api.?key|unauthori[sz]ed|forbidden|captcha|signature|sign.?api|403|401/i.test(text))return {retry:false,message:'TikTok hoặc dịch vụ ký kết nối từ chối yêu cầu. Kiểm tra tài khoản LIVE và cấu hình EULER_API_KEY của tool; sau đó bấm Kết nối lại.'};
 return {retry:true,message:'Mất kết nối TikTok LIVE. Đang thử kết nối lại…'};
}

export class DirectLive extends EventEmitter{
 constructor(username,{factory,retryMs=5000,connectTimeoutMs=120000,transportTimeoutMs=90000}={}){
  super();
  this.username=liveUsername(username);
  this.factory=factory;
  this.retryMs=retryMs;
  this.connectTimeoutMs=connectTimeoutMs;
  this.transportTimeoutMs=transportTimeoutMs;
  this.generation=0;
  this.attempts=0;
  this.seen=new Set();
  this.closed=false;
 }
 status(state,message,extra={}){
  this.emit('status',{state,message,username:this.username,roomId:this.roomId||'',mode:'direct',...extra});
 }
 async connect(){
  this.closed=false;
  clearTimeout(this.timer);
  this.timer=null;
  return this.open(++this.generation);
 }
 async release(){
  clearInterval(this.transportWatch);
  this.transportWatch=null;
  const old=this.client;
  this.client=null;
  if(old){
   old.removeAllListeners();
   old.on('error',()=>{});
   try{await old.disconnect();}catch{}
  }
 }
 async open(token){
  if(this.closed||token!==this.generation)return;
  await this.release();
  if(this.closed||token!==this.generation)return;

  this.lastProblem=null;
  this.status('connecting','Đang kết nối LIVE @'+this.username+'…');
  let retryAttempt;
  try{
   let factory=this.factory;
   // Read metadata from incoming gifts instead of requiring a room catalog.
   if(!factory){
    const {TikTokLiveConnection}=await import('tiktok-live-connector');
    factory=name=>new TikTokLiveConnection(name,{processInitialData:false,fetchRoomInfoOnConnect:false,enableExtendedGiftInfo:false,...(process.env.EULER_API_KEY?{signApiKey:process.env.EULER_API_KEY}:{})});
   }
   if(this.closed||token!==this.generation)return;

   const client=factory(this.username);
   this.client=client;
   let lost=false,receivedInteraction=false,hasTransport=false,lastFrameAt=0;
   const active=()=>!lost&&!this.closed&&token===this.generation&&this.client===client;
   retryAttempt=problem=>{
    if(!active())return;
    lost=true;
    clearInterval(this.transportWatch);
    this.transportWatch=null;
    this.retry(token,problem);
   };
   client.on('websocketConnected',()=>{
    if(!active())return;
    hasTransport=true;
    lastFrameAt=Date.now();
   });
   client.on('websocketData',()=>{if(active())lastFrameAt=Date.now();});
   for(const event of ['member','chat','gift','like','follow','share','leave','userLeave','memberLeave'])client.on(event,data=>{
    if(!active())return;
    const d=livePayload(data),id=d.msgId;
    if(event==='like'){
     const count=[d.likeCount,d.count].map(Number).find(value=>Number.isSafeInteger(value)&&value>0);
     d.likeCount=count??1;
    }
    const key=event+'|'+id+(event==='gift'?'|'+d.repeatCount+'|'+d.repeatEnd:'');
    if(id&&id!=='0'){
     if(this.seen.has(key))return;
     this.seen.add(key);
     if(this.seen.size>10000)this.seen.delete(this.seen.values().next().value);
    }
    if(!receivedInteraction){
     receivedInteraction=true;
     this.attempts=0;
     this.status('connected','Đã kết nối TikTok thành công · @'+this.username+' · Đang nhận tương tác LIVE');
    }
    this.emit('event',{event,data:d});
   });
   client.on('error',error=>{if(active())this.lastProblem=connectionProblem(error?.exception||error);});
   client.on('disconnected',()=>retryAttempt(this.lastProblem));
   client.on('streamEnd',()=>{
    if(!active())return;
    this.closed=true;
    clearTimeout(this.timer);
    this.timer=null;
    void this.release();
    this.status('offline','Phiên LIVE đã kết thúc.');
   });

   let deadline;
   const attempt=Promise.resolve().then(()=>client.connect()).then(async state=>{
    if(!active()){try{await client.disconnect();}catch{}}
    return state;
   });
   const timeout=new Promise((_,reject)=>{
    deadline=setTimeout(()=>reject(Error('TikTok connection timed out')),this.connectTimeoutMs);
   });
   const state=await Promise.race([attempt,timeout]).finally(()=>clearTimeout(deadline));
   if(!active())return;

   this.lastProblem=null;
   this.roomId=String(state?.roomId||client.roomId||'');
   this.status(receivedInteraction?'connected':'waiting','Đã kết nối TikTok thành công · @'+this.username+(receivedInteraction?' · Đang nhận tương tác LIVE':' · Chờ tương tác LIVE'));
   if(hasTransport){
    this.transportWatch=setInterval(()=>{
     if(active()&&Date.now()-lastFrameAt>=this.transportTimeoutMs){
      retryAttempt({retry:true,message:'Đường truyền TikTok không nhận được dữ liệu. Đang kết nối lại.'});
     }
    },Math.min(15000,this.transportTimeoutMs));
    this.transportWatch.unref?.();
   }
  }catch(error){
   const problem=this.lastProblem||connectionProblem(error?.exception||error);
   if(retryAttempt)retryAttempt(problem);
   else if(!this.closed&&token===this.generation)this.retry(token,problem);
  }
 }
 retry(token,problem={retry:true,message:'Mất kết nối TikTok LIVE.'}){
  if(this.closed||token!==this.generation||this.timer)return;
  problem=problem||{retry:true,message:'Mất kết nối TikTok LIVE.'};
  if(!problem.retry){this.status('error',problem.message);void this.release();return;}
  const delay=Math.min(60000,this.retryMs*2**Math.min(this.attempts++,4));
  this.status('retry',problem.message+' Thử lại sau '+Math.ceil(delay/1000)+' giây.');
  this.timer=setTimeout(()=>{this.timer=null;void this.open(token);},delay);this.timer.unref?.();
 }
 async disconnect(){this.closed=true;++this.generation;clearTimeout(this.timer);this.timer=null;await this.release();}
}
