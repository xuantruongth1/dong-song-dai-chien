const {app,BrowserWindow,session}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const project=path.resolve(__dirname,'..');
const runtime=process.argv[2]?path.resolve(process.argv[2]):project;
const tag=process.argv[3]||(runtime.endsWith('.asar')?'packaged':'source');if(!/^[a-z0-9-]+$/.test(tag))throw Error('Invalid QA tag');
const out=path.join(project,'.qa','headless-20261126',tag);fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(out,'electron-profile'));
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const bounded=(promise,label)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(Error(label+' timed out')),20000))]);
let backend,river,control;
const report={at:new Date().toISOString(),tag,hidden:true,version:JSON.parse(fs.readFileSync(path.join(runtime,'package.json'),'utf8')).version,shots:[],errors:[],checks:[]};
function watch(win){win.webContents.on('console-message',details=>{if(details.level==='error')report.errors.push(String(details.message).slice(0,500));});win.webContents.on('did-fail-load',(_e,code,message)=>report.errors.push(`load ${code}: ${message}`));}
function hiddenWindow(width,height){const w=new BrowserWindow({show:false,width,height,useContentSize:true,webPreferences:{offscreen:true,nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});w.webContents.setAudioMuted(true);w.webContents.setFrameRate(30);watch(w);return w;}
async function snapshot(label){
 report.stage=label;fs.writeFileSync(path.join(out,'progress.json'),JSON.stringify(report,null,2));
 const data=await bounded(river.webContents.executeJavaScript(`(()=>{const a=window.RiverApp;const visible=id=>{const e=document.getElementById(id);if(!e||e.hidden||getComputedStyle(e).visibility==='hidden')return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};return {debug:a?.debug,mode:a?.state?.mode,encounter:!!a?.state?.encounter,result:a?.state?.result&&{success:a.state.result.success,kg:a.state.result.fish?.kg},cards:{result:visible('catch-result'),angler:visible('angler-card'),meter:visible('fight-meter'),toast:visible('notice-toast'),mc:visible('voice-caption')}}})()`),'read '+label);
 assert.equal(data.debug?.connected,true,label+' websocket');assert.equal(data.debug.graphics?.characterStatus,'ready',label+' characters');
 for(const [kind,bounds] of Object.entries(data.cards)){if(!bounds)continue;assert.ok(bounds.x>=0&&bounds.x+bounds.w<=541,label+' '+kind+' horizontal bounds');assert.ok(bounds.y+bounds.h<755,label+' '+kind+' must clear planted foreground signs');}
 assert.ok(!(data.cards.result&&data.cards.angler),label+' duplicate hero/player cards');
 const png=(await bounded(river.webContents.capturePage(),'capture '+label)).toPNG();assert.ok(png.length>20000,label+' scene image');fs.writeFileSync(path.join(out,label+'.png'),png);
 report.shots.push({label,...data,bytes:png.length});console.log('VISUAL',label,data.debug.fps+'fps',data.debug.graphics.cameraMode);
}
app.whenReady().then(async()=>{
 session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 const dataDir=path.join(out,'data');fs.mkdirSync(dataDir,{recursive:true});
 fs.writeFileSync(path.join(dataDir,'river-live.json'),JSON.stringify({mode:'demo',settings:{demoAuto:false,voiceEnabled:false,quality:'medium',fightSeconds:15}}));
 const voiceDir=path.join(dataDir,'tts');fs.mkdirSync(voiceDir,{recursive:true});
 for(const name of fs.readdirSync(path.join(runtime,'resources/voice')).filter(n=>n.endsWith('.mp3')))fs.copyFileSync(path.join(runtime,'resources/voice',name),path.join(voiceDir,name));
 const {createApp}=await import(pathToFileURL(path.join(runtime,'src/server.js')).href);backend=await createApp({port:0,dataDir});
 fs.writeFileSync(path.join(out,'runtime.json'),JSON.stringify({url:backend.url,dataDir,packaged:tag==='packaged'}));
 river=hiddenWindow(540,960);await river.loadURL(backend.url+'/?mute');
 let ready=false;for(let i=0;i<100;i++){await wait(250);ready=await river.webContents.executeJavaScript(`window.RiverApp?.debug?.graphics?.characterStatus==='ready'`);if(ready)break;}assert.ok(ready,'avatar load timeout');await wait(2200);
 await snapshot('01-river');
 const state=backend.game.snapshot(),left=state.players.find(p=>p.seat===8),top=state.leaders.weight[0];
 backend.game.setCamera('follow',left.id);await wait(3300);await snapshot('02-angler-left');
 backend.game.setCamera('follow',top.id);await wait(3300);await snapshot('03-top-seat');
 backend.game.setCamera('tour');backend.game.forceBite(left.id,3);await wait(3200);await snapshot('04-big-fish');
 let result;for(let i=0;i<160;i++){result=backend.game.snapshot().result;if(result)break;await wait(100);}assert.ok(result,'fight result');await wait(400);await snapshot('05-result');
 await wait(4700);backend.game.simulateBreak(left.id);await wait(650);await snapshot('06-repair');
 control=hiddenWindow(1480,960);await control.loadURL(backend.url+'/control');await wait(2200);
 const c=await control.webContents.executeJavaScript(`({overflow:document.documentElement.scrollWidth>innerWidth,title:document.getElementById('page-title').textContent,icons:document.querySelectorAll('.control-nav .ui-icon').length})`);assert.equal(c.overflow,false,'control horizontal overflow');assert.equal(c.icons,6);fs.writeFileSync(path.join(out,'07-control.png'),(await control.webContents.capturePage()).toPNG());report.checks.push({control:c});
 assert.equal(river.isVisible(),false);assert.equal(control.isVisible(),false);assert.equal(report.errors.length,0,report.errors.join('\n'));report.ok=true;
}).catch(error=>{report.ok=false;report.failure=error.stack;fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.error(error.stack);process.exitCode=1;}).finally(async()=>{if(control&&!control.isDestroyed())control.destroy();if(river&&!river.isDestroyed())river.destroy();if(backend)await Promise.race([backend.close(),wait(5000)]);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));app.exit(report.ok?0:1);});
