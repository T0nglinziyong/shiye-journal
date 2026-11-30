# 拾页 ShiyeJournal

拾页是一个面向真实纸质手帐素材的 PWA。日常功能只维护**现行数据结构、现行 AI 合同和现行任务包格式**，不在读写、导入或创作路径中兼容历史 Swift / CeCe / 旧 ZIP / 旧字段。底层数据格式变更时，用户可主动使用独立的“转换旧数据格式”入口；该工具先扫描并备份，再把已登记且可验证的旧记录转换成当前格式，不改变日常路径的格式要求。

代码从 [项目目录说明](docs/README.md) 查找；后台创作的运行时、Skill 和方法库集中在 [creative-agent](creative-agent/README.md)。

## 开发与发布分支

正式开发规则见 [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md)。长期只维护两个发布分支：

- `test`：下一版本与集成测试；CloudBase 预览应用 `shiye-journal-preview` 已建成，文件独立发布在 `/test`，仅白名单账号可登录。`test.shiyejournal.vip` 尚未绑定：当前个人套餐的一个自定义域名名额已由主站占用，预览构建成功不等于域名已上线。
- `main`：稳定版本；双站切换完成后由 GitHub Actions 发布现有 CloudBase 应用至 `https://shiyejournal.vip/`，公开站只呈现素材功能。两站规划为同一 CloudBase 账号和数据环境，发布前先完成预览、权限及限额验收。

普通开发遵循 `feature/* → test → main`；其他分支不自动部署。除紧急 hotfix 外，不直接在 `main` 开发功能；hotfix 合入 `main` 后必须回灌 `test`。

## 当前能力

- 素材导入：相册 / 文件 / 拍摄入口、纸张校正、候选素材提取、手动框选、去白底、真实毫米尺寸。完成的手账从“导入手账”进入，复用同一张校正图做 SAM 分割与素材库匹配；库内素材经用户确认后扣库存，未匹配区域可作为新素材保存。
- 素材库：系列、标签、筛选、排序、收藏、使用状态、批量操作、最近删除。
- 创作预设：胶带、贴纸、印章各 9 件作为普通素材卡片展示，状态为“预设”；预设可重复用于作品，仅选中的图像进入 GPT 创作包。高级图形在画布和 `graphic.add.geometry.options` 中调整行列、线条、边框、疏密及形状细节，Scene v2 保留这些参数。拉伸图形只缩放内部单元；修改行列或重复数量则扩展图形外框以保持单元尺寸；填充、线条与透明度在图层属性中调整。
- 系列封面：自动按数量选择扇形、最多九件的整齐排列或分散叠放；设置中可指定未单独配置系列的默认排版，也可为某个系列手动指定排版和封面素材。
- 搭配：可折叠的本页画布与素材架、视觉风格 / 画面疏密 / 文字内容 / 页面用途、单页 / 双页与纸张比例。手动创作按素材尺寸与纸张比例推荐已解析模板，先预览素材落位及空位，再进入可编辑画布。
- 编辑器：真实尺寸素材、文字、图形、笔迹、纸张、撤销重做、备选栏、图层、PNG / PDF、自动保存。
- AI 创作：计算服务器运行默认开启思考的 DeepSeek Flash；新任务统一使用 LangGraph 单 Agent 运行时。方向、打底构图、标题正文、装饰点缀、看图迭代是可回退的工作思路，不限制每轮可用工具。Skill 方法按需读取；每次修改后自动渲染，模型依真实画面继续调整。素材标签可提示写作话题，但不排除彩纸、形状或装饰方法，也不决定案例排序和审查结论。稳定素材编号图、纸面和试摆空间、按需细看、原子编辑与撤回及 SAM 裁剪都由服务器管理。手机负责提交、预览与编辑，关闭页面后后台继续。真实尺寸与来源由原子 Scene 事务校验，后续人工修改保留为独立原稿。详见 [后台创作 Harness](docs/CREATIVE_HARNESS.md)。
- 数据：CloudBase Auth 与 PostgreSQL 保存账号和元数据，CloudBase 云存储保存模板、私有图片及作品文件；浏览器 IndexedDB 缓存已验证的账号资料并可靠暂存待同步修改。连接失败不会切换到另一份资料库。

新账号首次进入时，素材库、系列和作品均为空；App 不再自动写入演示素材或示例作品。旧账号已经保存的记录不会因这一变更被删除。

## 创作表达与构图

搭配默认使用“随材而定、自动安排、灵感随写、自由创作”。文字可选灵感随写、日常记录、纯粹拼贴：无真实记录时允许自言自语、态度和未完成的想法，不编造用户经历。文字长短、书写位置与颜色由实际空间和素材共同决定。构图参考根据素材角色、尺寸及语义选择；印刷字可直接承担标题，便签承载书写，裁剪、蒙版、开窗与胶带用于具体图文关系，不按复杂度评分。

应用内可编辑 AI、图片生成与网页任务包共用内容和构图指导；不会额外增加一次模型调用。真实尺寸、来源用量与 Scene 校验照常执行。详见 [创作指导](docs/EXPRESSIVE_CREATION.md)。

## GPT 创作任务包 v3

网页导出的可编辑任务包以 `START_HERE.md` 与 `TASK.json` 为入口。`assets/overview.jpg` 仅供观察，`assets/mN.*` 是本次 Scene 引用的素材像素，`assets/manifest.json` 记录持久来源 ID、SHA256、像素与毫米尺寸。短别名在任务内稳定，来源 ID 不变。`scene.json` 是唯一权威作品，`work/commands.json` 是一次编辑事务。

```bash
node runtime/shiye.cjs self-test
node runtime/shiye.cjs info
node runtime/shiye.cjs fonts
node runtime/shiye.cjs design-check
node runtime/shiye.cjs help
node runtime/shiye.cjs describe place
node runtime/shiye.cjs describe material.window
node runtime/shiye.cjs describe material.glyphKnockout
node runtime/shiye.cjs describe group.compose --full
node runtime/shiye.cjs begin work/next.json
# 仅填写 work/next.json 的 operations
node runtime/shiye.cjs check work/next.json
node runtime/shiye.cjs apply work/next.json
node runtime/shiye.cjs preview
node runtime/shiye.cjs inspect
# 实际打开 PNG 后记录审阅结果
node runtime/shiye.cjs review --result pass
node runtime/shiye.cjs pack
```

对外只接受统一 commands 协议 2。35 项当前操作共享 `place/size/style/region/order` 中适用的参数。图形和绘画只用 `graphic.add`，创建和更新共享 geometry/place/size/style/order；点缀是构图作用，不是独立命令。旧 `native.*` 注册表和协议 1 执行适配器已删除；弯曲文字、字形镂空、复杂胶带、轮廓、关系、盖印和复用均直接使用统一参数，不再要求 raw `set/plan`。Group 是带局部变换的真实树；毫米、比例、相对锚点、linked 跟随使用同一个空间解算器。自动排列支持横向、纵向、网格的一次性排列，不缩放实体素材。

`help`、`describe`、公共参数、示例和 Schema 从实际运行时注册表生成。`begin` 建立新事务，不覆盖已有草稿；`check` 与 `preview --commands work/next.json` 不修改正式 Scene。固定配方只含操作片段，不含过期 revision。字号使用 `style.fontSizePt`，位置使用 `place`；创建与更新共用 `creation-node-update` 和 `scene-text-layout`；持久最小高度和相对行高在 Scene 中保存，先重排，再定位和求解 linked。默认帮助只给摘要，完整 Schema 需要 `--full`。

`apply` 原子保存 Scene 与事务收据，重复执行不重复取料。`preview` 使用真实素材和共用 Scene Canvas 生成 PNG；`pack` 对当前 Scene、素材、实际渲染后端与重渲染 PNG 核对，输出单行 `output/project.shiyeproject.json`、`output/preview.png` 与 manifest。`review` 仅记录创作者声明，不替代实际看图。

默认优先 Node Canvas 3.2.3，缺少时检测本机 Chromium；用 `SHIYE_RENDERER=node|browser|auto` 固定选择，或 `SHIYE_CHROMIUM_PATH` 指定浏览器。不自动下载程序、不上传素材；两个后端共享 Scene 渲染逻辑，但字体与像素不保证跨机器完全一致。后端不可用时明确失败，不伪造预览。

最新示例用 `node scripts/generate-v3-unified-example.mjs` 在构建后生成，或下载对应提交的 Craft browser CI artifact 中 `creation-package`。历史示例不代表当前协议。完整边界见 [接入状态](docs/creation-integration-status.md)、[能力映射](docs/creation-command-migration.md) 和 [生成物规则](docs/creation-build-artifacts.md)。

导出包不含登录令牌。任务原文、来源和纸张物理规格只读；真实裁片、余料、开窗、穿插沿用 Scene v2 材料校验。近似四边形素材可用 `layout.alignEdge` 对齐实际可见纸边；复杂曲线的精确轮廓锚点、自定义 region: 布局区域和持续自动排列尚未发布，不能用静默近似代替。

## AI 素材工艺

当前核心原则：

1. **先看素材，再决定取材。** GPT 可以基于图片提出本次 observation，不需要用户预先手工标区域。
2. **真实物理守恒。** 素材尺寸、裁片来源和余料由代码核验；普通素材在同一创作方案中只取用一个源实例，胶带可取多段。隐藏或移出画布不释放已取用的来源。
3. **工艺是可执行数据。** 撕边、开窗、余料、穿插等必须编译为真实可编辑几何，不用白色遮罩伪造。
4. **完整使用永远合法。** 不用“至少裁几件”之类硬指标代替审美判断。
5. **用户手改优先。** AI 不能因为图层未锁定就覆盖生成开始前的人工修改。

## 数据与存储

当前网站只使用 CloudBase 账号、PostgreSQL 和 CloudBase 云存储。IndexedDB 是该账号的本机缓存与待同步队列，不是独立账号数据源。云端配置、网络或鉴权失败会显式报错，不会悄悄改写到另一个后端。

云端对象必须带显式 `storageProvider`，作品封面必须使用当前 provider-qualified 标识。待同步项目和导入批次使用账号隔离的持久队列，只有服务端确认后才移除。

存储桶权限、模板迁移和 PostgreSQL Realtime 的启用条件见 [CloudBase 直连与同步](docs/cloudbase-direct-access.md)。

## 本地运行

要求 Node.js 20+。

```bash
npm ci
npm run build
npm test
npm run test:ui
```

开发服务器：

```bash
npm run dev -- --port 5173 --strictPort
```

本地开发需要配置 `VITE_SHIYE_CLOUDBASE_ENV_ID` 与 `VITE_SHIYE_CLOUDBASE_PUBLISHABLE_KEY`；缺少配置时网站显示配置错误，不打开私人缓存。

## 自动验证

主要 CI：

- `.github/workflows/verify.yml`：构建、单元测试、UI / 路由 / HTTP 冒烟。
- `.github/workflows/craft-browser.yml`：真实 Chromium 下的素材工艺、选择菜单、缓存、多模态工艺、穿插、导出与导入；干净构建两次一致性和当前创作 ZIP 产物。
- `.github/workflows/interface-browser.yml`、`recognition-browser.yml`、`storage-integration.yml`：隔离合成数据下的界面、识别与备份浏览器回归；三组检查与 Craft 浏览器检查都通过后再部署。

浏览器回归使用合成数据，不代表实体 iPad Safari、Apple Pencil 或真实付费模型审美验收。

## 架构约束

- 不重新引入旧任务包、旧字段别名、旧 relation 名称、旧设置迁移或旧 Swift / Goodnotes 导入路径。
- 浏览器能力降级、断网恢复、事务重试和同步冲突处理属于运行时鲁棒性，不属于旧版本兼容。
- `src/generated/` 不提交仓库；predev/pretest/build 必须从当前源码重建，CI 校验可复现性，禁止手工分叉。
- 不提交 API 密钥、账号凭据、私人图片、字体文件或用户备份。
- 所有改变真实素材用量、尺寸或来源的功能都必须有确定性校验和回归测试。

更具体的代码结构见 `ARCHITECTURE.md`、`DATA_LOADING_ARCHITECTURE.md` 与对应模块源码。

网页版 AI 创作流程与能力边界见 [统一 Scene 工作台](docs/WEB_AI_SCENE_WORKBENCH.md)。

## 图文共同构图与艺术字

新创作包将文字、图形和素材都作为构图主角。先看真实素材决定主角与可写区域，试摆纸片并预览，文字内容和纸面位置可相互调整；再用有作用的小素材、胶带、图形和笔迹建立阅读路线。素材少时由标题、段落和主图形组织版式。默认避免大片无作用空区，明确的极简任务除外。没有素材数量或填充率硬指标。

五段教程的观察、两轮独立创作实测和明确局限见 [教程观察与创作包实测](docs/tutorial-informed-creation-evaluation.md)。

`style.outline` 支持完整或偏移字形描边，`style.gradient` 支持真实字形填充渐变；同一文字节点可改字、改字体、重排、保存并重开。`text.lettering` 创建逐字可编辑的艺术标题，图形和笔迹统一使用 `graphic.add`，不存在点缀专用命令。`fonts` 只查询字体名，不打包字体；`design-check` 是只读框级建议，不是看图或审美评分。完整例子在导出包的 design/LETTERING.md。

`node scripts/generate-craft-details-example.mjs <目录>` 生成单素材、文字/图形为主的合成两阶段验收例子；CI 保留结构预览、细节预览和最终项目。它不冒充真实模型创作 A/B 结果。更多边界见 docs/creation-detail-type-effects.md。

### Command 分类与丰富构图

当前普通更新统一 `layer.update`，显示遮罩统一 `layer.mask`，真实保留/移除统一 `material.cut`。数字复制用 `layer.duplicate`，艺术标题整体重排用 `text.reflow`。尺寸可显式 linked；图形/笔迹与文字共用描边/渐变样式。创作包默认鼓励丰富、有作用的细节，不新增点缀指令。完整边界见 [command-taxonomy.md](docs/command-taxonomy.md)。

### 三模式与本地图形计算

搭配页统一为纯编辑（edit）、纯绘画（draw）和两者结合（hybrid），人工画笔不受此模式限制。网页 GPT 导出无需 API Key；应用内生图和 GPT 重建需配置对应模型。混合模式独立保留参考快照，再使用原素材重建可编辑候选，不是无损拆图。

导出包提供只读 `node runtime/shiye.cjs graphics work/graphics.json`：本地 Rough.js / Paper.js / perfect-freehand 计算路径，生成普通 Command 草稿，再经 apply 写入同一 Scene。几何计算无需联网或安装 Canvas；PNG 渲染仍需已验证的 Canvas 后端。详情按需查 [三模式与 graphics](docs/three-modes-graphics.md)。
