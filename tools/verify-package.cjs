const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const requireBuild=createRequire(path.join(root,'package.json'));
const asar=requireBuild('@electron/asar');
const output=path.join(root,'release',pkg.version),archive=path.join(output,'win-unpacked/resources/app.asar');
const normalize=p=>p.replaceAll('\\','/').replace(/^\/+/,''),files=asar.listPackage(archive).map(normalize);
const read=name=>asar.extractFile(archive,path.normalize(name));
const required=['desktop/main.cjs','src/server.js','src/camera-director.js','src/direct-live.mjs','src/welcome.js','shared/river-layout.js','public/scene.js','public/river-landscape.js','public/river-vip.js','public/assets/river/riverbed-stones-v1.png','public/assets/river/forest-boulders-v1.png','public/assets/characters/angler-male.glb','public/assets/characters/angler-female.glb','public/assets/fonts/noto-sans-vietnamese.ttf','resources/gifts/catalog.json','resources/voice/manifest.json'];
for(const name of required)assert.ok(files.includes(name),'Missing '+name);
for(const relative of ['loaders/GLTFLoader.js','utils/SkeletonUtils.js','utils/BufferGeometryUtils.js']){const name='resources/three-addons/'+relative;assert.ok(files.includes(name),'Missing runtime addon '+relative);assert.ok(read(name).equals(fs.readFileSync(path.join(root,'node_modules/three/examples/jsm',relative))),'Stale addon '+relative);}
for(const name of files)assert.ok(!/^(?:data|\.qa|\.git)\/|(?:^|\/)\.env(?:\.|$)|\.map$|river-live\.json$|desktop\.json$/.test(name),'Private/dev data in package: '+name);
for(const dir of ['src','shared','public','desktop'])for(const name of fs.readdirSync(path.join(root,dir))){if(!/\.(?:[cm]?js|css|html)$/.test(name))continue;const relative=dir+'/'+name;assert.ok(read(relative).equals(fs.readFileSync(path.join(root,relative))),'Stale packaged file: '+relative);}
const gifts=JSON.parse(read('resources/gifts/catalog.json'));assert.equal(gifts.icons.length,96);
for(const gift of gifts.icons){const icon='resources/gifts/'+normalize(gift.transparentFile||gift.file);assert.ok(files.includes(icon),'Missing gift '+gift.id);}
const voices=JSON.parse(read('resources/voice/manifest.json'));assert.equal(voices.available,14);assert.equal(voices.failures,0);
assert.equal(files.filter(name=>/^resources\/voice\/[a-f0-9]{32}\.mp3$/.test(name)).length,14);
const setup=`Dong-Song-Dai-Chien-Setup-${pkg.version}.exe`,sum=crypto.createHash('sha256').update(fs.readFileSync(path.join(output,setup))).digest('hex');
assert.ok(fs.readFileSync(path.join(output,'SHA256SUMS.txt'),'utf8').includes(sum+'  '+setup));
const report={at:new Date().toISOString(),version:pkg.version,archiveBytes:fs.statSync(archive).size,setupBytes:fs.statSync(path.join(output,setup)).size,setupSha256:sum,runtimeMatchesSource:true,gifts:96,cachedVoiceLines:14,privateDataExcluded:true};
fs.mkdirSync(path.join(root,'.qa'),{recursive:true});fs.writeFileSync(path.join(root,'.qa/package-verification-20261126.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
