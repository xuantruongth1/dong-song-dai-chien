// Prepares and builds a protected Windows package. Never publishes anything.
// Obfuscation and V8 bytecode increase extraction effort; they are not encryption.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process'),{createRequire}=require('node:module');
const ROOT=path.resolve(__dirname,'..'),local=createRequire(path.join(ROOT,'package.json'));
const legacy=createRequire(path.resolve(ROOT,'../dance-live/packaging/package.json'));
const r=name=>{try{return local(name);}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;return legacy(name);}};
const esbuild=r('esbuild'),obfuscator=r('javascript-obfuscator'),bytenode=r('bytenode'),builder=r('electron-builder');
const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
const STAGE=path.join(ROOT,'.protected-stage'),OUT=path.join(ROOT,'release',pkg.version+'-protected');
const evidence=path.join(OUT,'evidence'),stamp=new Date().toISOString().replace(/[:.]/g,'-');
const flags=new Set(process.argv.slice(2));
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const relative=file=>path.relative(ROOT,file).replaceAll('\\','/');
function files(dir){return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]):[];}
function copy(from,to){fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);}
function json(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');}
function resetStage(){const resolved=fs.realpathSync(ROOT);if(path.resolve(STAGE)!==path.join(resolved,'.protected-stage'))throw Error('Unsafe stage path');fs.rmSync(STAGE,{recursive:true,force:true});fs.mkdirSync(STAGE,{recursive:true});}
const marker='/*! River protected runtime: minified + obfuscated; no source map. */\n';
const options={compact:true,sourceMap:false,renameGlobals:false,controlFlowFlattening:false,deadCodeInjection:false,debugProtection:false,selfDefending:false,stringArray:true,stringArrayThreshold:.7,simplify:true,seed:26112026,target:'browser',ignoreImports:true};
const protect=source=>marker+obfuscator.obfuscate(source,options).getObfuscatedCode();
const sourceFiles=()=>[...['src','shared','public','desktop','vendor','resources'].flatMap(d=>files(path.join(ROOT,d))),...['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','docs/CREDITS.md'].map(f=>path.join(ROOT,f)),...files(path.join(ROOT,'tools'))].filter(f=>fs.existsSync(f)&&!/[\\/]reference-(male|female)\.png$/.test(f));
function sourceManifest(){return sourceFiles().sort().map(file=>({path:relative(file),bytes:fs.statSync(file).size,sha256:hash(fs.readFileSync(file))}));}
// Do not trigger Electron's implicit download while another local install is
// being prepared. A clone with a complete local install takes precedence.
function electronBinary(){
 for(const resolver of [local,legacy]){
  let directory;try{directory=path.dirname(resolver.resolve('electron/package.json'));}catch{continue;}
  const binary=path.join(directory,'dist','electron.exe');if(fs.existsSync(binary))return binary;
 }
 throw Error('Electron binary missing; run pnpm rebuild electron before building.');
}
const electronPath=electronBinary(),electronDist=path.dirname(electronPath);
async function bytecode(entry,output){
 await bytenode.compileFile({filename:entry,output,electronMain:true,electronPath,compress:true});
 fs.unlinkSync(entry);
 if(fs.statSync(output).size<1000)throw Error('Invalid bytecode '+output);
}
async function nodeBundle(entry,output){
 await esbuild.build({entryPoints:[entry],outfile:output,bundle:true,format:'cjs',platform:'node',target:'node24',minify:true,sourcemap:false,legalComments:'none',packages:'external',external:['electron','bytenode'],define:{'import.meta.url':'__riverModuleUrl'},banner:{js:"const __riverModuleUrl=require('node:url').pathToFileURL(__filename).href;"},plugins:[{name:'desktop-server-api-entry',setup(build){build.onLoad({filter:/desktop[\\/]main\.cjs$/},args=>({contents:fs.readFileSync(args.path,'utf8').replace("await import(pathToFileURL(path.join(ROOT,'src/server.js')).href)","require(path.join(ROOT,'src/server.cjs'))"),loader:'js'}));build.onLoad({filter:/src[\\/]server\.js$/},args=>{if(args.path!==path.join(ROOT,'src/server.js'))return;const contents=fs.readFileSync(args.path,'utf8').replace('await import(pathToFileURL(voicePath))',"require(path.join(ROOT,'src','voice.cjs'))"),marker=contents.indexOf('\nif(process.argv[1]');if(marker<0)throw Error('Server CLI guard changed; review bytecode entry transform');return {contents:contents.slice(0,marker),loader:'js'};});}}]});
 await bytecode(output,output.replace(/\.cjs$/,'.jsc'));
 fs.writeFileSync(output,"require('bytenode');module.exports=require('./"+path.basename(output).replace(/\.cjs$/,'.jsc')+"');\n");
}
async function prepare(){
 resetStage();fs.mkdirSync(evidence,{recursive:true});
 const inputs=sourceManifest(),fingerprint=hash(JSON.stringify(inputs));
 const backup=path.join(ROOT,'.qa','protected-source-backups',stamp);
 for(const item of inputs)copy(path.join(ROOT,item.path),path.join(backup,item.path));
 json(path.join(evidence,'SOURCE-MANIFEST.json'),{at:new Date().toISOString(),version:pkg.version,fingerprint,files:inputs});
 fs.cpSync(path.join(ROOT,'public'),path.join(STAGE,'public'),{recursive:true,filter:f=>!/[\\/]reference-(male|female)\.png$/.test(f)});
 fs.cpSync(path.join(ROOT,'shared'),path.join(STAGE,'shared'),{recursive:true});
 copy(path.join(ROOT,'desktop/icon.ico'),path.join(STAGE,'desktop/icon.ico'));
 const gifts=fs.existsSync(path.join(ROOT,'resources/gifts/catalog.json'))?path.join(ROOT,'resources/gifts'):path.resolve(ROOT,'../shared/tiktok-gift-icons');
 const catalog=JSON.parse(fs.readFileSync(path.join(gifts,'catalog.json'),'utf8'));
 if(catalog.icons.length!==96)throw Error('Expected 96 verified gifts');
 copy(path.join(gifts,'catalog.json'),path.join(STAGE,'resources/gifts/catalog.json'));
 for(const gift of catalog.icons){if(!/^\d+$/.test(String(gift.tiktokGiftId)))throw Error('Unverified gift ID');const f=gift.transparentFile||gift.file;const from=path.resolve(gifts,f),to=path.resolve(STAGE,'resources/gifts',f);if(!from.startsWith(path.resolve(gifts)+path.sep)||!to.startsWith(path.join(STAGE,'resources/gifts')+path.sep))throw Error('Unsafe gift asset path');copy(from,to);}
 fs.cpSync(path.join(ROOT,'resources/voice'),path.join(STAGE,'resources/voice'),{recursive:true});
 for(const addon of ['loaders/GLTFLoader.js','utils/SkeletonUtils.js','utils/BufferGeometryUtils.js'])copy(path.join(ROOT,'node_modules/three/examples/jsm',addon),path.join(STAGE,'resources/three-addons',addon));
 console.log('Protecting browser entry bundles and served modules');
 for(const file of [...files(path.join(STAGE,'public')),...files(path.join(STAGE,'shared'))]){
  if(file.endsWith('.js')){const compact=await esbuild.transform(fs.readFileSync(file,'utf8'),{loader:'js',format:'esm',target:'es2022',minify:true,sourcemap:false,legalComments:'none'});fs.writeFileSync(file,protect(compact.code));}
  else if(file.endsWith('.css')){const compact=await esbuild.transform(fs.readFileSync(file,'utf8'),{loader:'css',minify:true,sourcemap:false});fs.writeFileSync(file,compact.code);}
 }
 for(const name of ['app.js','control.js']){
  const built=await esbuild.build({entryPoints:[path.join(ROOT,'public',name)],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',minify:true,sourcemap:false,legalComments:'none',external:['three','/vendor/*','/shared/*']});
  fs.writeFileSync(path.join(STAGE,'public',name),protect(built.outputFiles[0].text));
 }
 console.log('Compiling backend, voice service and desktop to Electron V8 bytecode');
 await nodeBundle(path.join(ROOT,'src/server.js'),path.join(STAGE,'src/server.cjs'));
 fs.writeFileSync(path.join(STAGE,'src/server.js'),"import core from './server.cjs';export const {createApp,MC_LINES}=core;\n");
 await nodeBundle(path.join(ROOT,'src/voice.js'),path.join(STAGE,'src/voice.cjs'));
 fs.writeFileSync(path.join(STAGE,'src/voice.js'),"import core from './voice.cjs';export const {createVoice,createVietnameseSynthesizer,synthesizeVietnamese}=core;\n");
 await nodeBundle(path.join(ROOT,'desktop/main.cjs'),path.join(STAGE,'desktop/main.cjs'));
 const credits=fs.readFileSync(path.join(ROOT,'docs/CREDITS.md'),'utf8')+'\n\n'+fs.readFileSync(path.join(ROOT,'public/assets/characters/CREDITS.md'),'utf8')+'\n\nTikTok LIVE Kit — bundled module license:\n'+fs.readFileSync(path.join(ROOT,'vendor/tiktok-live-kit/LICENSE'),'utf8');fs.writeFileSync(path.join(STAGE,'CREDITS.txt'),credits);
 const runtimePkg={name:pkg.name,version:pkg.version,description:pkg.description,author:'Mai Truong',private:true,type:'module',main:'desktop/main.cjs',dependencies:{...pkg.dependencies,bytenode:'2.1.0'}};
 json(path.join(STAGE,'package.json'),runtimePkg);
 // Isolate pnpm from the repository workspace: a production install here
 // must never prune the owner's development dependencies in the parent.
 fs.writeFileSync(path.join(STAGE,'pnpm-workspace.yaml'),"packages:\n  - '.'\nallowBuilds: {}\n");
 const install=spawnSync('pnpm.cmd',['install','--offline','--prod','--ignore-scripts','--node-linker=hoisted'],{cwd:STAGE,stdio:'inherit',shell:true,windowsHide:true});if(install.status!==0)throw Error('Protected stage dependency install failed');
 for(const file of files(STAGE))if(file.endsWith('.map'))fs.unlinkSync(file);
 const audit=spawnSync('pnpm.cmd',['audit','--prod','--json'],{cwd:STAGE,encoding:'utf8',shell:true,windowsHide:true,maxBuffer:10e6});
 let auditData;try{auditData=JSON.parse(audit.stdout);}catch{auditData={error:audit.stderr||audit.stdout||String(audit.error||'Audit failed')};}
 json(path.join(evidence,'DEPENDENCY-AUDIT.json'),{at:new Date().toISOString(),exitCode:audit.status,lockSha256:hash(fs.readFileSync(path.join(STAGE,'pnpm-lock.yaml'))),audit:auditData});
 const preserved=files(path.join(ROOT,'resources/voice')).concat(files(path.join(ROOT,'public/assets/characters')).filter(f=>f.endsWith('.glb'))).map(f=>({path:relative(f),sha256:hash(fs.readFileSync(f)),stagedSha256:hash(fs.readFileSync(path.join(STAGE,relative(f))))}));
 if(preserved.some(p=>p.sha256!==p.stagedSha256))throw Error('Voice or model changed during protection');
 json(path.join(evidence,'VOICE-MODEL-PRESERVATION.json'),{at:new Date().toISOString(),allIdentical:true,files:preserved,settingsSourceSha256:hash(fs.readFileSync(path.join(ROOT,'shared/rules.js')))});
 const staged=files(STAGE).filter(f=>!f.includes(path.sep+'node_modules'+path.sep)).sort().map(f=>({path:path.relative(STAGE,f).replaceAll('\\','/'),sha256:hash(fs.readFileSync(f)),bytes:fs.statSync(f).size}));
 json(path.join(evidence,'STAGE-MANIFEST.json'),{at:new Date().toISOString(),sourceFingerprint:fingerprint,files:staged});
 json(path.join(evidence,'PRE-RELEASE-SECURITY.json'),{at:new Date().toISOString(),version:pkg.version,sourceFingerprint:fingerprint,sourceBackup:backup,bundledMinified:true,browserObfuscated:true,backendDesktopVoiceBytecode:true,sourceMaps:false,licenseChecks:{applicable:false,reason:'No license gate, activation, key checks or updater in this game; no licensing system removed.'},pythonWorker:{applicable:false,reason:'No Python worker or Python runtime in this game.'},updater:{applicable:false,reason:'The app has no automatic update channel; installer replaces local app.'},authenticodeSigned:false,limitations:['Obfuscation and bytecode are not encryption and do not guarantee resistance to reverse engineering.','No publisher Authenticode signature or independent signed release manifest.']});
 console.log('Protected stage ready:',STAGE);
}
async function packageApp(){
 await builder.build({projectDir:STAGE,publish:'never',targets:builder.Platform.WINDOWS.createTarget(flags.has('--unpacked-only')?'dir':'nsis',builder.Arch.x64),config:{appId:'vn.maitruong.dongsong',productName:'Dong Song Dai Chien',electronVersion:JSON.parse(fs.readFileSync(path.join(electronDist,'../package.json'),'utf8')).version,electronDist,asar:true,npmRebuild:false,buildDependenciesFromSource:false,compression:'normal',directories:{output:OUT,buildResources:path.join(ROOT,'desktop')},files:['**/*','!**/*.map','!pnpm-lock.yaml','!pnpm-workspace.yaml','!**/test{,s}/**','!**/.bin/**','!**/*.md'],extraFiles:[{from:path.join(STAGE,'CREDITS.txt'),to:'CREDITS.txt'}],electronFuses:{runAsNode:false,enableCookieEncryption:true,enableNodeOptionsEnvironmentVariable:false,enableNodeCliInspectArguments:false,enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true},win:{icon:path.join(ROOT,'desktop/icon.ico'),signExecutable:false,artifactName:'Dong-Song-Dai-Chien-Setup-${version}.${ext}'},nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:'Dòng Sông Đại Chiến',runAfterFinish:false,deleteAppDataOnUninstall:false},publish:null}});
 const artifacts=files(OUT).filter(f=>!f.includes(path.sep+'evidence'+path.sep)&&(/\.exe$|\.blockmap$|app\.asar$/.test(f))).map(f=>({path:path.relative(OUT,f).replaceAll('\\','/'),sha256:hash(fs.readFileSync(f)),bytes:fs.statSync(f).size}));
 json(path.join(evidence,'BUILD-ARTIFACTS.json'),{at:new Date().toISOString(),version:pkg.version,artifacts});
 const setups=artifacts.filter(f=>!f.path.includes('/')&&f.path.endsWith('.exe'));fs.writeFileSync(path.join(OUT,'SHA256SUMS.txt'),setups.map(f=>f.sha256+'  '+f.path).join('\n')+'\n');
 console.log('PROTECTED BUILD:',OUT);
}
(async()=>{if(!flags.has('--package-only'))await prepare();if(!flags.has('--stage-only'))await packageApp();})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
