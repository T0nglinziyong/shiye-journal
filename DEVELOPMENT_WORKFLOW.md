# 拾页分支与发布规则（CloudBase）

| 分支 | 用途 | 发布 |
| --- | --- | --- |
| `test` | 开发和真机验收 | 切换后发布新预览应用 `shiye-journal-preview`，临时网址使用应用域名根路径；`test.shiyejournal.vip` 尚未绑定 |
| `main` | 已验收稳定版本 | 双站切换后发布现有应用 `shiye-journal-test`，对应 `shiyejournal.vip` |
| `feat/*`、`fix/*` | 独立开发、PR 检查 | 不自动替代测试站 |

## 代码工作流
所有修改从 `test` 建分支，经 PR 合回 `test`。未经完整验证不宣称上线；不要将 `test` 自动合入 `main`。提交前保留用户数据与待同步队列，不自动迁移 COS 路径、账号或删除对象。

双站切换必须先准备预览应用与 GitHub 环境凭证，再让新工作流取代旧的 `test` → 主域名发布；当前预览应用已创建，仍需验证临时网址、白名单和发布凭证，不可把改过的脚本视为已上线。

## CloudBase 平台
- 远端依赖为 CloudBase Auth、PostgreSQL、私有云存储、事件云函数 `shiye-api` 和静态网站；旧 COS 不在当前读取或上传路径中。
- 不再启用其他部署提供方及其后台代理。不要用另一套服务接收云端写入。
- 客户端首屏可读缓存，离线编辑先进入账号隔离的 IndexedDB 唯一待同步队列；服务端依旧以数据库事务和操作收据确认提交。
- 原图、候选框、Mask 和大型作品文件放在 CloudBase 私有云存储，不放到 PostgreSQL 里。
- 服务端密钥仅存在 CloudBase 云函数受保护配置，前端不可持有；启用新增数据库迁移前先备份并隔离测试。
- 测试环境已启用 `pgvector` 数据库扩展和受账号隔离的向量表；尚未配置 Embedding 模型，用户 UI 仍显示预留入口。

## 验收
每次完整迁移必须执行 `npm test`、`npm run build`、`npm run test:ui` 和 `node scripts/audit-cloudbase-platform.mjs`。测试失败或 CI 没有执行步骤都不是成功。图片和编辑器回归须检查实际设备，尤其 iOS Safari。结果分别注明“代码已提交、函数已部署、SQL 已执行、真机已验收”，不可混为一谈。

`npm run test:ui` 会产生含模拟 CloudBase 会话的 `dist`，不能用于发布。双站切换后，`test` 的 push 发布新预览应用、`main` 的 push 发布现有主域名应用。发布脚本分别要求 GitHub 环境 `cloudbase-test` 和 `cloudbase-production` 的限权 CAM 凭证，触发生产模式构建并核对准确 SHA 的 `/version.json`；缺凭证时失败，不会绕过验证。不能只凭 GitHub 合并判断上线。

`shiyejournal.vip` 的 CloudBase HTTP 网关根路由目前仍指向现有应用，阿里云根域名 CNAME 指向该网关；双站切换前 `test` 的旧版本发布仍可能影响主域名。新工作流将 `test` 定向至已创建的预览应用，将 `main` 定向至现有应用。个人套餐的自定义域名名额已由主站占用，暂用预览应用的 CloudBase 默认网址根路径验收；该应用已将其根网址映射到静态文件目录 `/test`，网址再附加 `/test/` 会查找 `test/test/index.html`。默认网址有平台访问限制，不适合向公众发布。需先配好 GitHub 凭据并核对实际 SHA 后才合入发布分支。两站暂时共用 CloudBase 账号和数据。

## 同步与数据安全
403/413 应明确诊断并保留原始队列；结果不明的网络请求必须先核验幂等收据/私有对象再决定重试；明确冲突时保留两份可恢复的作品。账号清空和私有文件回收仅在 CloudBase 服务端独立实现、权限校验、审计及备份恢复验证后开放，任何未完成的危险操作不应出现在可执行 UI 中。

参考：`DEPLOYMENT.md`、`docs/CLOUDBASE_TEST_ROLLOUT.md`。
