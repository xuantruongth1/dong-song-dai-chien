const {app,BrowserWindow,Menu,dialog,shell,clipboard,session}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..');
const TITLE='Dòng Sông Đại Chiến';
const testData=process.env.RIVER_TEST_DATA_DIR;
// Automated package QA must use a separate data directory and never take
// focus or open visible windows on the owner's desktop.
const qaHidden=process.env.RIVER_QA_HIDDEN==='1'&&Boolean(testData);
app.setName(TITLE);
app.setAppUserModelId('vn.maitruong.dongsong');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.setPath('userData',testData||path.join(app.getPath('appData'),'DongSongDaiChien'));
let backend,control,overlay,quitting=false,closeStarted=false,settings={};
const settingsFile=path.join(app.getPath('userData'),'desktop.json');
try{settings=JSON.parse(fs.readFileSync(settingsFile,'utf8'));}catch{}
function saveSettings(){
  try{fs.mkdirSync(path.dirname(settingsFile),{recursive:true});const temp=settingsFile+'.tmp';fs.writeFileSync(temp,JSON.stringify(settings,null,2));fs.renameSync(temp,settingsFile);}catch{}
}
function safeBounds(value,fallback){
  if(!value||!Number.isFinite(value.width)||!Number.isFinite(value.height))return fallback;
  const result={width:Math.max(fallback.minWidth||400,Math.min(3000,value.width)),height:Math.max(fallback.minHeight||500,Math.min(2200,value.height))};
  // Let Windows place the window if a saved monitor is no longer attached.
  const {screen}=require('electron');
  if(Number.isFinite(value.x)&&Number.isFinite(value.y)&&screen.getAllDisplays().some(d=>value.x>=d.workArea.x&&value.y>=d.workArea.y&&value.x<d.workArea.x+d.workArea.width-60&&value.y<d.workArea.y+d.workArea.height-60)){result.x=value.x;result.y=value.y;}
  return {...fallback,...result};
}
function secureWindow(win){
  if(process.env.RIVER_DIAGNOSTIC_FILE){
    const logFile=process.env.RIVER_DIAGNOSTIC_FILE+'.events.jsonl';
    const record=value=>{try{fs.appendFileSync(logFile,JSON.stringify({at:new Date().toISOString(),...value})+'\n');}catch{}};
    win.webContents.on('console-message',details=>record({type:'console',level:details.level,message:String(details.message||'').slice(0,1400)}));
    win.webContents.on('did-fail-load',(_e,code,description,url)=>record({type:'load-failed',code,description,url:String(url).split('?')[0]}));
    win.webContents.on('did-finish-load',()=>record({type:'loaded',url:win.webContents.getURL()}));
  }
  const sameOrigin=url=>{try{return new URL(url).origin===backend.url;}catch{return false;}};
  win.webContents.setWindowOpenHandler(({url})=>{
    if(sameOrigin(url)){if(new URL(url).pathname==='/')openOverlay();return {action:'deny'};}
    if(/^https:\/\/(www\.)?tiktok\.com\//i.test(url))void shell.openExternal(url);
    return {action:'deny'};
  });
  win.webContents.on('will-navigate',(event,url)=>{if(!sameOrigin(url))event.preventDefault();});
  win.webContents.on('render-process-gone',(_e,details)=>{
    if(!quitting&&details.reason!=='clean-exit')dialog.showMessageBox(win,{type:'warning',title:TITLE,message:'Cửa sổ hiển thị đã dừng.',detail:'Dữ liệu vẫn ở máy. Chọn Tải lại để mở cảnh lần nữa.',buttons:['Tải lại','Đóng'],defaultId:0}).then(({response})=>{if(response===0&&!win.isDestroyed())win.reload();});
  });
  win.on('close',()=>{if(!win.isMinimized()){settings[win===control?'controlBounds':'overlayBounds']=win.getNormalBounds();saveSettings();}});
}
function windowOptions(extra){return {show:false,icon:path.join(ROOT,'desktop/icon.ico'),backgroundColor:'#0f2747',autoHideMenuBar:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'},...extra};}
function openOverlay(){
  if(overlay&&!overlay.isDestroyed()){if(!qaHidden){overlay.show();overlay.focus();}return;}
  overlay=new BrowserWindow(windowOptions({...safeBounds(settings.overlayBounds,{width:540,height:960,minWidth:360,minHeight:640}),title:TITLE+' · Màn hình LIVE',useContentSize:true}));
  secureWindow(overlay);overlay.setAspectRatio(9/16);overlay.setMenuBarVisibility(false);
  overlay.once('ready-to-show',()=>{if(!qaHidden)overlay.show();});overlay.on('closed',()=>{overlay=null;});
  void overlay.loadURL(backend.url+'/');
}
function menu(){
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Dòng Sông',submenu:[{label:'Mở màn hình LIVE',accelerator:'Ctrl+L',click:openOverlay},{label:'Về bảng điều khiển',accelerator:'Ctrl+1',click:()=>{control?.show();control?.focus();}},{label:'Tự mở cửa sổ LIVE khi khởi động',type:'checkbox',checked:settings.openOverlay===true,click:item=>{settings.openOverlay=item.checked;saveSettings();}},{type:'separator'},{label:'Sao chép link OBS · 1080 × 1920',click:()=>clipboard.writeText(backend.url+'/')},{label:'Mở thư mục dữ liệu',click:()=>shell.openPath(backend.dataDir)},{type:'separator'},{label:'Thoát',accelerator:'Alt+F4',click:()=>app.quit()}]},
    {label:'Hiển thị',submenu:[{role:'reload',label:'Tải lại cửa sổ'},{role:'togglefullscreen',label:'Toàn màn hình'},{role:'resetZoom',label:'Cỡ chữ mặc định'},{role:'zoomIn',label:'Phóng to điều khiển'},{role:'zoomOut',label:'Thu nhỏ điều khiển'}]},
    {label:'Trợ giúp',submenu:[{label:'Cách chơi',click:()=>dialog.showMessageBox(control,{type:'info',title:TITLE,message:'CÂU · KÉO · HỤT · TÌM TÔI',detail:'Gõ CÂU để tham gia. Tặng quà nhận mồi và tích điểm nâng cần. KÉO giúp, HỤT phá pha cá lớn đang lên hình. Thả tim tăng trợ lực cho phòng. Cá nhỏ báo nhanh; camera chọn ngẫu nhiên cá lớn. TÌM TÔI chỉ khi camera rảnh.\n\nMở màn hình LIVE bằng Ctrl+L. OBS: Browser Source → link vừa sao chép, 1080 × 1920; bật âm thanh nguồn để nghe MC.'})},{label:'Thông tin ứng dụng',click:()=>dialog.showMessageBox(control,{type:'info',title:TITLE,message:TITLE+' '+app.getVersion(),detail:'Bản desktop chạy tại máy. Kết nối trực tiếp TikTok LIVE, điều khiển riêng, tự lưu thiết lập và thành tích.\nChưa xuất bản lên mạng.'})}]}
  ]));
}
async function start(){
  session.defaultSession.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  const {createApp}=await import(pathToFileURL(path.join(ROOT,'src/server.js')).href);
  // Use the familiar OBS port when available, isolate from any other running tool.
  const options={dataDir:path.join(app.getPath('userData'),'data')};
  const cachedVoice=path.join(ROOT,'resources/voice');
  if(fs.existsSync(cachedVoice)){
    const voiceTarget=path.join(options.dataDir,'tts');fs.mkdirSync(voiceTarget,{recursive:true});
    for(const name of fs.readdirSync(cachedVoice).filter(name=>/^[a-f0-9]{32}\.mp3$/.test(name))){const to=path.join(voiceTarget,name);if(!fs.existsSync(to))fs.copyFileSync(path.join(cachedVoice,name),to);}
  }
  try{backend=await createApp({...options,port:3969});}catch(error){if(error.code!=='EADDRINUSE')throw error;backend=await createApp({...options,port:0});}
  control=new BrowserWindow(windowOptions({...safeBounds(settings.controlBounds,{width:1500,height:980,minWidth:900,minHeight:650}),title:TITLE+' · Điều khiển'}));
  secureWindow(control);menu();
  control.once('ready-to-show',()=>{if(!qaHidden)control.show();if(settings.openOverlay===true)openOverlay();});
  control.on('closed',()=>{control=null;app.quit();});
  await control.loadURL(backend.url+'/control');
  // A local test may request an isolated report. It contains no user interactions.
  if(process.env.RIVER_DIAGNOSTIC_FILE){
    fs.mkdirSync(path.dirname(process.env.RIVER_DIAGNOSTIC_FILE),{recursive:true});
    fs.writeFileSync(process.env.RIVER_DIAGNOSTIC_FILE,JSON.stringify({version:app.getVersion(),packaged:app.isPackaged,qaHidden,allWindowsHidden:BrowserWindow.getAllWindows().every(win=>!win.isVisible()),url:backend.url,dataDir:backend.dataDir,catalogCount:backend.catalog.length,mainLoaded:true,nodeIntegration:control.webContents.getLastWebPreferences().nodeIntegration,contextIsolation:control.webContents.getLastWebPreferences().contextIsolation,sandbox:control.webContents.getLastWebPreferences().sandbox},null,2));
  }
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
  app.on('second-instance',()=>{if(qaHidden)return;control?.show();if(control?.isMinimized())control.restore();control?.focus();});
  app.whenReady().then(start).catch(error=>{if(qaHidden&&process.env.RIVER_DIAGNOSTIC_FILE){fs.writeFileSync(process.env.RIVER_DIAGNOSTIC_FILE,JSON.stringify({failed:true,error:error.stack,qaHidden:true}));}else dialog.showErrorBox(TITLE,'Không mở được ứng dụng: '+error.message);app.quit();});
  app.on('before-quit',event=>{
    quitting=true;if(!backend||closeStarted)return;
    event.preventDefault();closeStarted=true;
    backend.close().finally(()=>app.quit());
  });
  app.on('window-all-closed',()=>app.quit());
}
