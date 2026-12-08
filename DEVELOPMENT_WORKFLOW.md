# 拾页分支与发布规则（CloudBase）

| 分支 | 用途 | 发布 |
| --- | --- | --- |
| `dev` | 持续开发、完整功能内测或正式版预览 | 按用户指定模式手动发布独立应用 `shiye-journal-dev`：`https://shiye-journal-dev-shiye-pg-test-d1gg723f7fb356ccc.webapps.tcloudbase.com/` |
| `main` | 已审核的正式版本 | 检查通过后发布 `shiye-journal-test`，对应 `https://shiyejournal.vip/` |
| `feat/*`、`fix/*` | 独立开发、PR 检查 | 不自动替代以上两个站点 |

## 代码工作流
日常修改从 `dev` 建短期分支，经 PR 合回 `dev`。用户要验收时，在 `dev` 分支手动运行 `Verify Shiye` 并选择 `internal`（完整功能内测）或 `production-preview`（与 main 相同的公开版界面）。核对 dev 站 `/version.json` 的准确 SHA、界面和功能；取得用户发布批准后，从准确的 `dev` SHA 建短期发布分支，以该分支为 PR 来源合入 `main`。仓库会自动删除已合并 PR 的来源分支，不能直接以长期 `dev` 为来源。仅 `dev`、`main` 长期维护；CI 通过不等于发布批准。未经完整验证不宣称上线。提交前保留用户数据与待同步队列，不自动迁移 COS 路径、账号或删除对象。

两个发布站点都使用同一 CloudBase 环境及数据；`main` 调用 `shiye-api`，`dev` 调用独立的 `shiye-api-preview` 云函数。两个函数必须分别部署并保留各自受保护配置；仅发布静态站不等于函数已更新。`dev` 的 `internal` 模式保留全部功能并使用测试站白名单；`production-preview` 模式与 `main` 一样开放作品和搭配。预览站的访问限制不能替代数据隔离；在预览站操作正式账号时仍可能修改同一账号资料。独立 `dev` 应用已创建在 `/dev`，默认域名根网址映射到该目录，不要给网址再次加 `/dev/`。个人套餐自定义域名名额已被正式站占用，临时站只用 CloudBase 默认域名验收。

## CloudBase 平台
- 远端依赖为 CloudBase Auth、PostgreSQL、私有云存储、事件云函数 `shiye-api` 和静态网站；旧 COS 不在当前读取或上传路径中。
- 不再启用其他部署提供方及其后台代理。不要用另一套服务接收云端写入。
- 客户端首屏可读缓存，离线编辑先进入账号隔离的 IndexedDB 唯一待同步队列；服务端依旧以数据库事务和操作收据确认提交。
- 原图、候选框、Mask 和大型作品文件放在 CloudBase 私有云存储，不放到 PostgreSQL 里。
- 服务端密钥仅存在 CloudBase 云函数受保护配置，前端不可持有；启用新增数据库迁移前先备份并隔离测试。
- 测试环境已启用 `pgvector` 数据库扩展和受账号隔离的向量表；尚未配置 Embedding 模型，用户 UI 仍显示预留入口。

## 验收
每次完整迁移必须执行 `npm test`、`npm run build`、`npm run test:ui` 和 `node scripts/audit-cloudbase-platform.mjs`。测试失败或 CI 没有执行步骤都不是成功。图片和编辑器回归须检查实际设备，尤其 iOS Safari。结果分别注明“代码已提交、函数已部署、SQL 已执行、真机已验收”，不可混为一谈。

`npm run test:ui` 会产生含模拟 CloudBase 会话的 `dist`，不能用于发布。`dev` 的 push 只运行检查，手动选择模式后才发布 dev 站；手动发布会核对该准确 SHA 已有成功的 dev push CI，不重复运行整套测试。`main` 的 push 在检查通过后发布现有主域名应用。发布脚本使用 GitHub 环境 `cloudbase-test`（用于 `dev`）和 `cloudbase-production`（仅允许 `main`）的限权 CAM 凭证，触发生产模式构建并核对准确 SHA 的 `/version.json`；缺凭证或部署分支规则不允许时失败，不绕过验证。不能只凭 GitHub 合并判断上线。

`shiyejournal.vip` 的 CloudBase HTTP 网关根路由指向现有正式应用；`dev` 默认网址映射到静态文件目录 `/dev`。默认网址有平台访问限制，仅供内部验收。每次发布须核对对应网址的 `/version.json`，确认 `commit` 与目标分支准确 SHA 一致，`branch` 与目标分支一致；未通过不得进入下一阶段。

## 同步与数据安全
403/413 应明确诊断并保留原始队列；结果不明的网络请求必须先核验幂等收据/私有对象再决定重试。画布并发冲突在原手帐本内自动合并或按最新编辑时间处理，裁决前的双方版本留在本机作为可导出备份；不得要求用户选择版本，也不得生成冲突副本手帐本。账号清空和私有文件回收仅在 CloudBase 服务端独立实现、权限校验、审计及备份恢复验证后开放，任何未完成的危险操作不应出现在可执行 UI 中。

参考：`DEPLOYMENT.md`、`docs/CLOUDBASE_TEST_ROLLOUT.md`。
