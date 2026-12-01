# 拾页公开上线与计算批处理交接（2026-12-01）

## 给下一位 Codex 的任务

以本仓库 `test` 为开发基线，完成公开素材站与测试站的分离验收，并将 `feat/fair-batched-segmentation` 的任务调度、GPU 多图批处理和每日限额经过实测后逐步上线。先读根目录 `AGENTS.md`、`DEVELOPMENT_WORKFLOW.md`、`DEPLOYMENT.md`、`docs/REALTIME_COMPUTE.md`。以远端 Git SHA、CloudBase 控制台及实站 `/version.json` 为准；本文记载的是交接时的状态，不代替实站核验。

## 产品与发布目标

| 目标 | 期望行为 | 发布路径 |
| --- | --- | --- |
| 正式站 `shiyejournal.vip` | `main` 的公开素材库；开放自助注册、导入和服务器素材分割、素材匹配；隐藏未完成的作品、搭配及相关设置，不删除未来功能代码 | 现有 CloudBase App `shiye-journal-test`；生产构建 `VITE_SHIYE_SITE_MODE=public` |
| 预览/测试站 | `test` 保留素材、作品、搭配完整界面，仅允许 CloudBase 账号 `lzy` 进入 | CloudBase App `shiye-journal-preview`；`VITE_SHIYE_SITE_MODE=test`。预览 App 临时域名的**根路径**可用于验收；`test.shiyejournal.vip` 尚未确认绑定，个人套餐域名名额是阻碍 |
| 后端 | 现有 CloudBase Auth、PostgreSQL、私有云存储和 `shiye-api`；EMQX 只发任务编号/修订提醒，4090 主机执行分割 | 云函数、SQL、GPU 服务各自独立部署与验收，不随静态站构建自动更新 |

用户之前在预览站核对过 `/version.json` 为 `6bc227d4b7006bf08ffa931b643dcebc9073962c`（当时来自 `feat/public-signup-site-split`），并用 `lzy` 看到三个页面。正式站此前曾通过 CloudBase 手工发布；**当前线上准确版本、站点模式、云函数配置与自动部署凭据仍须重新核实**。不可将用户先前的浏览器反馈当作本批处理分支已上线。

2026-12-01 远端核对：GitHub 上的 `test` 引用一度不存在，已按本地最近跟踪的 `40d410477b20583413666e8db3e5535107dcc746` 恢复；批处理分支已发布并建立[草稿 PR #338](https://github.com/T0nglinziyong/shiye-journal/pull/338)。远端 `main` 当前仍指向较早的 `ee793912acb56e98839f47aa2c1c87d93f9d16ce`。无法从 Git 提交或现有接口判断 `test` 引用消失的原因；正式发布前须核对 `main` 历史和实站版本，切勿直接将未验收的 `test` 全量合入。

## 2026-12-01 后续验收记录

- `PR #338` 的 `Verify Shiye` 与 `CloudBase platform contracts` 均已成功。隔离、无网络的 PostgreSQL 16 容器执行 `node scripts/test-material-features-db.mjs` 通过：迁移 `009/013/014/015/016/017`、素材特征断言、200 次滚动限额、完成任务清理后的账本、近期旧任务回填与过期任务排除。同一用户在 199/200 边界同时提交两个识别任务时，仅一件获准，另一件被限额拒绝；这个并发回归现已写入测试脚本。**这不等于线上数据库已迁移**。
- 正式站 `https://shiyejournal.vip/version.json` 返回 `main` 的 `ee793912acb56e98839f47aa2c1c87d93f9d16ce`，线上 JS 确认编译为 `public` 模式（`public-topbar`）；测试站 CloudBase 临时域名根路径的 `/version.json` 返回 `test` 的 `40d410477b20583413666e8db3e5535107dcc746`，两站构建资源不同。针对 `test` 的 `Deploy CloudBase test` 作业成功，本地公开模式构建及 `tests/public-site-ui.mjs` 通过。
- `main` 同 SHA 的 GitHub `Verify Shiye` 测试作业成功，但 `Deploy CloudBase main` **失败**：`cloudbase-production` 环境未向作业提供 `TCB_DEPLOY_SECRET_ID`、`TCB_DEPLOY_SECRET_KEY`。因此现有正式站虽显示相同 SHA，不能称为本次 GitHub 流水线部署成功；下一次自动发布前必须配置限权 CAM 环境凭据并重跑发布作业。
- `test` 与 `main` 已复用同一 `scripts/cloudbase-test-release.mjs`，但分别绑定 GitHub 环境 `cloudbase-test` 和 `cloudbase-production`，前者的环境密钥不会自动共享给后者。仓库 Settings → Environments → `cloudbase-production` → Environment secrets 添加同名两项凭据。`docs/CLOUDBASE_TEST_CI.md` 中现有测试 CAM 策略只限 `DescribeCloudAppVersion` / `CreateCloudApp`，资源粒度为同一个 CloudBase 环境，因此也可用于该环境内的正式应用 `shiye-journal-test`；需取得保存过的 SecretKey，或为此限权子用户新建密钥。随后仅重跑 `Verify Shiye` 的失败作业 `Deploy CloudBase main`，再核对正式站 `/version.json`。无需为此重新提交代码，也不在聊天或仓库记录密钥。
- 已确认本机 `linziyong-System-Product-Name` 有 RTX 4090（24 GB）；`bigai_lambda` 无需参与。用四张真实矫正图重复成八页，直接调用本机 FastSAM-s + SAM 2.1 Small 实测：批次 1/2/4/8 分别耗时 4855/4371/4360/4382 ms，即约 99/110/110/110 页/分钟；模型冷启动约 1.64 秒，包含现行计算服务在内的总显存峰值 8752 MiB。四张图共 42 个对象，批次 2/4/8 与单张路径的对象数、每对象子区域数一致；Mask 平均 IoU 分别为 0.99946/0.99937/0.99934，最小 0.99729/0.99693/0.99592。此前将 FastSAM 本身合批时，一张图的候选从 7 个变成 9 个；现改为 FastSAM 逐图保持候选稳定、SAM 编码/框细化合批，仍有约 10% 吞吐增益。该 GPU 微基准不代替用户任务端到端、混合队列、重启恢复或 OOM 恢复验收。生产数据库可恢复备份及真实账号端到端测试仍未完成；PR 继续保持草稿，不执行线上 `017`，不将批处理合入 `main`。

## 本分支已实现

- 本功能分支：`compute-server/job-batch-pool.mjs` 收到第一个 MQTT 通知即认领；正在推理时到达的任务进入下一批，每批最多 `SHIYE_SAM_BATCH_SIZE`，默认 4，可设为 1–8；先为每位用户前两个任务争取位置，随后轮流填批，不等待凑满。只在批次开始时查待处理任务归属。
- `compute-server/worker.mjs`、`sam-fast-daemon.py`、`fastsam_hybrid.py`、`sam-daemon-client.mjs`：完整矫正页且采用 `fastsam-sam2` 的 `material-recognition` 共用一个常驻 FastSAM-s + SAM 2.1 Small 模型进程。FastSAM 为保证候选稳定逐图运行，SAM 图像编码和框细化合批。手动补框、其他模型、索引与素材匹配仍逐项执行；创作任务仍有独立进程。批量错误递归拆分，后续上限收缩，连续成功后逐渐恢复。重启/MQTT 重连时一次扫描未完成任务，不在空闲时循环查询。
- `deploy/cloudbase/017-public-signup-and-compute-limits.sql`：移除每人三个活动任务限制；素材分割或识别每位用户滚动 24 小时最多 200 次；匹配和特征索引不计入。独立用量账本避免完成任务清理后重置配额，并拒绝使用已经清理的旧任务编号重复创建。
- 本地验收：`npm test` 为 2274 通过、1 跳过、0 失败；`npm run build`、`npm run test:ui`、`node scripts/audit-cloudbase-platform.mjs`、定向调度测试、Node 语法与 Python 编译检查通过。`npm run test:ui` 的 `dist` 含模拟会话，**不可发布**。

## 尚未完成及建议顺序

1. **远端与 CI**：核对本功能分支的远端 SHA 和针对 `test` 的 PR；等待 `Verify Shiye` 真实运行成功，检查分片测试和 SQL 集成测试。不要把本分支直接合入 `main`，也不要用 PR 合并代替部署确认。
2. **数据库安全与配额**：先建立并实际演练一份可恢复的 CloudBase 线上数据库备份。当前微型数据库控制台未发现可用实例备份入口，不能未经备份执行线上 SQL。隔离 PostgreSQL 的 `node scripts/test-material-features-db.mjs` 已通过，包含 `017` 对旧任务回填、同用户并发提交、完成任务清理后限额的断言；拿到可靠线上恢复路径后才在目标环境执行迁移并验证，不重跑基础 `schema.sql`。
3. **4090 服务链路**：本机真实 GPU 算法微基准已完成，见上方记录；仍须用实际任务测首张排队和完成延迟、多用户前两张延迟、OOM 后拆批恢复、透明 Mask 孔洞、`material-recognition` 与手动 `material-segmentation` 混合队列、重连恢复及 15 分钟租约。现行服务的发布脚本 `scripts/sync-compute-release.mjs` 要求与正式站 Git SHA 及资源指纹一致，不能把草稿 PR 分支直接冒充正式版本。待分支和站点按发布流程验收后，再经服务排空、原子切换、健康检查部署；默认批次建议先用实测吞吐已饱和的 2 或 4。
4. **服务链路**：核对云函数受保护变量、共享 MQTT 浏览器口令、GPU 工作账号及权限；不要把口令写入仓库或聊天。普通浏览器只订阅本人的精确主题。共享 EMQX 账号允许持有人自行订阅其他人的通知，因此通知只含任务编号/修订提示；数据读取仍须 CloudBase 鉴权。用两个测试账号验证各自任务结果、重复通知、离线恢复与跨账号数据库隔离。
5. **站点发布**：核对 GitHub 环境 `cloudbase-test`、`cloudbase-production` 的限权 CAM 凭据是否实际配置。先经 PR 合入 `test`，确认 `Deploy CloudBase test` 完成并在预览站 `/version.json` 验证准确 `test` SHA、完整页面和 `lzy` 白名单；云函数及 GPU 服务按各自步骤发布。完成真机验收后，把**已验收的公开站代码**独立合入 `main`，确认 `Deploy CloudBase main` 和 `shiyejournal.vip/version.json` 的准确 `main` SHA、公开模式、新用户注册、导入分割和匹配。`test` 包含未完成的作品/搭配功能，不应未经筛选整体合入 `main`。
6. **运营保护**：200 次是每人限额，不能限制跨账号总 GPU、数据库与存储开销。公开注册前设置总量监测及异常任务处置方案；核对 CloudBase 套餐容量和 EMQX 连接数。在手机、iPad、桌面及实际 iOS Safari 验收首屏、离线待同步队列、素材图片和账号隔离。

## 验收记录写法

分别报告代码提交 SHA、PR/CI、SQL 是否在何处执行、云函数部署 SHA、GPU 服务版本和实测数据、两个网站 `/version.json`、真机验收。未经实测的 GPU 吞吐、尚未执行的 SQL 或尚未绑定的子域名，不写成“已上线”。
