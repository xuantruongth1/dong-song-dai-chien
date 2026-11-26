import fs from 'node:fs';
import path from 'node:path';
import {DirectLive} from '../src/direct-live.mjs';

const username=process.argv[2];
const seconds=Math.min(180,Math.max(15,Number(process.argv[3])||60));
const live=new DirectLive(username,{connectTimeoutMs:45000});
const report={at:new Date().toISOString(),username,seconds,statuses:[],counts:{},roomId:'',verifiedTransport:false,verifiedInteractions:false};
// Never record comment contents, gifts from individuals, viewer names or keys.
live.on('status',s=>{
  report.statuses.push({at:new Date().toISOString(),state:s.state,message:s.message});
  if(s.roomId)report.roomId=s.roomId;
  if(['waiting','connected'].includes(s.state))report.verifiedTransport=true;
  console.log(s.state,s.message);
});
live.on('event',({event})=>{report.counts[event]=(report.counts[event]||0)+1;report.verifiedInteractions=true;});
const done=new Promise(resolve=>setTimeout(resolve,seconds*1000));
void live.connect();
await done;
await live.disconnect();
const out=path.resolve('.qa/live-diagnostic-20261125.json');
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
