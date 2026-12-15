// 全站共用的基础信息。改这里，所有页面一起变。
// 标了【待确认】的内容由负责人确认后再改，新生不要自己编。

export const site = {
  name: 'HUAT 软件协会',
  fullName: '湖北汽车工业学院软件与程序设计协会',
  description: '湖北汽车工业学院软件与程序设计协会官网：算法与软件两个方向，OJ 平台、学习资料与活动信息。',

  // OJ 平台地址【待确认：迁移后的正式子域名】
  ojUrl: 'https://oj.huatsoft.top',

  // GitHub 仓库地址
  githubUrl: 'https://github.com/HUAT-SPA/huatsoft-website',

  // 顶部导航。新增页面后在这里加一项。
  nav: [
    { label: '首页', href: '/' },
    { label: '关于协会', href: '/about' },
    { label: '加入我们', href: '/join' },
    { label: '联系方式', href: '/contact' },
  ],
};
