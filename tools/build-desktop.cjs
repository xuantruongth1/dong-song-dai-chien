// Local build only. No publishing or release-channel operations.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..');
const localRequire=createRequire(path.join(ROOT,'package.json')),legacyRequire=createRequire(path.resolve(ROOT,'../dance-live/packaging/package.json'));
const buildRequire=name=>{try{return localRequire(name);}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;return legacyRequire(name);}};
buildRequire.resolve=name=>{try{return localRequire.resolve(name);}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;return legacyRequire.resolve(name);}};
const {build}=buildRequire('electron-builder');
const electronDist=path.dirname(buildRequire.resolve('electron/dist/electron.exe'));
const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
const stage=path.join(ROOT,'.desktop-stage');
const output=path.join(ROOT,'release',pkg.version);
fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(output,{recursive:true});
for(const directory of ['src','shared','public','desktop','vendor']){
  fs.cpSync(path.join(ROOT,directory),path.join(stage,directory),{recursive:true,filter:source=>!/[\\/]reference-(male|female)\.png$/.test(source)});
}
if(fs.existsSync(path.join(ROOT,'resources/voice')))fs.cpSync(path.join(ROOT,'resources/voice'),path.join(stage,'resources/voice'),{recursive:true});
// electron-builder omits dependency examples/. These browser runtime addons
// are required by the GLB avatars, so keep explicit copies outside that path.
for(const relative of ['loaders/GLTFLoader.js','utils/SkeletonUtils.js','utils/BufferGeometryUtils.js']){
  const target=path.join(stage,'resources/three-addons',relative);fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(path.join(ROOT,'node_modules/three/examples/jsm',relative),target);
}
const credits=fs.readFileSync(path.join(ROOT,'docs/CREDITS.md'),'utf8')+'\n\n'+fs.readFileSync(path.join(ROOT,'public/assets/characters/CREDITS.md'),'utf8');
fs.writeFileSync(path.join(stage,'CREDITS.txt'),credits);
const giftsSource=fs.existsSync(path.join(ROOT,'resources/gifts/catalog.json'))?path.join(ROOT,'resources/gifts'):path.resolve(ROOT,'../shared/tiktok-gift-icons'),giftsTarget=path.join(stage,'resources/gifts');
fs.mkdirSync(giftsTarget,{recursive:true});fs.copyFileSync(path.join(giftsSource,'catalog.json'),path.join(giftsTarget,'catalog.json'));
const gifts=JSON.parse(fs.readFileSync(path.join(giftsSource,'catalog.json'),'utf8'));
for(const gift of gifts.icons||[]){const relative=gift.transparentFile||gift.file;if(!relative)continue;const target=path.resolve(giftsTarget,relative);if(!target.startsWith(giftsTarget+path.sep))throw Error('Đường dẫn icon không hợp lệ');fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.resolve(giftsSource,relative),target);}
const stagedPackage={name:pkg.name,version:pkg.version,description:pkg.description,author:'Mai Truong',private:true,type:'module',main:'desktop/main.cjs',dependencies:pkg.dependencies};
fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(stagedPackage,null,2));
// A nested production install must not use/prune the parent pnpm workspace.
fs.writeFileSync(path.join(stage,'pnpm-workspace.yaml'),"packages:\n  - '.'\nallowBuilds: {}\n");
const runner=process.env.PNPM_EXE||'pnpm.cmd';
const install=spawnSync(runner,['install','--offline','--prod','--ignore-scripts','--node-linker=hoisted'],{cwd:stage,stdio:'inherit',shell:process.platform==='win32',windowsHide:true});
if(install.status!==0)throw Error('Không chuẩn bị được dependency desktop từ bộ nhớ máy.');
build({projectDir:stage,publish:'never',config:{
  appId:'vn.maitruong.dongsong',productName:'Dong Song Dai Chien',
  electronVersion:JSON.parse(fs.readFileSync(path.join(electronDist,'../package.json'),'utf8')).version,
  electronDist,asar:true,npmRebuild:false,buildDependenciesFromSource:false,
  directories:{output,buildResources:path.join(ROOT,'desktop')},
  files:['**/*','!**/*.map','!**/test{,s}/**','!**/reference-*.png','!**/.bin/**','!**/*.md','!**/.DS_Store','!pnpm-lock.yaml','!pnpm-workspace.yaml'],
  extraFiles:[{from:path.join(stage,'CREDITS.txt'),to:'CREDITS.txt'}],
  win:{target:[{target:'nsis',arch:['x64']}],icon:path.join(ROOT,'desktop/icon.ico'),signExecutable:false,artifactName:'Dong-Song-Dai-Chien-Setup-${version}.${ext}'},
  nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:'Dòng Sông Đại Chiến',runAfterFinish:false,deleteAppDataOnUninstall:false},
  publish:null
}}).then(()=>{
  const files=fs.readdirSync(output).filter(name=>/\.exe$/.test(name));
  const sums=files.map(name=>`${crypto.createHash('sha256').update(fs.readFileSync(path.join(output,name))).digest('hex')}  ${name}`).join('\n')+'\n';
  fs.writeFileSync(path.join(output,'SHA256SUMS.txt'),sums);console.log('LOCAL BUILD:',output);
}).catch(error=>{console.error(error.message);process.exitCode=1;});
