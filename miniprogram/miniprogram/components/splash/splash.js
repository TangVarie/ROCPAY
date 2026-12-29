// 开屏组件。亮不亮挂在冷启动上——App.onLaunch 置位，组件 attached 时取走；
// 顺序：onLaunch → onShow → 页面 onLoad → 组件 attached，冷启动时 attached 一定能取到；热启动不重跑 onLaunch，取不到，不亮。
//
// 停多久：第一次打开是品牌仪式，停够 SHOW_MIN_FIRST 让人看清，并亮出「跳过」；
// 之后的冷启动只是顺手遮住加载，最短停 SHOW_MIN_DAILY（防止数据秒回时青面一闪而过），不再强制等。
// 然后看页面数据到了没（属性 ready，由页面绑定自己的加载状态）——没到就继续停，山一层层轮着亮，亮出「跳过」，
// 到了再淡出。这样用户只经历一屏：不会开屏刚走、页面自己的加载态又来一遍。
// SHOW_MAX 兜底：网络再慢也不能把人困在青面后面，到点淡出，页面自己的加载/出错态接手。
const SHOW_MIN_FIRST = 1800; // 第一次打开的最短停留
const SHOW_MIN_DAILY = 600;  // 之后的最短停留
const SHOW_MAX = 4000;       // 最长停留（等数据的上限）
const LEAVE_MS = 240;        // 淡出（与 wxss splashOut 一致）
const SEEN_KEY = 'splash_seen_v1'; // 看过一次完整开屏（本地存储，清缓存后算第一次）

/** 这台手机是不是第一次看到开屏；读存储出错按「看过」算，宁可短不可长 */
function isFirstRun() {
  try {
    return !wx.getStorageSync(SEEN_KEY);
  } catch (e) {
    return false;
  }
}

// 导航栏跟着页面的底走。系统 API 吃不到 wxss 变量，只能写值，和 tokens/miniprogram.wxss 一致。
// 每项：[浅色模式, 深色模式]，各是 [字色, 底色]
const NAV = {
  field: [['#000000', '#7ed1cd'], ['#000000', '#7ed1cd']], // ok: 导航栏的底色
  deep: [['#ffffff', '#141414'], ['#ffffff', '#141414']],
  tint: [['#000000', '#e9f7f6'], ['#ffffff', '#17302f']],
  paper: [['#000000', '#ffffff'], ['#ffffff', '#1c2020']],
};

function isDark() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    return !!info && info.theme === 'dark';
  } catch (e) {
    return false;
  }
}

Component({
  properties: {
    // 页面数据是否已到（领取页：mode!=='loading'；工作台：ready）。出错态也算「到了」——错误要让人看见
    ready: { type: Boolean, value: false },
    // 页面这会儿是哪种底（field / deep / tint / paper，由 view.wxs 按状态算）。开屏退场后导航栏换成它，之后跟着它变
    ground: { type: String, value: 'paper' },
  },
  // first：第一次打开（显示「跳过」）；waiting：停够了但页面数据还没到（山轮着亮，显示「跳过」）
  data: { visible: false, leaving: false, waiting: false, first: false },
  observers: {
    ready(v) { if (v) this.check(); },
    ground() { this.paint(); },
  },
  pageLifetimes: {
    // 别的页面盖在上面时不刷：setNavigationBarColor 改的是当前页，会刷到别人头上。回来再补
    show() { this._hidden = false; this.paint(); },
    hide() { this._hidden = true; },
  },
  lifetimes: {
    attached() {
      if (wx.onThemeChange) {
        this._onTheme = () => this.paint();
        wx.onThemeChange(this._onTheme);
      }
      const app = getApp();
      if (!app || typeof app.consumeSplash !== 'function' || !app.consumeSplash()) return;
      this._minDone = false;
      const first = isFirstRun();
      this.setData({ visible: true, leaving: false, waiting: false, first });
      if (first) {
        try { wx.setStorageSync(SEEN_KEY, 1); } catch (e) { /* 存不上下次再完整看一遍，无妨 */ }
      }
      this.paint();
      this._tMin = setTimeout(() => { this._minDone = true; this.check(); }, first ? SHOW_MIN_FIRST : SHOW_MIN_DAILY);
      this._tMax = setTimeout(() => this.dismiss(), SHOW_MAX);
    },
    detached() {
      this.clearTimers();
      if (this._onTheme && wx.offThemeChange) wx.offThemeChange(this._onTheme);
    },
  },
  methods: {
    /** 最短停留已过 × 数据已到 → 走；已过但没到 → 让山轮着亮，继续等 */
    check() {
      if (!this.data.visible || this.data.leaving || !this._minDone) return;
      if (this.properties.ready) this.dismiss();
      else if (!this.data.waiting) this.setData({ waiting: true });
    },
    skip() { this.dismiss(); },
    dismiss() {
      if (!this.data.visible || this.data.leaving) return;
      this.clearTimers();
      this.setData({ leaving: true });
      // 导航栏等淡出结束再还原：提前换会在青面还没退干净时先冒出一条别的颜色
      this._tLeave = setTimeout(() => {
        this.setData({ visible: false, leaving: false, waiting: false });
        this.paint();
      }, LEAVE_MS);
    },
    /** 导航栏和下拉露出来的那块，都换成现在的底；开屏还在就是标志青 */
    paint() {
      if (this._hidden) return;
      const g = this.data.visible ? 'field' : this.properties.ground;
      const [frontColor, backgroundColor] = (NAV[g] || NAV.paper)[isDark() ? 1 : 0];
      try {
        wx.setNavigationBarColor({ frontColor, backgroundColor, animation: { duration: this._painted ? 480 : 0, timingFunc: 'easeInOut' } });
        this._painted = true;
        wx.setBackgroundColor({ backgroundColorTop: backgroundColor });
        wx.setBackgroundTextStyle({ textStyle: frontColor === '#ffffff' ? 'light' : 'dark' });
      } catch (e) { /* 老基础库没有也无妨 */ }
    },
    clearTimers() {
      clearTimeout(this._tMin);
      clearTimeout(this._tMax);
      clearTimeout(this._tLeave);
    },
  },
});
