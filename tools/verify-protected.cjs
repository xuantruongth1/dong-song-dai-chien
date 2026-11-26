// Offline audit only. This script never reads publishing credentials or uploads.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),local=createRequire(path.join(root,'package.json')),legacy=createRequire(path.resolve(root,'../dance-live/packaging/package.json'));
const r=name=>{try{return local(name);}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;return legacy(name);}};
const asar=r('@electron/asar'),{getCurrentFuseWire,FuseV1Options}=r('@electron/fuses');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const out=path.join(root,'release',pkg.version+'-protected'),stage=path.join(root,'.protected-stage'),evidence=path.join(out,'evidence');
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const readJSON=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const archive=path.join(out,'win-unpacked/resources/app.asar'),exe=path.join(out,'win-unpacked/Dong Song Dai Chien.exe');
(async()=>{
 const files=asar.listPackage(archive).map(f=>f.replaceAll('\\','/').replace(/^\//,'')),read=f=>f==='CREDITS.txt'?fs.readFileSync(path.join(out,'win-unpacked/CREDITS.txt')):asar.extractFile(archive,path.normalize(f));
 const source=readJSON(path.join(evidence,'SOURCE-MANIFEST.json')),stageInfo=readJSON(path.join(evidence,'STAGE-MANIFEST.json'));
 assert.equal(source.version,pkg.version);assert.equal(stageInfo.sourceFingerprint,source.fingerprint);
 assert.equal(sha(JSON.stringify(source.files)),source.fingerprint);
 for(const item of source.files)assert.equal(sha(fs.readFileSync(path.join(root,item.path))),item.sha256,'Source changed after fingerprint: '+item.path);
 for(const item of stageInfo.files){if(['pnpm-lock.yaml','pnpm-workspace.yaml'].includes(item.path)||item.path.endsWith('.md'))continue;assert.ok(item.path==='CREDITS.txt'||files.includes(item.path),'Staged file missing from package: '+item.path);assert.equal(sha(read(item.path)),item.sha256,'Stage-to-ASAR mismatch: '+item.path);}
 assert.equal(JSON.parse(read('package.json')).version,pkg.version);
 for(const file of files)assert.ok(!/^(?:data|\.qa|\.git)\/|(?:^|\/)\.env(?:\.|$)|\.map$|river-live\.json$|desktop\.json$|activation\.dat$/.test(file),'Private/development file: '+file);
 for(const file of ['src/server.jsc','src/voice.jsc','desktop/main.jsc'])assert.ok(read(file).length>1000,'Missing bytecode '+file);
 for(const file of ['src/server.cjs','src/voice.cjs','desktop/main.cjs']){const loader=read(file).toString();assert.ok(loader.length<200&&loader.includes("require('bytenode')"),'Nontrivial plaintext loader '+file);}
 for(const file of ['src/server.js','src/voice.js'])assert.ok(read(file).length<250,'Nontrivial ESM loader '+file);
 assert.ok(!files.some(f=>/^src\/(?:game|camera-director|direct-live|live-manager|welcome)\.[cm]?js$/.test(f)),'Original private backend source included');
 for(const file of files.filter(f=>/^(?:public|shared)\/.*\.js$/.test(f))){const code=read(file).toString();assert.ok(code.startsWith('/*! River protected runtime:'),'Unprotected browser code '+file);assert.ok(!code.includes('sourceMappingURL='));}
 const preservation=readJSON(path.join(evidence,'VOICE-MODEL-PRESERVATION.json'));assert.equal(preservation.allIdentical,true);
 for(const item of preservation.files){assert.equal(item.sha256,item.stagedSha256);assert.equal(sha(read(item.path)),item.sha256,'Voice/model mismatch '+item.path);}
 assert.equal(files.filter(f=>/^resources\/voice\/[a-f0-9]{32}\.mp3$/.test(f)).length,14);
 const gifts=JSON.parse(read('resources/gifts/catalog.json'));assert.equal(gifts.icons.length,96);
 for(const gift of gifts.icons){assert.match(String(gift.tiktokGiftId),/^\d+$/);assert.ok(files.includes('resources/gifts/'+(gift.transparentFile||gift.file).replaceAll('\\','/')));}
 assert.match(read('CREDITS.txt').toString(),/Permission is hereby granted/,'Bundled MIT notice missing');
 const fuse=await getCurrentFuseWire(exe),expected={RunAsNode:48,EnableCookieEncryption:49,EnableNodeOptionsEnvironmentVariable:48,EnableNodeCliInspectArguments:48,EnableEmbeddedAsarIntegrityValidation:49,OnlyLoadAppFromAsar:49};
 for(const [key,value]of Object.entries(expected))assert.equal(fuse[FuseV1Options[key]],value,'Fuse '+key);
 const header=asar.getRawHeader(archive),headerHash=sha(header.headerString),exeBytes=fs.readFileSync(exe);
 assert.ok(exeBytes.includes(Buffer.from(headerHash))||exeBytes.includes(Buffer.from(headerHash,'utf16le')),'Embedded ASAR header integrity hash missing');
 const artifacts=readJSON(path.join(evidence,'BUILD-ARTIFACTS.json'));
 for(const item of artifacts.artifacts)assert.equal(sha(fs.readFileSync(path.join(out,item.path))),item.sha256,'Artifact mismatch '+item.path);
 const setup='Dong-Song-Dai-Chien-Setup-'+pkg.version+'.exe',setupHash=sha(fs.readFileSync(path.join(out,setup)));
 assert.ok(fs.readFileSync(path.join(out,'SHA256SUMS.txt'),'utf8').includes(setupHash+'  '+setup));
 const audit=readJSON(path.join(evidence,'DEPENDENCY-AUDIT.json'));
 assert.ok(Date.now()-Date.parse(audit.at)<72*3600000,'Dependency audit older than 72h');
 assert.equal(audit.lockSha256,sha(fs.readFileSync(path.join(stage,'pnpm-lock.yaml'))),'Audit lock mismatch');
 assert.ok(!audit.audit.error,'Dependency audit unavailable');
 const vulnerabilities=audit.audit.metadata?.vulnerabilities;
 assert.ok(vulnerabilities,'Audit metadata missing');
 assert.equal(vulnerabilities.high,0,'High-severity dependency advisories');assert.equal(vulnerabilities.critical,0,'Critical dependency advisories');
 const report={at:new Date().toISOString(),version:pkg.version,sourceFingerprint:source.fingerprint,asarSha256:sha(fs.readFileSync(archive)),exeSha256:sha(exeBytes),setupSha256:setupHash,serverVoiceDesktopBytecode:true,browserBundledMinifiedObfuscated:true,sourceMaps:false,privateDataExcluded:true,voices14Preserved:true,modelsPreserved:true,gifts:96,fuses:expected,embeddedAsarIntegrity:true,dependencyVulnerabilities:vulnerabilities,authenticodeSigned:false,licenseChecks:'not applicable: no license/activation system',pythonWorker:'not applicable: no Python worker',automaticUpdater:'not applicable: no automatic updater',limitations:['Bytecode and obfuscation do not guarantee resistance to reverse engineering.','No Authenticode publisher signature or independent signed update manifest.']};
 fs.writeFileSync(path.join(evidence,'PROTECTION-REPORT.json'),JSON.stringify(report,null,2));
 fs.writeFileSync(path.join(evidence,'RELEASE-PREFLIGHT.json'),JSON.stringify({...report,offlinePreflight:true,staticChecksPassed:true,runtimeSmokeRequired:true,publishReady:false,reason:'Root must confirm protected headless/native EXE smoke reports match this ASAR before publishing.'},null,2));
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
