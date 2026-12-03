# 查看每个账号的资料与计算用量

普通账号只能读取自己的资料；跨账号统计应在 CloudBase PostgreSQL 管理控制台用管理员身份执行只读 SQL，不把服务端密钥放进网页。

以下查询按账号列出当前素材记录、分割任务和数据库元数据逻辑大小。`素材数`包含为已引用作品保留、但已从素材库隐藏的记录，因此同时列出可见素材数。任务记录会被计算临时文件回收流程清理，`分割任务数`是**当前数据库仍保留的历史任务数**，不能当作永久累计值。

```sql
with material as (
  select user_id, count(*) as asset_count,
    count(*) filter (where coalesce((record->>'isProjectInternal')::boolean, false) = false) as visible_count
  from public.shiye_records where store = 'assets' group by user_id
), jobs as (
  select user_id, count(*) as job_count,
    count(*) filter (where status = 'completed') as completed_count
  from public.shiye_compute_jobs
  where kind in ('material-recognition','material-segmentation') group by user_id
)
select a.user_id, a.username,
  coalesce(m.asset_count, 0) as 素材记录数,
  coalesce(m.visible_count, 0) as 可见素材数,
  coalesce(j.job_count, 0) as 已保留分割任务数,
  coalesce(j.completed_count, 0) as 已完成任务数
from public.shiye_accounts a
left join material m on m.user_id = a.user_id
left join jobs j on j.user_id = a.user_id
order by 可见素材数 desc, a.username;
```

数据库资料的 JSON 逻辑字节可另外查询：

```sql
select a.user_id, a.username,
  count(r.id) as 资料记录数,
  coalesce(sum(octet_length(r.record::text)), 0) as 资料_json_逻辑字节
from public.shiye_accounts a
left join public.shiye_records r on r.user_id = a.user_id
group by a.user_id, a.username
order by 资料_json_逻辑字节 desc;
```

图片和文档使用 CloudBase/COS 的对象实际字节数。App 的“我的资料概览”及 `/api/storage-usage` 只统计**当前登录账号**，其中 COS 枚举成功时返回 `totalBytes` 和按原图、衍生图、文档分类的字节数；`inventoryComplete=false` 时结果只表示已枚举部分。若要跨账号统计，使用云存储控制台按账号路径前缀 `<user_id>/` 汇总对象大小，并与数据库统计分开展示。数据库 JSON 逻辑字节不是 PostgreSQL 计费空间。

最近删除的恢复卡片在账号打开 App 并完成同步后会清理超过 30 天的记录；前台持续使用时每 15 分钟检查一次。账号长期不打开 App 时，目前没有服务端自动清理恢复卡片。手动彻底删除也是删除恢复入口；已引用素材仍保留隐藏记录。未引用图片的物理回收由服务端的 30 天对象年龄、再次扫描和删除时引用检查控制，可能晚于 30 天。需要保证无人登录时也按期清理恢复卡片，应另设带完整引用核验的服务端维护任务。

## 任务失败排查

在 CloudBase 云函数 `shiye-api` 的日志中按 `jobId` 查询。`shiye_api` 记录任务唤醒请求的状态和错误码：`SESSION_INVALID` 表示访问令牌过期或无效，客户端会刷新会话并重发一次；`ACCOUNT_NOT_READY` 表示身份已验证、但新账号资料还未初始化。`shiye_task_failure` 记录计算任务的类别、失败阶段、尝试次数、任务状态和经过脱敏的具体原因代码。`queued` 代表本次失败后仍可重试，`failed` 代表最终失败。创作任务至少记录数据库中的最终错误码。日志不包含令牌、素材内容或账号 ID。

云函数收不到计算服务器通知或 CloudBase 日志过期时，以数据库任务表的 `status`、`attempts`、`error_code` 为准，再按任务 ID 核对计算服务器日志。离线时客户端无法把失败发送到 CloudBase，因此不能将缺少日志误认为任务成功。
