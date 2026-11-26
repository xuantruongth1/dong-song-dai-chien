import {DirectLive,liveUsername} from './direct-live.mjs';
import {normalize} from '../vendor/tiktok-live-kit/src/core/normalize.js';
import {createTikFinity} from '../vendor/tiktok-live-kit/src/providers/tikfinity.js';

// Same direct connection lifecycle as Mai Trường V2. TikFinity is opt-in:
// a running TikFinity instance may belong to a different channel.
export function createManager({config={},onEvent,onStatus,directFactory,tikfinityFactory=createTikFinity}){
  let active=null,generation=0,retryTimer=null,wanted=null,failures=0;
  let status={state:'idle',provider:null,username:'',message:''};
  const set=next=>{status={...status,...next};onStatus({...status});};
  async function stop(){
    ++generation;clearTimeout(retryTimer);retryTimer=null;wanted=null;
    const previous=active;active=null;
    await previous?.disconnect();
    set({state:'idle',provider:null,username:'',roomId:'',message:''});
  }
  async function connect(username,provider='connector'){
    const name=provider==='tikfinity'?String(username||'').trim():liveUsername(username);
    const stopping=stop(),token=generation;await stopping;
    if(token!==generation)return;
    wanted={username:name,provider:provider==='tikfinity'?'tikfinity':'connector'};
    failures=0;
    if(wanted.provider==='connector'){
      const live=new DirectLive(name,directFactory?{factory:directFactory}:{});
      active=live;
      live.on('status',value=>{if(token===generation)set({...value,provider:'connector'});});
      live.on('event',({event,data})=>{if(token!==generation)return;const value=normalize(event,data);if(value)onEvent(value);});
      return live.connect();
    }
    async function open(){
      if(token!==generation||!wanted)return;
      set({state:failures?'retry':'connecting',provider:'tikfinity',username:name,message:'Đang nối TikFinity Desktop trên máy này…'});
      const source=tikfinityFactory({url:config.tikfinityUrl||'ws://127.0.0.1:21213/',onEvent:value=>{if(token===generation)onEvent(value);},onStatus:state=>{if(state==='lost'&&token===generation)retry();}});
      active={disconnect:()=>source.stop()};
      try{await source.start();if(token!==generation){await source.stop();return;}failures=0;set({state:'connected',message:'Đã nối TikFinity. Sự kiện thuộc kênh đang mở trong TikFinity.'});}
      catch{await source.stop();if(token===generation)retry();}
    }
    function retry(){
      if(token!==generation||!wanted||retryTimer)return;
      const delay=Math.min(60000,5000*2**Math.min(failures++,4));
      set({state:'retry',message:`Chưa nhận được TikFinity. Thử lại sau ${delay/1000} giây.`});
      retryTimer=setTimeout(()=>{retryTimer=null;void open();},delay);retryTimer.unref?.();
    }
    return open();
  }
  return {connect,stop,get status(){return {...status};}};
}
