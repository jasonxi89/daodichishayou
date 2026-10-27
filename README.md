# 到底吃啥哟

一款帮助用户决定“今天吃什么”的微信小程序，使用 Taro 4.1.11、React 18、TypeScript 和 Sass。

## 当前功能

- **抽啥吃啥**：分类菜单、1–10 份不重复推荐、签筒抽取仪式、结果页与单项换菜。
- **有啥做啥**：按已有食材和口味偏好推荐菜品，先看菜名，再按需加载流式做法；支持额外食材、加载更多与本地降级。
- 菜谱详情、微信分享、自定义菜单与御厨纸感主题。
- 后端真实热榜及每日快报；无有效热榜时不以 AI 生成结果充当热门数据，热榜和快报在过期及恢复前台时重新校验，过期内容自动隐藏。

## 版本

本地候选 **v1.11.1**，配套后端候选 **v1.15.4**。本次候选尚未上传或部署。

最近有记录的微信送审版本为后台 **1.9.3**，对应源码 **v1.11.0 / e6c5b8a**。当前线上版本与发布日期待核验，详见 [发布记录](docs/RELEASE_STATUS.md)。

## 开发与验证

```bash
npm ci
npm run typecheck
npm test -- --runInBand
npm run dev:weapp
```

生产构建：`npm run build:weapp`，在微信开发者工具中导入仓库根目录，加载 dist。Jest 的 globalSetup 会先构建小程序，测试无需另跑一次构建。

仅支持微信小程序。API 地址由 config/dev.ts 与 config/prod.ts 注入；生产地址为 https://food.zuitian.ai。

## 结构

- src/pages/index、result：抽签与结果。
- src/pages/ingredient、recipe：食材推荐与菜谱。
- src/components：菜单、签筒、份数、快报与自定义菜单。
- src/services/api.ts：后端接口与流式解析。
- src/__tests__：页面、交互、数据与接口回归测试。
- HANDOFF.md：历史决策、开发约定与待办。

后端独立仓库：[daodichishayou-backend](https://github.com/jasonxi89/daodichishayou-backend)。
