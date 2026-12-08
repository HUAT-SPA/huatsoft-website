# HUAT 软件协会官网

湖北汽车工业学院软件协会官网。纯静态站点，用 [Astro](https://astro.build) 构建。

- 预览环境（腾讯云，开发测试用，2027-03 到期）：部署后由负责人在群里公布地址
- 正式环境（阿里云，与 OJ 同机）：v0.1 验收通过后由负责人上线
- **任务墙**（领取任务卡）：https://tasks.huatsoft.top 。在 issue 下评论 `/claim` 领取，看板自动更新。源码在 `board/`，部署见 [docs/维护者-任务墙部署.md](docs/维护者-任务墙部署.md)

## 第一次上手（10 分钟）

1. 安装 [Node.js](https://nodejs.org) 22 或更高版本，安装 [Git](https://git-scm.com)。
2. 克隆仓库并安装依赖：

   ```bash
   git clone <仓库地址>
   cd huatsoft-website
   npm install
   ```

3. 启动本地开发服务器：

   ```bash
   npm run dev
   ```

   浏览器打开终端里显示的地址（通常是 `http://localhost:4321`）。改代码保存后页面会自动刷新。

4. 读一遍 [CONTRIBUTING.md](CONTRIBUTING.md)（怎么提交改动），再照 [docs/示范-给首页加一张卡片.md](docs/示范-给首页加一张卡片.md) 走一遍。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 本地开发，改了自动刷新 |
| `npm run build` | 构建正式文件到 `dist/`（提交 PR 前自己跑一次） |
| `npm run preview` | 本地预览构建结果 |
| `npm run check:secrets` | 检查有没有误提交密钥 |

## 目录结构

```
src/
  pages/        每个 .astro 文件就是一个页面，文件名 = 网址（join.astro → /join）
  layouts/      页面外壳（导航 + 页脚），所有页面共用
  components/   可复用的小组件（卡片、占位块……）
  data/         网站内容数据（JSON / TS）。改内容优先改这里，不要写死在页面里
  styles/       全站样式
public/         原样复制的静态文件（图标、图片）
docs/           协作文档：示范、踩坑清单、接口约定、维护者说明
issues/v0.1/    v0.1 的任务卡原稿（导入 GitHub Issues 后以 issue 为准）
board/          任务墙前端（纯静态 HTML/CSS/JS，读 board/data/tasks.json）
scripts/board/  任务墙数据生成脚本
```

## 版本计划

| 版本 | 范围 | 状态 |
|---|---|---|
| v0.1 | 首页、关于协会、加入我们、联系方式、OJ 入口、404 | 进行中 |
| v0.2 | 活动列表与详情、资料链接页、成果展示 | 计划中 |
| 之后 | AI 问答（接协会 RAG，见 [docs/api-contract.md](docs/api-contract.md)）、深色模式等 | 计划中 |

每个版本先定范围，做不完就砍功能，不推迟上线。

## 文档索引

- [CONTRIBUTING.md](CONTRIBUTING.md)：协作流程、PR 要求、AI 使用约定、红线
- [docs/示范-给首页加一张卡片.md](docs/示范-给首页加一张卡片.md)：第一个 PR 的完整示范
- [docs/踩坑.md](docs/踩坑.md)：大家踩过的坑，谁踩谁写
- [docs/api-contract.md](docs/api-contract.md)：官网与 RAG 问答服务的接口约定
- [docs/维护者-部署与仓库设置.md](docs/维护者-部署与仓库设置.md)：负责人专用
- [docs/维护者-任务墙部署.md](docs/维护者-任务墙部署.md)：任务墙的测试、上线与日常维护
