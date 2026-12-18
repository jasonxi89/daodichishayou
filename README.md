# 到底吃啥哟

帮人选一餐的微信小程序。用 Taro 4.1.11、React 18、TypeScript 和 Sass 开发。

[新版功能、资料保存位置和评价依据](docs/2026-12-18-meals.md)

## 怎么用

- **抽啥吃啥**。直接点「为我定夺」，也可以挑分类、改道数或点候选菜单划掉这次不想吃的菜。默认「随便」随本地饭点变化。一次抽 1 到 10 道，最多抽到当前候选总数。
- **定下这顿**。可以跳过摇签，单独换菜或撤销上次换菜。「就它了！」把确认时的菜单记到本机。点左上角「最近吃过」查菜谱或删除记录。「避开近 3 餐」默认关闭，打开后按菜名过滤。
- **分享菜单**。分享和确认分开。朋友可看这份菜单，点菜名旁的「菜谱」查做法，或自己抽签。链接太长时改为复制完整菜单。
- **有啥做啥**。可点选、批量输入或沿用上次的食材。先看菜名，再加载做法。网络不可用或线上没有匹配时，按主料查本地菜谱，允许额外买菜时最多补两种主料。
- **去买菜、回家做**。从菜谱加食材，或从推荐详情把缺的加入买菜清单。按菜保留原用量，勾掉已有食材后可以复制待买项。做完一步，点一下打勾。
- 首页点「常吃的店」→「＋ 记一家」→ 填店名 →「保存店铺」。常点菜、人均、步行分钟和地图位置都可不填，保存无需定位。支持复制菜名，外卖跳转默认关闭。
- 点「一起定」或「家庭点菜」可以同屏选择。跨设备需要配套后端。点「配一桌」可按人数生成菜单和买菜清单，支持保留菜品、补买一种主料和安排三天晚饭。

店铺、口味和收藏、自定义菜单、最近 30 餐、避开开关、上次食材和买菜清单都保存在本机。清除小程序数据或换机后无法从云端恢复。做菜进度只在当前页面保留。在线推荐会按原有机制将选中的食材和偏好发给配套服务。

## 当前版本

本地候选 **v1.13.0**，未上传。配套后端 v1.17.0，未部署。最近有记录的微信送审版本为后台 **1.9.3**，对应源码 **v1.11.0 / e6c5b8a**。详见[发布记录](docs/RELEASE_STATUS.md)和[同类评价与本次取舍](docs/2026-12-17-product-review.md)。

## 开发与验证

```bash
npm ci
npm run typecheck
npm test -- --runInBand
npm run dev:weapp
```

仅支持微信小程序。生产构建使用 `npm run build:weapp`。微信开发者工具导入仓库根目录，编译后加载 `dist`。Jest 的 globalSetup 会先用生产配置构建小程序。

开发和生产地址分别由 `config/dev.ts`、`config/prod.ts` 注入。生产地址为 [food.zuitian.ai](https://food.zuitian.ai)。热榜只取近 48 小时有效观测，快报需有有效期。前台恢复和到期时重新校验。没有可用的快报时，首页展示当前候选菜。

## 主要代码

- `src/pages/places`、`src/pages/together`、`src/pages/taste`、`src/pages/plan` 分别负责店铺、邀请、偏好和配菜，`src/services/kitchen.ts` 负责新接口与目录缓存。
- `src/data/starter.json` 与后端 `app/kitchen/data/starter.json` 保持一致。菜谱反馈不自动更改内容。

- `src/pages/index` 和 `src/pages/result` 负责抽签与确认。`src/utils/mealHistory.ts` 管理最近菜单，`src/utils/menu.ts` 处理换菜和分享。
- `src/pages/ingredient` 负责食材输入、推荐和做法。`src/pages/recipe` 展示单菜详情。两处共用 `ShoppingList` 和 `CookingSteps`。
- `src/services/api.ts` 封装接口与流式解析。`src/data/recipes.ts` 收录本地菜谱和主料匹配规则。
- `src/__tests__` 收录页面、交互、数据和接口测试。`HANDOFF.md` 记录开发约定与历史决策。
- `tools/artwork` 保留插画矢量原稿。小程序实际打包 `src/assets` 下同名 PNG。字体用 `npm run subset-fonts` 从本机源文件生成。

[配套后端仓库](https://github.com/jasonxi89/daodichishayou-backend)
