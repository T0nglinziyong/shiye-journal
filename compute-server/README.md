# 计算服务

`worker.mjs` 是计算进程入口，负责接收任务；`job-lane-pool.mjs` 控制并发。纸张方向与分割服务及其策略、守护进程留在本目录。创作任务交给 [`creative-agent/runtime/`](../creative-agent/README.md)，不在这里维护第二份 Agent 流程。

`shiye-compute*.service` 和 `.timer` 是服务部署单元。部署及资源版本核对以根目录 `DEPLOYMENT.md` 和 `docs/CREATION_RESOURCES.md` 为准。

计算任务由 MQTT 通知唤醒，最多 4 个任务同时处于下载、处理或上传阶段；其中最多 2 个同时占用 SAM 进程。优先使用常驻进程。并发推理有需要时启动第二个进程，任务排队期间第一路空出即可接手。第二路空闲 2 分钟后退出并释放显存。`resource-pool.mjs` 只在推理期间占用 GPU 位，因此上传中的任务不会挡住下一张照片的推理。SigLIP 2 索引也使用同一 GPU 上限，且索引自身最多 1 路。没有通知时不轮询数据库；每次领取仍由数据库公平选择任务。4 张已矫正 A4 样例的纯推理基准在 RTX 4090 上为单路 2.89 秒、双路 1.73 秒，实际端到端速度仍受上传与云端领取延迟影响。

素材自动导入时，OCR 与分割并行。方向服务按每个任务独有的临时文件路径暂存已解码的页面和文字定位任务，最多 4 份。完成时取出并释放，分割失败时主动丢弃。文字定位由单线程执行，图片方向最多 4 件并行，按素材原顺序读取结果。方向服务和客户端协议一起更新。模型日志中 gpuWaitMs 包含等待可用推理进程的时间，lane 标记实际使用的进程，coldStart 标记分派时进程是否仍未就绪，daemonMs 记录 Python 内部执行时间。orientationMs 仅计分割返回后额外等待的时间。

手账素材匹配的 Python 进程常驻：准备阶段的页面特征在内存里保留到数据库候选返回，再由同一进程完成验证。设置 `SHIYE_MATCH_GPU_BATCH=1` 时，普通页面的候选与局部窗口按目标区域合批，在 GPU 上完成 SIFT 描述子两近邻查询；单窗口手动画框仍走常驻 CPU 匹配，因为其 GPU 调度更慢。召回词、索引特征和局部 SIFT 提取继续使用 OpenCV，避免更换描述子后降低召回。该开关只改变计算服务，网页无需重新发布。十张案例的同输入对照见 [批量 GPU 匹配基准](BATCHED_GPU_MATCH_BENCHMARK.md)。

## 素材图像向量

“找相似”使用 Google 官方 SigLIP 2 Base 的 768 维图像向量，另保存 24 个 Lab 配色直方图数值和 4 个简易纹理数值；手账内的准确位置仍由 SIFT 与几何验证负责。入库后的 `material-feature-index` 任务读取 CloudBase 私有原图，在计算服务器上批量生成特征；该任务与 DeepSeek 的素材自动整理并行，互不等待。浏览器按账号把向量缓存到独立的 IndexedDB v2，首次查找只同步新增或变化的向量，后续点击直接在本地以语义 75%、配色 18%、纹理 7% 排序。每件原始浮点特征约为 (768 + 24 + 4) × 4 = 3,184 字节，JSON 同步和数据库行有额外开销。匹配手账仍使用独立的 SIFT 特征，不受相似浏览影响。

部署顺序：先运行 `node scripts/test-material-image-vectors-db.mjs`，备份并核验正式数据，再执行 `deploy/cloudbase/019-siglip2-image-vectors.sql`。该迁移新建 768 维表，不改动早期的 384 维 DINOv2 表。计算主机从 [Google 官方模型仓库](https://huggingface.co/google/siglip2-base-patch16-384) 下载固定修订 `f775b65a79762255128c981547af89addcfe0f88` 的 JSON 与 safetensors 文件；设置 `SHIYE_SIGLIP2_MODEL_DIR` 为本地模型目录，`SHIYE_MATCH_PYTHON` 指向安装有 CUDA PyTorch、OpenCV、Pillow 和 `transformers==4.57.3` 的 Python。先在真实 GPU 上测量可用显存和编码峰值，再重启计算服务。随后在计算主机运行 `node compute-server/backfill-siglip2.mjs` 补建旧素材；脚本通过服务角色分页查询，断点重跑时仅处理缺失或过期记录。新素材在同步完成后自动提交索引任务。模型文件不存入本仓库，运行时不联网下载。

模型名中的 `224` / `384` 是输入分辨率，不是向量维度；两版 Base 均为 768 维。当前采用 384 像素版；224 像素版只用于对照测试，不与当前索引混用。SigLIP 2 文本编码只在构建搭配属性索引时离线运行；搭配页复用该图像索引与预编码投影基，不在每次推荐时运行模型。详见 [搭配向量推荐](../docs/MATCHING_VECTOR_RECOMMENDATIONS.md)。

缺少模型配置时 SIFT 索引和手账匹配仍可运行；“找相似”会明确提示图像模型尚未配置。只准备模型而没有数据库迁移会使索引任务失败，故必须按上述顺序部署。图片语义向量是“外观相似”的候选排序，不应被当作同一实物的证据。

## 独立搭配特征服务

沿用原计算进程生成的 768 维图像向量、颜色与纹理统计。新进程用 CPU 将向量与仓库中固定版本的 SigLIP 2 文本向量比较，生成 9 组共 121 项分布，写入独立推荐表。它不下载图片，不修改素材分类，不需要模型密钥。前端按素材和图像版本同步，选材时在本地进行近邻修正和六项打分。

### 首次配置数据库

在隔离环境运行 `node scripts/test-material-image-vectors-db.mjs`。备份后应用 `deploy/cloudbase/024-matching-profiles.sql`，确认 019 已安装。默认没有账号加入。仅在私有数据库控制台为明确授权的单个账号运行以下初始化 SQL，替换示例 ID。先确认图像索引已就绪，且 pgvector 位于 shiye_extensions。固定参考均值可避免每次入库都使旧缓存失效。保持图像向量单位化，均值本身不再归一化。不要将账号、均值或密钥提交到仓库。

```sql
insert into public.shiye_matching_scopes_v1(scope,user_id,center)
select 'personal',user_id,shiye_extensions.avg(embedding)::real[]
from public.shiye_matching_sources_v1
where user_id='REPLACE_WITH_CONSENTED_ACCOUNT_ID'
group by user_id;
```

检查恰好插入一行。已初始化的账号不要重复初始化。其他独立实例可配置不同的 SHIYE_MATCHING_SCOPE。仅原计算服务器服务角色可调用两个 RPC，客户端只读本人结果。更换校准集、模型或文本向量时须升级版本并重新回填，同版不覆盖现有有效行。

### 在计算主机上启动

使用原计算服务的 Linux 用户、Node 24 和原有 `~/.config/shiye-compute/worker.env`。复用 SHIYE_CLOUDBASE_ENV_ID 和 SHIYE_CLOUDBASE_SERVICE_KEY。无需重启原来的 GPU 服务。进入新代码的仓库根目录执行下列命令。

```sh
bash compute-server/start-matching-profiles.sh
journalctl --user -u shiye-matching-profiles.service -n 20 --no-pager
```

脚本先用只读模式校验配置和待处理数据，成功后安装并启动用户级 systemd 服务。服务每 15 秒只检查本机更新标记。有新向量才访问云端，同一批失败后最多重试两次。可用 `systemctl --user disable --now shiye-matching-profiles.service` 单独停止。手动诊断可用以下命令，替换为 `--once` 会写入一轮。

```sh
node --env-file="$HOME/.config/shiye-compute/worker.env" compute-server/matching-profiles.mjs --check
```

pending 只包含已完成图像索引且推荐记录缺失或过期的素材。新图等待原服务索引完成，待处理为零不能证明上游已完成。written 是本轮落库数量，stale 是写入时已过期或已处理的数量，invalid 是缺少合格向量或测量值的数量。异常条目留到下一轮，应检查原图索引。换图时客户端忽略旧特征，数据库提交前再次比对版本。删除向量会级联删除独立特征。移除授权时应先停用服务，并由数据库管理员清理该账号的校准记录。

### 手账照片匹配缓存

计算进程按账号保留视觉词、颜色和尺寸摘要，只为入围素材缓存几何验证特征。原图不进入此缓存。每次匹配在准备照片期间读取可见性、图片版本和索引时间，校验后才复用。摘要最多保留 8 个账号、合计 5000 条，单账号超过 4000 条走原查询。验证特征按序列化体积限制在 96 MiB，闲置 30 分钟后定期清理。进程重启会清空缓存，无需数据库迁移。

日志中的 shortlist 为 local 时使用本地排序，featuresFetched 表示本次另取的特征数。索引未准备好或读取失败时使用 rpc。databaseMs 仅记录照片准备后仍需等待的候选阶段，不能当作整次匹配耗时。设置 SHIYE_JOURNAL_CACHE=off 并重启计算进程可停用缓存。

自动匹配覆盖最多 180 个素材区域和 12 个补充区域，纹理和区域候选上限分别为 40、180。版本检查与下载校正图并行。相同账号、校正图内容和已验证索引快照下可复用最近一次成功的自动匹配结果，窗口为五分钟，每个账号最多一条且小于等于 2 MiB，不缓存原图。手动框选始终重新计算。开启 SHIYE_MATCH_GPU_BATCH=1 后自动匹配使用 GPU 批量验证，GPU 不可用时记录警告并重试 CPU，手动单窗口仍走 CPU。

### 整件识别（方案 B）

在计算服务环境中设置 `SHIYE_WHOLE_WEIGHTS`，指向本机受信任的单类 YOLO26s 检测权重绝对路径。文件名使用公开版本号，勿在其中使用私人信息。重启时预热两种尺度，权重无效时启动失败。取消变量并重启可回滚到原识别引擎。权重和训练数据均保存在服务端仓库之外。

保留现有任务协议。默认自动导入对已矫正页面直接提框，SAM2.1 Small 共用一次图像编码生成整件蒙版，冲突候选按连通程度和面积排序。结果中的 detector 标识实际权重版本。手动框选、局部细化、匹配提框和内测电子图专用分支不变。

### 智能轮廓优化

整页自动导入由 `smart_contour.py` 在两个 CPU 工作线程中处理。每个候选保留原始 `maskAlphaZlib`，另附 `contourBox`（归一化中心、宽高、角度、矩形度）。若有像素变化，`contourDelta` 是相同尺寸的原始与优化 alpha 逐字节异或后 zlib 压缩并以 Base64 编码的结果，`contourArea` 是还原后 alpha ≥ 128 的像素数。原始蒙版需要扶正时，`rawDeskew` 给出旋转角度，其余情况按零度处理。可选 `apertureCount` 记录恢复的装订孔数。耗时记在 `contourMs`。

网页预览和高清保存使用同一份选中的蒙版，切换开关无需请求服务器。电子素材保留原有透明区域。手动提示和匹配任务不运行此整页处理。可在本目录执行 `python -m unittest test_smart_contour` 检查不规则边缘、装订孔和两版蒙版的一致性。
