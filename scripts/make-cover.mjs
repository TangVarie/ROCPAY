// ============================================================
//  生成分享卡封面（5:4，1000×800）
//  源文件是同目录的 share-cover.html（青底 + 一句话 + 梨响的山），
//  这里只负责用无头浏览器把它截成 PNG，写两份：
//    assets/reward-cover.png                        企微群发「小程序卡片」封面（/api/deliver 上传）
//    miniprogram/miniprogram/images/share-cover.png 小程序转发卡（onShareAppMessage 的 imageUrl）
//
//  运行：node scripts/make-cover.mjs
//  需要本机能 import playwright（不进 package.json：线上不跑这个脚本），没有就先
//    npm i --no-save playwright && npx playwright install chromium
//  用到的字内嵌在 share-cover.html 里，生成时不用联网。
// ============================================================
import { mkdirSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(__dirname, 'share-cover.html');
const OUT_WECOM = resolve(__dirname, '../assets/reward-cover.png');
const OUT_MP = resolve(__dirname, '../miniprogram/miniprogram/images/share-cover.png');

// 用 CommonJS 的 require 找：它认 NODE_PATH，全局装的 playwright 也找得到（ESM import 不认）
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch (e) {
  console.error('找不到 playwright。先运行：npm i --no-save playwright && npx playwright install chromium');
  process.exit(1);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(SRC).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // 内嵌字体只截了封面上的几个字：文案改了没重新截，缺的字会退回系统字体，图照样能出。
  // 宁可失败也别静默出错图——逐字比较「内嵌字体」和「没有这个字体」时画出来的样子
  const miss = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const draw = (font, c) => {
      g.font = font;
      g.clearRect(0, 0, 300, 150);
      g.fillText(c, 20, 110);
      return g.getImageData(0, 0, 300, 150).data.join();
    };
    return [...new Set(document.body.innerText.replace(/\s/g, ''))].filter(
      (c) => draw('900 90px Cover, sans-serif', c) === draw('900 90px sans-serif', c)
    );
  });
  if (miss.length) throw new Error(`封面字体里没有这几个字：${miss.join('')}，封面没有生成`);
  mkdirSync(dirname(OUT_WECOM), { recursive: true });
  mkdirSync(dirname(OUT_MP), { recursive: true });
  await page.screenshot({ path: OUT_WECOM, type: 'png' });
  copyFileSync(OUT_WECOM, OUT_MP);
  console.log(`封面已生成：\n  ${OUT_WECOM}\n  ${OUT_MP}`);
} finally {
  await browser.close();
}
