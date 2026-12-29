# Regression Guard / 回归保护清单

**2026-12-29 生效说明**：以下按日期记录的旧阶段、旧正常课程合同及旧入口只供历史追溯。当前统一词池与三状态、当前课程合同见文末 2026-12-29 整改条款，遇到冲突以现行条款及按日期解析的 review-phase.json 为准。

本文件记录这个项目已经真实发生过的问题，以及以后任何修改必须遵守的固定检查流程。目的不是“提醒一下”，而是把踩过的坑变成长期约束。

## 1. 当前架构与唯一真源

### 学习规则
- 权威规则：`data/learning-pool-rules.json`
- 主词库总数：977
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
- V2 兜底时间门：AM 不早于 08:30（Claude 08:00 早课任务约 07:24 开始生成，需要留出发布时间），PM 不早于 18:05；cron 为 `30 1 * * *` 与 `5 11 * * *`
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
- 课程生成任务（现为 Claude 定时任务，此前为 ChatGPT）不直接写 daily-vocab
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

泛读发布不新增第三条 workflow。2026-09-30 起，长期发布逻辑放在现有 `sync-daily-vocab.yml` 的独立 `extensive_reading_release` PR job 中，但该 job **不得读写 daily-vocab/runtime**。泛读生成任务（2026-10-08 起为 Claude 定时任务，此前为 ChatGPT）每天只在同日 `extensive-reading-YYYY-MM-DD` 隔离分支写一个临时候选 `data/extensive-reading-candidate.json` 并打开带 `AUTO_PUBLISH_EXTENSIVE_READING=1` 标记的同仓库 PR；GitHub Runner 从受信任的 main 脚本生成/验证旧文归档、轻量历史索引与今日单篇文件，删除候选文件后用 PR head 精确 SHA squash merge。这样正式 main 仍只有一个发布 commit，历史三文件事务由 GitHub 完成，泛读生成任务不直接移动 main ref 或连续写三个正式文件。若 main 在生成/合并期间前进，保留 release 分支并停止，不 force push、不用旧 base 强并。 Runner 校验完成后，最终分支提交使用 `[skip ci]`，避免自身推送再触发一次 `pull_request synchronize`。squash merge 必须显式设置不含跳过标记的 commit_title 与 commit_message，确保正式 main 的 Pages 部署照常触发。普通候选提交不加跳过标记，仍正常校验；保留已 merged/closed 的幂等退出作为兼容保护。若以后启用强制 PR 状态检查，须重新评估此策略，不得绕过分支保护。

### I. 课程规则写对了，但实际 JSON Schema 仍写错
发生过：`2026-09-16` 18:00 晚课内容本身正确，但 3 道 choice 漏写 `answer_index`，导致网页把正确答案判成红色；同一份课还一度把 `review.steps` 写成 `review.items`，self_check 前端也曾不显示。

以后：
- 不允许只检查 `learning-pool-rules.json` 里的“规则文字正确”
- `.github/scripts/regression-guard.js` 必须直接读取最新 PM JSON 做实际结构校验
- 3 个 choice 必须逐题校验 `answer_index` 是有效整数，并且若同时有 `answer`，两者必须指向同一个答案
- 2 个 fill 必须有同行中文提示、answer、explain
- 1 个 order 必须有完整中文 prompt、5–8 个 tokens、answer、answer_cn、explain
- `daily_test.self_check` 必须是非空字符串数组
- final review 固定 `{title, steps:[...]}`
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

- 正常 AM/PM：课程生成任务写唯一 lesson 并打开授权 release PR；GitHub Runner 从最新 main 自动生成 index、运行权威校验并按最终 head SHA squash merge，使 lesson + index 以一个正式 main commit 原子进入。由于该 merge 使用 `GITHUB_TOKEN`，lesson release job 随后必须显式 `workflow_dispatch` 同一个 `sync-daily-vocab.yml` 的 main 运行，不能假设普通 push 会递归触发。该 Sync 完成完整回归、同步、推送后重新读取远端 main，再运行一次回归确认；只有通过才报告同步成功。雅加达 08:12、18:12 各保留一次兜底定时触发（UTC 01:12、11:12），先只读确认课程、index、runtime、水位、新词退出与回归结果；全部健康即直接结束，不运行 builder、不提交、不部署；仅异常才进入已有安全重算。GitHub cron 无法基于前次成功动态取消事件，故健康时仍会启动一次轻量任务，但不进行修复工作；可能有平台延迟。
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
- `docs/tasks/PM-LESSON.md`（18点任务说明书；定时任务提示词只做引导，见 §20）
- PM 渲染脚本
- 最新 `data/daily/YYYY-MM-DD-pm.json`
- `regression-guard.js` 对真实课程文件的检查

改首页卡片时至少检查：
- `index.html`
- `data/daily-width-fix.css`
- `data/home-modules-layout.js`
- `data/home-modules-stability.js`
- `data/vocab-dom-compat.js`

## 4. 每次修改后：固定回归检查

### A. 数据/词池
- [ ] `rules.version == 4`
- [ ] `runtime.version == 4`
- [ ] `runtime.rules_version == 4`
- [ ] `runtime.stats.master_unique == 977`
- [ ] 新词公式仍是 `M ∩ A − D`
- [ ] 复习公式仍是 `A ∩ D`
- [ ] mastered 不进入 new / focus review / PM application
- [ ] daily-vocab 仍只表示 taught

### B. 08:00
- [ ] 恰好10个新词
- [ ] 合法时优先2个口语新词
- [ ] 约5个 review recurrence
- [ ] 5句
- [ ] 80–120词阅读
- [ ] 3题 quiz
- [ ] active output
- [ ] final review 3个重点

### C. 18:00
- [ ] 10–12核心词
- [ ] 3–4 new
- [ ] 4–6 review（默认 5）
- [ ] 2–3 application
- [ ] 三组无交集
- [ ] mastered_hits=0
- [ ] 口语比例规则未被删
- [ ] cooling / 自动化价值未被删
- [ ] 词卡保持 2026-09-14 详细度
- [ ] 当天 AM application 显示“今天08:00已教”
- [ ] reading 80–120 + 中文
- [ ] dialogue 存在且逐句中文
- [ ] rewrite/application 3–4项
- [ ] daily_test = 3 choice + 2 fill + 1 order
- [ ] 3 个 choice 的 `answer_index` 都有效；如果同时有 `answer` 必须一致
- [ ] fill 同行有括号中文提示
- [ ] order 有完整中文 + 5–8 tokens + answer + answer_cn
- [ ] self_check 存在
- [ ] final review 使用 `review.steps`
- [ ] 最新真实 PM JSON 通过 regression guard，而不是只看规则文件

### D. 首页/UI
- [ ] 首次打开不卡
- [ ] 连续刷新不卡
- [ ] 不出现旧长条卡片闪一下再变形
- [ ] 卡片顺序不交换
- [ ] “其他学习工具”5张卡尺寸/颜色一致且不跳
- [ ] 桌面宽屏是5列，新增词根卡点击后可打开独立资料库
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
- [ ] 12:00 task enabled
- [ ] 18:00 task enabled
- [ ] 20:00补漏保持 disabled，除非用户明确重新开启
- [ ] 任务失败不得自动把正式任务 disabled
- [ ] 任务行为改在 `docs/tasks/` 说明书里（守卫检查关键标记），不改回定时任务提示词
- [ ] `.github/workflows` 没有临时/重复 workflow
- [ ] `sync-daily-vocab.yml` 是唯一 daily-vocab writer
- [ ] 12:00 泛读只把单个 candidate 写入 `extensive-reading-YYYY-MM-DD` 分支；归档/index/today 三文件由 GitHub Runner 生成并 squash merge，candidate 不进入 main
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

## 6. 已解决的时间迁移技术债务

`2026-09-16` 已完成 `index.html` 的PM时间源迁移：

- 当前首页静态默认值直接为 `08:00 / 18:00`
- 当前PM卡静态默认值直接为 `18:00`
- 当前PM短文入口静态默认值直接为 `18:00短文`
- `index.html` 内部课程标题通过 `PM_SWITCH_DATE='2026-09-16'` + `pmTimeForDate(date)` 保留历史兼容：此前19:00，此后18:00
- `data/history-v2.js` 和 `data/daily-ui-polish.js` 继续按日期保留历史显示语义
- `data/vocab-dom-compat.js` 已移除 `patchHomeTime` / `wrapLoadReading` 等运行后时间改写，不再负责19→18
- regression guard 将以上内容作为硬检查；以后如果把当前静态19:00重新带回，会直接失败，而不是仅给warning

原则：**当前显示直接来自正确源值；历史兼容只负责历史，不再用运行后DOM补丁修当前页面。**

## 7. 复习轮换的可执行规则（2026-10-04 起对晚课生效）

- 共享实现：`.github/scripts/review-rotation.js`；Validator 与 `rank-review-candidates.js` 使用同一份逻辑，规则配置在 `data/learning-pool-rules.json` 的 `review_rotation.recent_core / focus_quota / application_am_review`。
- PM 重点复习：最近4天内已做过正式核心复习的词最多2个；focus_pool 词2–3个；当天AM.review_vocab 的老词不得占完整 application 词卡。真实新错（`last_wrong` 晚于该词最近一次核心复习且不晚于 `runtime.generated_at`）可解除限制；旧标签（quick_wrong、automation_fail）不算新错。
- 合法替代不足时规则自动放行（不卡发布、不使用 mastered 或非 review_pool 的词）；原有相邻课冷却、连续PM冷却、7天≥3次限制保持不变。
- 生成端：17:30 晚课必须先运行 `node .github/scripts/rank-review-candidates.js --date D` 再锁定词表。回归测试：`test-review-rotation.js`（由 `test-lesson-candidate.js` 调用），含 2026-10-03 真实案例 fixture。

## 8. 2026-10-07 新词供给与复习排序调整

- **第二库 dont 补给（primary 阶段）**：`build-learning-runtime.js` 在 primary 阶段把第二库 `dont` 词追加在 977 合法词之后（按 BIPA 等级 S>A>B 排序）。977 词永远排在前面；第二库 fuzzy 仍只在 transition/secondary 阶段进入；阶段切换阈值仍只看 977 合法新词数。新增 `runtime.stats.new_pool_secondary_dont_topup`。
- **口语候选**：`data/oral-vocab-candidates.js` 新增 18 条常用标准语↔口语对应（rank 716–733），2026-10-07 再补 18 条（rank 734–751）；`oral_candidate_total` 同步为 242。候选只有在 `M ∩ A − D` 内才会进入 `oral_new_pool`。
- **复习排序**：`review-rotation.js` 的 `rank()` 对超过 7 天未出现在课程中的复习词加分（封顶 30，低于真实新错的 100）；只影响排序，不改变资格、冷却、配额。`rank-review-candidates.js --compare 1` 输出与旧排序的差异。
- **只读工具**：`report-learning-health.js`（池子余量/口语池/复习缺口）与 `test-handoff-drill.js`（用真实 builder 在临时目录演练 primary→transition→secondary 与 dont 耗尽）。
- 部署后需确认：Build learning runtime 成功，`runtime.new_pool_dont` 中 977 词排在第二库词之前，`oral_new_pool_dont` ≥ 2。

## 9. 2026-10-07 旧词（未验证）复习通道

- **问题**：已教但在弱项库里没有任何记录的词（画像“未验证”，当时 93 个，全部是 2026-08-23 至 09-12 的早期词）不属于 A，所以按 `A ∩ D` 永远进不了复习池，从教完起从未被课程复习。
- **做法**：`build-learning-runtime.js` 把其中最久没出现的至多 10 个以优先级 5 附加到 `runtime.review_pool` 末尾；`review_pool_total_full` 与所有 A ∩ D 计数不变（`build-vocab-profile.js` / `write-vocab-profile-snapshot.js` 依赖它们）；新增 `stats.legacy_unverified_total_full` / `legacy_unverified_exposed`。`review-rotation.js` 的排序每晚至多选 1 个，且不作 application 词。
- **不变**：新词公式、复习公式定义、mastered 判定、冷却与轮换规则、课程合同。
- **测试**：`test-review-rotation.js`（G 项）与 `test-handoff-drill.js`（A2 项）。
- 合并后需确认：Build 成功，画像快照不报 mismatch，runtime 里 `review_pool` 末尾有优先级 5 的行。

## 10. 2026-10-07 学习节奏决定：不放慢，学完后统一复习

- **用户决定**：每天新词节奏保持不变（早课 10 个、晚课 3–4 个），不因“需要加强”数量增长而放慢；**等全部新词学完后统一安排复习**，这是循环学习。
- 因此：“需要加强 / 31 天以上未出现的词”增长是**预期现象**，不得作为告警、不得据此提议减少新词、不得据此改动 am_contract / pm_contract 的新词数量。`report-learning-health.js` 已移除“31 天以上未出现”告警。
- **必须提前处理的后果**：主库剩余 + 第二库可用新词合计约 550 个，按每天约 13.5 个，**约 41 天（2026-11 中旬）用完**。用完后“早课恰好 10 个新词 / 晚课 3–4 个新词”的合同无法满足，课程生成会失败。
- `report-learning-health.js` 新增预警：所有新词预计 21 天内用完时告警，提示需要先设计“复习循环”课程形态（合同、校验器、守卫和外部 07:30 / 17:30 生成任务的提示词必须同时调整）。
- 在循环复习形态上线前，不要让新词池在无预案的情况下耗尽；是否补充第二库（按人工筛选结果）由用户决定。

## 11. 2026-10-07 待复习词的“自然复现”

- **想法（用户）**：待复习的词可以直接用在每天的课程里——新词例句、阅读、对话等——而不是只靠固定的复习名额。
- **现状度量**：待复习词中 48%–61% 在最近一周/两周的课文里出现过，但集中在少数常用词（biar、tenang、buat、untung…），另有 60 多个词 30 天以上没在任何文本中出现。问题是**选哪些词**，不是容量。
- **做法**：`runtime.recurrence_pool`（[word, priority, cn]，最多 500，review_pool 之外的其余 A ∩ D 词 + 剩余旧词）；`review-rotation.js` 的 `naturalRecurrence()` 按“距上次在任何课文里出现的天数”排序（未知历史按 45 天处理，同分按日期哈希轮换）；工具 `rank-natural-recurrence.js`，PM 的 `rank-review-candidates.js` 输出也含 `natural_recurrence`。
- **不变**：不计入核心复习次数，不占 review / application 名额，不改冷却/轮换/配额，不改 A ∩ D 计数（画像依赖）；mastered 不在池里；软规则，不进校验器，发布不会因此失败。
- **度量**：`report-learning-health.js` §3c（覆盖度）；匹配是整词精确匹配，屈折形式不会被识别，所以是下限。
- **外部配合（2026-10-07 已完成）**：07:24 早课与 17:30 晚课的提示词已要求先运行 `rank-review-candidates.js --session am|pm`，其输出的 `natural_recurrence` 已排除冷却中的词，生成时在阅读/对话/例句里自然带入（晚课约 6–8 个）。
- 测试：`test-review-rotation.js`（H1–H3）、`test-handoff-drill.js`（A3）、`test-report-learning-health.js`（recurrenceCoverage）。

## 12. 2026-10-08 泛读复现学过的词，改由 Claude 生成

- **用户决定**：12:00 泛读尽量复用“学过但还没掌握”的词，让同一个弱词在不同场景里隔几天反复出现；生成端从 ChatGPT 改为 Claude 定时任务（约 11:24 开始）。**ChatGPT 的泛读任务必须由用户停用**，否则两边会抢同一天。
- **选词工具（只读）**：`.github/scripts/reading-review.js --date D` 输出约 40 个候选：focus_pool > review_pool > 旧词 > recurrence_pool，再按“距上次在课程**或泛读**里出现的天数”排序；最近 2 天泛读刚用过的词降权；3–10 天前只在一篇泛读出现过的词加分（第二个场景）。不改任何池子、资格、冷却或掌握状态。
- **文章新字段（可选）**：`review_words=[{word,cn}]`，`dialogue={title?,lines:[{speaker,text,cn}]}`（4–8 行口语小对话）。旧文章没有这两个字段，页面照旧显示。
- **校验（publish-extensive-reading-candidate.js，release job 照常调用）**：新增阻断——提示词 term 必须逐字出现在正文/对话里（2026-10-07 曾有 2 个提示因此不显示）；`review_words` 每个都必须真的出现；对话结构；**同一天已经发布过泛读则拒绝第二篇**（防止新旧两个生成任务重复发布、把当天文章归档替换掉）。脚本仍保持单文件自包含（release job 会把它单独拷到临时目录运行）。
- **生成端自查**：`publish-extensive-reading-candidate.js check --candidate <file> --date D` 做同样的结构校验，并按 runtime 报告复习词覆盖（不足 8 个 / focus 不足 3 个 / 没有对话 → 警告；复习词不在已学未掌握词池 → 报错）。
- **页面**：`data/extensive-reading-history-ui.js` 用绿色实线标出复习词，点一下显示中文（先回忆再看）；对话放在正文后，可朗读、可整体显示中文；文末列出“本篇复现了 N 个学过的词”。无 MutationObserver、无轮询、无首屏布局变化。
- **不变**：泛读复现不计入核心复习次数，不影响 AM/PM 合同、复习轮换和 `report-learning-health.js` §3c 的课程复现度量；正文 160–220 词、8–15 个提示、来源 0–3 天内的规则不变。
- **测试**：`test-extensive-reading.js`（校验器、同日拒绝、覆盖报告、排序规则、真实数据冒烟），在 PR preflight 中运行。

## 13. 2026-10-08 曝光账本：application 计为主动曝光，连续出现有上限

- **问题**：旧规则只把 AM.review_vocab 与 PM review 算作复习，application 和课文出现都不计。真实案例：`nggak heran` 在 2026-10-04、05、06 连续三晚做 application，10-07 又进 review；排序脚本还因为 application 不算曝光而给它加了“久未出现”分。
- **规则**（`review_rotation.exposure_ledger`，2026-10-08 起生效，共享实现 `review-rotation.js`）：
  1. **主动曝光** = AM.review_vocab、PM review、PM application；AM 新词 vocab 不计（早课新词进晚课 application 是合同要求）。原有冷却、7 天次数、最近 4 天窗口、真实新错判定都按主动曝光计算。
  2. **最近 2 节课**有主动曝光的词，本节不占 review / application 核心名额。
  3. **连续 3 天**：前 2 天每天都以任何形式出现（核心词表、阅读、对话、句子、例句），且其中至少一次是主动曝光 → 本节不占核心名额。纯课文出现的高频词（biar、buat…）不受影响。
  4. **被动出现不推进复习间隔**，只用于冷却判断；仍在冷却中的词列在排序输出 `avoid_in_text`，生成时不写进阅读/对话/例句，`natural_recurrence` 自动排除它们。
  5. **错词配额**：真实新错每节最多 `min(3, max(2, 复习数-3))` 个，其余名额给到期词；没排上的新错保持新错身份，下一节继续优先（`fresh_errors_deferred`）。7 天内没有任何主动曝光、但 7 天内答错过的词也算新错。只在排序中执行。
  6. **难词**：累计答错 ≥3 次标 `hard`，复习时换题型并加辨析/搭配讲解（软规则）。
  7. **新错间隔**（2026-11-20 起，`fresh_error_spacing`）：用户 11-19 反馈“早晚课复习词经常重复”。原因：答错一次（包括当节课小测）就解除全部冷却，词在紧接着的下一节又出现（11-09 至 11-19 共 22 节，berteriak 6 次、pengaturan 5 次当核心词；peserta、kerugian 早课复习后当晚又进重点复习）。现在：上一节刚有主动曝光的词，新错也至少隔一节课（`fresh_gap_1_lesson`）；7 天内已有 3 次主动曝光的词，新错不再解除冷却（`fresh_max_3_in_7d`）。被挡住的词保持新错身份，间隔满足后照常 +100 优先，不进 `avoid_in_text`。校验器沿用 `*_EXPOSURE_COOLDOWN`（只在合法替代充足时报错，不卡发布）；缺少该配置或早于生效日时行为不变。测试 L12。
  8. **按顺序轮、会了先跳过**（2026-11-20 起，`review_rotation.review_sweep`，用户决定“尽量让更多的词按顺序复习，中间会的就不再复习了”）：此前复习循环一半名额固定给“最弱、答错最多”的词，上次复习后即使答对也每隔几天回来（menunjukkan 11-12、11-13、11-20；perpaduan 11-12、11-13、11-16、11-20）。现在上次主动复习之后没再答错的词算“这一轮已过”，`pass_days`=30 天内不占 review / cycle / application；之后答错的词照常回来；没过的词不足时用最早复习过的已过词补位，不缺词。只在排序中执行，不进校验器，不改 mastered 定义。测试 L13。
  9. **词卡一周一次**（2026-11-20 起，`review_rotation.card_weekly`，用户决定“词卡里的词一周只出现一次，哪怕答错了也不出现在词卡里，可以出现在其他地方”）：最近 7 天上过词卡的词（早课 vocab 含循环词、晚课任何一组）本节不再上词卡，新错不例外；可进早课 review_vocab，可在课文里出现（不进 `avoid_in_text`）。当天早课新词也不再做当晚 application 词卡（此前的“早课新词优先进晚课 application”停止，校验器本来就不强制）。可用词不足时最早上过词卡的词补位。只在排序中执行。测试 L14。
- 以上 1–3 由校验器执行：`AM_EXPOSURE_COOLDOWN` / `PM_EXPOSURE_COOLDOWN` / `PM_APPLICATION_EXPOSURE_COOLDOWN`，只在合法替代充足时报错，真实新错例外，不卡发布。
- **生成端**：07:30 早课与 17:30 晚课都先运行 `node .github/scripts/rank-review-candidates.js --date D --session am|pm`，再锁定复习词。
- **不变**：新词/复习公式、mastered 判定、课程合同、AM/PM 题型与数量；`exposure_ledger` 缺失或日期早于生效日时行为与旧版完全一致。
- **曾考虑但未做**：单独的“快速回顾”栏。§11 的自然复现已经承担“让积压词先露个面”的作用，再加一栏会改动课程合同与前端，收益不大。
- 测试：`test-review-rotation.js` L1–L9（含 nggak heran 案例、无死锁、旧行为不变、AM 排序）。

## 14. 2026-10-07 规则清理（不改变学习规则）

- **教学审稿要求集中到 `docs/LESSON-QUALITY.md`**：Day 43–45 点评原先分别粘贴在早课、晚课两份提示词里，现在合并为一份清单，两份提示词只引用它。以后新增点评只改这一个文件，不要再往提示词里追加“补充”段落。
- **校验器单一实现**：`validate-lesson-candidate.js` 原有的核心复习硬规则（`PM_SAME_DAY_REVIEW_REPEAT`、`AM_PREVIOUS_PM_REVIEW_REPEAT`、`PM_REVIEW_COOLDOWN`、`REVIEW_OVEREXPOSURE`）移到 `review-rotation.js` 的 `checkCore()`，语义保持只算核心复习、不受曝光账本影响（它们是不看替代数量的硬错误）。迁移前后用 09-29 至 10-07 的 18 节真实课程（有无曝光账本各一次）逐一比对，错误输出完全一致。
- **泛读计入连续出现（只用于排序）**：`rank-review-candidates.js` 把最近 7 天 12:00 泛读正文与对话当作被动出现，用于“连续 3 天”判断；同日泛读只对晚课生效。校验器不读泛读，不会因此卡发布。测试 L10。
- 规则文件 `review_rotation.core_only` 改为 false 并附说明；检查清单晚课复习数改为 4–6；早课开始时间按实际定时任务写为约 07:24；各文档中把“ChatGPT 课程任务”改为“课程生成任务”（历史事故记录保留原文）。

## 15. 2026-10-08 当天早课新词可以进晚课 application

- **问题**：晚课合同要求 application 优先用“当天 08:00 新学的词”，但 runtime 的 `review_pool` 只暴露前 60 个复习词（按优先级排序，目前 53 个是 priority-1 的 quick_wrong 词），当天早课新词（priority 2）永远排不进去。校验器要求 application 必须在 `review_pool` 里，所以 2026-10-04 起没有一节晚课用上当天早课新词（09-28 至 10-03 每晚 1–3 个）。
- **做法**：`build-learning-runtime.js` 在 `lesson_watermark` 是 08:00 课时，把该课首次教的、属于 A ∩ D 的词追加到 `review_pool` 末尾（新增 `stats.same_day_am_review_exposed`）。`review-rotation.js` 的排序不把它们推荐为晚课重点复习，只放在 application 候选最前面。watermark 是 18:00 时不追加，次日早课不受影响。
- **不变**：`review_pool_total_full` 与所有 A ∩ D 计数（画像依赖）、复习公式、冷却与轮换规则、课程合同。
- **验证**：用 10-08 晚课前的真实数据重建 runtime，追加了当天 10 个早课词，重点复习推荐不变，application 候选变为当天早课词；watermark 为 18:00 时追加 0 个。测试 L11。

## 16. 2026-10-08 复习词轮换范围放宽（用户决定）

- **问题**：`review_pool` 只暴露前 60 个复习词，其中 53 个是 priority-1（quick_wrong）词；其余约 370 个“学过但未掌握”的词永远进不了早晚课核心复习，只能偶尔在课文中出现。这也是“同几个词反复出现”的根源之一。
- **做法**：`build-learning-runtime.js` 在原 60 个之后再追加最多 40 个最久没在课程中出现的其他 A ∩ D 词（daily-vocab `last_seen` 最早优先），新增 `stats.review_rotation_exposed`；规则见 `review_rotation.review_pool_rotation`。
- **效果（用 10-08 晚课后数据模拟 10-09 早课）**：推荐从 nyusahin、tumbuh、terjadi、melawan、memanggil 变为 nyusahin、tumbuh、keuntungan、memutuskan、mengganggu。新错仍优先，另外 3 个换成 47–48 天没出现的词。
- **不变**：A ∩ D 定义与计数（画像依赖）、冷却、轮换、错词配额、focus 配额（晚课仍保证 2–3 个 focus 词）、课程合同。
- **晚课模拟（10-08 晚课前数据）**：ceria、melepaskan（focus＋新错）＋ keuntungan、mengganggu、peningkatan（47 天未出现）；application 为当天早课词；checkPm / checkExposure / checkCore 全部通过。

## 17. 2026-10-14 全站复盘后的修复（用户授权“能改的全部改”）

- **掌握判定打通**：自动训练连续三次跨日验证（间隔 2/4/7 天）达到 stable 后，除了 `automation_fail`，同时清除首次分类留下的 `memory_dont / memory_fuzzy / bipa_secondary_* / manual_unknown / seed_unfamiliar / quick_wrong / lesson_wrong / weak`，没有剩余原因就转为 mastered（`mastered_reason=automation_stable`）。听力原因（`listening_*`）保留，因为听力是独立能力。此前 782 个已学词里有 479 个带首次分类标记，训练无论如何都清不掉，“确认掌握”从 9-29 起停在 182。已经 stable 的词在页面加载时补做一次（`backfillStable`）。单纯的识别练习仍然不能判定掌握。
- **课程小测答错进入弱项池**：新脚本 `data/lesson-answer-signal.js` 包装 08:00 小测（`dailyFixGrade`）和 18:00 选择 / 填空（`dailyLightChoice` / `dailyLightFillCheck`），答错时给唯一能确定的核心词（vocab 或 AM review_vocab）记 `lesson_wrong`（带 `last_wrong`、`wrong_count`）。无法唯一确定的题和排序题不记录。runtime 中 `lesson_wrong` 与 `quick_wrong` 同级（priority 1，focus +36）。
- **训练任务同分排序**：`vocab-study-coach.js` 同分时按“弱词优先、离上次在课程里出现最久优先”，不再按字母顺序（此前总是先练 a 开头的词）。
- **搭配黑名单**：`data/lesson-collocation-watchlist.json` + `.github/scripts/check-collocations.js`（只警告，不阻断发布），三个生成任务在校验前运行。
- **小修**：“查看能力与逐词档案”打开“能力总览”；首页词汇卡标签由 VocabController 独占，不再在“782 个词”和“主学习词库 977 词”之间跳动；自动训练页标签在手机上换行。
- **测试**：`test-cross-module-training.js`（stable 清除首次分类标记、听力原因保留、小测答错的目标词判定），`test-vocab-study-coach.js`（同分排序），`test-handoff-drill.js`（主库 dont 用完后的断言，#128）。
- **不变**：新词 / 复习公式、课程合同、冷却与轮换、曝光账本、发布流程。
- **补充（同日第二批）**：晚课排序题答错时，答案句里只有一个核心词才记 `lesson_wrong`；自检每条下面列出它提到的核心词，可点“卡住了”记一笔（`lessonSelfStuck`，只改渲染，`selfCheckHtml(items)` 签名和课程 JSON 不变）；首页画像卡显示“近 7 天”变化（掌握数不涨时标橙）；训练进度跨设备同步：Worker 新增 `/training`（只存 KV），网站端 `data/training-sync-client.js`，Worker 未更新时 404 → 6 小时退避，不影响弱项同步。测试 `test-training-sync.js`（两台模拟设备经真实 Worker 代码同步）已加入 Build learning runtime。
- **手机扫码设置同步（同日第三批，用户要求）**：“学习状态同步”面板新增“手机扫码设置”，按本机已保存的地址和密钥生成二维码（`data/sync-device-setup.js`，二维码库 `data/vendor/qrcode-generator-1.4.4.js`（MIT）只在点开时加载）。链接形如 `…/indonesian-learning/#sync-setup=<base64url>`：只用 URL 片段（不会发到任何服务器），不用查询参数；该脚本在页面解析阶段同步执行，先于 `home-modules-layout.js` 在 DOMContentLoaded 读取 hash，立即用 `replaceState` 去掉片段；用户点“启用”前不保存任何东西；只接受 https 地址；启用时清除训练同步的 404 退避。二维码弹窗 3 分钟自动关闭。测试并入 `test-training-sync.js`。
- **弱项写入 GitHub 的窗口（同日第四批，用户同意）**：Worker 的 5 分钟 Cron 只在雅加达 06:40–07:15、10:40–11:15、16:40–17:20、21:00–21:10 把 KV 变化写进 `data/weakness-sync.json`（早课 07:24、泛读 11:24、晚课 17:30 生成前各有约 6 次重试机会），其他时间不写；“立即同步”的 `/flush` 照常立即写。设备间同步走 KV，不受影响。改动只在 `cloudflare/weakness-sync-worker.js`，需要重新部署 Worker 才生效（Cron 设置不变）。如果以后调整课程生成时间，必须同时调整这些窗口。测试在 `test-training-sync.js`。同日早课、晚课定时任务的模型改为 claude-opus-5-5（用户决定）。
- **口语随词学（同日第五批，用户决定）**：口语不再靠“口语新词”名额补充。`docs/LESSON-QUALITY.md` 新增 7b：核心词卡在 `synonym_note` 末尾写真实常用的“口语说法”；早课 sentences 至少 1 句自然口语、晚课 dialogue 一律用雅加达日常口语，口语形式在该行 cn 括号注明标准形；不新增 JSON 字段。Validator 的口语规则（有合法候选时使用）和 `learning-pool-rules.json` 不变；`report-learning-health.js` 不再因口语候选余量或口语新词数量报警（只作信息显示），不再为此补充口语候选。
- **本地复现 Build 步骤时注意**：工作流 Recompute 步骤的 for 循环里有 `git reset --hard origin/main`，只截取到 `vocab-ui-regression-guard.js` 为止的命令来跑，否则会清掉本地未提交的修改。

## 18. 2026-10-14 复习循环课程形态（用户决定）

- **用户决定**：新词学完后进入复习循环。早课把原来 10 个新词的名额换成复习词；晚课结构不变，只是没有新词；一个词“确认掌握”后退出循环；选词兼顾最弱的词和最久没出现的词（各一半，不足互补）。
- **自动切换**：校验器按 runtime 判断，没有开关。合法新词不足 10 个时，早课用上全部剩余新词，其余名额填循环词（根字段 `cycle_vocab`）；当晚剩余新词不足 3 个时，晚课 new 组等于全部剩余新词（0–2），review 4–9，application 2–3，总数仍为 10–12。新词充足时行为与以前完全一致（`cycle_vocab` 必须为空）。
- **选词**：`rank-review-candidates.js` 输出 `review_cycle`（AM：`cycle_words` / `weak` / `stale`；PM：`review_target`）。循环词与 `review_vocab` 不重叠，遵守曝光账本、冷却和“7 天 ≥3 次最多 1 个”。
- **记账**：`cycle_vocab` 计为主动曝光（`activeWords`）；晚课把它们当作“今天08:00复习过的老词”（不是新词）；runtime 在 08:00 水位时把当天的循环词追加进 review_pool（并入 `same_day_am_review_exposed`），供晚课 application 使用；每日同步对已学词只更新出现时间，不需要改工作流。
- **不变**：新词公式、复习公式、mastered 判定、课程其他结构、发布流程、`learning-pool-rules.json`（没有修改，避免改变 lesson-context 的规则哈希）。
- **测试**：`test-review-cycle.js`（真实课程文件构造：早课 4+6、缺 cycle_vocab、未用完剩余新词、循环词不在 review_pool、正常模式拒绝 cycle_vocab、晚课 0 新词扩展复习、08:00 老词标记、账本、排序各半）。
- **第二词库筛选入口（同日加入，同日撤回）**：曾给 BIPA 词库加“只看可加入第二词库、还没筛选过的词”开关，按“没有学习记录”判断未筛选，这是错的。BIPA 里点“会了”只写本机 `indo_bipa_mem_*`，没有学习记录的词不会生成任何记录（`bipa-secondary-seed` 对 know 且无记录的词直接跳过），所以那 424 个“无记录”词其实是用户早已标为“会了”的词。开关已撤回；手机端 BIPA 工具栏的 `minmax(0,1fr)` 修复保留。结论：第二词库（BIPA 非主库词，B2 只取 S 级，共 856 个）已经全部筛完。
- **CI 修复（同日）**：Sync preflight 的“停用的 V4 备用生成器演练”用当天数据生成晚课，选出 5 个 focus 词，被 planner 以 `PM_FOCUS_MIX_HIGH` 拒绝，导致所有改到课程脚本的代码 PR 预检都失败（main 上同样失败）。原因是 V4 停用前没有跟上 2026-10-04 的“晚课 focus 词 2–3 个”规则。现在 `prototype/lesson-engine/engine/core.js` 的 `selectReviews` 在晚课最多选 3 个 focus 词（还有非 focus 候选时）。V4 仍然停用，这只是让演练符合现行规则。

## 19. 2026-10-14 难点解释改为点开才加载

- **做法**：7 篇难点课的 HTML、测验/打开函数和约 50KB 专用样式从 `home-modules-layout.js`（原 150KB）移到 `data/difficulty-lessons.js`。首页脚本只留一个桩：`showDifficultyList()` 第一次被调用（点“难点解释”卡、打开 `#difficulty` 链接、浏览器后退到该页）时才注入该脚本，加载后在 `index.html` 里的空占位 `<section id="difficulty" class="page">` 中生成内容并补上导航条。
- **必须保留**：`index.html` 中的占位页（哈希/历史导航在页面加载时就要找到它）；`speakIdText`、站内导航（`.siteNav`）、`.page>.back` 隐藏规则仍在首页脚本里（听词训练等页面在用）。
- **代价**：第一次打开“难点解释”多一次约 145KB 的请求（之后走浏览器缓存）；加载失败时占位页显示提示，刷新可重试。
- **验证**：7 篇课的 DOM 与逐元素计算样式在 390/720/1280px 下与旧版一致；首页 11 个宽度下可见卡片与旧版一致；深链 `#difficulty`、刷新、后退、测验按钮行为一致。
- **守卫**：首页脚本不得再含难点课内容（体积 < 30KB），必须有桩、占位页和 7 篇课。

## 20. 2026-10-14 定时任务说明书移进仓库（用户要求“定时任务和仓库规则优化”）

- **问题**：08:00 早课、18:00 晚课、12:00 泛读三个定时任务的提示词各有 5–9 千字，大段重复仓库里的规则（曝光账本、复习循环、JSON 结构、发布流程），每次改规则都要改两处，已经出现偏差（例如口语新词名额的写法与 `LESSON-QUALITY.md` §7b 不一致）。提示词也不经过 PR 和回归守卫。
- **做法**：三个任务的完整说明书放在 `docs/tasks/`：`COMMON.md`（仓库访问、写入边界、一次性 push、失败处理、V4 停用、汇报诚实）、`AM-LESSON.md`、`PM-LESSON.md`、`EXTENSIVE-READING.md`。原提示词的全部要求都搬了过来（晚课第 1–9 节“正式要求”原样保留），只把与 `LESSON-QUALITY.md`、`LESSON-JSON-SCHEMA.md`、`LESSON-RECOVERY.md` 完全相同的段落改成引用。定时任务提示词只保留：添加仓库、clone、读说明书、几条读不到说明书时也必须遵守的底线。
- **守卫**：`regression-guard.js` 检查四份文件存在并包含关键标记（分支命名、`AUTO_PUBLISH_LESSON=1` / `AUTO_PUBLISH_EXTENSIVE_READING=1`、必跑脚本、题型数量、自检/复盘分工、早课来源标注、VERIFIED_COMPLETE、V4 停用、不得禁用任务等）。删掉任何一项都会失败。
- **以后**：用户的新要求或点评，教学质量写 `LESSON-QUALITY.md`，流程写对应说明书，规则写 `learning-pool-rules.json`；不改定时任务提示词，也不在提示词里加“补充”段落。
- **同时修正的过时描述（不改变学习规则）**：`pm_contract.cooling.recent_pm_focus` 与 `rules` 最后一条改为与曝光账本一致（application、cycle_vocab 计为主动曝光，不再写“应用复现独立计算”）；`pm_contract.listening_overlay` 的复习数 4–5 改为 4–6；`LESSON-RECOVERY.md` 早课开始时间 07:30 改为约 07:24。修改 `learning-pool-rules.json` 会让 `build-learning-runtime.yml` 重建 runtime 与 lesson-context（规则哈希随之更新），合并后需确认该运行成功、`build-lesson-context.js --check` 通过。
- **不变**：新词节奏（早课 10 个、晚课 3–4 个，用户决定等新词全部学完再进入复习循环）、校验器、发布工作流、课程合同、词池公式。

## 21. 2026-10-15 课文复现：最久没出现的词要真的带进课文（用户要求改进复习覆盖）

- **问题**：10-08 至 10-15 的 15 节课里，每节课文平均用到约 15（早）/ 23（晚）个没掌握的学过词，但一周只覆盖 614 个待复习词中的 163 个，常用词反复出现（sejak、rapat 各 8 次）。原因是“从 natural_recurrence 名单带入，早课至少 2 个、晚课至少 3 个”是软规则、没有检查：15 节课里 6 节一个没带，只有 3 节达标，同一批 46 天没出现的词每天都排在最前。
- **做法（只改课文用词，不改新词节奏、复习词名额、Validator 和发布流程）**：
  1. `review_rotation.natural_recurrence` 新增 `min_per_lesson`（早 5、晚 8）、`list_size`（20）、`overuse`（最近 6 节课文出现 ≥3 次）。
  2. 新脚本 `check-recurrence.js --candidate <JSON> --date D --session am|pm`：统计名单里有几个词出现在阅读、对话、sentences、词卡例句中（与排序用的 `lessonText()` 同一范围），不够返回非零。AM/PM 说明书要求推送前通过；只在生成端执行，不进 Validator、不卡发布。
  3. 匹配接受 -nya/-lah/-kah/-pun/-ku/-mu 后缀（排序和检查一致），派生词仍不算。
  4. **修正排序缺陷**：晚课的“最久没出现”排序原来不看当天早课课文，会把早上刚用过的词（如 10-15 的 pemasukan、nyiapin）再推荐给晚课。现在晚课把当天 08:00 课文算进去。
  5. 排序输出新增 `overused_in_text`，只警告，不禁止常用词。
- **守卫**：说明书必须保留 `check-recurrence.js` 和“至少 5 个 / 至少 8 个”；规则文件下限不得低于早 5、晚 8、名单 20。测试 `test-check-recurrence.js`（PR 预检运行）。
- **预期**：每天约 13 个久未出现的弱词进入课文（原来约 1 个），一周可多覆盖约 90 个不同的弱词。覆盖度继续看 `report-learning-health.js` §3c。

## 22. 2026-10-15 复习加量三项（用户确认的方案）

1. **核心复习备选扩大一倍**：`build-learning-runtime.js` 的轮换名额 `REVIEW_ROTATION_MAX` 40 → 160，`runtime.review_pool` 约 119 → 约 239（60 个最弱 + 160 个最久没进课程的 + 10 个旧词 + 当天早课新词）。每节核心复习数量、排序优先级、冷却、配额都不变。`recurrence_pool` 相应变小，`natural_recurrence` 用两池并集，不受影响。
2. **复习词同词根成组**：`rank()` 在可用（合法、未冷却）的复习词里按 `review_pool` 第 7 列 root 分组，输出 `review_groups`；在不挤掉真实新错、不破坏晚课 focus 下限的前提下，把最优的一组（2–3 个）放进 `recommended_review`，记为 `review_group_applied`。`check-recurrence.js` 只在 `review_group_applied` 不为空时要求核心复习词里有同词根的两个词；放不下时不要求，写课时可用反义/近义词对（近义词必须讲清区别）。不进 Validator。
3. **课文复现加量约 40–50%**：`natural_recurrence.min_per_lesson` 早 5 → 10、晚 8 → 15，名单 20 → 30；计数文本新增 `recurrenceText()`（= `lessonText()` + AM output、PM rewrite 参考答案），新增的放在例句、sentences、rewrite / output 参考答案，阅读和对话不再加密。曝光账本的冷却仍只用 `lessonText()`，校验器行为不变。泛读复习词 8–12 → 12–16，focus ≥3 → ≥4（`publish-extensive-reading-candidate.js check` 的警告阈值同步，仍只警告）。
- **回放验证**：用扩大后的 runtime 对 10-09 至 10-15 的 14 个课时重新排序，14 个都放进了同词根组，用校验器同一套 `checkCore` / `checkPm` / `checkExposure` 检查推荐结果，0 个违规。
- **守卫**：规则文件与生成脚本的轮换名额都必须是 160；`review_groups` 开启且排序与检查脚本都实现；说明书保留“至少 10 个 / 至少 15 个 / review_groups / 12–16 / 至少 4 个 tier=focus”。测试 `test-check-recurrence.js` 12 项。
- **不变**：新词节奏、词卡数量、复习循环、Validator、发布流程。

## 23. 2026-10-16 新词优先进入训练（用户确认的 PR 1）

- **问题**：09-20 至 10-09 的 200 个早课新词，只有 23 个后来进过核心复习；训练里“这个专项从没练过”的词按“最久没在课程出现”排在最前，刚学的词总排最后，几天后就陌生。另外 `taught()` 用 `last_seen` 判断新旧，老词在课文复现后会被当成新词。
- **做法（只改训练排序，不改课程、新词数量、到期规则、掌握标准）**：
  1. `vocab-study-coach.js` 用 `first_seen` 计算“首次学习后第几天”（`age`，雅加达日期）；没有 `first_seen` 的词 `age=null`，排序与原来完全相同。
  2. 新词通道 `lane`：快速练习、自动训练里尚未被该专项检查过、未确认掌握、首次学习 1–30 天的词。每轮第一页最多放：快速练习 10 个里 4 个、自动训练 8 个里 3 个；按首次学习天数分三组：1–2 天、3–7 天、8–30 天（超过 7 天的积压不会消失），快速练习 2/1/1、自动训练 1/1/1，某组不够按“近→远”顺序由其他组补。其余位置仍按原顺序给到期复习和弱词；没有新词时名额全部回到原顺序。听词训练不变。
  3. 今日 8 项最多 2 个新词（自动训练 1、快速练习 1，不同词）。今天的新词 age=0 不进通道，所以早于课程发布生成的当日清单不会漏掉应选的词，也不重置已完成的任务。
  4. 读取 `indo_lesson_recall_v1`（课末回想，PR 2 写入；只对快速练习/自动训练生效，且只在比该专项最近一次练习更新时生效）：想不起来 > 有点慢 > 没有记录 > 马上想到，分数 +40 / +15 / −15。没有这项数据时完全不影响。自评永远不算通过、不改掌握、不改到期、不写课程错题。
  5. 今日建议面板新增一行：“最近 7 天新学 X 个词，已做过主动提取 Y 个、快速练习 Z 个（本机记录）”。
- **守卫**：`regression-guard.js` 检查 first_seen 年龄、4/3/2 上限、回想只读且不调用 `recordLessonWrong`。测试 `test-vocab-study-coach.js` 新增新词通道一组。

## 24. 2026-10-16 课末回想（用户确认的 PR 2）

- **位置**：只在今天的早课、晚课页面，最后一节之后、「我学完了」之前（`data/lesson-end-recall.js`）。可跳过，从不阻止「我学完了」，只提示“还有 X 个没回想”。
- **选词**：早课 = 昨天 08:00 首次学的新词，按实际数量（复习循环里没有新词就不出现，绝不凑数）；晚课 = 昨天晚课首次学的新词 + 2–3 个积压词（首次学习 2–30 天、还没有自动训练记录、昨天以来没回想过；2–7 天两个、8–30 天一个，上次没想起来的优先）。都排除已确认掌握的词和今天已练过的词。选词按课固定，刷新不变。
- **流程**：先看中文 →「想到了 / 想不起来」→ 显示答案和发音 → 想到了再选「对，很快 / 对，有点慢 / 不对」。记为 fast / slow / fail，每词每天只算第一次。
- **边界**：只写 `indo_lesson_recall_v1`。不调用 `recordLessonWrong`、不算自动训练或快速练习通过、不计入掌握、不改到期日。训练排序按 §23 使用这个信号。
- **跨设备**：`training-sync-client.js` 只在 Worker 的 GET `/training` 返回 `modes.recall` 时同步；同一词同一天取最早的作答（页面、客户端、Worker 同一规则），后上传的设备不会覆盖第一次回想。Worker 更新前页面显示“仅本机保存”，记录不会上传也不会丢失。Worker 需要重新部署一次（`cloudflare/WEAKNESS_SYNC_SETUP.md` 2026-10-16 节）。
- **守卫 / 测试**：`regression-guard.js` §24 组；`test-lesson-end-recall.js`（实际数量、积压、第一次作答、无副作用、训练排序、两台设备经真实 Worker 合并、旧 Worker 只存本机），在 `build-learning-runtime.yml` 运行。

## 25. 2026-10-16 自动训练逐词进度（用户确认的 PR 3，只显示）

- 每张自动训练卡片（含从画像进入的单词卡、冷却提示）显示一行进度：`阶段 x/4 · 跨日验证 x/3 · 下次 今天/明天/日期 时间`（雅加达时间）。从没练过显示“第一次训练”；稳定词显示“已稳定 · 跨日验证 3/3 · 下次抽查”。作答后同一行立即更新为“进入阶段 x/4 …”或“这次没通过 · 阶段 x/4 …”。
- 跨日验证 = 第 4 阶段（延迟验证）连续通过次数，间隔 2/4/7 天，满 3 次为稳定（与 `record()` 相同，不改规则）。
- 只读状态：`progressText()` 不写任何存储。守卫 §25 组，测试在 `test-cross-module-training.js`。

## 26. 2026-10-16 每周记忆报告（用户确认的 PR 4）

- **位置**：词汇画像新标签「本周报告」（`data/weekly-memory-report.js` 计算，`vocab-profile-ui.js` 显示），只读本机数据。
- **内容**：本周新学的词（首次学习在今天及前 6 天）；本周新增确认掌握（按掌握记录日期）；近 7 天新词（首次学习 1–7 天前）已正式验证的数量（快速练习、听词或自动训练任一有记录）；学后 7–30 天的词的正式测试正确率（最近 7 天、每词每天每个专项只算第一次，hinted 算未答对；少于 10 次显示“样本不足”）；课末回想覆盖和第一次回想的快 / 慢 / 没想起来（自评，单独列出，不进正确率）；反复遗忘的词（近 14 天至少 2 个不同的日子出错，正式训练或课末回想）；近 14 天每天的正式作答次数。
- **边界**：没有测试过的词不算掌握，也不算遗忘。报告不写任何存储。守卫 §26 组，测试 `test-weekly-memory-report.js`（`build-learning-runtime.yml` 运行）。

## 27. 2026-10-16 个人词汇画像 7 个标签合并为 3 个（用户确认）

- **今天**：三个专项的到期数（原“能力总览”上半部分）+ 今日针对性建议 + 近 7 天新词覆盖。
- **本周**：一句“本周结论”（本周新学、新词验证覆盖、7–30 天正确率或样本不足、反复遗忘数、近 7 天确认掌握变化，以及有证据时的一条建议）；“总体情况”（正式学习 / 确认掌握 / 待强化 / 待验证、本机主动词汇、本机稳定识别、主词库待学习、再次通过 / 验证后又忘）；本周报告（§26）；掌握数趋势图。原“学习建议”不再单列。
- **查词**：搜索 + 「弱词 / 到期 / 最近练过」筛选（默认弱词 = 反复遗忘 + 网站快照的重点弱词）；点开一个词显示三项能力状态、下次时间、真实轨迹；若是重点弱词，同时显示弱词原因和“去自动训练 / 去快速练习”。
- 旧标签名（overview / trend / weekly / advice / weak）仍能打开对应的新标签。从没练过的词不再显示 1970 年的占位时间，而显示“现在可练”。
- 守卫：`vocab-ui-regression-guard.js`（三个标签、旧名映射、本周保留长期数字和趋势、查词三个筛选），`regression-guard.js` §26 改为检查“本周”标签包含本周报告。

## 28. 2026-10-16 复习区可读排版（用户确认，只改显示）

- 早课 `review` 三段文字、晚课 `review.steps` 由 `history-v2.js` 的 `reviewReadableHtml()` 显示：开头“标题：”变成小标题；顶层“；”换行（括号和引号里的不拆）；“——”后面是 3 个以上、每个不超过 14 字的“、”列表时显示成小块；印尼语加深加粗，`vs` 单独淡色显示。
- 不猜答案、不生成互动题，文字内容一字不改；课程 JSON、校验器、生成任务都不变。旧课同样适用。
- 需要答案和互动卡片的结构化复习（`review_cards`）是下一步，单独 PR。

## 29. 2026-10-16 早课结构化复习 `review_cards`（用户确认）

- **课程合同不变**：`review` 仍然必须是 3 段文字（`AM_FINAL_REVIEW_INVALID`）。新增可选根字段 `review_cards`，是同一内容的结构化版本：`recall`（4–12 个 {cn, id}，答案必须是本课 vocab / review_vocab / cycle_vocab 的词）、可选 `frames`、`contrasts`（1–6 组 2–3 个词 + 一句区别）、`apply`（1–4 个词，各 1–3 个例句）。
- **校验**：字段不存在不检查；存在时格式错 `AM_REVIEW_CARDS_INVALID`、答案不是本课的词 `AM_REVIEW_CARDS_ANSWER`。生成任务按报错改一次，仍不通过就删掉整个字段，不改动 review 或其他内容（`docs/tasks/AM-LESSON.md`）。
- **网页**：`history-v2.js` 的 `reviewCardsHtml()`：提取卡片显示中文、点开显示答案和发音（不记分、不存储）；易混词每组一块并附一句区别；应用词一词一块、例句带发音和中文。缺字段的条目跳过，什么都没有时退回 §28 的三段文字排版。
- **守卫 / 测试**：`regression-guard.js` §29 组和 AM 说明书标记；`test-lesson-candidate.js` 新增 4 项（有卡片通过、答案不是本课的词、对比组不足 2 个、类型错误）。
- **同 PR 修复（CI 预检）**：停用的 V4 预演选到一个词根没有中文意思的词，报 `ROOT_CN_MISSING`，和本改动无关但让预检变红。`core.js` 现在先按词根本身查意思，查不到就把这个词当作自己的词根。只影响 CI 里的 V4 预演，不影响正式生成。守卫 §29 的代码检查在预检的“基线树”上跳过（基线是改动前的 main）。

## 30. 2026-10-17 课程标题双语（用户要求）

- 以前早课标题只有印尼语、晚课标题多是中文。现在两课都写成 `时间 早课/晚课｜印尼语标题 · 中文标题`（`docs/tasks/AM-LESSON.md` §5、`PM-LESSON.md` 根字段说明）。仍以时间开头，校验器 `TITLE_INVALID` 规则不变；旧课标题不改。
- 守卫：两份说明书必须保留“标题双语 / 印尼语标题 · 中文标题”标记。

## 31. 2026-10-18 今天的重点 `lesson_focus`（用户确认的带学方案第 1 步）

- **课程数据**：早晚课新增根字段 `lesson_focus = {words: 3 个本课的词, patterns: 2 个 {pattern, cn, example, example_cn}}`，example 逐字取自本课（早课：sentences / reading / 词卡例句 / output 参考答案；晚课：reading / dialogue / 词卡例句 / rewrite 参考答案）。**2026-10-18 晚课起必填**（原定 10-19，用户要求提前到当晚；当天早课已发布，不补）；之前的课没有这个字段也照常有效，不批量修改历史 JSON。不新增词、不改新词数量、词池、复习名额和题目。
- **校验**：`validate-lesson-candidate.js`：`LESSON_FOCUS_MISSING` / `INVALID` / `WORD` / `PATTERN`。停用的 V4 预演也机械地生成 lesson_focus，CI 预演保持可用。
- **网页**（`history-v2.js`）：有 lesson_focus 时课程顶部显示“今天的重点”卡片；词卡上重点词加小“重点”标签；句子、课文、对话里出现的重点例句用浅色标出。没有字段的课程完全照旧。
- **回想排序**：渲染课程时把重点词存到 `indo_lesson_focus_v1`（本机）；第二天课末回想里重点词排在前面（积压词里排在“上次没想起来”之后）。资格规则（已掌握、当天练过、昨天以来回想过）和“每词每天第一次作答为准”不变，不会多加词。
- **守卫 / 测试**：§31 代码检查（基线树跳过）、AM/PM 说明书标记；`test-lesson-candidate.js` +8 项，`test-lesson-end-recall.js` 新增重点排序一组。

## 32. 2026-10-18 词卡排版（用户确认，只改显示）

- `history-v2.js` 的 `vocabHtml` / `vcCard`：标题区三行（单词 + 发音 / 中文 / 英文）；例句移到意思下面；词根一行（`词根 abai 疏忽 · meN- + abai + -kan → mengabaikan`，保留 `.dailyFixMeta` 类，晚课“今天 08:00 新学”标签仍插在这里）。
- 其余内容按课程原文已有的小标题拆分并默认收起：常见搭配、同词根（含被动式/名词形式、同词根组）、辨析（`A vs B` 加粗 + 逐句）、反义、口语、怎么用（`usage_note`，以前没显示）、补充（拆不出的原句）。文字不改写。所有词卡（含“今天的重点”词）默认收起（2026-10-18 用户要求；重点词只多一个“重点”标签）。
- 收起时同一行两张卡一样高（`vcEvenRows`，课程渲染后、展开收起、窗口变化时计算）；展开的卡单独变高。旧的 `daily-density-fix.js` 等高规则对新卡用更具体的选择器覆盖。
- 历史课程同样生效；课程 JSON、校验器、生成任务都不变。

## 33. 2026-10-18 带学模式（用户确认的方案第 2 步）

- **入口**：只在带 `lesson_focus` 的课程“今天的重点”卡片上显示「开始带学」；原来整页不变，带学里随时「回到整页」，下次从停下的那一步继续。
- **早课流程**：今天的重点 → 3 个重点词（听 / 跟读 / 盖住说）→ 其余的词扫一眼（认识 / 不熟，只给自己看）→ 2 个句型（听 / 跟读两遍 / 看中文说 / 换成自己的话）→ 课文（先听不看 / 看中文大意 / 抓重点句 / 30 秒复述）→ 回到整页做小测、课末回想、「我学完了」。
- **晚课流程**：先快检当天早课的重点词（早课有重点时）→ 同上的重点和词 → 对话练习（学习者说重点词最多的角色的台词：先看中文说，再看原句）→ 句型 → 课文 → 回到整页做改写、小测、复盘、课末回想。
- **内容来源**：全部来自本课（词卡、对话、课文、lesson_focus）；复习词的意思取自词库；不生成新题或答案。
- **录音**：浏览器支持时可“录下我读的 / 听我的”，只在本机播放，不上传、不评分。
- **记录**：只写 `indo_guided_lesson_v1`（进度、自查结果、完成日期 → 连续带学天数）。不写训练结果、课末回想、课程错题或掌握。
- **守卫 / 测试**：§33；`test-guided-lesson.js`（早晚流程、内容来源、早课重点快检、不写其他数据），在 `build-learning-runtime.yml` 运行。


## 34. 2026-10-19 深讲版带学（试点 PR 1）

- **入口**：今天的重点卡片原有 `data-guided-start` 按钮。`data/deep-teach.js` 在捕获阶段接管点击，且只开一个覆盖层；`GuidedLesson` 的现有实现不变。深讲版全屏覆盖，header、导航、对话和按钮都在 `.dt` 作用域内，支持深浅色与系统字体。「回到整页」/ Escape 关闭后回到原位置，词卡默认收起不变；「用旧版带学」关闭深讲再打开旧版。
- **数据来源顺序**：先读可选 `lesson.lesson_focus.teach`，没有则 fetch `data/teach/YYYY-MM-DD-am|pm.json`，404 表示没有。找到数据先执行 `DeepTeach.validateShape`；缺失、形状不合格、网络/解析失败均退回 `GuidedLesson.open`，异常在控制台 warn。找到但不合格的内嵌数据不再改用旁挂内容。旁挂文件只是 10-18 晚课、10-19 早课的试点，后续生成接入另一个 PR，本 PR 不修改任何课程 JSON。
- **不写任何记录**：深讲版只有当前覆盖层内的临时状态，关闭清空。简明讲解、内容来源开关也不保存；不新增存储键，不写训练、课末回想、错题、掌握，不调用这些模块的写接口。切回旧版后，旧版按自身既有规则工作。
- **教学行为**：保留原型的先问再讲、会的快进、答错补讲、逐级提示和收尾诊断。待回想项在讲完时记录已完成环节数，之后真正经过 ≥2 个其他环节再问；未独立想起再隔 ≥2 个环节，最多两次。结束分类区分独立说出和提示后说出，导航跳过的内容不会列为已经稳了。
- **校验/测试**：`.github/scripts/validate-teach.js` 导出 `validateTeach(lesson, teach)`，保留原错误码和双文件 CLI；`test-deep-teach.js` 覆盖两份真实数据、故意损坏的引用/答案/解释/骨架/拆句/标记/重点、纯逻辑、安全转义和无数据兜底。新增守卫全部 `okNew`，基线树跳过；接入现有 `build-learning-runtime.yml`，不新增工作流。
- **验收**：全回归和全部 `test-*.js`；400px 宽三种学习策略跑到结束，无脚本错误、无横向滚动；深浅截图；关闭位置和折叠状态不变；深讲过程存储快照不变。旧课缺 lesson_focus 时仍不显示入口；可对真实试点课模拟旁挂 404 来验证旧版覆盖层。PR 合并并完成 Pages 部署后，仍需线上打开 10-19 早课确认，PR 阶段不能宣称已部署。

## 35. 2026-10-19 旧版带学暂停（用户要求）

- 用户要求暂停旧版带学：「今天的重点」卡片上的「开始带学」按钮**默认隐藏**（`history-v2.js` 渲染时带 `hidden`），只有 `deep-teach.js` 确认这节课有可用的讲解数据（`lesson_focus.teach` 或 `data/teach/D-S.json`，并通过形状检查）后才显示，点开就是深讲版。
- 没有讲解数据的课程不显示带学入口，不再退回旧版；深讲版里的「用旧版带学」链接已去掉，讲解出错时直接回到整页。
- `data/guided-lesson.js` 和 `indo_guided_lesson_v1` 保留不删，只是不再被打开；恢复旧版需要用户明确要求。
- 守卫 / 测试：§34 的兜底检查改为"无讲解数据 → 不显示入口、不调用 GuidedLesson"；`test-deep-teach.js` 断言按钮默认隐藏、源码不再调用 `GuidedLesson.open`。

## 36. 2026-10-21 深讲每节生成（用户决定：早晚课都写，先试几天）

- **谁写、何时写**：早课、晚课任务在课程 PR 开出之后，按 `docs/tasks/DEEP-TEACH.md` 为同一节课写 `data/teach/D-am|pm.json`，在 `teach-D-am|pm` 分支单独开一个 PR（正文 `AUTO_PUBLISH_TEACH=1`）。课程优先：深讲的任何问题都不得影响、修改或推迟课程；早课 08:15、晚课 18:30 还没写完就放弃当天深讲。`COMMON.md` §2 的“一个文件、一个 PR”只为此开一个例外；定时任务提示词的底线行同步加了这一句（用户同意修改任务）。
- **发布**：`sync-daily-vocab.yml` 新增 `teach_release` job（不新增工作流）。闸门同泛读（同仓库、所有者、分支名、标记）；PR 只能改这一个文件；先等课程进入 main（最多 30 分钟），main 上已有同名深讲就拒绝；用 main 的受信任 worktree 跑 `check-teach.js`（`validate-teach.js` + 网页自己的 `DeepTeach.validateShape`），通过后按 PR head squash merge，输出 `DEEP_TEACH_PUBLISHED`。job 用自己的并发组 `teach-release-<PR>`，不占 `learning-data-write`，不碰任何学习数据。通用 preflight 跳过 `teach-` 分支；PR 路径过滤加了 `data/teach/*.json`。
- **精简**：`validate-teach.js` 新增体积上限（紧凑 JSON >26000 字符为错误，>15000 警告）、情境题选项 ≤3（错误），讲解段数、旁问数、阅读句数、开口任务数、对话轮数超过目标给警告。两份试点仍通过（只有警告）。
- **晚课换场景**：`docs/LESSON-QUALITY.md` 7c，晚课不沿用当天早课的故事和场景。
- **测试**：`test-teach-release.js` 在临时 Git 仓库直接执行工作流里的真实脚本（gh、sleep 为本地替身），覆盖合并、多余路径、课程未上 main、深讲不合格、已存在不覆盖、已合并空操作；`test-deep-teach.js` 新增体积、选项数、`check-teach` 和“main 上每份深讲都能通过检查”。两者接入 Build learning runtime。

## 37. 2026-10-22 课程质量点评（用户同意按点评修改）

- `docs/LESSON-QUALITY.md`：阅读只放能自然放进去的新词（早课一般 5–7 个），其余放实用句和例句；写完逐个事件做情节合理性检查（反例：科学竞赛要交家谱和血型、一句列四种动物）；复现数量统计全课文本，不必压在阅读里。近义辨析不绝对化（反例：lolos / lulus，选拔场合两者都可用），可互换的说法不得判错。选择题题干不给正确答案的中文，三题至少一道完整情境判断（晚课 fill 的括号中文提示按合同保留）。新增 7d：给学习者看的文字不出现系统用语。
- `validate-lesson-candidate.js`：`LEARNER_JARGON`，2026-10-23 起的课程，学习者可见字段（不含 en 和结构字段）出现 runtime、`*_pool`、source_group、（hard）、application 等即拒绝；之前已发布的课程不重新判定。`validate-teach.js`：`TEACH_JARGON`。
- `data/teach/2026-10-22-am.json`：lolos 备用题里 lulus 改为“也可以”，讲解和提醒句补上“选拔场合两个都能用”。当天早课 JSON 的词卡不改（已发布课程不回改）。
- 深讲其余新词的快速回忆（引擎改动）暂缓，等用户试用几天后再定。

## 2026-10-24 词汇训练排除（不混淆已掌握）

- 「词汇学习」词卡和批量管理的「不再训练」只改变后续**主动选词资格**；不删除历史课程、阅读原文和词库内容。批量管理默认收起，未改首页模块、排序或首屏布局。
- 不新增云端记录类型、键、Worker 或另一份本机黑名单。为了兼容**当前已部署**的 weakness-sync Worker，复用 `status=mastered` 并在现有 `reasons` 数组最前保留 `training_excluded`、原因与原 mastered 状态标记。所有统计必须优先识别 `training_excluded`，不得把主动跳过当作真正 mastered；恢复时保留以前的模糊/不会原因以及原 mastered 身份和掌握时间。
- 已有真正 `mastered` 不迁移、不重新标记；核心训练的快速/听词/自动候选和已保存的自动计划都必须跳过真正 mastered 与训练排除词。已排除词不能因为再次读到历史题、错题或听音信号自动变回 active。恢复必须由用户显式操作。
- 词汇筛选须一次获取弱项快照并建立 Set/Map；禁止在 977 词循环中逐词调用 `WeaknessPool.get()`/ `isExcluded()` 反复解析本机弱项数据。
- **2026-10-24 性能修复**：`VocabStudyCoach.snapshot()` 只能读取一次弱项全集，随后所有核心候选复用 snapshot.excluded；`WeaknessPool.isExcluded()` 的排除 Set 在保存和跨标签页 storage 变化时失效。严禁在 `status()` 的逐词循环里直接重新解析 `indo_weak_pool_v1`。回归测试覆盖「120个候选只读一次」和「连续120次排除查询只读一次、写入后清缓存」。
- 全面运行 `test-cross-module-training.js`、`test-vocab-study-coach.js`、`vocab-ui-regression-guard.js` 和 `regression-guard.js`。仅语法解析或单个功能模拟不等于完整 CI 通过。

## 38. 2026-10-25 复习阶段方案 · 第一阶段：旁路观察（用户确认）

- **观察开始**：2026-10-25 上线后观察两周，期间新指标不影响任何学习状态。第二阶段的细节等统计出来后再定。
- **词汇画像「本周」新增「复习负担与能力指标（观察中，不影响学习）」**（`data/ability-observation.js`，只读）：确认掌握（原定义）、主动掌握（自动训练 `status=stable`，三次跨日打字回忆）、识别达标（快速练习 `review_level ≥ 3`）、听觉识别达标（`fast_first_hear_streak ≥ 3`）分开显示、可重叠不相加，并给出确认掌握里有 / 没有主动证据的数量；自动训练第一关 5 秒内想出的比例；三个训练各自今天到期量（按超期 当天 / 1–3 / 4–7 / 8+ 天分档，从没练过的单列）；30 天以上课程和训练都没碰到的已学词。每个数注明来源：当天从同步服务器拉取过才算“完整”，否则标“仅本机”。旧的「本机验证的主动词汇 / 稳定识别词」（事件日志口径）保留不动，观察期内两套并列。
- **唯一新增记录**：`training-sync-client.js` 成功拉取后写 `indo_training_sync_meta_v1.last_pull`。
- **目标建议**：`.github/scripts/suggest-vocab-goals.js` → `data/vocab-goals-suggested.json`（use / recognize / unsure，use 可带 fast）。顺序：词表规则 → `data/vocab-goals-review.json`（Claude 初次复核，学习者可直接改）→ 历史纠偏（答错 ≥3 次或有课程 / 自动训练错误的词不只要求“会认”，改为待确认）。Build learning runtime 每次重算并提交该文件（无时间戳，没变化不提交）。健康报告第 5 节显示分布。
- **边界（守卫 §38）**：观察面板不写任何存储、不调用训练或弱项池的写接口；选词、复习排程、掌握判定、课程 / 泛读 / 深讲生成相关脚本和说明书都不得引用 `vocab-goals`。
- **测试**：`test-ability-observation.js`（重叠计数、到期分档、长期未出现、来源标注、只读、建议规则）；`test-training-sync.js` 增加 last_pull 断言。

## 39. 2026-10-25 复习阶段新规则先放进仓库，休眠（用户决定）

- **开关**：`data/review-phase.json`，`active: false`。只有用户通知后才打开（`docs/tasks/REVIEW-PHASE.md` 第七节）；关闭期间所有课程、校验、排序、复现检查、上下文和守卫都按原规则运行，输出和以前一致。
- **共用模块** `.github/scripts/review-phase.js`：`on()` 只在 `active===true` 且课程日期 ≥ `activated_at` 时为真；`counts()` 关闭时返回原来写死的数（AM 10 张、阅读 80–120、PM 10–12 / 3–4 / 4–6 / 2–3、对话 ≥4）；`goals()` 关闭时不打开 `data/vocab-goals.json`。
- **接入点**：`validate-lesson-candidate.js`（数量、表达难点卡、转折、主题标签、周日小测）、`rank-review-candidates.js` / `review-rotation.js`（循环卡数、复习数、“会认”词移出核心卡、“要快”加分、复现最低数）、`build-lesson-context.js`、`regression-guard.js` 的真实课程数量检查。
- **主题表** `data/themes.json`：7 个主题，周一至周三核心、周四周五变化、周六迁移、周日小测。
- **本周交流动作（2026-10-31 用户决定）**：每个主题 2–3 个交流动作、每个动作 2–3 个固定句型；打开后每节课至少 1 个重点句型逐字是本周句型（PHASE_FUNCTION_*），周日晚课另有 1 个开口挑战（PHASE_WEEKLY_CHALLENGE）。关闭时都不检查。
- **说明书**：早课、晚课说明书先运行 `review-phase.js`，`active=false` 时不读 `REVIEW-PHASE.md`。
- **顺带修好的复习循环问题**（原 10-14 规则，新词用完后会自动启用）：晚课 0 个新词时 `build-lesson-context.js` 不再报 HISTORY_INVALID；守卫的最新晚课检查接受循环期 0–2 个新词、4–9 个复习；守卫把早课 `cycle_vocab` 当作复习过的老词，和校验器一致。
- **测试**：`test-review-phase.js`（关闭 = 原数量、不读目标文件、真实课程结果不变；打开后各项新规则；主题轮换；排序跳过“会认”词；上下文接受 0 新词晚课）。

## 40. 2026-10-25 个人画像重新设计 · 步骤 A：逐词诊断（只读纯函数，用户确认）

- **目的**：画像要回答“为什么记不住、下一步练什么”，而不只是列错误。`data/word-diagnosis.js` 用已有训练记录给每个词一个主问题类型；步骤 A 本身不改界面；自步骤 B1（§41）起由 `index.html` 加载，供个人画像使用，仍然只读。
- **自下而上**：①认得（快速练习，看印尼语选中文）→ ②听得懂（听词）→ ③说得出来（自动训练）；只有下一层可靠，才判上一层，因为主动说出来天然比认出来难。主问题 = 最底层不可靠的一层，其余只作备注。
  - 意思记不住：快速练习答错 ≥2 次且错率 ≥ 50%。
  - 听不出来：认得可靠，听词连续答错 / 连续偏慢 ≥2 次（或 3 次以上正确率 < 50%）。
  - 说不出来：认得可靠，自动训练连续失败 ≥2 次（“提示后才对”是设计内的，不算失败），或课末自评近 3 次里 ≥2 次“想不起来”（单独标注为自评，不算训练通过）。
  - 反复遗忘：弱项记录里 `last_wrong` 晚于 `last_mastered`；没有别的层能解释时才作主问题。
  - 原因待确认：认得还没证明可靠，不解释听 / 说的失败（词可能只是还不认识），建议先做快速练习。
  - 待验证：记录少于 3 次。
  - 认得没问题（听词 / 自动训练还没测）：认得可靠，但听或说从没测过——**不等于没问题**；各层都测过且没发现问题才叫“各层都验证过，暂无问题”。
- **边界（守卫 §40）**：不写任何存储、不监听、不联网；选词、复习排程、掌握判定、训练、课程 / 泛读 / 深讲生成相关脚本都不得引用 `word-diagnosis`。没有“用法混淆”类：现在没有记录能判断，之后补 `indo_confusion_log_v1` 再做。
- **样本现实**：仓库里的弱项记录只有 134 个词有答错记录；三个训练的逐词状态只在各设备的浏览器里，所以**只在设备上才能得到完整诊断**，仓库里的真实记录只能验证“不乱猜”（2472 个待验证、4 个反复遗忘）。
- **真实结果（2026-10-25，用户 Brave 设备，920 个有训练记录的词）**：快速练习测过 917 个词，**听词只有 24 个、自动训练只有 48 个**、课末自评 99 个。分类：认得没问题（听/说没测）637（其中 582 个听和说都没测）、待验证 254、意思记不住 5、听不出来 8、说不出来 4、反复遗忘 4、原因待确认 8；没有一个词三层都测过。结论：**诊断数字小是因为听词和自动训练测得少，不代表其余词没问题**，界面必须同时显示各层的覆盖率。`summarize()` 提供各层测过的词数和各类型个数。
- **测试**：`test-word-diagnosis.js`（18 项：样本不足、各层先后、提示不算失败、单次失败不够、认得未证实时不解释、自评标注、遗忘边界、置信度、验证日期、只读、坏数据不崩、真实弱项记录不乱猜），已加入 Build learning runtime。

## 41. 2026-10-25 个人画像重新设计 · 步骤 B1：首页画像卡 + 能力诊断区（用户确认）

- **首页画像卡**（`data/word-diagnosis-ui.js` 的 `homeCard()`）：认得 / 听得懂 / 说得出来三层，各显示“测过多少 / 可训练词数（已教 − 已退出训练）”和有问题的个数；没测过的层写“还没测”，测过但没发现问题的写“没发现问题”，**不能把没测过的层显示成没问题**。听或说的覆盖率低于一半时显示一条橙色提示（用真实数字），覆盖够了自动消失。这台设备没有训练记录时显示说明，不显示 0。按钮 id 仍是 `openVocabProfile`。旧的数字卡保留为 `legacyHomeCard()` 兜底（诊断模块没加载时用）。
- **详情页「本周」顶部「能力诊断」**：三层覆盖、近 30 天“之前答错过、现在已掌握”个数、按类型分组的问题词（意思记不住 / 听不出来 / 说不出来 / 反复遗忘 / 原因待确认，每组最多 15 个，带证据、把握和怎么练），以及“认得没问题但听/说没测”“记录不足”“已选择不再训练”的个数。观察面板（#217）折叠成“观察数据（两周观察期，不影响学习）”，统计不变。
- **只读与性能**：只读本机训练记录，不写任何存储；弱项池整体只解析一次，3 秒内复用；练习事件只把卡片标记为待刷新，首页可见时才重建（`IntersectionObserver` 只观察这一张卡，不是全页观察器），训练页上每次答题都不会重算。已退出训练的词（`status=mastered` + `training_excluded`）不参与诊断，也不算真正掌握。
- **首屏高度**：新卡实测 273px（桌面 ≥ 901px、手机 361–465px）、291px（761–900px 两列、≤ 350px 的窄屏）；预留高度已按此更新（桌面 273 / 761–900px 291 / 手机 273 / ≤ 350px 291），守卫锁定。不同设备字体不同会让换行位置偏几像素，所以较高的一侧留了余量。
- **已知的旧问题（不在本次范围）**：手机 361–760px 宽度上，左边“今天最该练什么”卡在有训练任务时会从预留的 191px 长到 209px，下面的快捷训练行会跟着下移 18px。改动前的 main 上同样存在。
- **测试**：`test-word-diagnosis-ui.js`（8 项）、`test-word-diagnosis.js`（20 项），均在 Build learning runtime 里运行。

## 42. 2026-10-25 个人画像重新设计 · 步骤 B2：单词页诊断、任务标签、改名、两处展示小修（用户确认）

- **改名**：诊断里“掌握后又答错”（弱项记录 `last_wrong` 晚于 `last_mastered`）不再叫“反复遗忘”。“反复遗忘”是原有周报的定义（近 14 天至少 2 天出错，「本周结论」里“反复遗忘 N 个”和 §查词默认弱词用的就是它），两个定义同名会在同一页打架（真机上曾同时出现 20 和 4）。诊断类型代码仍是 `forgetting`。
- **单词页（查词）**：每个正式学过的词的页面顶部多一块「能力诊断」：类型、把握、证据列表、怎么练、下一次验证日期（雅加达）；记录不足 / 认得没问题（听或说没测）/ 原因待确认的词显示对应说明而不是硬分类；已退出训练的词不显示。原有的“继续积累证据”等状态是教练的验证排程状态，保持不变。
- **任务标签**：「今天最该练什么」的下一个词、详情页「今天」的任务列表，在该词有明确问题（意思记不住 / 听不出来 / 说不出来 / 掌握后又答错）时显示一个小标签；不确定的词不贴标签。首页教练卡的标签只在首页可见时计算，训练页上每次答题不会再解析弱项池；回到首页时（`IntersectionObserver` 观察画像卡）一并重建教练卡。快照在 3 秒内由画像卡、教练卡、单词页共用。
- **趋势柱状图**：每天的数字挤成一团，改为只标出最大和最近一天，其余用悬停提示（`<title>`）看每天的数；图注同步说明。
- **首屏高度**：手机上「今天最该练什么」在有训练任务时会长到 209px（≤ 480px 宽）、更窄时 235 / 253px，原来预留 191px，下面的快捷训练行会下移 18px（改动前就存在）；现按实测预留（≤ 480px: 209，≤ 328px: 235，≤ 324px: 253），守卫锁定。
- **测试**：`test-word-diagnosis-ui.js` 增至 10 项（标签只给四种明确问题、单词页诊断块、共用快照、重置）。

## 43. 2026-11-03 今天的重点轮换冷却（11-04 起对新课生效）

- **真实问题**：`kemungkinan besar` 在 2026-10-30 晚课、11-01 早课、11-03 晚课连续入选 `lesson_focus.words`。它在 10-30 是合法新词，11-01 / 11-03 是合法复习词；错误不在重复计入新词，而在 3 个“今天的重点”名额缺少单独轮换。
- **唯一配置**：`data/learning-pool-rules.json` 的 `lesson_focus_rotation`，从 `2026-11-04` 起执行。最近 72 小时已入选重点、或最近 7 天已作为重点至少 2 次的词默认不再选入；取 `data/daily/index.json` 标记完成的课程最近 7 天 `lesson_focus.words`，不会把课文、例句、12:00 泛读的自然出现算作重点。
- **新错例外**：必须是当前 `runtime.review_pool` 中有可信 `last_wrong`，且发生在该词最近一次重点和主动曝光之后、且不晚于运行时生成时间（允许 5 分钟时钟误差）。过去的 wrong 标签、旧的错误次数不能解冷却。
- **退让条件**：如果本节课程词卡中有未冷却的其他合法词，重复重点报 `LESSON_FOCUS_COOLDOWN` 并要求替换；确实不够 3 个替代词时，允许必要的重复而不阻止课程发布。校验器 `.github/scripts/validate-lesson-candidate.js` 和两份任务说明书共用这一配置；单元测试 `.github/scripts/test-lesson-focus-rotation.js` 被 `regression-guard.js` 调用。
- **禁止改变**：不调整原有新词公式、核心复习曝光账本、复习顺序与数量、`focus_pool`、掌握判断、课末回想、自然复现、早晚课结构或定时任务；不重写已发布历史，不恢复已暂停的深讲/带学。该规则只影响新课的三个重点词，和 `review_rotation.exposure_ledger` 彼此独立。

## 44. 2026-11-03 晚课新词从 3–4 个提高到固定 5 个（2026-11-04 起）

- 用户要求：只提高 18:00 晚课首次学习的新词为 5 个，保留既有 4–6 个重点复习和 2–3 个应用复现名额，绝不通过减少复习来腾位置。正常晚课的核心词卡因此由原先 10–12 增至 11–14，默认 12，阅读、对话、改写、小测和“今天的重点”数量不变。
- **生效日期边界**：`.github/scripts/review-phase.js` 的 `counts(phase,date)` 对 2026-11-03 及以前的已发布晚课返回历史 `pm_core=[10,12]`、`pm_new=[3,4]`；自 2026-11-04 起、复习阶段开关关闭时返回 `pm_core=[11,14]`、`pm_new=[5,5]`。处于另行激活的主题复习阶段时，仍以 `data/review-phase.json` 的独立数量合同为准（默认关闭，不在本次开启）。
- **不足 5 个新词时**：晚课 `review_cycle.active=true`，新词数量恰等于晚课仍合法的全部余量（0–4 个），原有循环复习 4–9 个、应用 2–3 个、总词卡 10–12 的结构保留；不会强行使用未教资格不明或已掌握词来补足 5。校验器 `PM_GROUP_COUNT` 和 `PM_CORE_COUNT` 均使用同一日期与新词可用量判断。
- **验收**：`.github/scripts/test-review-phase.js` 断言历史与新日期的配额不同；`.github/scripts/test-review-cycle.js` 断言新日期 5 个新词、复习/应用名额不变，且不足 5 个进入复习循环；`regression-guard.js` 的最近课程、最新 PM 检查使用课程各自的日期合同；`rank-review-candidates.js` 的循环阈值与校验器一致。预测工具使用新的每日消耗速度。
- **不得改变**：早课 10 新词、原有复习冷却/曝光账本、runtime 学习资格与 977/第二库切换、历史课程 JSON、12:00 泛读、定时任务启停、暂停中的深讲或 V4 备用课程。只修改本次必要的权威数据规则、教学任务说明、校验/排序/统计脚本及其测试。

## 45. 2026-11-04 早课重点词只从当天新词中选（2026-11-05 起）

- **触发问题**：2026-11-04 AM `lesson_focus.words=["kasur","selera","berbelanja"]`，其中 `kasur` 是前晚新词、`selera` 是前晚复习词，早课10个新词只占了重点3词中的1词。旧规则允许从 `vocab/review_vocab/cycle_vocab` 混选，并且真实新错可以突破72小时重点冷却；用户明确要求早课3个重点聚焦今天的新词，老错词继续正常复习，不抢占新词重点。
- **新硬规则**：自 2026-11-05 AM 起，优先从 AM 当节 `vocab` 排除 `cycle_vocab` 的新词中选满3个重点。若合法新词只剩1或2个，则必须全部入选重点，余下名额从当节 `cycle_vocab` 补足；如没有足够循环词，最后才考虑 `review_vocab`。没有新词时，3个重点进入循环复习模式。仅约束 `lesson_focus.words`，两个句型的数量和来源不变。
- **校验错误**：`AM_FOCUS_NEW_REQUIRED`（有新词却选了旧词重点），`AM_FOCUS_CYCLE_REQUIRED`（新词不足3个时不优先使用当节循环词）。写课说明书、`data/learning-pool-rules.json` 的 `lesson_focus_rotation.am_new_first_from`、`lesson-focus-rotation.js` 和回归测试统一。
- **历史及晚课**：不改已发布的11-04 AM JSON、词库数据、已学状态、复习记录；晚课依然允许从新词/复习/应用中混选重点；72小时/7天重复重点的冷却和真实新错例外继续适用，但不能推翻 AM 新词来源这一条硬限制。
- **回归**：`test-lesson-focus-rotation.js` 覆盖旧课程不追溯、新课强制选新词、昨晚错词不能抢重点、两个新词＋一个循环词、零新词退到循环词，以及晚课混选不受影响。PR 预检和 `regression-guard.js` 验证。

## 46. 2026-11-04 词汇画像“当前待学习”自动跟随活跃词库

- **现象**：11月4日晚课后已进入第二词库，runtime 的主词库合法新词为0、第二词库合法新词为167；但“个人词汇画像 → 本周 → 总体情况”仍固定显示 `主词库当前待学习 0`，误导为已没有待学新词。
- **唯一数据来源**：`.github/scripts/build-vocab-profile.js` 将 `data/learning-runtime.json` 中 `active_master_pool`、`stats.primary_new_pool_total_full`、`stats.secondary_new_pool_total_full` 复制到轻量 `data/vocab-profile.json`；不得让前端额外加载完整 runtime、手工汇总词库或将不符合资格的330个主词库余量混入数字。
- **展示条件**：当 `active_master_pool === "secondary_bipa"` 时显示“第二词库当前待学习”及 `secondary_eligible_new_total`；其余状态显示“主词库当前待学习”及 `primary_eligible_new_total`。这个逻辑同时应用在详情统计和首页旧版兜底数字卡。切换后数量随 runtime 快照自动下降，不写死167。
- **不改变**：正式学习、确认掌握、待强化、能力诊断、主动/被动词汇、学习记录和历史快照的统计逻辑；不改变任何词库资格、自动课程、同步流程和页面布局。
- **验证**：`vocab-ui-regression-guard.js` 验证源数据直连、主库/第二库切换、第二库归零场景，以及新画像快照与 runtime 数值一致。生成端继续由原有 Build learning runtime Workflow 生成快照，不直接写正式课程或弱项。

## 47. 2026-11-04 词库切换器精简与陌生词词卡入口

- **用户决定**：在“词汇学习”的词库下拉框中移除已经归零的“主词库·待学习（0）”选项；保留“主学习词库（977）”、“第二词库·待学习”、每日学习词汇、陌生词汇及BIPA各级。仅隐藏该选项，不删除 runtime/pending-vocab 中的主库候选数据，也不修改977主词库本身。
- **旧选择迁移**：如果本机上次打开的是 `pending-primary`，下次加载将其迁移到 `pending-secondary`。不保留一个列表中不存在的悬空选项；原本的主库仍可通过“主学习词库”查看。
- **陌生词学习**：陌生词汇已经由 `UNFAMILIAR_VOCAB_DB` 与浏览器本地阅读标记词合并为词卡来源。切换到“陌生词汇”时自动设为“闪卡”模式，保留已存在的翻卡、发音、中文释义、会了/模糊/不会及选择题功能，显示简短操作提示；只改变入口默认显示，不创建新的课程或正式学习记录，也不自动标记掌握。
- **保护**：在 `vocab-ui-regression-guard.js` 中检查下拉框不再出现 `pending-primary`、第二词库仍可选、旧选择迁移、陌生词选择默认闪卡及现有卡片组件仍被复用。不增加全局观察器或新工作流，不改动早晚课、新词和复习配额。

## 48. 2026-11-04 个人标记陌生词纳入正常早晚课词卡（2026-11-05起）

- **用户目标**：阅读划词产生的“陌生词汇”不要另开一套练习任务，应直接占用原有AM10/PM5个新词卡额度进行首次正式学习；已经正式教过的陌生词走原有复习池，4–6复习名额不减。网站下拉框“陌生词汇”仍可手动查看词卡，但不作为完成课程的额外负担。
- **已核实数据**：2026-11-04弱项同步有29个仍active且带manual_unknown/seed_unfamiliar原因：5个已正式教过、24个未正式教且不在原有合法主/第二新词池。UI计数27可因浏览器本地标记与云同步口径不同而变化，不能将本地显示直接当成服务端课程资格。
- **候选资格**：`.github/scripts/unfamiliar-lesson-pool.js` 仅从已同步的weakness中选择active、用户主动标记、尚未正式教学、未排除训练、有中文释义且未在977及已选BIPA第二库的词。只在第二词库阶段把这些额外词放到 `runtime.new_pool` 和 `new_pool_dont` 最前，同时通过 `unfamiliar_new_pool` 和 `stats.unfamiliar_new_pool_total_full` 单独标注；原977数、BIPA第二库数量、handoff和第二库“待学167”仍保持原始统计口径。用户标记的已学弱词仍走原 `review_pool=A∩D` 和冷却规则。
- **质量与退出**：新来源仍必须经原有课程JSON schema、did-not-teach-before、中文义/例句/口语说明等所有校验。不准确的初始翻译须在生成时人工式审稿。完成正式教学进入daily-vocab后立刻从“陌生新词”候选退出，若active则进入复习；mastered/排除/未同步不入新词。早晚课原有新词和复习配额、页面结构均不变。
- **测试**：`test-unfamiliar-lesson-pool.js` 验证已学、未同步、已掌握、排除、缺释义及大小写重复过滤；现有Build learning runtime运行该测试与权威构建，`regression-guard.js` 检查构建器和任务说明书。同一个写入源、工作流数量和主词库977约束不改变。

## 49. 2026-11-10 早晚课深讲全部取消（用户决定）

- **用户决定**：以后早课、晚课的带学（深讲）全部取消。从 2026-11-11 08:00 早课起，早晚课任务不写 `data/teach/D-am|pm.json`、不建 `teach-D-am|pm` 分支、不开深讲 PR。只有用户明确要求才能恢复。
- **改动范围**：只改任务说明书：`docs/tasks/DEEP-TEACH.md` 开头加取消声明，正文只作历史格式记录；`COMMON.md` 的表格和 §2 例外、`AM-LESSON.md` 八-B、`PM-LESSON.md` 8-B 及两份汇报要求同步改为“不写深讲”。定时任务提示词不改。
- **不改变**：`teach_release` job、`check-teach.js` / `validate-teach.js` / `deep-teach.js`、网页按钮逻辑（没有深讲数据的课程本来就不显示「开始带学」）、已发布的历史深讲文件（含 2026-11-10 晚课那一份）、课程合同和其他任务。
- **守卫**：§36 的说明书检查保留；新增一项：DEEP-TEACH、COMMON、AM-LESSON、PM-LESSON 都写明 2026-11-10 深讲已取消。

## 50. 2026-11-16 早课每周连载、高频句子朗读、复习词卡「会了」（用户决定）

- **每周连载**：复习阶段从 2026-11-17 早课起，阅读是本周连载的一集（`data/review-phase.json` 的 `story`：`from`、`reading` 110–160 词）。课程根字段 `story {series, episode, previously_cn, next_cn?}`；`episode` = 本主题周已发布连载集数 + 1，`series` 整周不变，第 2 集起必须有上集回顾。规则在 `docs/tasks/REVIEW-PHASE.md` 2.1，校验码 `PHASE_AM_STORY_*`，`review-phase.js --session am` 输出 `story`（第几集、连载名、前几集）。开关关闭、2026-11-17 之前、晚课：一切不变。
- **页面**：带 `story` 的早课先显示本集（上集回顾 → 正文 → 下集预告），再显示「本集词汇」，其余顺序不变；没有 `story` 的课程（包括所有历史课）显示和以前完全一样。
- **高频句子朗读**：每句一个 🔊，用复习卡已有的 `[data-rc-say]` 委托点击，调用 `window.speak`。
- **复习词卡「会了」历史决定（已修订）**：原本在 `cycle_vocab` 词卡上提供确认掌握/撤回，沿用 `markMastered` / `reactivate`。2026-11-16 晚间修订后，**带 `phase` 的复习课隐藏「会了」**，只保留「记得 / 模糊 / 忘了」；历史课程原有按钮不改。正式确认掌握仍可在词库页进行。
- **修正**：`test-review-phase.js` 的“开关关闭不影响真实课程”测试，原来拿默认开关（2026-11-16 已启用）当基准，今天早课一发布就失败；改为固定拿“关闭”当基准，并确认启用日之前的课程不受实际开关影响。
- **守卫**：校验器含 `PHASE_AM_STORY_EPISODE` / `PHASE_AM_STORY_SERIES`；`history-v2.js` 含 `storyOf`、`sentSay`、`data-vc-known`；`review-phase.json` 的 `story.from` 为 2026-11-17。

## 51. 2026-11-16 已学完第二词库，移除空的待学习入口（用户决定）

- **用户决定**：在“词汇学习”页面的词库选择器中移除“第二词库·待学习（0）”；此前“主词库·待学习（0）”已移除。保留“主学习词库”、每日学习词汇、陌生词汇及 BIPA A1/A2/B1/B2。
- **旧选择兼容**：本机 `selected_vocab_library` 若保存了 `pending-primary` 或 `pending-secondary`，下一次进入词汇学习时自动回到可见的 `master`，避免出现空白选择器和“已清零”页面。
- **严格范围**：仅隐藏空词库的 UI 入口，不删除第二词库底层数据 `data/master-vocab-secondary.js`、`data/pending-vocab.json`，不更改 weakness、mastered、daily-vocab、977 主库、BIPA 词库、课程新词与复习池、自动任务及历史。
- **回归**：`vocab-ui-regression-guard.js` 必须断言两项待学习入口均不在下拉框，旧选择迁移到主学习词库；§47 中“第二词库仍可选”的旧决定由本节取代。

## 52. 2026-11-16 第二词库入口的浏览器缓存修复

- **原因**：§51 已把 `pending-secondary` 从 `data/vocab-controller-20260917.js` 的选项源移除，但动态加载器 `data/vocab-memory-feedback.js` 仍引用旧 URL 版本号 `v=20261104-unknown-course1`；浏览器可继续使用缓存里的旧控制脚本，因此下拉框仍显示“第二词库·待学习（0）”。
- **修复**：动态加载器引用更新为控制脚本 Git blob SHA 的前 12 位；首页同步更新加载器自身的 URL 缓存版本。既不删第二库数据也不改学习逻辑。
- **防再发**：`vocab-ui-regression-guard.js` 使用 Node `crypto` 计算控制脚本的 Git blob SHA 并验证加载器使用匹配版本；以后只改控制器、忘记更新加载地址会在回归检查中失败。首页加载器 URL 继续由现有 `build-learning-runtime.yml` 按脚本 SHA-256 自动更新。

## 53. 2026-11-16 个人画像改为复习阶段口径（用户决定，只改显示）

- **原因**：新词已全部学完（runtime `active_master_pool=exhausted`），复习阶段 2026-11-16 起生效，画像仍按“学新词”显示：“主词库当前待学习 0”、本周“新学 / 近 7 天新词已正式验证”、“新词数量先不自动调整”、“观察中，不影响学习 / 只是建议”都已不准确（11-14 确认的目标已在影响选词）。
- **快照**：`build-vocab-profile.js` 在 `data/vocab-profile.json` 增加 `review_phase {active, activated_at, goals}`：`active` = `review-phase.js` 的 `on()`（雅加达当天）；`goals` 只在生效时计算，是待强化词（active、未退出训练）按 `data/vocab-goals.json` 的分布 `use / fast / recognize / none`（`unsure` 按会用算），`use+recognize+none = needs_reinforcement`。只用于显示，不进入选词、排程、掌握判定。
- **显示**：`active_master_pool=exhausted` 时“当前待学习”显示“已学完 · 新词（现在是复习阶段）”。复习阶段生效时「本周」改为：本周课程复习到的词（`DAILY_VOCAB_DB.lesson_occurrences` 中晚于 `first_seen` 的本周出现）、本周新增确认掌握、待强化近 7 天变化、学过 7 天以上的词的正式测试正确率；课末回想按本周复习到的词统计；反复遗忘和 14 天练习不变。结论句同步；不再显示“新词数量先不自动调整”。能力面板标题去掉“观察中”，折叠标题改为“能力指标与复习目标”，目标一行改为“复习目标已生效”的确认数量，不再加载建议文件。
- **不变**：复习阶段关闭时一切照旧（原测试保留）；首页三层诊断卡、选词、复习规则、掌握判定、存储与同步。`weekly-memory-report.js` 原有字段不变，只新增 `reviewed`。
- **测试/守卫**：`test-weekly-memory-report.js`（复习到的词、次数、回想、7 天以上正确率）、`test-ability-observation.js`（生效时的目标文字、关闭时保持观察口径）、`vocab-ui-regression-guard.js`（exhausted 显示、快照目标总数 = 待强化）、`regression-guard.js` §53。

## 51. 2026-11-16 复习课“先想，后看”（用户决定，只改网页显示）

- **范围**：只对带 `phase` 的复习阶段课程（2026-11-16 起的早晚课）生效；没有 `phase` 的课程（包括所有历史课）显示和以前完全一样。课程 JSON、选词规则、掌握判定、其他训练都不改。
- **词卡**：学过的词（早课 `cycle_vocab`；晚课 `vocab` 里不在 `new_words` 的词）先只显示印尼语和 🔊，点「看答案」才显示意思、例句、词根、展开项，然后点 记得 / 模糊 / 忘了（可以重选）。复习阶段的这些卡片**不再显示「会了」**，历史课程保留原样；词库页仍可单独确认掌握。
- **阅读**：中文默认折起来（「看整段中文」展开）；本课学过的词（加早课 `review_vocab`）带虚线可点，点开在正文下面显示意思并标橙。
- **信号（2026-11-16 晚间纠偏）**：阅读里点开词义**只在本机记录“查看过释义”**，绝不调用 `recordLessonWrong`、不增加答错次数，也不改变掌握状态；暂不接入正式选词排序。只有显式点「忘了」才调用一次 `WeaknessPool.recordLessonWrong`（同一课同一个词最多一次，来源“课程回想”），按现有错词优先复习。记得 / 模糊只记在本机。
- **本机记录**：`localStorage` 键 `indo_recall_first_v1`（按课保存评分、点开过的词、已发信号，保留最近 40 课）。**不能用 `indo_lesson_recall_v1`**：那是课末回忆的数据，会同步、进周报和诊断。
- **CI 修正（用户同意）**：`sync-daily-vocab.yml` 的 preflight 会在 CI 里只读演练已停用的 V4 备用课程，它的早课需要 10 个新词；11-16 新词用完后，目标是早课时这项演练只会失败（main 上同样失败），所有维护 PR 都会变红。复习阶段开启时跳过这项 AM 演练，包括只读演练和“写到临时目录”的演练两步（与已有的 PM 跳过同理）；正式环境 V4 仍停用，其他检查照常跑。课程发布 PR（`lesson-release-*`）本来就不跑 preflight。
- **守卫**：`history-v2.js` 含 `vcRecall`、`data-rc-rate`、`recordLessonWrong`、`indo_recall_first_v1`，且 `RC_STORE` 不是 `indo_lesson_recall_v1`。`regression-guard.js` 还要验证：阅读点击分支不再调用错词接口；「忘了」仍能记错词；复习阶段的 `VC_KNOWN` 为空，历史课程逻辑保持原状。

## 52. 2026-11-16 晚课后半部分精简 + 对话「藏台词」（用户决定）

- **规则**（复习阶段，`data/review-phase.json` 的 `pm_slim.from` = 2026-11-17 起的晚课；之前、开关关闭、早课都不变）：`rewrite` 只 1 个 `kind: "twist"` 且带句子骨架 `frame`（含 `……` 或 `___`），周日另加 `challenge`；`daily_test` 不写 `self_check`；`review` 只 1 步可选 30 秒复述并附 `retell_reference` / `retell_reference_cn`。说明在 `docs/tasks/REVIEW-PHASE.md` 3.1；校验码 `PHASE_PM_SLIM_REWRITE`、`PHASE_PM_SLIM_REVIEW`，`PM_REWRITE_INVALID`（1–2 个）、`PM_SELF_CHECK_INVALID`（不能有）。`review-rotation.js` 的课文文本也算上 `retell_reference`（只有新课程有这个字段）。
- **页面**：`daily-light-test.js` 显示 `frame`（「句子骨架」框，在参考答案前）和折叠的「参考复述」；没有这两个字段的课程显示不变，没有 `self_check` 时本来就不显示自检。`history-v2.js` 在带 `phase` 的课程对话下面加「🙈 藏台词」：选一个角色，该角色台词只显示中文，「提示」给开头两个词，「看原句」显示原句和 🔊；只是显示，不记录任何数据。
- **守卫**：校验器含 `PHASE_PM_SLIM_REWRITE` / `PHASE_PM_SLIM_REVIEW`；`review-phase.json` 的 `pm_slim.from` 为 2026-11-17；`history-v2.js` 含 `function dlgPractice(x)` 且对话段落调用它；`daily-light-test.js` 含 `dailyLightFrame` 和 `retell_reference`。


## 54. 2026-11-16 永久删除 V4 备用课程生成（用户决定）

- **范围**：删除 `sync-daily-vocab.yml` 中已停用的 `watch_release_scaffold`、分支 `create` 触发器注释、旧 V4 引擎在正式 PR/Push 的监听路径、V4 只读与隔离写入演练，以及失败 PR 的备用生成提示；删除 `recover-missing-lesson.js` 的 V4 引擎依赖、`LESSON_V4_FALLBACK` 环境开关、6 变体重试和备用替代。
- **仍保留**：08:30/18:05 的既有检查与 Sync、原稿所在 `lesson-release-D-am|pm` 分支检测、同一份原稿的正式 planner 校验与精确两文件补发、常规 lesson_release、失败问题记录和 Pages 触发。无合法原稿时状态 `no_original`；原稿不合法时 `original_invalid`，均不能生成或写入新课。
- **验证**：新的 `test-recover-missing-lesson.js` 覆盖 AM/PM 合法原稿、缺稿、坏稿、原稿错误、已发布、部分发布、双写与脚本 Bash 语法；`regression-guard.js` 在提议代码树禁止 V4 入口、引擎引用和演练恢复。`prototype/lesson-engine/` 的独立历史实验源码不是正式自动发布入口，保留作历史材料。
- **数据不变**：历史课程、课程生成合同、词库、训练状态、弱项池、唯一 daily-vocab writer 与两条既有定时触发时间均不改。本节覆盖此前仅“暂停 V4”、仍为 V4 跑 CI 演练的旧说明。

## 53. 2026-11-17 守卫里的“最新课程”检查按日期套用复习阶段规则（修正 §50 / §52 漏改）

- **事故**：2026-11-17 早课（连载第 1 集，153 词）发布后，Sync daily vocab 失败：`regression-guard.js` 的“最新早课阅读 60–100 词”还是写死的复习阶段长度，没跟 §50 的连载 110–160 词一起改，导致学习池没重建（`runtime lesson_watermark` 停在 11-16 晚课）。同一文件里“最近晚课改写 3–4 个”“最新晚课改写 3–4 个”“self_check 非空”也会让 11-17 晚课（§52 精简版）发布后再次失败。
- **修正**：守卫新增 `STORY(d)`（`review-phase.js` 的 `storyRule`）和 `PSLIM(d)`（`pmSlim`）。最新早课阅读长度按当天规则（连载日用 `story.reading`）；最近 / 最新晚课改写数在精简日为 1–2；精简日要求没有 `self_check`。其他日期的检查不变。
- **以后**：改课程规则时，除了校验器，还要搜 `regression-guard.js` 里对“最新 / 最近课程”的写死数字。

## 54. 2026-11-17 早课后半部分精简（用户决定）

- **规则**（复习阶段，`data/review-phase.json` 的 `am_slim.from` = 2026-11-18 起的早课；之前、开关关闭、晚课都不变）：`output` 必须有带 `……` 的句子骨架 `frame`；`review_cards.recall` 只放 2–6 个 `review_vocab` 里、又不是本课词卡的词；不写 `review_cards.frames` / `apply`；`contrasts` 1–3 组。说明在 `docs/tasks/REVIEW-PHASE.md` 2.2；校验码 `PHASE_AM_SLIM_OUTPUT`、`PHASE_AM_SLIM_REVIEW_CARDS`。`review` 3 条仍必填（作退回内容）。
- **页面**：`history-v2.js` 的主动输出显示「句子骨架」框（在参考答案前）；没有 `frame` 的课程显示不变。复习卡渲染本来就允许缺 frames / apply。
- **按 §53 的教训**：守卫的“最新 / 最近早课”检查里没有写死 recall / frames / apply 的数量，这次不用改；以后改规则仍要先搜一遍。
- **守卫**：校验器含 `PHASE_AM_SLIM_OUTPUT` / `PHASE_AM_SLIM_REVIEW_CARDS`；`review-phase.json` 的 `am_slim.from` 为 2026-11-18；`history-v2.js` 的 `outputHtml` 显示 `o.frame`。

## 55. 2026-11-17 复习阶段的首页加练卡和词汇学习页（用户决定，只改显示）

- **首页加练卡**（`#vocabCoachHome`，`vocab-profile-ui.js` 和 `index.html` 首屏占位）：标题由「今天最该练什么」改为「可选加练」，说明改为「必做是早晚课 · 建议加练 N 个」，按钮「开始加练 →」「查看全部加练 →」，完成提示改为“建议的加练都做过了”。意思是：早课和晚课就是每天的全部任务，三种训练是可选加练，不再显示成未完成的任务。**元素、顺序和首屏预留高度都不变**；调度、到期和记录逻辑不变。`vocab-ui-regression-guard.js` 的对应字符串一起更新。
- **词汇学习页**：「每日学习词汇」（`daily`）默认打开「待掌握」（模糊 / 不会）；其他词库照旧打开「未判断」。统计栏第一格由「词库」（总数，状态栏里本来就有）改为可点的「未判断」，三格仍是 3 列：未判断 / 已掌握 / 待掌握。
- **英文释义默认隐藏**：`index.html` 早期 CSS `#vocab:not(.showEn) .vocabUnifiedEn{display:none!important}`（比翻卡脚本的 `!important` 更具体）；工具栏「显示英文 / 隐藏英文」切换，不记住选择。选择题选项仍按“中文优先、没有中文才用英文”。
- **守卫**：首页卡和占位使用「可选加练」；`vocab-controller` 含 `DEFAULT_VIEW={daily:'review'}` 和 `showUncheckedWords`；`index.html` 含英文隐藏规则和切换按钮。

## 56. 2026-11-17 复习词卡成组、日常说法、藏台词精简版（用户决定）

- **词卡成组**（早课复习循环，`review-rotation.js`）：`review_cycle.groups` 最多 2 组（同词根 `same_root` 优先，再到形近 `look_alike`：字母相同顺序不同，或 5 个字母以上只差一个字母；多词短语不算）。只拿 `stale` 填充词换搭档，**`weak` 词从不被换掉**；组员在 `cycle_words` 里相邻；新增 `group` 标签。近义 / 反义由生成时补 1 对（`REVIEW-PHASE.md` 2.3），每组在辨析里讲清。修过的坑：遍历快照时已被换掉的词不能再当锚点，一个词不能和自己成组（`kindOf` 对相同词返回 null）。
- **日常说法**（`LESSON-QUALITY.md` 7e，早晚课）：课文用印尼人日常说法、正式词首次出现放括号（`di-upload (diunggah)`）；词卡可选 `everyday`，网页显示「日常常说」，复习卡盖住时一起隐藏；校验 `VOCAB_EVERYDAY_INVALID`。
- **藏台词精简版**（晚课，`pm_practice.from` = 2026-11-18）：`dialogue.practice {role, lines}`，4–6 句、每句 ≤12 词、角色 ≥2 句、照抄原句不超过一半；校验 `PHASE_PM_PRACTICE`。网页有精简版就只用它（只给该角色一个按钮）；旧课程退回原对话，但每个角色最多 5 句、每句只带前一句作上下文。
- **按 §53 搜过写死的数字**：守卫的“最新晚课对话”只检查 `dialogue.lines`，新字段不影响。
- **守卫**：`review-rotation.js` 输出 `groups:groupsOut`；校验器含 `PHASE_PM_PRACTICE` / `VOCAB_EVERYDAY_INVALID`；`review-phase.json` 的 `pm_practice.from` 为 2026-11-18；`history-v2.js` 含 `x.dialogue.practice` 和 `vcEveryday`。


## 57. 2026-11-17 早课小测「中文 → 选印尼语」（用户决定，2026-11-18 早课起）

- **规则**（复习阶段，`data/review-phase.json` 的 `am_zh2id.from` = 2026-11-18 起的早课；之前、开关关闭、晚课都不变）：`quiz` 仍 3 题，其中恰好 2 题 `kind: "zh2id"`：中文 `question`、4 个印尼语整句选项（每个错项与正确句子词重合 ≥40%，只差一个点）、`target`（本课词卡词或 `review_vocab`，原样出现在正确句子里，2 题不同）、`point`、中文 `explain`。说明在 `docs/tasks/REVIEW-PHASE.md` 2.5；校验码 `PHASE_AM_ZH2ID_COUNT`、`PHASE_AM_ZH2ID_INVALID`、`PHASE_AM_ZH2ID_EASY`。
- **“至少一题考复习词”**：开关开启时，`target` 在 `review_vocab` 里的 zh2id 题也算（校验器 `AM_REVIEW_QUIZ_MISSING`，守卫“最近 / 最新早课”两处检查用 `AZH(d)` 按日期套用——按 §53 的教训一起改）。其他日期的检查不变。
- **页面**（`history-v2.js` 的 `zhQuizHtml`）：先显示中文和提示，点「看选项」才出现选项；答完显示考点和 🔊。答错时 `rcSignal` 对 `target` 记一次课程错词（同一课同一个词最多一次，存 `indo_recall_first_v1` 的 `sig`，来源“课程小测”），不改掌握；答对不记录。没有 `kind` 的小测题显示和以前完全一样。
- **守卫**：`review-phase.json` 的 `am_zh2id.from` 为 2026-11-18；校验器含三个校验码；`history-v2.js` 含 `function zhQuizHtml` 和 `window.zqAfter`，且 `quizHtml` 遇到 `kind==='zh2id'` 才走新渲染。

## 2026-11-18：双语书籍（新增模块）

- 「其他学习工具」新增第 6 张「双语书籍」，静态首屏布局仍由 `data/daily-width-fix.css` 负责，JS 顺序与其一致，不影响原有五张工具卡与训练快捷入口。
- 新书架入口是 `books/index.html`；桌面端每行 4 本，中屏 2 本，手机 1 本，只有已经导入内容的书才可标为可读。
- 《Seporsi Mie Ayam Sebelum Mati》是受版权保护的现代小说。公开页面只展示开头短节选，不能把用户的完整 PDF、全章或全书作为 GitHub Pages 公共静态资源。完整版第一章的双语 JSON 由用户在浏览器本地选择导入（只保存于 localStorage），不上传到服务器。
- 不修改 AM/PM 课程、泛读、词库和弱项同步逻辑。

## 2026-11-18：泛读真实新闻题材多元化（用户决定，2026-11-19 起）

- **问题**：最近连续选出公共图书馆、政府平价市场、就业培训、公共交通设施等题材，即使标题和类别不同，阅读感受仍像政府公共信息，缺少娱乐、经济、社会生活、有趣或严肃事件。
- **选题来源**：继续使用 `source_date` 在当天或之前 0–3 天内、来源真实可核的印尼新闻；扩大到娱乐与人物、经济与商业、社会热点、科技与互联网、体育与赛事、趣闻与奇事，同时保留生活、消费、健康、交通、公共服务等既有类别。真正发生的搞笑事件和严肃社会经济新闻均可，不能编造、传未经核实的八卦或以伤亡暴力细节作噱头。
- **选题流程**：每篇先跨至少 3 个主类粗选 4–6 条新闻；回看最近 7 篇标题/类别，优先避开最近 3 篇重复主类，避免连续政府公文、交通或基础设施新闻，最近 6 篇尽量覆盖 4 种主类（软目标，重大真实新闻可例外）。先考虑新闻是否值得读、自然适合 A2+→B1，再从只读候选名单中自然嵌入弱词；不要因塞弱词而选择一成不变的政府报道。
- **唯一来源**：`docs/tasks/EXTENSIVE-READING.md` §三、§五与 `data/learning-pool-rules.json` 的 `review_rotation.extensive_reading_recurrence.topic_selection`。回归守卫只验证配置和说明书包含必要类别及多样性要求，不新增新闻分类运行时代码、不阻断合法编辑判断。
- **绝对不变**：原来的新闻真实与时效要求、160–220 词、4 段中印逐段对应、12–16 个弱词（至少 4 个 focus）、日常短对话、只读复现、现有 `extensive_reading_release`、独立候选 PR/归档和任务调度频率均不动。修改只影响以后新生成的泛读，不重写已发布历史。

- 2026-11-18 阅读器后续：支持本地导入 `indo-bilingual-book-v1` 全12章节，每章通过 `paragraphs` 的 `idn`、`zh` 逐段展示；兼容原有第一章 JSON。章节选择、上一章下一章、逐章进度、字号和护眼配色只作用于书籍模块。
- 新版 Chrome 桌面可由用户点击后启用内置 `Translator` 进行**设备端机器初译**，首次可下载语言包；机器初译要明显标注且允许本地编辑，不得与人工校对混淆。缺少此 API 时明确提示，不向远端第三方翻译 API 发送小说全文。
- 用户私有原文和译文只在浏览器 localStorage 中保存并可导出，公开 GitHub Pages 不提交整本原著。


## 2026-11-19：私人小说 12 章校对版加密阅读

- 用户上传《Seporsi Mie Ayam Sebelum Mati》12章 Claude 校对版（保留全部 1,407 个原始段落编号、原文、对应中译与校注；约700段含校注，其中213段标识原文提取问题）。这是用户个人学习稿，并非出版社官方译文。
- GitHub Pages 为公开静态站点，禁止提交小说明文、中文全文、完整明文 JSON 或用于解密的私人密钥。书籍内容仅以 `books/private/seporsi-claude-v1.enc.json` 的 AES-256-GCM 密文发布，PBKDF2-SHA256 250000 次派生、随机盐和 IV；用户单独持有密钥。
- `books/index.html` 使用浏览器 WebCrypto + gzip DecompressionStream 仅在本地解密。首次解锁后可选记住本浏览器，下次无需文件导入；未解锁时不能显示完整正文。阅读器继续支持章节切换、朗读、显示/隐藏中译、可折叠校注、个人译文修订、导出本机文件、字号和进度。
- 严禁把解锁密钥、用户书籍原文、校对中文原稿或个人导出文件写入代码/测试日志/GitHub 仓库或 PR 描述。任何版本的书籍更新必须重新加密，并提供单独的密钥交付方式。
- 回归守卫若发现加密文件，必须验证密文格式且不会包含明文；未发现时继续兼容之前的只可本地导入的书架基线，避免旧 main 基线模拟错误。
- Claude 校注属于语言/校对意见，并不保证 OCR 错误已按纸书全部纠正；阅读页应明确提示，不得称为“官方定稿”或“完美无误”。


## 2026-11-19：双语书籍划词翻译

- 新增 `books/selection-translate.js`，只在 `books/index.html` 里加载，不触碰首页、每日课文的 `data/reading-word-lookup.js`、课程逻辑或弱项同步。
- 只监听书籍阅读器中 `#readerPage #paragraphs .idText` 的用户选中文字；桌面鼠标选中和手机长按选择都可唤起可关闭的轻量浮窗。中文段落、校注、输入框的选择不会触发。
- 精选词汇 `READING_AIDS` 和既有 `data/vocab-data.js` 中的公用977词优先本地查词；仅首次使用时惰性加载词库；解释不是完整段落的机译。
- 单词/短语可通过浏览器内置 Translator API 本机翻译（印尼语→中文）；不支持时显示明确提示。MyMemory 在线翻译必须由用户**点击“在线翻译”**触发，且只提交用户选中的文字（最长400字符），不得自动上传小说全文或解锁密钥。
- 翻译只作用于弹窗，不覆盖已校对中文、不变更加密书库 JSON、段落编号、原文和用户阅读进度；不把在线机译标注为人工校对。
- 对旧版 main 的回归基线模拟（`GUARD_BASELINE_TREE=1`）跳过新选词模块断言；正常 PR 的回归检查必须包含脚本语法、作用域、解密隔离及在线翻译用户点击触发。

## 58. 2026-11-19 高频句子 / 情景对话 划词翻译（2026-11-19，用户要求）

- 早课「高频句子」每一句、晚课「情景对话」每一行都带 `.dfSentId`；划词弹窗和阅读一样：显示中文释义，可「＋ 加入陌生词」。
- `data/reading-word-lookup.js` 用同一个 `LOOKUP_SCOPE`（阅读 + `#daily .dfSentId`）做触发判断和取例句；例句只取这一句，去掉 🔊。
- 来源标注：高频句子记「每日学习高频句子」，对话记「每日学习对话」，阅读仍是「每日学习阅读」。
- 藏台词练习（`.dlgP`）不在范围内，避免划词时提前看到答案。


## 2026-11-19：书籍划词译文错误修正

- 故障复现：选中 `seperti` 后使用在线翻译，MyMemory 曾返回完全不相关的中文“高卡路里食品不好”。这是书籍 `books/selection-translate.js` 的旧在线翻译服务输出，并非 Claude 的章节校对译文。
- 书籍划词加入 119 项基础词、语法连接词和口语表达的固定本地词义（优先于站点 977 词列表），例如 `seperti` = “像；如同；和……一样；例如”，`sepertinya` = “似乎；看来；好像”。需注意多义词仍要结合上下文，不允许用词典词义硬替代已校对的整句译文。
- 移除 MyMemory 在线接口，不再从它返回翻译。仅在用户主动点击“Google 在线翻译”时调用与 `data/reading-word-lookup.js` 相同的 Google 印尼语→简体中文接口，解析返回片段并验证至少包含中文。接口不可用时明确提示，不自动回退到 MyMemory。
- 若已找到本地词义，Google 在线机译只能作为额外参考，以“本地词义（优先）”标出，不能覆盖已核对的词义。在线翻译只传被选中的不超过 400 字符，禁止发送整章、解锁口令或校对原稿全文。
- `books/index.html` 的书籍划词脚本加版本号使旧浏览器缓存失效；其他阅读模块、原文、章节、已校对译文和私密加密书库均不修改。守卫同时检查 `seperti` 固定释义、旧 MyMemory 接口彻底移除和脚本版本更新。

## 2026-11-19：小说划词翻译自动回退（用户新决定，覆盖此前手动点击规则）

- 用户明确要求：小说划词时不必手工点击“Google 在线翻译”。先从本章词表、119+ 高频本地词义、977 主词库查询；全部未命中时，直接自动请求与早晚课同源的 Google 印尼语→中文接口，显示机器译文及来源。此前 §「双语书籍划词翻译」与 §「书籍划词译文错误修正」中关于在线翻译必须用户点击的要求，**仅作为历史记录，不再约束小说划词回退**。
- 请求仅携带当前由用户明确选中的印尼语片段（最多 400 字符）；不读取或上传原著其他段落、解锁密钥、整章、用户个人编辑。旧版 MyMemory 继续禁用。
- 弹窗的本地词义立即显示；如果本地词库没有释义，先显示查词中，等主词库惰性加载完成仍未命中时自动翻译。不对已成功命中的本地词义自动机译或覆盖。
- 手动 Google 按钮作为人工重试/主动额外对照选项继续保留；自动网络失败显示明确错误和可重试提示，不伪装成已校对的中文翻译。
- 选词变化、弹窗关闭或旧查询完成后，过时的回调不得更新新弹窗或发起过时查询；沿用 `seq` / `changed()` 检查。
- 新增 `sesuatu` 常用词释义“某件事、某个东西、某种事物”，附语境示例。阅读器版本号更新以清除旧浏览器缓存。只改书籍翻译，不改 AM/PM 查词及弱项存储。

## 59. 2026-11-19 划词「加入陌生词」的机器释义被课程释义替换（用户报告 keripik = 筹码）

- **原因**：11-18 早课阅读里划词把 keripik 加入陌生词时，课程还没教过这个词，只能用单词机翻（Google 把 keripik→chips→筹码）。晚课正式教了「脆片；薯片」，但弱项池记录仍保留机翻，自动训练优先用弱项池的 cn。
- **修复**：`reading-word-lookup.js` 的 `repairMachineMeanings()` 在每台设备启动时运行：凡是 `manual_unknown`（含已归档的 reason_history）的记录，只要课程词库 `DAILY_VOCAB_DB` 或主词库 `MASTER_VOCAB_OBJECTS` 有同一个词的人工释义且不同，就用人工释义（cn / en / root / root_cn）替换，同时更新 `indo_unknown_words`。幂等；不碰其他来源的记录；不用 `UNFAMILIAR_VOCAB_DB`（它可能就是弱项池的镜像）。
- 当时同步快照里 29 个划词陌生词中有 27 个会被替换，明显错的有 keripik（筹码）、bekal（规定）、merayu（勾引）、laku（需求旺盛）、senam（锻炼）。


## 2026-11-19：书籍划词弹窗精简（用户决定）

- 仅精简 `books/selection-translate.js` 的弹窗，不修改早晚课词汇工具、小说正文、校注、私人加密内容、学习状态和课程。
- 默认只显示选中的印尼语、中文释义、简短来源（「词库释义」或「Google 机译」）、朗读、复制和关闭；取消冗长的标题、数据传送说明、专门的“本机翻译”及“Google 在线翻译”按钮。
- 保留词库优先与找不到时自动 Google 查询，仍然只发送当前选中文字、不发送整章及密钥。自动翻译失败时才显示「重试翻译」按钮，不主动弹出错误堆栈或隐私长说明；机器翻译结果仍须标示来源。
- `sepotong` 新增本地多义项「一块；一片；一段」，举例说明 `sepotong kue`；不需要为普通词硬套单一中文义。
- 手机宽度自适应，弹窗缩窄并降低信息密度。脚本地址版本由 `select3` 提到 `select4` 避免浏览器缓存；正常回归必须检查精简元素和失败重试，旧 main 基线模拟保持跳过新断言。

## 2026-11-19：双语书籍阅读书签 / 上次阅读位置

- 仅在 `books/index.html` 增加书签，保留 12 章加密阅读、逐段印中对照、校注、朗读、现有划词翻译与章节进度；不修改每日早晚课、词库或 `data/learning-pool-rules.json`。
- 读者滚动阅读时，按当前可见段落保存 `{chapter,index,ref}` 到 `indo-books-seporsi-last-read-v1`；**首次加载、章节路由切换、渲染重置和编程式书签跳转不得自动覆盖**此前记录。只在真正的滚动输入后更新；用户不滚动的情况下可手动设书签。
- 每段增加可切换的「🔖 书签」按钮，单独使用 `indo-books-seporsi-bookmark-v1` 保存手动书签；同一时刻仅保留一个手动书签，二次点击取消，自动上次阅读位置不受影响。
- 书架卡片显示「上次阅读：第 N 章 · 第 M 段」，点击「继续阅读」后在解锁状态下准确跳到对应原文；未解锁时保留待跳转目标，解锁成功后再执行。阅读页顶部同时提供「继续上次阅读」和「跳转书签」入口。
- 本地存储只含章节编号、段落序号与已有段落引用，不存小说明文、中文翻译、密码或其他私人数据；不同浏览器 / 无痕模式 / 清除网站数据不会自动跨设备同步书签。
- 回归守卫仅在现行版本检查书签 DOM、定位逻辑、滚动保护与存储键，历史基线模拟继续保留旧版行为。

## 2026-11-21：主题新词（用户同意）

- 复习阶段新词已全部教完（runtime.new_pool=0）。用户同意按主题周补充场景高频、但没学过的词，如物流周的 resi、ongkir、COD，网店的 garansi（保修）。
- 唯一来源：`data/theme-words.json`（用户确认过的周词表，`approved: true`；用户划掉的词直接删除）。它是和划词陌生词池同级的**小型补充来源**，不改变 977 主词库、BIPA 第二库的数量，`new_pool_formula` / `review_pool_formula` 文字不变。
- `theme-word-pool.js`：已教、已 mastered、属于 977/BIPA 的词自动跳过；某周词表在 `lesson_watermark ≥ 开始日前一天 18:00`（上周日晚课发布、Sync 重算后）才生效，所以周日晚课仍按旧 runtime 校验；每次只把下 `per_lesson`=2 个未教词放进 `new_pool` 并归为 dont。早课在复习循环里教这 2 个、其余是循环词；Sync 重算后晚课拿到下 2 个，`new = min(可用, pm_new 上限)` 正好是 2。没教完的词顺延到下周、排在新一周的词前面。
- 教过、没有 weakness 记录的主题词以 priority 2 追加进 `review_pool`（最多 40 个，最久没出现的在前），同时从 legacy 未验证池里排除，不计入 `review_pool_total_full` 等 A ∩ D 统计（词汇画像校验不变）；有了 weakness 记录后完全按原规则，mastered 不再出现。
- 构建工作流在 `data/theme-words.json`、`theme-word-pool.js`、`test-theme-word-pool.js` 变化时重算 runtime；回归守卫跑 `test-theme-word-pool.js`。下周词表由每周日上午的定时任务按 `docs/tasks/THEME-WORDS.md` 起草、推送给用户确认，不新增 workflow。

## 2026-11-22：周日「本周小测」标出来 + 加量（用户决定）

- 问题：周日晚课其实已经有本周小测（`daily_test.week_words`）和开口挑战（`rewrite` 里 `kind: "challenge"`），但网页把小测显示成普通的「当日小测」、挑战题混在「主动改写」里，用户看不出当天是测验。
- **网页**（`daily-light-test.js`）：复习阶段 `phase.day_role = weekly_test` 且有 `week_words` 时，小测标题改为「📝 本周小测」，下面列出本周考的词；`kind: "challenge"` 的题从「主动改写」里拿出来，单独成「🎤 开口挑战」一节，按 `functions` 从 `data/themes.json` 显示三步顺序（如 说明问题 → 解释原因 → 提出办法）。其他晚课显示不变。
- **题量**：`data/review-phase.json` 的 `weekly_test_size`（from 2026-11-29）：周日晚课小测 4 选择 + 3 填空 + 2 排序 = 9 题；`review-phase.js` 的 `pmTestShape()` 统一给出题型数，校验器 `PM_TEST_SCHEMA`、守卫的历史 / 近期 / 最新晚课检查都改用它。2026-11-22 及之前的周日、其他所有晚课仍是 3 + 2 + 1。

## 2026-11-30：自动训练改成一题接一题、全程点选（用户看过演示后同意）

- **起因**：用户觉得第 3 关「主动表达」（自己写一句 + 勾选自我确认，系统只查词有没有出现）和第 4 关「延迟验证」（打字、一字不差）练得一般；看过演示页后说「你修改吧」。
- **流程**（`data/automation-training.js`）：每轮仍最多 8 词、仍由 `VocabStudyCoach.candidates('auto')` 选词，但一次只显示一张卡，顶部进度条；作答后点「继续 →」。本轮答错的词在最后以「回炉」卡再练一次——回炉卡 `data-retry="1"`，`finishCard` 遇到它**不调用 `record()`**，不改阶段、到期、掌握、事件。全部做完显示小结（升关 / 掌握 / 回炉 / 顽固词）和「继续到期训练」。计划和结果仍存 `indo_automation_training_plan_v1`，刷新后从下一张未答卡继续；回炉队列只在内存里。
- **第 1 关**：仍是看中文四选一。5 秒内选对（`direct`）= **熟词快车道**：直接进入第 3 关，`fast_track=true`；慢一点仍进第 2 关。
- **第 2 关**：挖空句是这个词自己的例句时，提示改为整句中文翻译（去掉含拉丁字母的括号注释，避免泄露答案），不再直接给词义；其他句子仍给词义。
- **第 3 关「点词拼句子」**：用例句 + `example_cn`，打乱成最多 8 块（长句合并相邻短词），另混一个用不上的词。系统判对错；第一次错标出从第几块开始不对，可再试一次。一次对 = `right` → 第 4 关；第二次才对 = `hinted`，留在第 3 关，20 小时后再拼；两次都错或「不知道」= `fail`。没有可用例句时改为句子选词，仍记第 3 关。`record()` 对 `self_checked` 的旧处理保留以兼容历史数据。
- **第 4 关「先想再选」**：先只显示中文，点「想好了」才出四个选项并开始 3 秒计时。3 秒内选对 = `right`，跨日验证 +1；选对但超过 3 秒 = `hinted`（模糊）：留在第 4 关、`verify_streak` 不变、24 小时后再验证；选错 / 想不起来 = `fail`。
- **掌握线**：快车道词 2 次跨日验证即 `stable`，其余仍 3 次（间隔 2/4/7 天不变）；任何失败都清除 `fast_track`。stable 后清除弱项原因、转 mastered 的规则不变。上文「主动掌握 = 三次跨日打字回忆」从此指「三次（快车道两次）跨日限时回想」。
- **打字**只剩兜底：某个词凑不出 2 个干扰项时才出现输入框。
- **守卫**：`vocab-ui-regression-guard.js` 原来检查第 3 关自我确认（`autoSelfCheck`），改为检查 `buildSentence` 与 `data-retry`；`test-cross-module-training.js` 新增快车道、两次稳定、第 4 关模糊不计数、第 3 关第二次拼对不升级、失败清除快车道、进度行「跨日验证 x/2 · 快车道」。

## 60. 2026-12-01 晚课减量：只围着一段对话练（用户决定，2026-12-02 晚课起）

- **起因**：用户觉得晚课时间太长、容易不集中。复查 11-24 至 12-01 的 8 节晚课：文字量约为早课的 1.7 倍（12-01 晚课约 1.7 万字，早课约 1.2 万字），8 张厚词卡、和对话重复的 110 词阅读、三次开口练习、6 道长解析小测；约三分之一的词卡词只在阅读里出现。用户先后确认去掉阅读、去掉复述（复述挪到周日），最后说「那你修改吧」。
- **规则**（复习阶段，`data/review-phase.json` 的 `pm_lite.from` = 2026-12-02；之前、开关关闭、早课都不变）：词卡 4–6 张（目标 5），没有应用卡；`formation` / `synonym_note` 各 ≤150 字，`synonym_note` 可为 `""` 但字段保留；`reading` 变成 25–60 词的对话背景并带 `intro: true`；每个词卡词都要在对话台词里出现；对话 8–10 行；转折题 `task` ≤120 字；平时小测 2 选择 + 1 填空 + 1 排序（周日本周小测仍 9 题），`explain` ≤90 字；不写 `review`；自然复现最低 6 个；周日开口挑战改成 `mode: "retell"` 复述本周连载（3–6 个本周词作提示、40–100 词参考复述），不再要求 `functions`。说明在 `docs/tasks/REVIEW-PHASE.md` 3.2 和第四节；校验码 `PHASE_PM_LITE_CARD`、`PHASE_PM_LITE_INTRO`、`PHASE_PM_LITE_DIALOGUE_WORDS`、`PHASE_PM_LITE_TWIST`、`PHASE_PM_LITE_EXPLAIN`、`PHASE_PM_LITE_REVIEW`，周日仍是 `PHASE_WEEKLY_CHALLENGE`。
- **实现**：`review-phase.js` 新增 `pmLite()`；`counts()` 在该日起用 `pm_lite.counts` 覆盖晚课数量，`pmTestShape()` 平时返回 `pm_lite.test`，`recurrenceMin()` 晚课返回 `pm_lite.recurrence_min`。`rank-review-candidates.js` 的复习词数改为 `pm_target − 新词 − min(2, application 上限)`（以前写死减 2，旧日期结果不变），减量日清空 `application_candidates` 并输出 `pm_lite`。
- **页面**：`history-v2.js` 遇到 `reading.intro` 把标题写成「对话背景」、不显示「阅读 1」标签，阅读框本身不变；`daily-light-test.js` 的开口挑战遇到 `mode: "retell"` 显示「复述本周连载」和提示词。没有 `review` 的课程本来就不显示复盘。旧课程显示不变。`index.html` 两个脚本的缓存哈希已更新。
- **按 §53 搜过写死的数字**：守卫的“最近晚课”复盘检查、“最新晚课” synonym_note 非空、阅读 80–120 词、复盘结构四处改为按日期套用 `PLITE(d)`；词卡数、分组数、对话行数、小测题型本来就走 `PC(d)` / `PTS(d)`，自动跟随。
- **不变**：早课、`learning-pool-rules.json` 的基础合同、词库与资格公式、冷却轮换、藏台词精简版、转折题 `frame`、不写 self_check、主题新词、周日 9 题。
- **守卫 / 测试**：`test-review-phase.js` 新增 4 项（合格样例、每条规则各自报错、生效日前不变、周日复述挑战）；守卫检查上述校验码、`pm_lite.from`、排序脚本跟随、两处页面文字。

## 61. 2026-12-02 主题词先教后用（用户同意「你改吧」）

- **起因**：用户看 12-02 早课发现 domisili、loket 前几天课里已经出现，今天才上词卡。复查政府办事周：11-30 早课的连载、例句、词卡辨析就用了 pas foto、KK、surat pengantar、kelurahan、domisili 等 5 个还没教的主题词；词卡按 `theme-words.json` 的顺序每节放 2 个，课文却按剧情随便用，没有规则拦。（mendengarkan 是学过的词今天回来复习，不属于这个问题。）
- **规则**：`theme-words.json` 新增 `teach_first_from: "2026-12-02"`。从这天起（复习阶段、课程日期落在某个已批准主题周内），该周还没教过的主题词不能出现在课程 JSON 的任何字符串里（`phase` 除外）；“教过” = 本周更早课程的词卡、本课词卡、18:00 课还算当天 08:00 的词卡。校验码 `THEME_WORD_NOT_TAUGHT_YET`。生成前用 `node .github/scripts/theme-word-pool.js --date D --session S` 看 `taught` / `not_yet_taught`（只读 CLI）。
- **顺序**：政府办事周剩下的词调成 formulir、surat kuasa（这两个已经在 11-30 晚课课文里出现过，先补上）→ nomor antrean、stempel、coret、calo；runtime 仍按列表顺序每节放 2 个（`theme-word-pool.js` 的放出逻辑不变）。起草任务 `THEME-WORDS.md` 改为按场景先后排序。
- **实现**：`theme-word-pool.js` 新增 `weekForDate()` 和 CLI；`validate-lesson-candidate.js` 新增可选参数 `themeWords`（不传就读 `data/theme-words.json`）。已发布的 12-02 早课按新规则检查无误；11-30、12-01 的课按新规则会报错，但它们早于生效日，不受影响。
- **守卫 / 测试**：`test-review-phase.js` 新增 1 项（课文、词卡注释里的未教主题词报错；本周教过、当天早课教过、本课词卡、生效日前、非本周都不报）；`test-theme-word-pool.js` 新增 `weekForDate` 1 项；守卫检查校验码、`teach_first_from`、CLI。

## 62. 2026-12-03 早课减负 + 早晚课分工（用户决定「改吧」）

- **起因**：用户觉得早晚课太像，一天做两遍容易累。讨论后定下：早课「读别人的故事、认词」，晚课「自己开口用」。早课结构不动（连载、5 个复习词例句、复习卡都保留；用户确认 5 句不砍），只减写得太满的部分。
- **早课（`am_lite.from` = 2026-12-04）**：词卡 `formation` / `synonym_note` 各 ≤150 字，`synonym_note` 可为 `""`（字段保留），校验码 `PHASE_AM_LITE_CARD`；主动输出参考答案正好 3 句、骨架 2–3 个空、`task` ≤100 字，校验码 `PHASE_AM_LITE_OUTPUT`。12-03 早课按新规则会报这两条（6 张卡都超长、4 空 4 句），但它早于生效日。
- **晚课（`pm_lite.am_pattern_from` = 2026-12-03）**：2 个重点句型里至少 1 个原样用当天早课的句型，校验码 `PHASE_PM_SHARE_AM_PATTERN`（12-02 晚课按新规则会报，早于生效日）；不重演早课连载的同一件事和人物（只写在 `REVIEW-PHASE.md` 3.2 第 9 条，没有自动校验）。
- **实现**：`review-phase.js` 新增 `amLite()`，`pmLite()` 多返回 `am_pattern_from`；守卫的“最新早课 synonym_note 非空”改为按日期套用 `ALITE(d)`。
- **守卫 / 测试**：`test-review-phase.js` 新增 2 项；守卫检查三个校验码和两个生效日。

## 63. 2026-12-07 全站检查后的显示修复（用户决定「你先做能修改的」）

- **起因**：用户请 Claude 以学习者身份检查网站。只修不涉及课程合同、选词和任务的显示问题。
- **晚课没发布时说清楚**：首页点「打开晚间学习」时，外层包装（`daily-ui-polish.js` 的 `installDailyFallback`）会退回到最近一节，但页面没有任何提示，容易把昨天的晚课当成今天的。现在包装把请求日期放进 `window.__dailyRequested`，`history-v2.js` 的 `openDaily` 读取后清空；显示的日期和请求日期不同时，在日期导航下面加一行 `fallbackNotice`（"今天（D）的 18:00 晚课还没发布，下面先显示 D' 的 18:00 晚课"）。早课同理。日期选择器里选不存在的日期时也会提示。
- **不再显示内部备注**：`history-v2.js` 不再把课程根字段 `source_note`（"按用户粘贴的原聊天正文恢复……"等迁移说明）渲染到页面；`history_complete===false` / `historical_reconstruction` 的"历史记录不完整"提示保留。课程 JSON 不改。
- **同一天的第二节课**：2026-08-29 早课文件同时含 Day 7 和 `additional_lessons`（Day 8），`history-v2.js` 原先不渲染 `additional_lessons`，Day 8 的内容在网站上看不到。现在在第一节后面接着渲染，标题"同一天的另一节课：…"。
- **日期选择器**：按月 `<optgroup>` 分组、最新在上；`index.json` 行里 `additional_days` 显示成 "Day 7 + 8"；`verified` 不是 `generated_daily_lesson` 的早期迁移课标"早期记录"。上一天/下一天按钮和 Day 编号不变。
- **手机正文变宽**：`index.html` 的 `#dailyBody`、`#readingBody` 原本自己带 `class="loading"`（34px 内边距、居中），内容加载后这个类不会去掉，手机上课文只有约 296px 宽。现在初始提示改为放在里面的 `<div class="loading">`，加载后整块被替换（390px 屏幕上课文约 364px）。泛读页在 `daily-width-fix.css` 加了 ≤520px 的卡片和段落内边距（约 288 → 308px）。桌面端版式不变。
- **文案**：泛读页删去"历史泛读已改为按篇独立保存。"；词根页提示缩成一句；首页泛读卡由"今日短文"改为"真实新闻改写的短文"（泛读现在不是每天都有新篇）。
- **提示里不露答案**：`home-learning-upgrade-v2.js` 新增 `cnPromptWithoutWord(cn, word)`（并挂到 `window`）：中文释义里如果引用了答案词本身（如 bakti = "……常见于 kerja bakti"、BPJS = "国家医保（BPJS Kesehatan）"），去掉含该词的括号或分句；去完为空时把词换成"…"。快速练习的题干和自动训练各关的中文提示都改用它。只影响显示，判分、记录、选项不变。当时 1268 个课程词里有 8 个受影响。
- **缓存版本**：`history-v2.js`、`daily-ui-polish.js` 按 SHA-256 前 12 位更新；其余改动的脚本和 `daily-width-fix.css` 手动改版本号。
- **不变**：课程 JSON 与合同、选词/复习/掌握规则、首页卡片顺序与首屏布局、定时任务、工作流。
- **守卫**：`regression-guard.js` §63 检查上述实现，并用 vm 实测 `cnPromptWithoutWord` 的 5 个例子。

## 64. 2026-12-07 全站检查第二批（用户决定「前 6 你先做了」）

- **早课理解题打乱显示顺序**：11-18 至 12-07 的 20 道早课理解题里，13 道答案在 B、15 道正确项最长。`history-v2.js` 的 `quizHtml` 对非 `zh2id` 题按题目文字算一个固定顺序（`quizOrder`，同一题每次刷新顺序相同），判分仍按 `answer_index`；`explain` 里的 A/B/C/D 由 `quizExplain` 换成显示的字母。课程 JSON 不变。`docs/LESSON-QUALITY.md` §5 新增：正确项要改写、长度相近，错项也用原文里的人和词（生成时照 `options` 原顺序写字母）。
- **快速练习干扰项**：`automation-training.js` 通过 `window.AutomationTraining.pickDistractors` 暴露已有的选词逻辑（同词根、形近、意思相近）；快速练习先用它取 3 个，跳过和答案意思重叠的词（中文实义字重合 ≥2，或同词根且重合 ≥1，例如 mencoba 尝试 / cobain 试试），不够再用原来的随机补齐。判分和记录不变。
- **首页早晚课卡片小字**：早课改为"连载故事 · 词汇 · 句子 · 小测 · 输出"，晚课改为"词汇 · 情景对话 · 改写 · 小测"（复习阶段的实际内容）。
- **术语白话**：主动提取 → 看中文说（印尼语），延迟验证 → 隔天再测，跨日验证 → 隔天验证，视觉识别 → 看词认意思，听觉识别 → 听音认意思，到期词 / 剩余到期 / 当前到期 → 该复习的词 / 还要复习 / 该复习，未判断 → 还没测过。只改显示文字；`test-cross-module-training.js` 和守卫里对进度文字的断言同步改。
- **词卡按钮**：词汇学习的翻卡下面只露出 会了 / 模糊 / 不会；"太冷门 / 太简单 + 不再训练"收进 `<details>` 的「更多」。已退出训练时的「恢复训练」仍直接显示。加载器 `vocab-memory-feedback.js` 里的控制器版本按 Git blob SHA 更新（§52），渲染器版本手动更新。
- **快速练习轮到久没复习的词**：学习健康报告显示 840 个在复习的词里有 443 个超过 30 天没进早晚课核心复习。`vocab-study-coach.js` 新增 `STALE={quick:{cap:4,days:30}}`：快速练习第一页（10 题）最多留 4 个位置给"已到练习时间、还没稳定、距上次在课程里出现（daily-vocab `last_seen`）≥30 天"的词，最久的优先；第一页至少留 4 个位置给分数最高的词（答错、弱词）；新词通道（§23）照旧，两者合计不超过 6。到期、间隔、计分、掌握判定都不变；自动训练和听词不受影响。测试在 `test-vocab-study-coach.js`。
- **不变**：课程 JSON 与合同、选词/复习/掌握规则、定时任务、工作流、首页卡片顺序与首屏布局。
- **守卫**：`regression-guard.js` §64 检查以上实现，并运行 `test-vocab-study-coach.js`。

## 65. 2026-12-07 手机首页精简（用户决定「只改手机，电脑不改」）

- **范围**：只在 `index.html` 首页内联样式末尾加一段 `@media(max-width:760px)`；宽度 761px 以上（电脑、平板横屏）首页和以前逐像素一样（1440 / 1024 / 800 宽截图与 main 比对无差别）。没有移动 DOM、没有新脚本，全部是首屏 CSS（§E）。
- **手机上的顺序**：`#home` 在 active 时改成纵向 flex，`.homeLearningGrid` 用 `display:contents`，再用 `order` 排成：今日学习 → 可选加练 → 听词 / 快速练习 / 自动训练三个小按钮一行（只留图标和名字）→ 个人词汇画像一行（只留标题行和打开按钮，其余内容在手机首页隐藏，点进去仍是完整详情页）→「其他学习工具」6 个小方块每行 3 个（隐藏说明和标签，顺序仍按 §F）。390px 宽首页从约 2020px 变成约 1060px。
- **首屏预留高度**：画像一行在 >380px 宽预留 66px、≤380px 预留 84px；可选加练卡在 329–400px 宽预留 217px（实测填充后高度，修掉原有的 8px 跳动）。320–760px 各宽度实测加载前后「其他学习工具」标题位置不变。
- **保留**：原来按宽度写的首屏规则（§F、2026-10-25 的预留高度）仍在文件里，手机上被后面这段覆盖；练习入口、选词、计分、页面功能都不变。三个按钮上没有加"该复习数量"：三次统计要约 190ms（桌面 Chrome），手机首页会变慢，所以不做。
- **守卫**：`regression-guard.js` §65 检查这段规则只在 ≤760px、顺序、预留高度和画像保留项。

## 66. 2026-12-07 全站检查第三批（用户决定「除了 6 不改，其他都修改」）

- **听词选项**：`listening-word-training.js` 的 `choicesFor` 先从发音最接近的词（已有的 `soundSimilarity`，≥0.45）里取最多 2 个当错项，再随机补齐；和答案意思重叠（中文实义字重合 ≥2）的词跳过。判分、记录、出题顺序不变。
- **晚课对话中文折起**：`history-v2.js` 的对话区包在 `.dlgFold` 里，中文默认隐藏；每句右上角「中」只展开那一句，顶部「显示全部中文 / 收起全部中文」切换整段。印尼语行仍是 `.dfSentId`（划词查义不受影响，「中」按钮不在句子文字里）。适用于所有带对话的课程；藏台词练习不变。
- **课程页目录**：每节课右下角固定一个「目录」按钮，点开时现取页面上所有小节标题（包括 `daily-light-test.js` 后加的改写、开口挑战、小测），点一项平滑滚到那一节，第一项是「回到顶部」。只在课程页显示；不改首屏布局。
- **开发遗留**：10-02 早课的两个标签改为「正式早课 / 同日加课」，说明改成一句白话；画像页的“快照”说法改成“记录”。`vocab-ui-regression-guard.js` 对应断言接受新旧两种写法。
- **“我学完了”跨设备同步**：`training-sync-client.js` 读写本机 `done_YYYY-MM-DD_am|pm`，Worker 的 `/training` 新增 `done` 一项（`TRAIN_FIELDS.done='at'`，`loadTraining` 返回 `modes.done` 表示支持）。只在 Worker 返回 `modes.done` 后才上传；拉取时只“加上已完成”，加了就调用 `updateHome()` 并发 `lesson-done-synced`。**需要用户在 Cloudflare 重新部署一次 Worker**（步骤见 `cloudflare/WEAKNESS_SYNC_SETUP.md` 2026-12-07），部署前网站行为不变。测试在 `test-training-sync.js`（两台模拟设备）。
- **不变**：课程 JSON 与合同、选词/复习/掌握规则、定时任务、工作流、首页布局。
- **守卫**：`regression-guard.js` §66。

## 2026-12-10 首页性能整理（第二批）

- 首页只创建可见的六张工具卡，快捷训练入口仍在 HTML 中。保留旧隐藏样式作为缓存兼容；不再重复创建工具卡，只补装导航条。
- 课程 JSON 在同一页面内合并短时间内的相同请求（10 秒、最多 16 条），每个消费者独立 JSON.parse；失败移除缓存。当天课程与发布索引继续带时间戳，历史及其他固定请求使用稳定 URL 并要求 HTTP 重新验证。
- 画像历史使用一个页面内共享请求，失败可重试；泛读当前正文与目录并行刷新；单段提示词共享已学映射与本机记忆；陌生词修复先建立正式词义索引，在启动及词库控制器就绪时合并触发；听词初始化只执行一次。
- 不改选词、记录、同步、课程发布或布局。保留历史专属功能和深讲功能。本次未改变每日词库生成或全站加载架构。

## 2026-12-10 首页性能整理（第三批）

- 泛读正文和历史索引只在进入泛读时加载，初次网络失败且无缓存时可重试。历史深讲模块只在可用讲解的课程里加载；2026-11-10 外部讲解生成暂停后的课程若无内嵌讲解，跳过请求；若恢复外部深讲生成须同步更新截止日期（回归检查覆盖现有讲解文件）。旧带学仍暂停、源文件保留。2026-09-02 晚课专属测试按实际日期加载并注入，不在其他页面建立监听。
- 旧阅读短文档案页的逐篇串行读取改为最多六路并发，同次加载共用一个请求，保留阅读条目实际筛选；历史晚课显示仍按 9 月 16 日分界。旧页尚未建立独立文章目录，因此首次进入仍需读取课程档案，不影响首页。
- 不改课程或训练数据、课程结构、发布规则、同步流程。每日全量词库仍保留原加载方式，避免破坏跨模块学习规则。

## 2026-12-10 早晚课入口加载修复

- 早晚课入口只保留一处课程日期解析；已在目录中的课程直接读取，目录不明确时共用首页尚未完成的索引请求，保留原有同一时段历史回退提示。请求开始即更新正确时段标题；过期或离开课程页的响应不再覆盖正文。目录网络错误不再清空已知课程。课程数据的时段校验失败时显示可重试错误。
- 小测补丁使用主渲染器已经读取的课程对象，不再从旧页面日期推断或重复下载；同日早课标记和挑战附加请求返回后再次检查本次课程是否仍有效。浏览器历史状态仅记录课程日期、时段和是否同日加课，不修改本机学习记录；旧的无课程信息 #daily 链接明确选择早晚课，不猜测时段。


## 2026-12-10 首页轻量化（阶段一：画像与加练入口）

- 用户同意首页不再展示详细统计，进入对应功能再计算。此决定替代 §41/42/55/65 中要求首页渲染画像、建议加练词及旧动态卡预留高度的显示约束；原排序、课程、训练记录与掌握规则不变。
- `index.html` 静态显示可选加练与个人词汇画像入口，保留双列/手机顺序。点击分别打开详情页「今天」和「本周」；建议词、三项复习数量、能力诊断、完整统计、近七天变化与查词均在详情中保留。
- `vocab-profile-ui.js` 仅预建空详情路由；首次进入才请求画像及历史，复用请求，失败可重试，离开详情时不再计算隐藏视图。直接访问详情 hash 与浏览器前进后退仍可初始化。
- 本阶段不移动每日词库、不更改同步或训练模块加载顺序。后续阶段须独立验证后再做。现有数据与课程守卫保持不变。


## 2026-12-10 首页轻量化（阶段二：统一脚本加载器与画像模块）

- `index.html` 保留空画像详情页与静态入口，五个只读画像脚本移入 `<template id="profileModuleScripts">` 惰性清单，不在首页请求或执行。现有 `inject-vocab-profile.js` 仍然原样更新清单中的画像脚本哈希；不更改工作流、词库生成或版本注入机制。
- `data/site-resource-loader.js` 提供单次请求共享、按插入顺序执行与失败重试；画像前四个独立只读模块并行请求，全部成功后加载 UI。入口和历史导航共用加载任务，最新请求标签生效，离开页面不渲染隐藏详情。
- 公共学习证据记录、教练、弱项及同步照常初始化，不因画像未进入而漏记。阶段二不修改完整词库加载方式。新增回归同时验证五文件不在执行区、冷启动不请求、并发复用、失败重试、离开后不渲染及原注入器仍保留惰性清单。


## 2026-12-10 早晚课入口紧急恢复

- 用户实际反馈早晚课无法点击；阶段三错误地让课程等待完整词库与词汇控制器初始化，阶段四又依赖同一就绪链。撤回阶段三、四前端及对应新增测试，保留阶段一、二和原课程入口修复。
- 后续不得让早晚课正文加载依赖词汇控制器初始化。课程、词库数据、学习记录格式、同步协议、发布工作流及定时任务均保持不变。


## 2026-12-10 首页优先可用（新方案第一步）

- 固定六个工具卡直接写在首页 HTML，保留原顺序、样式、入口与动态词数；旧模块脚本只更新数量，不重建卡片。替代原 HOME_MODULES 动态创建约束。
- 课程索引使用原 JSON，先于两个完整词库发出请求。本地完成记录立即显示；未知状态区分正在检查、已确认未生成、索引失败（重试）。
- 首页早晚课点击可在原脚本链加载期间先请求当天正文，并显示明确的加载反馈；原课程渲染器及导航准备好后处理最后一次点击。当天正文不等待索引；只有 HTTP 404 且索引确认缺失才回退同一时段历史课。索引迟到只补日期导航，不重渲染课程或覆盖答题。
- 保留全量词库、训练/同步启动方式、课程数据和发布规则。第二步须另行拆分依赖并实测，不在此 PR 移除任何学习服务。

- 新增独立 Chrome/Chromium 浏览器验收：在仅允许本地读取的测试服务器、临时浏览器配置中，阻塞基础词库和课程索引，实际点击晚课并验证正文先于索引；模拟索引失败与重试，实际点击早晚课，验证 390px 手机布局及本地完成标记。仅前端 PR 触发，不改变发布工作流，不接触真实同步服务。


## 2026-12-10 词库解耦 2.2（公共数据接口）

- SiteResources 新增独立的 ensureDailyVocab / ensureMasterVocab，只读取原始数组；已有数组直接复用，不请求、不启动词汇控制器。缺失时使用首页原版本 URL 重试，各自共享在途请求。原两个词库仍按原顺序加载，不动生成者。
- 原每日例句补全改成幂等函数（每个数组只执行一次）；恢复失败的每日词库时也能补齐，弱项脚本原启动顺序不变。画像打开先确认每日词库可用，不等待主词库或词汇控制器。
- 测试覆盖独立请求、并发复用、失败重试、原数组引用与无控制器依赖；实际 Chromium 使用原词库、实际进入画像。下一批才逐个迁移训练/课程/查词消费者，最后移出首页大文件。现阶段不承诺减少词库流量，不改变计划冻结、课程、训练、同步或发布规则。


## 2026-12-10 词库解耦 2.3（词汇运行时与同步分离）

- 原词汇启动链六个脚本顺序不变，改用共享 SiteResources 加载，并暴露可复用、失败可重试的 ensureVocabRuntime。暂保留原 load 后启动时机，不移动完整词库、不改变控制器内部逻辑。
- 弱项同步从词汇 UI 的 await 链移到独立启动分支；词汇脚本失败不阻止同步脚本请求，反之亦然。同步客户端源代码、存储键、网络接口、Worker 和训练同步均不改动。
- 新增双向失败隔离、运行时并发和重试测试，并扩充 Chromium 真实词汇入口与同步初始化验收。不修改学习计划冻结、选词、掌握规则或发布工作流。

- 同步脚本显式使用独立异步执行，避免浏览器的动态脚本有序执行队列让慢同步阻塞词汇控制器。浏览器验收故意扣住同步脚本响应，词汇界面必须先可进入，随后释放同步请求并验证启动。


## 2026-12-10 词库解耦 2.4a（词卡界面按需加载）

- 纠正术语：`EMBEDDED_DB` 是旧基础词汇库，977 主学习库为三个 `master-vocab-data*.js` 的 `MASTER_VOCAB_DB`/`MASTER_VOCAB_OBJECTS`。二者不是同一词库。为保证查词、陌生词释义修复和弱项数据，原控制器核心及977词仍照常初始化。
- 四个纯词卡界面脚本（统一渲染、BIPA工具栏、UI守卫、翻卡修复）改为进入 vocab 路由才加载，覆盖首页点击、刷新 hash 和历史恢复。保留脚本依赖顺序和原控制器选词、记录、BIPA分级行为；失败提示重试。渲染器同步注册后才让后续守卫捕获，避免原有异步注册竞态。
- Chromium 验收要求首页、早晚课、画像均未请求这四个文件；实际点击词汇学习并翻卡显示释义；原独立同步慢请求测试继续保留。不改变完整词库加载、学习计划、课程、同步或发布规则。


## 2026-12-10 词库解耦 2.4b（泛读和历史短文界面）

- `reading-sync.js` 与 `extensive-reading-history-ui.js` 移入惰性清单。泛读与历史短文通过固定入口分别加载各自 UI，独立请求，失败可重试；快速切走不因迟到脚本打开其他页面。刷新/历史导航可恢复两个阅读路由。
- 泛读仍按原有方式刷新最新正文和档案，使用原词库数组做标注；课内短文仍保留六路并发、原目录和历史时间。首次直接访问历史短文等待目录可用，失败明确重试。泛读迟到响应仅在当前阅读页渲染。
- Chromium 验收前面所有课程、词汇、画像测试不请求阅读界面；实际进入泛读，点击段落中文，直接访问旧历史短文路由。词库、训练、同步和发布规则不动。


## 2026-12-10 词库解耦 2.4c（听词界面）

- 听词 UI JS 放入惰性清单，原首页卡 CSS 保留，因为同时负责首页首屏样式。首页今日答题数只读原本机 `indo_listen_daily_v1`，不遍历每日词库，也不初始化隐藏页历史统计。
- 听词普通入口与指定词入口共用惰性加载器，各自保留原参数；需要每日词库，不等待词汇控制器。失败重试、过期页面请求不覆盖当前练习，hash/历史恢复正常。原统计、答题、间隔、资格、弱项及同步代码不改动。
- 浏览器检查之前全部功能均未请求听词 JS，首页计数仍在，实际点击听词与开始训练出现非空选项。保留已有全部回归检查。


## 2026-12-10 用户决定：取消每日统一加练计划

- 删除首页「可选加练」卡、画像「今天」的每日推荐清单和自动冻结计划；替代 §23/41/42/55/65 以及本日首页优化中关于统一计划、卡片和任务标签的旧要求。
- 保留画像「今天」三项到期/今日已练统计及7天新词覆盖，「本周」「查词」和指定词训练。三种训练各自的候选、轮次、间隔、记录、上限、弱项及课程照旧。`indo_vocab_coach_daily_session_v1` 退役但不清理既有本机记录，不读、不写；其他存储不变。
- 不再因每日统一计划在首页初始化时遍历词库。此批不移动词库；移除完整词库前仍须解除其他消费者依赖。保留真实浏览器测试，并验证首页及画像不生成旧计划。


## 2026-12-11 数据维护前置解耦

- 历史快练补录仍在原启动时机执行，使用与 `WeaknessPool.syncSignals` 相同的历史错词判定条件。无符合条件记录时传空词义表并保留原迁移；有记录时只复制相关词条，合并顺序及字段回退不变。页面完整词义缓存仍只在实际使用时建立，不能将局部映射当成完整缓存。
- 陌生词释义修复先筛选 `manual_unknown`（含历史原因）记录，无目标时直接返回；只为目标词建立正式每日/主学习词义映射，保留最新词义优先、同步事件和本地写入。无修改资格、掌握、训练、课末回想或同步时机。
- 新增 VM 回归验证无目标不读取任何词库、历史错词元数据优先级及陌生词修复过滤与本机记录。该批仍保留原词库脚本标签，下一批迁移实际数据请求。

- 取消加练计划后的运行时构建发现独立词汇 UI 守卫仍有两处旧双卡断言；将其改为实际单画像卡和三训练快捷入口要求。主回归守卫同步执行独立 UI 守卫，避免 PR 通过而主分支构建失败。原工作流保持不变。


## 2026-12-11 词库解耦：资源清单兼容与剩余入口验收

- 公共加载器可从未来的惰性 `vocabBankScripts` 清单读取原版本 URL；当前仍以原有脚本标签优先，不移动词库或改变请求时机。测试验证惰性清单不会自行发请求、单库请求不触发另一库。
- 真实 Chromium 验收增加快速练习的实际选项、自动训练的实际题目和弱项强化入口。为后续独立移除大词库提供必要保护；不改选词、计分、掌握、同步、课程或工作流。


## 2026-12-11 实际词库按需加载（首页零完整词库请求）

- `vocab-data.js`、`daily-vocab-data.js` 与例句补全移入惰性清单，977 主学习核心也改为由使用者请求；首页不请求这些词库。保留原版本 URL 与每日词库唯一生成者；弱项及训练同步独立启动。
- 词汇控制器选择每日词库时才读取每日数据，未加载时不缓存空词库。快速练习、自动训练、弱项强化和划词在入口共享请求，失败可重试，离开页面不渲染迟到响应。听词与画像按需加载每日库。课程正文、答题、完成及同步不等待词库；可选课末回想在正文出现后独立加载，失败可重试。
- 历史错题信号仍立即迁移，只有词义元数据补录等到完整词库实际可用；后续补录不重新判定掌握。陌生词释义修复等正式每日及主库同时可用，保持原优先级。规则、数据格式、课程发布与同步协议不变。
- Chromium 必须验证冷启动零完整词库及主库请求、人为扣住两个完整词库响应仍能打开晚课和作答、实际快练首次请求以及重复请求复用。未通过不得合并。


## 2026-12-11 首页专项训练标题与个人画像入口（用户决定）

- 取消画像独立大卡片，改为「专项训练」标题右侧的静态入口，原 `#openVocabProfile` 点击仍打开「本周」。替代 §65 及 12-10 静态画像卡的旧位置/高度约束。电脑与手机均使用同一 DOM 顺序，三个训练入口保持原网格与尺寸，六个工具卡、今日学习及页面宽度不变。
- 仅首页内联 HTML/CSS 与对应回归检查调整。不得添加统计、网络请求、脚本或 DOM 重排。保留所有惰性资源清单、训练和同步逻辑。浏览器验收同时检查电脑/390px 手机首屏排列、原画像入口和进入详情后返回首页不变形；原零完整词库请求断言全部保留。


## 2026-12-11 训练界面按需加载

- 自动训练与弱项强化 UI 移入惰性清单，自动训练静态路由保留原结构，支持首次 hash 进入；统一入口共享请求、失败重试、迟到响应不切换页面。快练依赖自动训练原干扰项算法，因此点击快练时同时加载该脚本，保持题目逻辑不变。快练自身及划词暂保持原启动方式。
- 新 `training-maintenance.js` 只承载原历史错词同步/词义补录和原自动训练稳定掌握补录，维持原启动时机、字段优先级、判断与存储规则。UI 使用同一词义合并和掌握认证实现。课程、同步客户端和工作流不变。
- Chromium 冷启动及早晚课均不得请求两 UI；快练首次请求自动训练脚本一次、弱项首次进入才请求其 UI；真实入口与旧回归全部通过才合并。


## 2026-12-11 个人词汇画像三标签改版（用户决定）

- 默认学习总览，累计状态与近7天作答分区；区分网站掌握净变化与本机新增掌握。反复遗忘包含正式答错和课末回想失败，全部可展开。取消独立查词标签，点问题词打开原逐词诊断和训练入口；旧 tab 参数兼容到能力诊断。
- 今日复习保留各训练独立统计与直接入口，不恢复统一加练。能力诊断独立展示原证据覆盖与主要问题分类，未测不等于不会；快速练习题型文字统一为中文选印尼语。历史图、完整统计、观察指标按展开渲染。数据判定、同步、训练规则、课程与首页懒加载不变。


## 2026-12-11 课程、快练与划词界面按需加载

- 课程渲染、历史布局、小测、课程排版、答题信号及课末回想 UI 移入惰性清单。稳定课程入口先发正文请求，等待自身脚本而非词库或索引；所有包装器使用私有 renderer，保持最后一次点击及历史导航。日历单独加载原历史布局。课末回想数据 API 与合并规则仍在首页独立可用。
- 快练 UI 移入训练清单，共享中文题干遮答案及小型共用 CSS 留在维护脚本；出题、记录及干扰项算法不改。划词 UI 只在阅读范围实际选词时加载，原翻译缓存、弱项例句队列和正式释义修复独立启动，使用原存储及队列。迟到的选择不得打开已离开的页。
- Chromium 检查冷启动上述 UI 零请求、课程独立加载并答题、快练首次请求及实际划词弹窗。原课程、训练、同步、定时任务及工作流不变。


## 2026-12-11 性能收尾（小范围）

- 不合并首页脚本、不统一改 defer。课程及词汇页面实际进入时，用原版本 URL 的 script preload 并行发起下载，仍按原 await 依赖顺序执行；仅请求词汇核心时不预取词卡 UI。加载失败可重试，预取不执行代码，不阻塞独立同步或首页。Chromium 扣住首个课程/词卡脚本，确认后续下载已发出且尚未执行，再释放并真实答题/翻卡。
- 听词首页样式原样保留在 head，训练页 CSS 进入时独立加载且成功后渲染。移除已退役词卡脚本的首页引用（文件保留供历史兼容），三列统计直接由 CSS 保证；旧 sessionCount 节点本来已不存在。增加空 data favicon 避免默认 404。所有课程、选词、学习记录、同步和任务不变。

## 2026-12-29 Top1000 基础词库（EMBEDDED_DB / `data/vocab-data.js`）退出

- 用户决定彻底退出 Top1000：训练、快练、查词、泛读提示、书籍划词翻译、词库入口均不再加载或读取 `EMBEDDED_DB`。
- `SiteResources.ensureMasterVocab` 已删除；`banksReady()` 只要求个人词库（`DAILY_VOCAB_DB`）。`index.html` 不得再引用 `data/vocab-data.js`（守卫断言）。
- `data/vocab-data.js` 文件作为历史数据保留，仅供离线脚本 `suggest-vocab-goals.js` 的口语/话题分类读取；不得重新接入前端。
- 本地存储 `top1000` 记忆键（`memoryFor('top1000')`）属于用户学习记录，未删除、未重置。
- 书籍划词翻译：本地常用词表未命中后直接在线翻译，不再加载词库脚本。

## 2026-12-29 统一个人词库与三状态收口

- 977 主库、已筛 BIPA 第二库、每日已教词为去重个人词库；新词按主题释放、主动陌生词、合法主库、合法第二库合并，无 handoff 阶段或永久切换。统一 active_master_pool 恒为 unified_personal（包括零），unfamiliar_new_pool 始终与其统计一致。旧阶段状态和 pending 分库快照仅归档，旧导航迁移到个人词库。
- 统一状态 excluded > mastered > active；已教无记录默认 active，未教词仍需明确来源资格。退出词不被错题、旧记忆回放、自动掌握等动作重新激活。听词信号可以独立保留，但常规训练只选 active。BIPA 当次人工标记同步，不扫描回放旧本机记忆。
- 课程合同只由 review-phase.json、按日期解析的 review-phase.js、Validator 与任务说明书共同执行；历史正常阶段合同归档保留，现行 AM 5–7、PM 4–6 卡与平日/周日小测、12-28 交互规则不变。勿将课程复习阶段与旧词库 handoff 混淆。
- 服务器画像是派生快照，显示其更新时间，不把同步成功等同于派生统计已更新；课前已掌握必须按真实状态计数。
- 反重力是唯一正式生成入口，失败保留原稿并报告，不恢复 Work 或任何备用生成器。任务、时间、配额、冷却、排序、掌握标准、原始记录不改。
- 测试从隔离源数据重建，不依赖旧提交派生快照。旧源/新源状态组合与零候选均须通过；提交前运行 regression-guard、vocab-ui-regression-guard、test-unified-runtime、test-unified-rectification、test-report-learning-health、test-review-rotation，并验证真实最新课程。

## 2026-12-29 现行任务合同消歧

- 规则入口按 COMMON §4；不再在现行词池规则重复历史 10 卡、3–4 个晚课新词、handoff 状态和已废止的听词资格。历史课程及明确停用阶段仍按原有效日期合同校验。
- AM/PM 词卡、自然复现及测试的现行数量以 review-phase.js 实际解析和 Validator 为准；守卫校验现行与历史两个日期合同，不要求现行说明书重复旧合同。
- 泛读本地 check 的复现目标为 12–16 词、至少 4 个 focus，覆盖不足警告（自然度和事实优先）；不把该软目标升级为发布硬条件。
- 深讲仅历史兼容，不是现行 AM/PM 发布步骤。
