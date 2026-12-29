#!/usr/bin/env node
// ============================================================
//  用微信自己的编译器把小程序的 wxml / wxs / wxss 编译一遍，再把截图用的每个状态渲染一遍。
//
//  为什么要它：wxs 看着像 js，其实少很多东西——view.wxs 里写过一次 Number(x)，当 js 测全都对，
//  到开发者工具里整页编译不过。这个脚本不用开工具，几秒钟就能发现这类错。
//
//  用法：
//    npm i --no-save miniprogram-compiler      # 微信官方的包，里面是 wcc / wcsc，Windows、Mac、Linux 都有
//    npm run mp:compile
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const { MP, shots, initialData } = require('./mp-shots.cjs');

let bin;
try {
  const os = { win32: 'windows', darwin: 'mac' }[process.platform] || 'linux';
  bin = path.join(path.dirname(require.resolve('miniprogram-compiler/package.json')), 'bin', os);
} catch (e) {
  console.error('找不到 miniprogram-compiler。先运行：npm i --no-save miniprogram-compiler');
  process.exit(1);
}

const files = fs.readdirSync(MP, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).sort();
const ext = (e) => files.filter((f) => f.endsWith(e));

function run(name, args) {
  const exe = path.join(bin, process.platform === 'win32' ? `${name}.exe` : name);
  if (process.platform !== 'win32') fs.chmodSync(exe, 0o755); // 包里的 Linux 版没带执行权限
  const r = spawnSync(exe, args, { cwd: MP, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
  if (r.error) throw r.error;
  if (r.status !== 0 || !r.stdout) {
    console.error(`✗ 编译没过：${(r.stderr || '').trim() || `${name} 退出码 ${r.status}`}`);
    process.exit(1);
  }
  return r.stdout;
}

// 每个 wxml 用了哪些组件，编译器要这样一串：个数 页面 组件数 组件名……
// -ds 不能省：没有它，wxs 运行时出的错会被悄悄吞掉，画面上只是少一块
const comps = ext('.wxml').map((f) => {
  const json = path.join(MP, f.replace(/\.wxml$/, '.json'));
  const names = Object.keys((fs.existsSync(json) && JSON.parse(fs.readFileSync(json, 'utf8')).usingComponents) || {});
  return names.length ? [f, names.length, ...names] : null;
}).filter(Boolean);
const js = run('wcc', ['-d', '-ds', '-cc', [comps.length, ...comps.flat()].join(' '), ...ext('.wxml'), ...ext('.wxs'), '-gn', '$gwx']);
run('wcsc', ['-db', '-pc', '0', ...ext('.wxss')]);
console.log(`编译通过：${ext('.wxml').length} 个 wxml、${ext('.wxs').length} 个 wxs、${ext('.wxss').length} 个 wxss`);

// 渲染：编译结果里的错误只会打到 console，不一定抛出来，所以两样都接住
const errs = [];
const say = (...a) => errs.push(a.map((x) => (x && x.stack) || (typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 300));
const box = { console: { log: say, warn: say, error: say, info: say }, navigator: { userAgent: '' } };
box.window = box;
vm.createContext(box);
vm.runInContext(js, box);

let bad = 0;
for (const s of shots) {
  errs.length = 0;
  let out = '';
  try {
    box.data = JSON.stringify({ ...initialData(s.page), ...s.data });
    out = vm.runInContext(`JSON.stringify($gwx('pages/${s.page}/${s.page}.wxml')(JSON.parse(data), {}))`, box) || '';
  } catch (e) {
    errs.push(e.message);
  }
  if (!errs.length && out.length < 200) errs.push('渲染出来是空的');
  const odd = out.match(/"[^"]*(?:NaN|\[object Object\])[^"]*"/);
  if (odd) errs.push(`画面里出现 ${odd[0].slice(0, 80)}`);
  if (errs.length) {
    bad++;
    console.error(`✗ ${s.name}：${errs[0]}`);
  }
}
console.log(bad ? `${shots.length} 个状态里有 ${bad} 个渲染出错` : `${shots.length} 个状态都渲染得出来`);
process.exit(bad ? 1 : 0);
