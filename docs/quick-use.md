# 快速使用

“快速使用”沿用“使用素材”的照片检查、素材核对、库存和保存界面。纸张校正沿用现有本机逻辑；没有可信纸张时保持原图比例。

匹配时，浏览器 Worker 延迟加载 OpenCV WASM，在本机提取照片 SIFT。视觉词由固定投影词表生成，与 `compute-server/match-journal-materials.py` 的现有素材索引一致。客户端只把视觉词整数发给 CloudBase 数据库的 `shiye_quick_material_candidates_v1`；该 RPC 只读取当前登录账号、当前图片版本的素材特征。浏览器解码数据库返回的 v3/v4 紧凑 SIFT 描述子，利用 FLANN 近邻和 RANSAC 单应性在本机定位。照片、像素、关键点和定位结果不提交给计算服务，也不下载素材原图做逐件比对。库存保存仍走原有账号同步。

首次使用需下载约 48 MB 的 SIFT WASM，之后由浏览器缓存；这是当前完整 OpenCV 运行时的主要速度代价。素材必须已经建立 SIFT 索引，否则本次无法查到。数据库迁移在 `deploy/cloudbase/020-quick-use-sift.sql`，上线客户端前必须先执行该迁移。

十张附件各取一个同源区域做功能烟测：本机匹配 9/10；第 4 张仅有 3 个通过原服务端 Lowe ratio 阈值的匹配点，服务端原算法也无法定位。这个烟测不代表逐件素材召回率，也不证明每张图中每件素材均被找到。完整验收还需要这十张照片每件素材的独立真值和素材库索引状态。

回归命令：

```sh
node --test tests/quick-sift-feature.test.js
node scripts/test-material-features-db.mjs
node tests/quick-use-local-browser.mjs
SHIYE_QUICK_USE_REAL_DIR=/path/to/ten-photos SHIYE_TEST_URL=http://127.0.0.1:5173 node tests/quick-use-real-browser.mjs
```
