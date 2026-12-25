# 中转站排行

使用 Node.js 22。设置环境变量 `EXPORT_DATA_API_KEY` 后运行 `npm run sync`，从禾维 AI 同步同一批站点目录、模型榜单和渠道明细，在内存中合并并生成公开页面，不保存原始数据。下载失败、批次不一致或数据倒退时停止同步。

有私有输入时可使用 `npm run build` 离线构建。页面校验 `npm run check` 和下载测试 `node --test scripts/exports.test.mjs` 无需密钥。

在仓库 Settings → Secrets and variables → Actions 添加 `EXPORT_DATA_API_KEY`（不含 `Bearer ` 前缀）。工作流每天北京时间 09:29、13:29、17:29、21:29 或手动选择 main 时运行，仅同步构建步骤接收密钥，原始输入不随页面发布。

Pages 的 Source 选择 **GitHub Actions**。推送到 `main` 或定时、手动触发时，工作流先同步和校验，再运行 `python3 -I scripts/package-pages.py`，将 sitemap 中的页面与指定公开资源打包到新建的 `dist/` 目录。不会向仓库提交快照或每日生成物。

### IndexNow

部署前对比线上与待发布 sitemap 的规范 URL 集合，部署成功后只合并提交新增、删除的地址。时间戳、排序和指标变化不触发通知；线上清单不可用时跳过，不回退到全量。没有独立定时推送，也不自动重试 POST。

已有页面大改但地址不变时，在 Actions 手动运行 `update-ranking.yml`（选择 `main`），在 `indexnow_paths` 填写新 sitemap 中的站内路径，如 `/`，多个路径用空格分隔。留空只比较 URL 增删。重跑旧任务不会再次提交；如需补报，请新开一次手动运行并指定路径。HTTP 200/202 表示收到请求，不保证收录。
