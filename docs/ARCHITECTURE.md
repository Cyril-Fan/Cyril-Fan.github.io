# 架构与发布

网站沿用 Astro 静态页面和 Axi 主题。GitHub 保存网站内容，Supabase 管理账号、评论、用户头像和访问统计，并验证站长身份。浏览器负责本地副本。公开仓库中的隐藏文章仍能被人读取，请把私稿留在本地。

## 修改入口

- [文件位置表](../SITE-CONTENT-MAP.md) 列出日常内容。品牌、导航和集成写在 `src/site.config.ts`。个人联系方式与头像读取 `src/data/profile.json`。关于页默认沿用学术页的研究兴趣。
- `supabase/functions/_shared/content-rules.ts` 统一分类、分页和站点日期规则。`git-content.ts` 约束可写文件与字段。修改规则时同时检查编辑器、正式构建、服务端发布。
- `content-editor.ts` 协调编辑流程。表单和工具栏在 `editor-controls.ts`，加密副本在 `content-local.ts`。打开文档后再切换编辑区。恢复和导入要先保存当前编辑，保留其他窗口和发布中的新输入。
- 保持中英文、深浅色与原有链接。触屏操作无需悬浮即可使用。文章预览与正式页面共用排版和 Markdown 渲染，测试草稿只进隔离构建。

## 阅读与编辑体验

- 桌面和手机目录共用 `TOC.astro`。每份目录只标记一个当前章节，章节进度单独计算。定位间距由 `ContentLayout.astro` 管理。短目录按内容占高，长目录在可用高度内滚动。验收时从评论区向上跳转，并检查短页面滚到底部的情况。
- `PFSearch.astro` 把搜索词、已显示条数和位置保留在当前历史条目中。返回时由 Pagefind 重新查询，用户开始操作后停止自动定位。兼容分类网址仍可访问，搜索只收录当前分类网址。标题锚点、目录装饰与空列表提示不进入索引。
- 发布前只校验选中文件。`content-publish.ts` 在共享校验拒绝文件后补充表单定位信息。底部操作栏分别显示本地暂存和远端进度，查询失败不触发重复提交。

## 发布和验证

1. 运行 `npm test`、`npm run test:database`、`npm run test:content` 和 `npm run check`。前两项使用模拟服务或隔离数据库。内容验收只在临时目录生成文章和图片。
2. 涉及服务端时按 [Supabase 说明](../supabase/README.md) 更新 `content-github`。推送 main 启动 Pages 工作流。发布前检查分支及提交，旧构建跳过。定时任务只刷新已上线版本，数据没有变化时跳过构建。
3. 确认 `/data/cms-release.json` 的 `deployedCommit` 和 `/data/media-references.json` 的 `head` 对应目标版本。图片引用与公开列表字段只在版本一致时复用，删除前由服务端核对所选变更。网络异常时保留待确认任务。
4. 在桌面和窄屏复核改动涉及的页面、语言切换、键盘操作和深浅色。回退使用新的 Git 提交。涉及函数时同步恢复相容版本。不要重写 Git 历史或清除浏览器副本。
