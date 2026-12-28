# 整版素材细分候选

该功能可按计算服务实例开启。浏览器仍由用户选择细颗粒度，默认粗分割。测量对象是经过 App 校正的图，标准 A4 长边 1024 像素。没有独立底纸的电子图使用自己的外框和透明通道。普通的相机、匹配、手动四角和手工提示不应套用满版假设。

## 生命周期

1. 整图检测器和 SAM2 生成父素材。保留父对象、原图和手动拆分入口。预计算仅依赖原图的边缘，不读任何用户历史。
2. 同一次前向得到 FastSAM 子候选和 SAM2 特征。小型线性判别器只判断是否适合自动细分。对单独的岛状轮廓、连续切线以及多张同尺寸底纸，另行要求图像证据。部分候选过少时维持原状，禁止层层递归。
3. 明确留白、透明通道和紧邻印刷品分开处理。接缝使用同一张区域编号图，限制子件不能越过父件或互相抢占像素。所有改动先在临时结果上验证。长暗缝恢复只面向未充分覆盖的矩形父件，有连续浅色间隙时放弃。淡色纸面仍可能把纹样当作边界。
4. 满版备选结果走 paperPanels 或 densePaperPanels，分别最多 100 和 250 个。旧浏览器可以忽略扩展字段。对子件设置 autoFine=false 时仍能手动拆分。切换细分开关无需重复提交任务。
5. 大组子件精修延后到确认保留之后。传出结果前检查 contourBox，手动候选和复制的候选也要补齐。上层可查 timing 的 panelFailed、edgeFailed、splitRefineFailed、fastSplitFailed、splitContourFailed、edgeMs 和 edges。正常无子件无需重试。

## 准备与隔离验证

沿用服务已有 CUDA、SAM2 small、FastSAM、整图 B 检测权重和 Python 环境。机器需有 C++17 编译器。不要从其他机器复制动态库。将既有的 4642 字节 head.npz 放在发布目录外的私有目录，只赋予服务账号读取权。验收所用 SHA-256 为
`fb5f2112b72273197dc8981b0f5acf8f076bbc3b489b91c51571962a36c09fc3`。

从仓库根目录运行以下检查，先设置 SHIYE_SAM_ROOT、SHIYE_WHOLE_WEIGHTS、SHIYE_FINE_WEIGHTS 的绝对路径。前者是含 .venv 的目录，第二个是现有整图检测器文件，第三个是包含 head.npz 的目录。

```bash
export SHIYE_FAST_SPLIT=1
test -f "$SHIYE_WHOLE_WEIGHTS"
test -f "$SHIYE_FINE_WEIGHTS/head.npz"
sha256sum "$SHIYE_FINE_WEIGHTS/head.npz"
"$SHIYE_SAM_ROOT/.venv/bin/python" compute-server/build_fine.py
(cd compute-server && "$SHIYE_SAM_ROOT/.venv/bin/python" -m unittest discover -s . -p 'test_*.py')
node --test tests/{cloud-compute-jobs,region-edit-plan,import-paper-guard,sam-input-and-merge,sam-region-split}.test.js
npm run build:ui
node tests/ui-smoke.mjs
```

构建时在临时目录检查绑定、权重和接缝，再原子替换本地库。仅在已选定的隔离实例上运行本地回放，正式队列和云数据库无需参与。核对一张印章、一张满版纸图、一张有间距的标签和一个手动拆分案例，检查前后父层可恢复、缩略图完整、同一张图只提交一次。

## 发布与回退

计算服务和版本同步进程必须使用相同的环境变量。先确认同步进程已使用带编译和就绪检查的新脚本。若两站共用计算服务，开启内核会同时影响两站，网站 DEV 无法单独隔离。首次建议独立实例或离线试用。ready.fineEnabled 应为 true，worker 的 readyFineLanes 至少为 1。只看到 readySamLanes 无法证明新内核已运行。同版本重复同步不会重新编译。不要在正在处理任务时手动替换二进制文件。

出现轮廓丢失、跨区域覆盖、误分率增加或高分位耗时持续上升时，先排空服务并关闭 SHIYE_FINE_WEIGHTS，然后重启。关闭该变量只停用新内核，仍保留先前的纸格检测和网页校正保护。若需精确还原原线上行为，须同时切回此前匹配的网页与计算发布版本，清除新变量后复查服务就绪。不要删除原模型或用户数据。

## 已知边界

颜色接近的印花、压缩纹理、彩色桌面细缝、透视较大的连票仍需人工复核。纸格和轮廓推断只在有限分辨率下工作。未矫正的任意比例图可能被服务端 A4 校验拒绝，实拍必须走 App 的纸面校正。样例的外接框命中率不能替代像素边缘质量。新增实拍应按同一底纸与拍摄来源分组留出，尤其需额外收集新的贴合印章和无间隔浅色纸。

## RC25 运行约定

细分服务使用外部 SHIYE_FINE_WEIGHTS 目录中的 head.npz 和随代码发布的 weights.npz。运行 build_fine.py 构建两份本机动态库。局部放大和重复图案补漏分别由 SHIYE_LOCAL_DENSITY 和 SHIYE_REPEAT_RECOVERY 控制，默认开启。超过 250 件的独立细分层通过 extendedFinePanels 传输，网页对数量和解码面积均设上限。

校正后的不透明印刷图若已找到完整铺满画面的互斥分区，粗分以整图作为一个对象，原有分区成为可切换、可手动拆分的子对象。透明图、手绘框、空页和有空隙的物件不走这条路径。timing.fullSheet 可用于核验。图案紧贴的分区仍然需要用户核对。
