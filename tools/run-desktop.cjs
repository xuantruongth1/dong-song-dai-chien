const path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
let electron;
try{electron=require('electron');}catch(error){
  console.error('Chưa có Electron binary. Chạy pnpm install --frozen-lockfile --ignore-scripts, rồi node node_modules/electron/install.js.');
  process.exit(1);
}
if(process.argv.includes('--check')){
  if(!require('node:fs').existsSync(electron))throw Error('Electron binary không tồn tại.');
  console.log('Desktop dependency ready: Electron '+require('electron/package.json').version);
  process.exit(0);
}
const environment={...process.env};delete environment.ELECTRON_RUN_AS_NODE;
const child=spawn(electron,[path.join(root,'desktop/main.cjs')],{cwd:root,env:environment,stdio:'inherit',windowsHide:true});
child.on('exit',code=>process.exit(code||0));child.on('error',error=>{console.error(error.message);process.exit(1);});
