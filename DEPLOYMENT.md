# 拾页 CloudBase-only 部署说明

## 双分支发布

1. 保留现有 `shiye-pg-test-d1gg723f7fb356ccc` 的账号、文件和主域名路由。当前应用 `shiye-journal-test` 将作为 `main` 的正式发布目标，避免更换主域名导致浏览器待同步队列留在旧 origin。
2. 同一环境保留两个发布应用：`shiye-journal-dev` 从 `dev` 构建到 `/dev`，正式应用 `shiye-journal-test` 从 `main` 构建到 `/`。dev 站手动选择完整内测模式或与 main 相同的公开版预览；两个站点共享数据库与用户私有资料。
3. 云函数先部署 `/api/test-access`，受保护环境变量 `SHIYE_TEST_ALLOWED_USER_IDS` 只列出允许测试站的现有 CloudBase user ID。公开站邮箱注册由 `signUp` 验证码完成，`008-auto-test-access.sql` 的现有触发器创建普通账号。分别验收新用户、原有账号和禁止访问测试站的用户。
4. EMQX 已创建 `shiye-web-subscriber`，其用户名规则允许订阅 `shiye/users/#`、拒绝发布 `#`。现有 Serverless 授权是黑名单模式，`全部用户` 尚无全局拒绝规则；因此其他订阅主题并未被严格限制。云函数受保护变量 `SHIYE_EMQX_WEB_SUBSCRIBER_PASSWORD` 至少 20 位，仍待配置。共享凭据可被用户从浏览器读取，不得在消息中传图片、正文或私密信息，业务数据仍由 CloudBase 核验。
5. GitHub 环境 `cloudbase-test` 发布 `dev`，`cloudbase-production` 发布 `main`；dev 推送只触发检查，用户指定模式后手动发布。main 推送在检查通过后自动发布。
6. 微型规格 PostgreSQL 的控制台目前显示不支持实例备份，也不提供外网直连。`017-public-signup-and-compute-limits.sql` 为每个账号限制 3 个排队/运行任务和过去 24 小时 100 个计算任务，已纳入匹配和素材索引种类；迁移先在隔离数据库运行 `node scripts/test-material-features-db.mjs`，并获得线上可恢复备份后执行。此限额不能控制跨账号总开销，上线前还需对注册量、存储和 GPU 用量设置总体额度保护。

正式站使用 `VITE_SHIYE_SITE_MODE=public`、`VITE_SHIYE_ENABLE_CREATION_PREVIEW=0`：作品和搭配入口显示“功能开发中，敬请期待”；素材导入与“使用素材”保持可用。dev 两种模式都使用 `VITE_SHIYE_SITE_MODE=public`：完整内测将创作预览开关设为 `1`，正式版预览设为 `0`。

**唯一云平台：腾讯 CloudBase（身份认证、PostgreSQL、私有云存储与静态网站）。** `dev` 对应独立预览应用，`main` 对应现有主域名应用。

## 测试环境
- CloudBase envId: `shiye-pg-test-d1gg723f7fb356ccc`
- 网页：`https://shiye-journal-test-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com`
- 正式访问域名：`https://shiyejournal.vip/`。dev 验收地址为 `https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com/`；dev 默认域名根网址映射到 `/dev`，不要给网址再次加 `/dev/`。
- 静态前端：`npm ci`，`npm run build`，目录 `dist`；正式应用从 `main` 构建到 `/`，dev 应用从 `dev` 构建到 `/dev`。
- 前端公开配置：`VITE_SHIYE_CLOUDBASE_ENV_ID`、`VITE_SHIYE_CLOUDBASE_PUBLISHABLE_KEY`。
- 认证：已执行 `deploy/cloudbase/008-auto-test-access.sql` 的创建触发器会为新 Auth 用户建立独立资料库，不给新用户管理员权限。前端已实现邮箱注册验证码流程，仍须在上线前用新账号实测 CloudBase 控制台的注册配置。公开站允许自助注册；测试站调用 `/api/test-access`，仅允许白名单账号打开应用。已注册用户可用密码、邮箱验证码或中国大陆短信验证码登录，验证码登录不会创建新用户。第三方提供商必须单独验收并配置 `VITE_SHIYE_OAUTH_PROVIDERS` 才展示；不得把不同 Auth user ID 自动合并。
- 实时通知：EMQX Serverless 已准备共享的浏览器订阅账号；CloudBase 云函数应配置其口令。每个正常客户端只订阅自己账号的精确主题，云函数经 HTTPS 发布唤醒；共享凭据并不在 MQTT 层严格隔离主题。数据库修订与任务状态仍以 CloudBase 为准。详见 [实时计算部署说明](docs/REALTIME_COMPUTE.md)。当前个人版 PostgreSQL 环境缺少 `realtime` schema，不运行 `deploy/cloudbase/003-realtime-revisions.sql`。断线和后台恢复时按需补同步。
- 云存储：先执行 `deploy/cloudbase/004-private-storage.sql` 创建 `shiye-private` 和 `shiye-presets` 两个私有桶及 RLS 策略。将 70 张预设图迁入 `shiye-presets/journal-presets/source/`，将账号对象迁入 `shiye-private/<user-id>/`，逐件下载核对 SHA-256，再改数据库引用。旧 COS 对象在新站和各设备完成验收前保留，不作为新站读取回退。
- 引用切换：完成对象复制核对后执行 `deploy/cloudbase/005-switch-object-references.sql`；该事务更新 blob provider 和同步修订，并阻止旧客户端重新提交 COS blob 引用。执行后分别核对 70 个预设、全部私有对象及 `shiye_records` 中没有 COS blob 引用。
- `.github/workflows/verify.yml` 在 `dev` 和 `main` push 时运行检查；在 dev 分支手动运行 workflow 并选择 `internal` 或 `production-preview` 才发布 dev 站，main push 检查通过后发布正式站。脚本指定准确 Git SHA，并核对网站的 `/version.json`；模拟测试产物不能用于发布。
- `dev` 的 `internal` 模式保留完整作品和搭配；`production-preview` 与 main 都设置 `VITE_SHIYE_ENABLE_CREATION_PREVIEW=0`，作品和搭配仅显示开发中提示。
- 后端：`node scripts/build-cloudbase-functions.mjs` 产生 `shiye-api` 和 `shiye-api-preview`。正式站调用前者，dev 站调用后者；网站静态发布不会自动更新云函数，两者须分别部署并核对受保护配置。
- 云函数独立配置 `SHIYE_CLOUDBASE_ENV_ID`。图片由浏览器凭 CloudBase 登录会话直连云存储，旧 COS 签名配置不再是网站上传的依赖。
- 在 CloudBase 网关允许测试站 Web 来源；私有桶通过账号 RLS 授权，无需为新站签发旧 COS URL。

## 单一数据源
CloudBase Auth 管理身份，PostgreSQL/RLS/事务 RPC 管理元数据和同步状态，CloudBase 私有云存储保存原图、Mask 和作品文档。IndexedDB 存储本机缓存和未确认写入，**不是第二个云数据库**；断网时不能降级到一个来源不明的远端。保留已有账户、图片和原始本地队列；不要重跑基础 `schema.sql`。

## 后台创作

先备份并隔离运行 `node scripts/test-creative-jobs-db.mjs`，再执行增量 `010-creative-jobs.sql`、`011-creative-retention.sql`，更新 `shiye-api` 代码并保留原环境变量。计算服务增加受保护的 `SHIYE_CREATIVE_API_KEY`，使用现有单一 MQTT 客户端；无需前端模型密钥。`SHIYE_CREATIVE_DNS=google-doh` 仅在主机访问模型域名的系统 DNS 异常时使用，正常情况省略。systemd 的停止超时至少 25 秒，服务退出时释放创作租约。现有每天 03:00 清理任务处理已结束超过一天的中间文件，未接回结果保留。详见 [部署与验收记录](docs/CREATIVE_HARNESS.md)。

## 发布门槛
1. 短期分支经 PR 合入长期 `dev`，完成检查；用户指定 dev 的内测或公开版预览模式后手动发布并核对 `/version.json`。获得上线指令后，从准确的 dev SHA 建短期发布分支，并以发布分支为 PR 来源合入 `main`；正式站构建成功后核对准确 SHA 和公开版入口。仓库会自动删除已合并 PR 的来源分支，不能直接以长期 `dev` 为来源。
2. `npm ci && npm test && npm run build && npm run test:ui`，且 `node scripts/audit-cloudbase-platform.mjs` 通过。CI 若失败、被阻断或没有执行步骤，不能标记全量已验收。
3. 真机：登录恢复、迁移后的原图及预设图读取、新图片上传、原图/缩略图、离线队列、跨设备修改、413 与 403，以及应用诊断报告 v3。
4. 账号容量菜单依赖只读迁移 `deploy/cloudbase/006-account-usage.sql`；它可独立于搜索迁移执行。数据库增量迁移 `001-platform-search.sql`、可选 `002-platform-vector.sql` 及 `006-account-usage.sql` 必须先在隔离库测试并备份线上资料后才执行；静态站构建不会自动运行 SQL。未执行 `006` 时账号容量会明确提示缺少迁移。
5. `pgvector` 当前只保留禁用入口。没有 Embedding 模型和索引，不调用付费模型；关键词检索部署与启用也要单独验收。
6. 登录验收：在 CloudBase 新建普通测试用户，核对 `shiye_accounts` 与 `shiye_revisions` 自动出现、`is_admin=false`，再验证密码登录、邮箱和短信收码及验证、密码找回四步流程、退出后重登、多个设备分别登录。第三方登录逐个核实控制台启用、回调域名和同一 Auth 身份绑定；只有实际验收通过后才设置 `VITE_SHIYE_OAUTH_PROVIDERS`。账号菜单逐项检查容量、服务状态、改密、旧资料导出和退出。短信验证码区域仅支持上海配置。

## 账号清空与文件回收
账号清空与云端文件回收需先执行 `deploy/cloudbase/007-account-reset-gc.sql`，再部署同一提交的 `shiye-api` 和网页。SQL 为 `shiye-private` 添加仅限本账号过期孤立文件或旧代目录的 DELETE 策略；不修改共享 `shiye-presets`。详见 `docs/ACCOUNT_GC_WORKER.md` 的测试账号验收。网页活跃且空闲时分批核查；只有服务端明确返回还有下一批时才在 10 秒后继续，否则最多每天例行检查一次。网页关闭后不持续运行。跨账号用户管理仍不开放。可从用户菜单查看**当前账号**元数据统计和平台健康，云存储用量以 CloudBase 套餐用量为准。

## 回滚
回滚静态版本前检查同步协议和真实队列；用户本机的 IndexedDB 属于所在网址 origin。旧网址的未同步操作不会自行出现在新网址。不得通过清除浏览器缓存或重置云数据库来“修复”上传错误。
