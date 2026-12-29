// 出错、空、筛选后没有：一句话加一个动作，工作台几处共用一套版式。
// 按钮只往外抛 action，具体做什么（重试、清除筛选）由页面决定。
// styleIsolation: apply-shared —— 字和按钮的样式都在 app.wxss
Component({
  properties: {
    title: { type: String, value: '' },
    desc: { type: String, value: '' }, // 标题说不清时才给
    btnText: { type: String, value: '' }, // 空 = 不出按钮
  },
  methods: {
    onAction() {
      this.triggerEvent('action');
    },
  },
});
