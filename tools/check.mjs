import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let count = 0;
for (const directory of ['src', 'public', 'shared', 'test', 'desktop', 'tools']) {
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    if (!entry.isFile() || !/\.[cm]?js$/.test(entry.name)) continue;
    const filename = path.join(root, directory, entry.name);
    const check = spawnSync(process.execPath, ['--check', filename], { encoding: 'utf8', windowsHide: true });
    if (check.status !== 0) { process.stderr.write(check.stderr || check.error?.message || `Lỗi cú pháp ${filename}`); process.exit(1); }
    count++;
  }
}
for (const filename of ['public/index.html', 'public/control.html', 'public/style.css', 'public/scene.js', 'public/hud.js', 'public/app.js', 'node_modules/three/build/three.module.js', 'node_modules/three/build/three.core.js']) {
  if (!fs.existsSync(path.join(root, filename))) throw new Error(`Thiếu tệp: ${filename}`);
}
console.log(`Đã kiểm tra cú pháp ${count} module và tài nguyên khởi chạy.`);
