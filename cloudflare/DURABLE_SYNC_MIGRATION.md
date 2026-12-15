# Durable Objects 同步迁移试验（未部署，不是生产配置）

目标：所有设备的弱项和训练请求进入同一个 SQLite-backed Durable Object，沿用原有 5 个接口、同一套逐词合并规则和 GitHub 备份窗口；避免不同 Worker isolate 的 KV 整份读改写竞争。当前正式 Worker 和 KV 不变。试验入口为 `cloudflare/durable-sync-worker.js`，通过 Wrangler bundle 导入原 Worker。不是在 Dashboard 中把两段代码分别粘贴。

## 隔离环境与验收

1. 先运行 `node .github/scripts/test-durable-sync-prototype.js` (Node 24) 和 `node .github/scripts/regression-guard.js`。这里的 Node/SQLite 模拟仅验证代码与数据迁移，不证明 Cloudflare 实际跨地区运行。
2. 单独建立 staging Worker、独立测试 KV、SQLite-backed Durable Object 命名空间（new_sqlite_classes：DurableSyncStore；binding：SYNC_COORDINATOR）。明确设置 SYNC_STORE_MODE=durable。仅用合成测试数据和独立测试 secret、独立备份仓库；绝对不能使用正式 GitHub token 或正式 KV 的写权限。核实当前账号配额和费用，不自动开启付费。
3. 在实际 staging 从两个地区或设备并发 POST /sync 和 /training：不同词、同词不同时间、课末回想同一天取第一次、完成记录只增加。验证重试、限流、超大备份、冷启动、对象重启及 Cron 窗口。先拒绝缺少任一旧 KV 快照的迁移；验证失败后重新恢复两份完整快照再重试。
4. 合并前核查两台客户端的行为及完整记录数和校验摘要，不能只检查返回 HTTP 200。实际环境尚未完成，禁止生产部署。

## 正式切换前的安全步骤（需管理员执行）

- 在非课程生成/备份窗口安排短维护期，暂停所有旧 Worker 写入路径和 Cron，拒绝写请求但保留浏览器本地待补传；不要让旧和新服务同时接收写入。验证所有旧版本/路由已停止写入并等待 KV 可见性稳定。
- 通过管理员授权渠道导出两个原 KV 键 weakness-state-v1 与 training-state-v1（含完整 metadata、modes、时间戳），再导出 GitHub 最新 backup。对弱项逐词及训练各 mode 做数量、字段、时间戳和内容摘要核对；若发现缺失或较旧记录先解决，不能用空对象覆盖。备份在私有本地加密保存，不写 GitHub、不记录 SYNC_KEY/GITHUB_TOKEN。
- 保留两份旧 KV 键为冻结备份。先建立正式 SQLite-backed Durable Object class migration 和 binding，再显式开启模式并把同一域名的所有入口切换到新 Worker。禁止渐进式混合流量。首次对象初始化一次性读取两份旧 KV 并在一个 SQLite transaction 写入快照与迁移标记；之后对象重启禁止重新从旧 KV 初始化。
- 初次正式 GET /state 和 /training 必须与冻结备份一致，校验全部记录及摘要；未通过就不恢复用户写入。之后恢复写请求与原 Cron，确认正常学习产生的数据同步且 GitHub 备份没有丢记录。未实际验证的情况下不声称迁移成功。
- 切换后任何 DO 不可用或缺失绑定应返回失败，不允许自动退回旧 KV；旧 KV 不再随新写入更新，新的训练状态仅在 DO。DO 的备份需由授权管理员定期通过只读接口导出，并评估 SQLite PITR 可用性。

## 回滚必须先回迁数据

- 若新服务尚未接收写入，可恢复旧路由和代码，因为冻结 KV 未变。
- 若已经接收任何新写入，禁止直接回滚旧 Worker。先停止所有新写入和 Cron，导出 DO 最新 GET /state 和 GET /training，保留原冻结备份。依据现有规则合并两份数据：弱项按逐词 updated_at；quick/listen/auto 按最新练习时间；recall 同词同日取最早；done 只增不减。保持新旧较完整记录，构造完整 version=1 KV 快照，弱项置 dirty=true 以便下一正常窗口备份。核对记录数及摘要后由管理员写回两个原 KV 键，待可见性稳定后才恢复旧路由和 Cron。遇到无法导出 DO 的故障不可回滚到旧 KV 假装最新数据，应先恢复 DO 或使用经过校验的最近备份。
- 若没有必要的管理员权限或无法进行隔离测试，保持正式环境原状，不部署、不改绑定、不写 KV、不调用 /flush。

参考官方文档：
- https://developers.cloudflare.com/kv/api/write-key-value-pairs/
- https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- https://developers.cloudflare.com/durable-objects/api/state/
