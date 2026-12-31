# 中转站排行

使用 Node.js 22。设置环境变量 `EXPORT_DATA_API_KEY` 后运行 `npm run sync`，从禾维 AI 同步同一批站点目录、模型榜单和渠道明细，在内存中合并并生成公开页面，不保存原始数据。下载失败、批次不一致或数据倒退时停止同步。

有私有输入时可使用 `npm run build` 离线构建。页面校验 `npm run check` 和下载测试 `node --test scripts/exports.test.mjs` 无需密钥。

在仓库 Settings → Secrets and variables → Actions 添加 `EXPORT_DATA_API_KEY`（不含 `Bearer ` 前缀）。工作流每天北京时间 09:29、13:29、17:29、21:29 或手动选择 main 时运行，仅同步构建步骤接收密钥，原始输入不随页面发布。

Pages 的 Source 选择 **GitHub Actions**。推送到 `main` 或定时、手动触发时，工作流先同步和校验，再运行 `python3 -I scripts/package-pages.py`，将 sitemap 中的页面、首页标明的榜单分页和指定公开资源打包到新建的 `dist/` 目录。第 2 页起的榜单分页保留站内导航，不列入 sitemap。不会向仓库提交快照或每日生成物。

### 模型价格页保留规则

新模型至少有 3 条报价才建页。已发布的模型只剩 1–2 条时保留 URL 并注明样本不足；没有报价时，在原地址展示最近留存的公开报价日期、覆盖站点数和输出价区间，单列在 `/models/` 的历史区，不再发布实时 Offer 或计入当日报价。归档后 sitemap 的 `lastmod` 固定为归档日期。满 30 天在 Actions 提醒人工评估，不自动删页。报价恢复时原地址自动恢复实时表格。

`npm run sync` 读取上次成功部署的公开 `/models/` 汇总表，首次迁移时合并仓库预览中已消失的模型；离线构建只读本地汇总表。读取失败、行数不符、日期倒退或无可发布的实时报价时停止构建，不覆盖已发布站点。调整汇总表时需同步维护 `scripts/model-history.mjs` 的读取逻辑，运行 `node --test scripts/*.test.mjs` 验证跨日生成与恢复。

### IndexNow

部署前对比线上与待发布 sitemap 的规范 URL 集合，部署成功后只合并提交新增、删除的地址。时间戳、排序和指标变化不触发通知；线上清单不可用时跳过，不回退到全量。没有独立定时推送，也不自动重试 POST。

已有页面大改但地址不变时，在 Actions 手动运行 `update-ranking.yml`（选择 `main`），在 `indexnow_paths` 填写新 sitemap 中的站内路径，如 `/`，多个路径用空格分隔。留空只比较 URL 增删。重跑旧任务不会再次提交；如需补报，请新开一次手动运行并指定路径。HTTP 200/202 表示收到请求，不保证收录。
