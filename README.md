# Cyril Fan 的个人网站

Cyril Fan 的科研个人主页与博客，基于 [Axi404/Axi-Theme](https://github.com/Axi404/Axi-Theme) 定制，使用 Astro 7 和 Tailwind 4 生成静态页面。

正式域名配置为 **[cyril-fan.top](https://cyril-fan.top/)**，公开源码仓库为 **[Cyril-Fan/Cyril-Fan.github.io](https://github.com/Cyril-Fan/Cyril-Fan.github.io)**。域名解析、GitHub Pages 部署和 HTTPS 状态应以控制台与实际访问结果为准。

**日常内容可以直接在 [站长后台](https://cyril-fan.top/admin/) 编辑并发布。** 使用现有站长账号，支持文章、友链、双语个人资料、学术项目和图片库；提供浏览器本地暂存与恢复、原文件对比、选择文件发布、图片引用检查及 Git 历史恢复。操作见 [CMS-GUIDE.md](CMS-GUIDE.md)，源码位置见 [网站内容位置地图](SITE-CONTENT-MAP.md)。

## 首版内容

- 中文默认页面与英文基础页面：首页、研究、项目、关于、友链。
- 站内搜索、明暗主题、手机适配、分类、标签、RSS，以及与 GitHub 主页同步的浅／深色贡献蛇动画。关闭动画后切换为同尺寸的真实贡献日历，支持悬停、点击、键盘及日期查询。
- 暂无公开文章、论文、项目或友链时显示空状态；主页底部展示匿名全站访问次数（PV），不按独立人数追踪。
- 关于页与文章留言支持已验证邮箱的密码账户，中英文共用讨论，支持 CommonMark、GFM、公式与发布前预览。原始 HTML 按文本显示，外部图片经点击后加载。配置与验收见 [COMMENTS-SETUP.md](./COMMENTS-SETUP.md)。

## 本地开发

安装 Node.js 24 与 npm，在项目目录运行：

```sh
npm ci
npm run dev
```

浏览器打开终端提示的本地地址。提交前运行：

```sh
npm test
npm run test:database
npm run build
npm run preview
```

`npm ci` 按锁文件安装依赖；`npm test` 执行认证、评论、Markdown、主题、图标、目录与贡献图回归；`npm run test:database` 在本地 PGlite 中验证权限，不连接正式数据库。`build` 读取本人 GitHub 资料仓库同一提交的日历和两套原版蛇动画，校验通过后生成静态日历，再执行 Astro 检查、生成统一图标和 `dist/`，逐页校验后生成搜索索引。请通过 `preview` 验证站内搜索。

构建与浏览器共用 `contribution-feed.ts`：先读取 `Cyril-Fan/Cyril-Fan` 的 main 提交号，再按这个固定提交获取日历、浅色 SVG 和深色 SVG。若匿名提交查询被限流，则读取 main 的公开文件，仍须通过整包校验；此时 sourceCommit 为 null，不伪造提交号。校验日历连续性、总数、时间、资料仓库的 `snake_calendar_hash`、每个 SVG 格子的坐标与实际颜色等级（包括原版 base36 字母编号 ca、cb 等）。直接保留 GitHub 主页的原版 Platane/snk 动画，不再使用本站自写寻路。资料工作流生成到一半、读取失败或文件不一致时，不替换完整版本。

网站工作流每小时尝试更新构建快照。浏览器在首页可见时另检查最新资料提交，每个页面最多每 2 分钟一次；两个新图解码完成后，才同时更新动画、日历和总数。GitHub 不可用时会读取本站最新发布的完整快照；构建也优先恢复线上较新的整包，再尝试 GitHub。失败不会伪造更新日期或把新版本换回旧版本，超过 36 小时会提示延迟，不影响静态日历查询。浏览器请求不带本站登录凭据或页面地址，CI 的短期 token 只发给 GitHub API。GitHub 数据、任务队列和 CDN 仍可能延迟。展开贡献总数可查看数据日期及 24 小时制更新时间。

`npm run test:content` 在 `work/` 下的独立临时目录构建中英文样例，检查静态 MDX、公式、代码、图片、回退、草稿、合集及 RSS。验收后删除该临时目录。正式站只部署 `dist/`。

本机浏览器验收可在运行上述命令前设置 `SITE_LOCAL_PREVIEW=1`，再运行 `node scripts/preview-isolated.mjs`，按终端提示打开本机验收页。验收页限制外部请求，生成的预览仅位于忽略提交的 `work/review-preview/`。

在验收页地址末尾加 `?switch=1` 可检查中英文往返切换。站内语言按钮会在当前标签页临时记录阅读位置，优先对齐同一内容块，同时保留站内搜索词和朋友圈已展开的条数。新页面读取一次后即清除记录。两种语言的内容结构不同时按可用位置近似恢复，主动滚动或操作后停止校正。

正式提交和手动发布执行完整测试、构建及上线检查。每小时的定时任务尝试刷新订阅和贡献快照，只有当前已部署版本的展示数据变化才会重新构建。调度、上游刷新和缓存均可能延迟。

推送到 main 或手动发布时，GitHub Actions 从锁文件安装依赖，运行 `npm test`、`npm run test:database`、`npm run test:content` 和 `npm run check`。随后生成图片引用索引、刷新公开数据、复核贡献图并构建。定时任务只在正式站与当前提交一致且数据发生变化时部署。部署后会对照正式域名的提交号和数据快照，缓存尚未更新时提示等待确认，无需再次提交。

隔离验收使用 `npm run test:content` 生成的 `work/review-preview`。用 `node scripts/preview-isolated.mjs` 打开本机 `/check.html` 检查布局，加 `?switch=1` 检查切换语言时的阅读位置。后台使用 `tests/content-browser-fixture.mjs`，将 `CONTENT_FIXTURE_DIST` 设为该预览目录，访问 `/editor-check.html`。测试只用本机模拟账号和仓库。

## 写作与维护

日常新增文章、草稿、图片与英文译文的方法见 [CONTENT-GUIDE.md](./CONTENT-GUIDE.md)。

评论数据库迁移位于 `supabase/migrations/`，前端只接收两个公开项目变量，私钥不能提交到仓库。依赖迁移、安全边界及验收记录见 [SECURITY-NOTES.md](./SECURITY-NOTES.md)。

| 内容 | 维护位置 |
| --- | --- |
| 站点名、域名、导航、页脚仓库与集成开关 | `src/site.config.ts` |
| 个人邮箱、GitHub 用户名和社交链接 | 后台“首页与关于” → `src/data/profile.json` |
| 双语首页与关于 | 后台“首页与关于”；发布为 `src/data/profile.json` |
| 研究与项目 | 后台“学术与项目” → `src/data/academic.json`，关于页默认沿用同语言的研究兴趣 |
| 博客文章 | 后台“博客” → 分类 → 文章，发布为 `src/content/blogs/<research|tech|daily>/<slug>/index.md` 和可选 `index-en.md` |
| 主页与评论站长头像 | 后台“首页与关于”维护 `src/data/profile.json` 的 `avatar`，构建生成各尺寸展示图和固定的 `/avatar/avatar.png` |
| 关于页照片 | 后台“首页与关于”的照片字段；空值隐藏照片，替换通过图片库同步引用 |
| 友链与朋友圈 | 后台“友链”生成 `public/links.json`；按名称字典序显示。RSS 快照每次构建刷新，失败时保留每个源最近成功内容 |
| 新图片 | 浏览器本地暂存；发布为 public/media/image-内容指纹.webp 等文件 |
| 统一网站图标 | `src/assets/brand/star-orbit.svg`；构建生成 PNG、ICO、Safari 图标、manifest 与备用路径，并同步所有已发布图标目录；版本包含矢量及渲染参数；修改生成规则时同步更新 `iconRecipe.version` |
| 贡献图 | `src/lib/contribution-feed.ts` 读取并校验原版日历和动画；`scripts/sync-contribution-snake.mjs` 保存构建快照；`ContributionSnake.astro` 与 `contribution-view.ts` 控制刷新、主题、动画/日历切换与查询 |
| 站点规范说明 | `src/pages/terms/` 与 `src/pages/en/terms/` |
| 正式地址、语言、静态构建 | `astro.config.mjs` |
| 自动发布 | `.github/workflows/deploy.yml` |

首页、关于等页面的资料有中英文副本；修改个人信息时请同步检查两种语言。

友链页由 `LinksPage.astro` 共用双语布局，包括本站资料复制、申请模板、朋友圈随机阅读 / 分页 / 作者文章与留言。友链申请在留言区由站长查看后通过后台添加，不会自动把访客提交的 URL 变成订阅抓取目标。朋友圈展示各源提供的文章标题、作者、日期及原文链接。

每次打开友链页并接近朋友圈时，浏览器自动检查一次已配置的公开 RSS / Atom，并在原地更新列表。也可以点「刷新」再次检查。源站不允许浏览器直接读取或请求失败时，会保留最近成功的记录或使用本站快照。更新会保留已展开的列表和随机推荐，作者弹层打开时会等它关闭再更新列表。完整更新频率及局限见[内容位置地图](SITE-CONTENT-MAP.md#动态数据多久更新)。

可见的评论区每分钟检查列表变化，刷新提示会保留草稿。建站天数按上海日期每分钟更新。全站 PV 由独立匿名请求写入 Supabase，主页总数每分钟刷新，本地预览不计数。

## GitHub Pages

在公开仓库的 **Settings → Pages → Build and deployment** 中选择 **GitHub Actions**。推送 `main` 分支后，查看 **Actions** 中的部署结果；只有工作流完成且网页可访问，才表示对应版本已发布。

在 Pages 设置中将自定义域名设为 `cyril-fan.top`。项目的 `public/CNAME` 仅记录主域名；使用 Actions 发布时，GitHub 忽略该文件，仍须在 Pages 设置中指定域名。域名 DNS 与 HTTPS 检查通过后启用 **Enforce HTTPS**。`www.cyril-fan.top` 指向同一个 Pages 站点，由 Pages 根据主域名配置处理跳转。DNS 操作与验证见写作维护指南。

## 主题与内容版权

主题源码保留上游的 [Apache-2.0 许可证](./LICENSE)，来源与修改说明见 [THEME-NOTICE.md](./THEME-NOTICE.md)。Cyril Fan 的原创文章、个人资料和自有图片归 Cyril Fan 所有；第三方资源遵循各自许可。公开源码不代表原创内容自动获得开放转载许可。
