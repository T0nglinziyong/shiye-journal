# 拾页 CloudBase-only 部署说明

## 双站迁移清单（尚未上线）

1. 保留现有 `shiye-pg-test-d1gg723f7fb356ccc` 的账号、文件和主域名路由。当前应用 `shiye-journal-test` 将作为 `main` 的正式发布目标，避免更换主域名导致浏览器待同步队列留在旧 origin。
2. 在同一环境新增 Git 应用 `shiye-journal-preview`，源为 `test`，先验收默认 CloudBase 网址，再绑定 `test.shiyejournal.vip`。`test` 构建变量 `VITE_SHIYE_SITE_MODE=test`；`main` 构建变量 `VITE_SHIYE_SITE_MODE=public`。两站目前共享数据库与用户私有资料，测试分支的写操作仍可能影响被授权用户的正式资料。
3. 云函数先部署 `/api/test-access`，受保护环境变量 `SHIYE_TEST_ALLOWED_USER_IDS` 只列出允许测试站的现有 CloudBase user ID。公开站邮箱注册由 `signUp` 验证码完成，`008-auto-test-access.sql` 的现有触发器创建普通账号。分别验收新用户、原有账号和禁止访问测试站的用户。
4. EMQX 已创建 `shiye-web-subscriber`，其用户名规则允许订阅 `shiye/users/#`、拒绝发布 `#`。现有 Serverless 授权是黑名单模式，`全部用户` 尚无全局拒绝规则；因此其他订阅主题并未被严格限制。云函数受保护变量 `SHIYE_EMQX_WEB_SUBSCRIBER_PASSWORD` 至少 20 位，仍待配置。共享凭据可被用户从浏览器读取，不得在消息中传图片、正文或私密信息，业务数据仍由 CloudBase 核验。
5. GitHub 环境 `cloudbase-test` 发布预览应用，`cloudbase-production` 发布当前应用；只有准确的 `test`/`main` SHA 通过检查才发布。正式域名在测试站验证、`main` 合并及主域名实站核对后才宣布切换完成。
6. 微型规格 PostgreSQL 的控制台目前显示不支持实例备份，也不提供外网直连。`017-public-signup-and-compute-limits.sql` 的全局任务并发/日配额须先获得可恢复备份再执行。上线前还需对注册量、存储和 GPU 用量设置额度保护。

正式站由 `VITE_SHIYE_SITE_MODE=public` 控制素材专用界面：不渲染主导航、作品/搭配入口或创作设置；素材导入与“匹配素材”保留。公开站素材导入默认走服务器 FastSAM/SAM 分割，不向用户暴露算法选择。匹配结果只供临时核对，不创建作品、不扣除库存；提交 `materialsOnly:true` 给计算主机时跳过手写文字分析。部署新的 `compute-server/worker.mjs` 后该跳过参数才会在主机生效。`test` 构建保留完整界面和原匹配流程；不要通过注释删除这些功能。

**唯一云平台：腾讯 CloudBase（身份认证、PostgreSQL、私有云存储与静态网站）。** `test` 对应 CloudBase 静态测试项目，`main` 只在单独正式配置完成后发布。本文件代替之前的其他托管平台说明。

## 测试环境
- CloudBase envId: `shiye-pg-test-d1gg723f7fb356ccc`
- 网页：`https://shiye-journal-test-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com`
- 正式访问域名：`https://shiyejournal.vip/`，目前与上述测试网址指向同一个 CloudBase 应用及数据环境；`test` 合并并通过 GitHub Actions 后自动更新。根域名 DNS 在阿里云，HTTPS 证书在腾讯云。独立的 `main` 正式环境尚未建立。
- 静态前端：`npm ci`，`npm run build`，目录 `dist`，网站根目录 `/`，GitHub `test`。
- 前端公开配置：`VITE_SHIYE_CLOUDBASE_ENV_ID`、`VITE_SHIYE_CLOUDBASE_PUBLISHABLE_KEY`。
- 认证：CloudBase Auth 中注册的用户自动获得普通拾页测试权限。先在测试数据库执行 `deploy/cloudbase/008-auto-test-access.sql`；它为 `auth.users` 新增创建触发器，补齐已有用户的 `shiye_accounts` 与 `shiye_revisions`，保留现有管理员权限，不给新用户管理员权限。CloudBase 控制台目前仍关闭自助注册，新增测试用户由管理员在“身份认证 → 用户管理”创建；若未来开放自助注册，同一触发器也会为新用户建独立资料库。网站支持用户名/邮箱/手机号加密码、邮箱验证码和中国大陆短信验证码；验证码请求均使用 `shouldCreateUser:false`，最终仍须通过 `shiye_accounts` 核验。用户登录后，可在“账号与登录方式”通过验证码绑定邮箱或手机号；绑定完成前不能用该方式登录。仅在控制台开通并完成回调域名配置的第三方提供商可写入前端公开变量 `VITE_SHIYE_OAUTH_PROVIDERS`（例如 `wechat,github`），未配置不显示；已有用户须在账号菜单将第三方身份绑定到当前 Auth user ID。不要用不同 Auth user ID 自动合并资料。
- 实时通知：使用 EMQX Serverless 的用户独立 MQTT/WSS 订阅，云函数经 HTTPS 发布。数据库修订与任务状态仍以 CloudBase 为准。EMQX 凭据、主题授权、GPU 服务及验收步骤见 [实时计算部署说明](docs/REALTIME_COMPUTE.md)。当前个人版 PostgreSQL 环境缺少 `realtime` schema，不运行 `deploy/cloudbase/003-realtime-revisions.sql`。实时订阅正常时可见页面每 15 分钟兜底核对一次修订，订阅失联时每 5 分钟核对；登录、重连和恢复前台时立即补同步。
- 云存储：先执行 `deploy/cloudbase/004-private-storage.sql` 创建 `shiye-private` 和 `shiye-presets` 两个私有桶及 RLS 策略。将 70 张预设图迁入 `shiye-presets/journal-presets/source/`，将账号对象迁入 `shiye-private/<user-id>/`，逐件下载核对 SHA-256，再改数据库引用。旧 COS 对象在新站和各设备完成验收前保留，不作为新站读取回退。
- 引用切换：完成对象复制核对后执行 `deploy/cloudbase/005-switch-object-references.sql`；该事务更新 blob provider 和同步修订，并阻止旧客户端重新提交 COS blob 引用。执行后分别核对 70 个预设、全部私有对象及 `shiye_records` 中没有 COS blob 引用。
- 现有网站是 CloudBase App `shiye-journal-test`（`webapps.tcloudbase.com`），通过其 Git 构建发布。`.github/workflows/verify.yml` 在 `test` 分支 push 检查通过后，使用限权 CAM 子账号调用 CloudBase 云应用 API：读取当前成功版本，保留构建配置，指定本次准确 Git SHA，等待构建并核对公开站 `/version.json`。只在 GitHub 环境 `cloudbase-test` 配置 `TCB_DEPLOY_SECRET_ID` 和 `TCB_DEPLOY_SECRET_KEY` 后才可自动发布；没有凭证会失败并保留旧站。不要把 `tcb hosting deploy` 到另一个静态托管入口当成该网站已更新。测试构建 `npm run test:ui` 使用模拟 CloudBase 会话，产物仅供测试，绝不能发布。
- 后端：`node scripts/build-cloudbase-functions.mjs` 产生 `.cloudbase-build/functions/shiye-api`。使用具备云函数权限的 CloudBase 会话单独更新现有 `shiye-api` 代码并核对线上文件；网站自动发布的限权 CAM 凭据只允许云应用发布，不能用于云函数更新。函数保持 `index.main`、Node.js 20.19、`256 MB`、`60 秒` 及原环境变量。
- 云函数独立配置 `SHIYE_CLOUDBASE_ENV_ID`。图片由浏览器凭 CloudBase 登录会话直连云存储，旧 COS 签名配置不再是网站上传的依赖。
- 在 CloudBase 网关允许测试站 Web 来源；私有桶通过账号 RLS 授权，无需为新站签发旧 COS URL。

## 单一数据源
CloudBase Auth 管理身份，PostgreSQL/RLS/事务 RPC 管理元数据和同步状态，CloudBase 私有云存储保存原图、Mask 和作品文档。IndexedDB 存储本机缓存和未确认写入，**不是第二个云数据库**；断网时不能降级到一个来源不明的远端。保留已有账户、图片和原始本地队列；不要重跑基础 `schema.sql`。

## 后台创作

先备份并隔离运行 `node scripts/test-creative-jobs-db.mjs`，再执行增量 `010-creative-jobs.sql`、`011-creative-retention.sql`，更新 `shiye-api` 代码并保留原环境变量。计算服务增加受保护的 `SHIYE_CREATIVE_API_KEY`，使用现有单一 MQTT 客户端；无需前端模型密钥。`SHIYE_CREATIVE_DNS=google-doh` 仅在主机访问模型域名的系统 DNS 异常时使用，正常情况省略。systemd 的停止超时至少 25 秒，服务退出时释放创作租约。现有每天 03:00 清理任务处理已结束超过一天的中间文件，未接回结果保留。详见 [部署与验收记录](docs/CREATIVE_HARNESS.md)。

## 发布门槛
1. 从短期分支经 PR 合入 `test`，等待 `Verify Shiye` 和 `Deploy CloudBase test` 成功，再核对该网站 `/version.json` 的 `commit` 与 `test` 的准确 SHA 一致。CI 在构建环境变量中注入 `SHIYE_BUILD_SHA` 和 `SHIYE_BUILD_BRANCH=test`；本地/其他 CI 可由构建脚本读取 `GITHUB_SHA` 或 Git HEAD。若部署版 `commit` 为 `null` 或旧 SHA，不得宣称已核对版本。若自动发布的凭证尚未配置，可在现有 App 上手动触发 Git 构建并设置准确 SHA。
2. `npm ci && npm test && npm run build && npm run test:ui`，且 `node scripts/audit-cloudbase-platform.mjs` 通过。CI 若失败、被阻断或没有执行步骤，不能标记全量已验收。
3. 真机：登录恢复、迁移后的原图及预设图读取、新图片上传、原图/缩略图、离线队列、跨设备修改、413 与 403，以及应用诊断报告 v3。
4. 账号容量菜单依赖只读迁移 `deploy/cloudbase/006-account-usage.sql`；它可独立于搜索迁移执行。数据库增量迁移 `001-platform-search.sql`、可选 `002-platform-vector.sql` 及 `006-account-usage.sql` 必须先在隔离库测试并备份线上资料后才执行；静态站构建不会自动运行 SQL。未执行 `006` 时账号容量会明确提示缺少迁移。
5. `pgvector` 当前只保留禁用入口。没有 Embedding 模型和索引，不调用付费模型；关键词检索部署与启用也要单独验收。
6. 登录验收：在 CloudBase 新建普通测试用户，核对 `shiye_accounts` 与 `shiye_revisions` 自动出现、`is_admin=false`，再验证密码登录、邮箱和短信收码及验证、密码找回四步流程、退出后重登、多个设备分别登录。第三方登录逐个核实控制台启用、回调域名和同一 Auth 身份绑定；只有实际验收通过后才设置 `VITE_SHIYE_OAUTH_PROVIDERS`。账号菜单逐项检查容量、服务状态、改密、旧资料导出和退出。短信验证码区域仅支持上海配置。

## 账号清空与文件回收
账号清空与云端文件回收需先执行 `deploy/cloudbase/007-account-reset-gc.sql`，再部署同一提交的 `shiye-api` 和网页。SQL 为 `shiye-private` 添加仅限本账号过期孤立文件或旧代目录的 DELETE 策略；不修改共享 `shiye-presets`。详见 `docs/ACCOUNT_GC_WORKER.md` 的测试账号验收。网页活跃且空闲时分批核查；只有服务端明确返回还有下一批时才在 10 秒后继续，否则最多每天例行检查一次。网页关闭后不持续运行。跨账号用户管理仍不开放。可从用户菜单查看**当前账号**元数据统计和平台健康，云存储用量以 CloudBase 套餐用量为准。

## 回滚
回滚静态版本前检查同步协议和真实队列；用户本机的 IndexedDB 属于所在网址 origin。旧网址的未同步操作不会自行出现在新网址。不得通过清除浏览器缓存或重置云数据库来“修复”上传错误。
