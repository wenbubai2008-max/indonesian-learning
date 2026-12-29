# Regression Guard / 回归保护清单

**2026-12-29 现行清单**：当前唯一规则来源是下表及 COMMON §4；本文件只保存跨模块不变量与验收流程，不再重复历史题量。完整历次决定及旧合同见 [历史记录（只供追溯）](archive/2026-12-29-before-rule-consolidation/REGRESSION-GUARD.md)。未被明确取代的历史决定、历史数据兼容仍受保护；不同日期的课程按其有效合同校验。

本文件记录这个项目已经真实发生过的问题，以及以后任何修改必须遵守的固定检查流程。目的不是“提醒一下”，而是把踩过的坑变成长期约束。

## 1. 当前架构与唯一真源

### 学习规则
- 权威规则：`data/learning-pool-rules.json`
- 原始词汇来源计数：动态去重统计，不作为资格门槛
- 新词池：`M ∩ A − D`
- 复习池：`A ∩ D`
- `daily-vocab` = 已正式教过，不等于 mastered
- 基础状态依 `data/learning-state-rules.json`：excluded > mastered > active；已教无记录默认 active

### 运行时词池
- 文件：`data/learning-runtime.json`
- 生成器：`.github/scripts/build-learning-runtime.js`
- 08:00 / 18:00 课程任务只通过 runtime 判断新词/复习资格
- 不允许课程任务直接读取大体积 weakness / daily-vocab 后重新计算资格

### daily-vocab 写入
- 唯一 writer：`.github/workflows/sync-daily-vocab.yml`
- 不允许第二个 PM writer、临时 writer 或课程任务自己整文件覆盖

### 当前课程时间
- AM：08:00
- PM：18:00
- PM 切换日期：`2026-09-16`
- `2026-09-15` 及以前历史 PM 仍属于 19:00，不得批量改成 18:00
- 20:00 补漏任务已于 `2026-09-16` 关闭；正式学习任务只保留 08:00、12:00、18:00
- V2 兜底时间门：AM 不早于 08:30（正式 08:00 早课任务约 07:24 开始生成，需要留出发布时间），PM 不早于 18:05；cron 为 `30 1 * * *` 与 `5 11 * * *`
- **V4 备用课程生成已永久移除（用户 2026-11-16 决定，取代 2026-10-03 的“暂停”决定）。** 早晚课只有正式任务生成；08:30/18:05 两条 cron 只执行健康检查、Sync 和恢复已保存的同一份原稿。无原稿或原稿无效时必须记录失败，不得重新生成第二份课程。

## 2. 已发生过的错误，禁止再次出现

### A. 修一个问题时删弱课程要求
发生过：为了缩短 19:00 提示词，把详细词卡、dialogue、rewrite、中文提示等要求删弱，导致课程退化。

以后：
- UI、时间、部署问题不得顺手修改按日期解析的现行 AM/PM 合同
- 历史 PM 详细度按当时日期合同；现行课程按 review-phase.js 和 AM/PM 说明书
- 保留各有效日期的结构要求；后续用户明确取消的 application、self_check、final review 等不能再作为现行发布条件。

### B. 大文件被连接器截断后误判“不能写”
发生过：任务读取 `daily-vocab-data.js` 被截断，又因为 update_file 是整文件替换，主动停止甚至暂停任务。

以后：
- 课程生成任务（Antigravity Automations）不直接写 daily-vocab
- GitHub Runner 在仓库内完整读取并同步
- 课程生成任务只写当天唯一 AM/PM lesson JSON 到 `lesson-release-YYYY-MM-DD-am|pm` 分支，并打开带 `AUTO_PUBLISH_LESSON=1` 的同仓库 PR；`index.json` 由现有 `sync-daily-vocab.yml` 的 lesson release job 基于最新 main 与权威 planner 自动生成。课程生成任务不直接 update `data/daily/index.json`。

### C. weakness 结构解析错误
发生过：对 `{version, updated_at, words}` 顶层直接 `Object.values(parsed)`。

以后：
- weakness 解析只在 GitHub Runner builder 中完成
- 课程任务不自行解析完整 weakness

### D. 全局 MutationObserver 导致首页卡顿
发生过：为了把 19:00 改成 18:00，监听整个 document + characterData，再反复修改 DOM，导致刷新/首页卡顿。

以后：
- 禁止为静态时间、文字、卡片布局增加 whole-page / character-data observer
- observer 只能用于非常局部且不可避免的动态节点，而且不得在回调中制造同类 DOM 变化循环
- `data/vocab-dom-compat.js` 不得再增加全页面 MutationObserver

### E. FOUC：刷新先看到旧长卡，再变成新卡
发生过：HTML 首屏按旧两列大卡渲染，JS 后加载再改成 6 个小卡。

以后：
- 首屏关键布局必须在页面早期加载 CSS 中已有最终形态
- 不允许“旧布局 first paint → JS transform → 最终布局”
- 当前首屏关键 CSS 在 `data/daily-width-fix.css`

### F. 卡片顺序在刷新时交换
发生过：原始 HTML 顺序与 JS 最终顺序不同。

当前首页的“听词 / 快速练习 / 自动训练”位于独立的快捷训练栏；下方“其他学习工具”的可见顺序固定为：
1. 泛读
2. 词汇学习
3. 词根家族
4. 弱项强化
5. 难点解释
6. 双语书籍

2026-11-18 新增第六张「双语书籍」，可见顺序为：泛读、词汇学习、词根家族、弱项强化、难点解释、双语书籍。六张工具卡同宽同高。桌面端六列，中等屏三列，手机端两列，窄屏一列。`daily-width-fix.css` 的首屏样式与 `home-modules-layout.js` 的 DOM 顺序必须保持一致；不得在加载后重新排卡。

### G. 改时间牵连布局/逻辑
发生过：用户只要求 19→18，却通过运行后 DOM patch 带来卡顿、闪烁和卡片变化。

以后采用“范围锁”：
- 只改时间 = 只改 schedule / time contract / 必要显示兼容
- 不动学习卡结构、不动词池、不动课程详细度、不重构无关代码
- PM 页面时间必须按日期判断：`2026-09-16` 起 18:00，之前历史 19:00
- 当前首页和当前PM短文的静态首屏值直接写在 `index.html` 为18:00；不得再靠 DOM patch 把19:00改成18:00

### H. 临时 workflow 污染仓库
发生过：补课/审计过程中创建大量一次性 Actions workflow，导致噪声与潜在竞争。

以后 `.github/workflows` 长期只保留必要 workflow。当前应只有：
- `build-learning-runtime.yml`
- `sync-daily-vocab.yml`

任何新增 workflow 必须有长期必要性，不能只是一次性修复手段。

泛读发布不新增第三条 workflow。2026-09-30 起，长期发布逻辑放在现有 `sync-daily-vocab.yml` 的独立 `extensive_reading_release` PR job 中，但该 job **不得写 daily-vocab/runtime**；只读可信原稿基线 runtime 检查词资格。泛读生成任务（Antigravity Automations）仅排期日只在同日 `extensive-reading-YYYY-MM-DD` 隔离分支写一个临时候选 `data/extensive-reading-candidate.json` 并打开带 `AUTO_PUBLISH_EXTENSIVE_READING=1` 标记的同仓库 PR；GitHub Runner 从受信任的 main 脚本生成/验证旧文归档、轻量历史索引与今日单篇文件，删除候选文件后用 PR head 精确 SHA squash merge。这样正式 main 仍只有一个发布 commit，历史三文件事务由 GitHub 完成，泛读生成任务不直接移动 main ref 或连续写三个正式文件。若 main 在生成/合并期间前进，保留 release 分支并停止，不 force push、不用旧 base 强并。 Runner 校验完成后，最终分支提交使用 `[skip ci]`，避免自身推送再触发一次 `pull_request synchronize`。squash merge 必须显式设置不含跳过标记的 commit_title 与 commit_message，确保正式 main 的 Pages 部署照常触发。普通候选提交不加跳过标记，仍正常校验；保留已 merged/closed 的幂等退出作为兼容保护。若以后启用强制 PR 状态检查，须重新评估此策略，不得绕过分支保护。

### I. 课程规则写对了，但实际 JSON Schema 仍写错
发生过：`2026-09-16` 18:00 晚课内容本身正确，但 3 道 choice 漏写 `answer_index`，导致网页把正确答案判成红色；同一份课还一度把 `review.steps` 写成 `review.items`，self_check 前端也曾不显示。

以后：
- 不允许只检查 `learning-pool-rules.json` 里的“规则文字正确”
- `.github/scripts/regression-guard.js` 必须直接读取最新 PM JSON 做实际结构校验
- 按 `review-phase.js --date D --session pm` 解析当日题量，逐题验证 choice 的 answer_index、fill 的真实空格及同行中文提示、order 的 tokens 与答案。
- 历史课程按其有效日期保留旧结构；现行课程不恢复已取消的 self_check、final review。
- 易混词复测必须由真实正确答案与另一成员的辨析支持；每组对应独立题目，不能用 target 等元数据伪造。辨析例句必须覆盖各成员。
- 前端保留 legacy fallback 只是容错，不能代替标准 JSON Schema

### J. 2026-09-25–27 GitHub 写入事故复盘

最近的“被拒绝”并非同一种错误，必须保留分层原始证据：

- 2026-09-25 Sync daily vocab Run 36082208974：旧流程在生成派生提交后执行 `git pull --rebase origin main`，在 learning-pool-audit、learning-runtime、vocab-profile 三个派生文件发生合并冲突。禁止 rebase 已计算的派生文件。
- 2026-09-25 Run 36107087843：`Completed lesson recurrence missing from daily-vocab: sederhana`，属于正式学习复现记录缺失，不是 GitHub 分支拒绝。
- 2026-09-25 Runs 36127241719 / 36156542366：PM 的 dialogue/rewrite 结构不合合同，被回归守卫阻断；应修复实际课程 JSON，不得只改规则文字。
- 2026-09-26 Run 36216189130：回归脚本正则表达式未闭合，产生 SyntaxError；修改守卫时必须做语法检查和实际回归。
- 2026-09-26 提交 5c84f634：仅有 AM 文件，没有与 index 原子提交；不能凭课程文件存在宣布成功。
- 2026-09-27 ChatGPT 连接器的 fetch_file 曾错把 `repository_full_name` 传为 `repo_full_name`；必须核对每个工具独立 schema。最初 update_ref 的完整原始异常未留存，不能武断归为同一种错误。

防复发：Build 与 Sync 必须共用 `learning-data-write` 写入锁并禁止中途取消；派生写入前基于最新 origin/main 重算，若 main 前进则丢弃未发布计算结果并有界重试，严禁 stale rebase / force push / 空提交。ChatGPT 只提交 lesson；GitHub Runner 必须在同一 release PR 中生成精确 index，并且正式 main 最终只能通过一个 squash commit 同时获得 AM/PM lesson + index。后续 Sync 成功、runtime 水位与新词退出三重验证后才能宣称成功。所有自动任务失败保持 enabled=true。GitHub Actions 日志和 ChatGPT 连接器错误是两种来源，缺失原始错误时明确标为无法确认。

### K. 失败自动补偿与故障台账（2026-09-27）

- 正常 AM/PM：课程生成任务写唯一 lesson 并打开授权 release PR；GitHub Runner 从最新 main 自动生成 index、运行权威校验并按最终 head SHA squash merge，使 lesson + index 以一个正式 main commit 原子进入。由于该 merge 使用 `GITHUB_TOKEN`，lesson release job 随后必须显式 `workflow_dispatch` 同一个 `sync-daily-vocab.yml` 的 main 运行，不能假设普通 push 会递归触发。该 Sync 完成完整回归、同步、推送后重新读取远端 main，再运行一次回归确认；只有通过才报告同步成功。雅加达 08:30、18:05 各保留一次兜底定时触发（UTC 01:30、11:05），先只读确认课程、index、runtime、水位、新词退出与回归结果；全部健康即直接结束，不运行 builder、不提交、不部署；仅异常才进入已有安全重算。GitHub cron 无法基于前次成功动态取消事件，故健康时仍会启动一次轻量任务，但不进行修复工作；可能有平台延迟。
- 两个现有 writer 均采用最新 main 重算与有限重试；不使用 stale rebase、不强推、不重复生成课程、不制造空提交。定时补偿仅能恢复已经正确提交且 index 标记完成的课程；课程生成任务在提交前失败时，GitHub 无法凭空生成未保存的课程。
- 每次 GitHub Actions 失败：捕捉初步类别、失败阶段、退出码、时间、触发 SHA、当前本地/远端 HEAD 与原始 Run URL；写入 Job Summary，使用 upload-artifact 保存 90 天，并通过 issues:write 按 workflow+category+phase 去重建立/更新 GitHub Issue。原始完整异常以 Run 日志为准，不把初步类别当成已证实根因。
- 如果仓库 Issues 或 artifact 服务自身不可用，原始 GitHub Run 日志依然保留；Issue/附件不可用须明确说明，不得声称记录完整。
- 定时补偿需要真正幂等：runtime 比较跨 VM 来源的派生数组时按 JSON 内容比较，而不是要求原型完全相同；runtime 与词汇画像的数据内容无变化时沿用上一次 `generated_at`，审计时间和 runtime 保持一致；即使定时检查运行，也不能因时钟变化而推送三份派生 JSON、触发无意义 Pages 部署。数据确实变化时才刷新时间戳与提交。
- 不新建第三条 workflow；不在失败恢复时修改课程内容或学习词池；不使正式 08:00/18:00 自动任务 disabled。历史事故另见上一节 J。

### 课程 release 的 main 前进与 bot 批准运行（2026-10-14）

- `lesson_release` 不得再报“the synchronize run will recompute the index”后退出并等待下一次运行。初次准备之外，同一 job 最多重试 2 次；push 后、等待 mergeability 时及 merge API 重试前发现 main 前进，均回到同一有界循环。
- 用 `git diff --name-only "$release_base" "$latest_main"` 判断 main 变化是否涉及 `data/daily/`。未涉及时，不再提交或 push index，但必须从 `latest_main` 的受信任 worktree 重跑权威 planner（`--main-head "$latest_main"`）和 release validator；资格、context 或课程校验不通过仍停止，不能因“只是 runtime/weakness 更新”跳过校验。
- 涉及时，将最新 main 普通 merge 到原 release 分支，基于最新 main 重生成 index，提交、普通 push 并再次校验。只有生成文件 `data/daily/index.json` 的冲突可以用权威 planner 的输出解决；原课程或其他冲突必须停止。不得 rebase、force push、修改原课程、创建第二个分支/PR或启用 V4。
- GitHub 自 2026-06-11 起允许 `GITHUB_TOKEN` 创建/更新 PR 产生 `opened/synchronize/reopened` 运行，但这些运行需要人工批准；[官方 GITHUB_TOKEN 文档](https://docs.github.com/en/actions/concepts/security/github_token) 明确说明，免批需使用独立 GitHub App installation token 或 PAT。Settings → Actions 的 fork 审批设置及“Allow GitHub Actions to create and approve pull requests”分别控制 fork 工作流和 PR review 权限，不能消除这项 bot 运行审批；本次保持现有 token 与设置。
- 例：[run 38490316334](https://github.com/wenbubai2008-max/indonesian-learning/actions/runs/38490316334)，actor=`github-actions[bot]`、`pull_request`、0 个 job、批准过期后 failure。**这些由 index push 派生、未获批准而过期的零 job 运行，对课程发布数据是无害的重复运行噪声**；原 job 自行完成生成、校验、合并和显式 Sync dispatch，不依赖它们。不得把实际 release/Sync 的失败也归为无害；仍需检查原 job、Sync、水位与新词退出。若以后配置必需 PR 状态检查，须重新评估它们是否阻挡合并，不得绕过保护。
- **自动清理（2026-10-14 用户要求）**：`lesson_release` 成功后的最后一步 “Remove the zero-job bot run left by the index push” 删除这些噪声运行，条件同时满足才删：同一 `lesson-release-*` 分支、`triggering_actor=github-actions[bot]`、结论 failure/action_required/startup_failure、0 个 job，且不是本次运行。只在成功后执行、`continue-on-error`，最多等约 50 秒让仍在收尾的 bot 运行结束，没有待清理的就立即结束，不拖住 `learning-data-write` 锁。真正跑过 job 的失败运行永远不删。守卫断言这些条件。
- **Pages 偶尔显示 cancelled**：合并提交后几秒内 `build-learning-runtime.yml` 又推送一次派生数据，GitHub 内置的 `pages build and deployment` 会取消旧的部署、只部署最新提交。这是内置行为，网站总是部署到最新版本。要消除只能改成自建部署工作流，而本仓库只允许两个工作流（守卫 “workflow set is exactly”），所以不改。
- 课程 release 提交不加 `[skip ci]`，防止默认 squash 提交说明携带该标记而跳过 main 后续流程。泛读现有的显式 squash 提交说明策略不在本次修改范围。
- `test-release-pr.js` 直接执行工作流发布步骤，在临时本地 Git 仓库模拟两类 main 前进，使用真实 planner、validator、普通 merge/push，GitHub API 为本地替身；本地不得执行其他工作流中带 `git reset --hard` 的循环。
- PR preflight 把新守卫复制到修改前的 pinned main 做数据回归时（`GUARD_BASELINE_TREE=1`），跳过这五条新增工作流形状断言；正常 PR/main 检查必须全部执行，不能要求旧工作流提前具备本次修复。

## 3. 每次修改前：Preflight

修改前必须回答：

1. 用户到底要求改什么？哪些明确不能动？
2. 这个东西的 source of truth 在哪里？
3. 有没有第二个文件/脚本在运行后覆盖它？
4. 是否存在历史兼容要求？
5. 搜索相关关键词后，影响面有哪些？

### 常见影响面搜索
改 PM 时间时至少检查：
- `19:00`
- `18:00`
- `晚间学习`
- `loadReading('pm')`
- `PM_SWITCH_DATE`
- `scheduled_time`
- `history-v2.js`
- `daily-ui-polish.js`
- `vocab-dom-compat.js`

改晚课内容时至少检查：
- `learning-pool-rules.json`
- `learning-runtime.json`
- `docs/tasks/PM-LESSON.md`（18点任务说明书；定时任务提示词只做引导，见第 6 节）
- PM 渲染脚本
- 最新 `data/daily/YYYY-MM-DD-pm.json`
- `regression-guard.js` 对真实课程文件的检查

改首页卡片时至少检查：
- `index.html`
- `data/daily-width-fix.css`
- `data/home-modules-layout.js`
- `data/vocab-dom-compat.js`

## 4. 每次修改后：固定回归检查

### A. 数据/词池
- [ ] `rules.version == 4`
- [ ] `runtime.version == 4`
- [ ] `runtime.rules_version == 4`
- [ ] `runtime.stats.master_unique` 等于实际原始来源去重词数，非固定值
- [ ] 新词公式仍是 `M ∩ A − D`
- [ ] 复习公式仍是 `A ∩ D`
- [ ] mastered 不进入 new / focus review / PM application
- [ ] daily-vocab 仍只表示 taught

### B. 08:00
- [ ] 运行 review-phase.js --date D --session am，以解析结果和 AM 说明书校验实际词卡、复习、阅读、句子、小测、复盘及 lesson_focus。
- [ ] 当前 2026-12-28+：可选动态易混词辨析由可信索引及排序确定；旧 output 禁止生成。到期复测必须占不同的真实题位且记录真实 pair_id；正确答案和解析分别验证组合成员。
- [ ] 真实最新 AM JSON 通过对应日期合同；历史 output 仍显示。

### C. 18:00
- [ ] 运行 review-phase.js --date D --session pm，以解析结果和 PM 说明书校验实际词卡、新词、复习、短背景、对话、藏台词、改写、小测及 lesson_focus。
- [ ] 当前无 application 卡、self_check、final review；周日小测按日期解析；同日 AM 复测不得重复，复习 focus 配额在有合法替代时执行。
- [ ] 真实最新 PM JSON 通过对应日期合同；早期正式课程仍按历史日期校验，不改原始数据。

### D. 首页/UI
- [ ] 首次打开不卡
- [ ] 连续刷新不卡
- [ ] 不出现旧长条卡片闪一下再变形
- [ ] 卡片顺序不交换
- [ ] “其他学习工具”6张卡尺寸/颜色一致且不跳
- [ ] 桌面宽屏是6列，新增词根卡点击后可打开独立资料库
- [ ] 中等屏3列
- [ ] 手机2列/窄屏1列按现有规则
- [ ] 首页源HTML直接显示 08:00 / 18:00，不依赖DOM补丁
- [ ] 今日 PM 卡源HTML直接显示18:00
- [ ] 今日 PM 短文入口源HTML直接显示18:00
- [ ] 今日 PM 课程导航/标签/完成提示显示18:00
- [ ] 2026-09-15及以前历史PM仍显示19:00
- [ ] 正确答案绿色；错误选择红色且同时标出正确答案
- [ ] `vocab-dom-compat.js` 不再承担19→18时间改写

### E. 自动任务/Actions
- [ ] 08:00 task enabled
- [ ] 12:00 泛读按每两天一次的已定排期启用
- [ ] 18:00 task enabled
- [ ] 20:00补漏保持 disabled，除非用户明确重新开启
- [ ] 任务失败不得自动把正式任务 disabled
- [ ] 任务行为改在 `docs/tasks/` 说明书里（守卫检查关键标记），不改回定时任务提示词
- [ ] `.github/workflows` 没有临时/重复 workflow
- [ ] `sync-daily-vocab.yml` 是唯一 daily-vocab writer
- [ ] 12:00 泛读（隔天）只把单个 candidate 写入 `extensive-reading-YYYY-MM-DD` 分支；归档/index/today 三文件由 GitHub Runner 生成并 squash merge，candidate 不进入 main
- [ ] 泛读 PR 仅允许同仓库、当天命名分支、指定 marker 和泛读数据路径；main 前进时停止而不是 force/rebase
- [ ] 同步后 runtime 在同一链路重建

### F. 部署
- [ ] GitHub Pages 最新部署 success
- [ ] 强刷后显示新版本
- [ ] 不只检查最终静态截图，还要检查“刷新过程”

## 5. 修改协议

以后每次修改按这个顺序：

1. 读取本文件 + `learning-pool-rules.json`
2. 做全局影响面搜索
3. 记录本次 scope lock
4. 只改最小 source-of-truth
5. 不顺手重构
6. 运行 `node .github/scripts/regression-guard.js`
7. 看 diff 是否超出范围
8. UI 改动等待 Pages success
9. 手动做刷新/首屏检查
10. 确认后再告诉用户“已完成”

如果第6–9步没有完成，不应说“已经全部没问题”。

## 6. 现行规则的唯一入口与专项不变量

| 范围 | 唯一规则/实现 |
|---|---|
| 课程题量 / 阶段 / 历史日期 | data/review-phase.json → review-phase.js → validate-lesson-candidate.js；AM/PM/REVIEW-PHASE 说明书与 LESSON-JSON-SCHEMA |
| 学习基础状态 | data/learning-state-rules.json → unifiedStatusForRecord；excluded > mastered > active |
| 词池资格 / 冷却 / 轮换 | data/learning-pool-rules.json → build-learning-runtime.js / review-rotation.js / lesson-focus-rotation.js |
| 泛读 | learning-pool-rules.json 的 extensive_reading_recurrence → reading-review.js / publish-extensive-reading-candidate.js；EXTENSIVE-READING 说明书 |
| 发布 / 恢复 | sync-daily-vocab.yml、plan-lesson-publication.js、check-release-pr.js、LESSON-RECOVERY |
| 教学质量 / 跨句逻辑 | LESSON-QUALITY.md、check-recurrence.js、check-collocations.js |
| 真实 UI / 历史兼容 | regression-guard.js、vocab-ui-regression-guard.js、现有模块测试；历史决定见归档 |

- 统一个人词库是唯一训练模型，原始来源计数只作统计，不影响新词资格；已教没有弱项记录默认 active；旧 Top1000 不进入学习/训练/快速练习，保留明确的离线查词用途，不删除历史记录。
- 熟悉度、掌握、退出分别依正式规则；答错、听词及被动课文曝光不能私自改状态，不能把短期复习通过等同于掌握。
- 30 天轮换、7 天词卡、重点词冷却、真实新错间隔及三次跨日验证不因清理规则而改变；历史 application 曝光保留，现行 PM 不再为 application 预留卡位。
- 泛读目标读同一配置，覆盖不足只警告；不合资格的词、无效日期、重复日期、较旧稿覆盖当前、越权路径均拒绝。原稿发布断点可恢复，不写第二篇。
- 深讲取消（2026-11-10）；历史数据仍显示，禁止新日期深讲 PR 发布。
- 课程、词汇、训练、语音、画像、泛读、书籍均按需加载；首页零完整词库请求，保留页面真实题目/按钮、缓存及历史兼容的可执行守卫。语音仅现行 Cloud Run 服务，不恢复已取消的回退链。
- 本轮及以后改规则必须同时更新配置、说明书及对应行为测试，不以删除断言取得通过；旧日期的兼容测试保留。历史细节见归档，不复制为当前任务指令。

- 2026-12-29：完整 review_pool 必须与所有已教 active 词的集合相等；recurrence_pool 为历史兼容空字段。new_pool 亦不截断。已批准主题及主动陌生词以唯一索引入库，历史未确认记录审计暂存。练习资格统一、各技能到期判断独立；当前新小测明确目标且真实答案命中。
