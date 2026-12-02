# 计算服务

`worker.mjs` 是计算进程入口，负责接收任务；`job-lane-pool.mjs` 控制并发。纸张方向与分割服务及其策略、守护进程留在本目录。创作任务交给 [`creative-agent/runtime/`](../creative-agent/README.md)，不在这里维护第二份 Agent 流程。

`shiye-compute*.service` 和 `.timer` 是服务部署单元。部署及资源版本核对以根目录 `DEPLOYMENT.md` 和 `docs/CREATION_RESOURCES.md` 为准。

计算任务由 MQTT 通知唤醒，最多 4 个任务同时处于下载、处理或上传阶段；其中最多 2 个同时占用常驻 SAM 进程。`resource-pool.mjs` 只在推理期间占用 GPU 位，因此上传中的任务不会挡住下一张照片的推理。DINOv2 索引也使用同一 GPU 上限，且索引自身最多 1 路。没有通知时不轮询数据库；每次领取仍由数据库公平选择任务。4 张已矫正 A4 样例的纯推理基准在 RTX 4090 上为单路 2.89 秒、双路 1.73 秒，实际端到端速度仍受上传与云端领取延迟影响。

## 素材图像向量

“找相似”使用 DINOv2 ViT-S/14 的 384 维图像向量，另保存 24 个 Lab 配色直方图数值和 4 个简易纹理数值；手账内的准确位置仍由 SIFT 与几何验证负责。入库后的现有 `material-feature-index` 任务读取 CloudBase 私有原图，在计算服务器上批量生成特征。浏览器按账号把向量缓存到 IndexedDB，登录后的首次查找只同步新增或变化的向量，后续点击直接在本地以语义 75%、配色 18%、纹理 7% 排序。每件原始浮点特征约为 (384 + 24 + 4) × 4 = 1,648 字节，JSON 同步和数据库行有额外开销。匹配手账仍使用独立的 SIFT 特征，不受相似浏览影响。

部署顺序：先在隔离库验证 `deploy/cloudbase/018-material-image-vectors.sql`，备份正式数据后执行迁移；再在计算主机准备 [DINOv2 官方代码与 ViT-S/14 权重](https://github.com/facebookresearch/dinov2#pretrained-models)。将本地代码目录和 `dinov2_vits14_pretrain.pth` 文件路径分别配置为 `SHIYE_DINOV2_ROOT`、`SHIYE_DINOV2_WEIGHTS`，并使 `SHIYE_MATCH_PYTHON` 指向带 CUDA PyTorch、OpenCV 和 NumPy 的 Python 环境。重启计算服务后，导入新素材会自动建立向量；既有素材首次点击“找相似”时按批补建。模型文件不存入本仓库，也不在每次任务中联网下载。

缺少模型配置时 SIFT 索引和手账匹配仍可运行；“找相似”会明确提示图像模型尚未配置。只准备模型而没有数据库迁移会使索引任务失败，故必须按上述顺序部署。图片语义向量是“外观相似”的候选排序，不应被当作同一实物的证据。
