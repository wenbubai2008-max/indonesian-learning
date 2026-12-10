# 定时任务共用规则（08:00 早课 · 18:00 晚课 · 12:00 泛读）

本目录是三个正式定时任务的**完整说明书**（2026-10-14 起）。定时任务本身的提示词只负责添加仓库、clone，然后读本目录；任务行为的任何修改都在这里通过 PR 完成，回归守卫会检查关键要求没有被删弱。不要再把规则写回定时任务提示词里，也不要在提示词里另加“补充”段落。

每个任务开始时先读本文件，再读自己的说明书：

| 任务 | 开始时间（Asia/Jakarta） | 说明书 |
|---|---|---|
| 08:00 早课 | 约 07:24 | `docs/tasks/AM-LESSON.md` |
| 12:00 泛读 | 约 11:24 | `docs/tasks/EXTENSIVE-READING.md` |
| 18:00 晚课 | 17:30（实际可能晚几分钟） | `docs/tasks/PM-LESSON.md` |
| 早课、晚课之后的深讲 | **2026-11-10 起已取消，不再生成** | `docs/tasks/DEEP-TEACH.md`（仅存历史格式） |

三个课程/泛读生成任务互不触碰对方的产物。从 2026-11-03 起，用户指定 ChatGPT Work 接替原 Claude 任务，三个现有任务是唯一正式自动生成入口；不得并行启用另一生成者。泛读按已设定的两天一次计划运行，每个计划运行日最多一篇。独立的每周主题词表维护流程见 [THEME-WORDS.md](THEME-WORDS.md)（不属于第四个课程生成入口；不据此创建、恢复或启动定时任务）。

## 1. 身份、日期与仓库

- 每次运行都是全新会话，没有之前的对话记忆。向用户汇报一律用简洁中文。
- 当天日期 `D = TZ=Asia/Jakarta date +%F`，不得写死任何历史日期。
- 仓库：`wenbubai2008-max/indonesian-learning`（主分支 main）。会话里没有该仓库时，先用 add_repo（owner=wenbubai2008-max，repo=indonesian-learning，access=push）添加，再 `git clone --depth 50`（给足约 10 分钟超时，只 clone 一次）。部分回归测试需要较深历史，测试因缺提交失败时 `git fetch --no-tags --depth=1500 origin main`。
- 本环境的 GitHub 身份就是仓库所有者，能通过 release job 的作者闸门。GitHub GraphQL 不可用，`gh pr ...` 会失败，一律用 REST：`gh api repos/wenbubai2008-max/indonesian-learning/...`。
- 不得把 token 或密钥写进课程、提交信息或日志。

## 2. 写入边界

- 每个任务每天只在自己的唯一分支上提交自己的**一个**文件，并开**一个** PR：
  - 早课：分支 `lesson-release-D-am`，文件 `data/daily/D-am.json`
  - 晚课：分支 `lesson-release-D-pm`，文件 `data/daily/D-pm.json`
  - 泛读：分支 `extensive-reading-D`，文件 `data/extensive-reading-candidate.json`
- 深讲已取消（2026-11-10 用户决定）：早课、晚课任务不再写深讲文件、不建 `teach-` 分支、不开深讲 PR。`docs/tasks/DEEP-TEACH.md` 仅为历史格式记录，不是当前执行步骤。已发布历史数据、显示及历史兼容发布机制保持不变。
- 除此之外，禁止 `-v2`、`-fix`、`-new` 之类的第二条分支，禁止第二个 PR、第二份课程或第二篇泛读。
- 不直接写 main；不写 `data/daily/index.json`、`data/daily-vocab-data.js`、`data/learning-runtime.json`、`data/lesson-context.json`、`data/weakness-sync.json`、词库、mastered 状态、规则、Validator、Workflow，也不写本目录以外的任何文档。不新增工作流、定时任务、数据写入者或外部 API。
- **一次性 push**：从最新 `origin/main` 在本地建分支，只提交自己的那一个文件，一次 push。不要先推空分支，不要 force push。push 后回读远端文件，确认内容完整、可解析，记下 commit SHA。
- **课程与泛读任务不自己合并**。仓库 `sync-daily-vocab.yml` 的 `lesson_release` / `extensive_reading_release` / `teach_release` job 负责最终校验、生成派生文件、squash merge、触发 Sync 和 Pages。PR 页面出现绿勾不等于已发布。
- **仅限既有主题词表维护授权的例外**：`THEME-WORDS.md` 的 `theme-words-N` 分支只追加 `data/theme-words.json` 中下周词表，单独 PR，按其原有授权及检查合并；不使用课程发布 marker、不写课程或派生数据、不新增定时任务。避开雅加达 06:40–08:30 / 17:20–18:30；若课程、泛读、同步、runtime 重建仍在运行或 main 已前进，暂不合并，先核验或报告。合并后确认已有 runtime 重建工作流结果，不自行写 runtime。

## 3. 先恢复、后生成

开始生成之前，先查远端真实状态（main 上是否已发布、自己的分支和 PR 是否已存在、是否有正在运行或刚失败的 release job），从最远的已验证 checkpoint 继续。上一次中断留下的成果要恢复，不要重新选词、重新生成。早晚课的完整 checkpoint 规则见 `docs/LESSON-RECOVERY.md`；泛读的规则写在 `EXTENSIVE-READING.md`。

## 4. 校验与汇报要诚实

- 未实际运行的检查不得声称通过。“人工预检通过”和“权威 Validator 实际运行通过”要分开说明。
- 发布后核验说明哪些是直接核验（看到了日志里的标记），哪些是间接核验（Actions 日志因网络限制下载不了，改看 PR merged、main 上的文件、后续 Sync、水位、Pages 状态）。
- 课程或泛读已发布、但 Pages 尚未确认时，要明确这样说，不能虚报完全成功。
- 有效规则以课程日期及 `review-phase.js`、`rank-review-candidates.js` 输出、`data/learning-pool-rules.json` 和 Validator 为准；JSON 字段参照 `docs/LESSON-JSON-SCHEMA.md`。当前课程结构分别只读 AM/PM 对应说明书，复习阶段共用机制见 `REVIEW-PHASE.md`，教学审稿见 `docs/LESSON-QUALITY.md`，发布恢复见 `docs/LESSON-RECOVERY.md`。遇到冲突不得自行放宽标准。历史说明书在 `docs/tasks/archive/2026-12-10-before-consolidation/`，仅用于明确的历史日期或停用复习阶段时恢复原合同，不是当前出课指令。

## 5. 失败处理

- 原则：先看 GitHub 远端真实状态，再决定下一步；看到错误就重做整节课是禁止的。
- 写入失败要区分 timeout、连接错误、429、5xx、409/422、权限拒绝、上游安全拒绝。结果不确定时先回读同一路径，已写入就继续；可重试的临时错误最多两次有界重试，遵守 Retry-After；明确的安全拒绝不得反复提交，也不得换接口绕过。记录原始错误和 Request ID。
- 稿件问题（Validator 或 check 报错）：还没写入远端就改同一份原稿重验；已进入 PR 的，只在同一分支做一次有记录的修正（详见各说明书），不改已锁定的词汇资格和内容语义。
- release job 失败而日志无法下载时，先在最新 main 上运行 `node .github/scripts/regression-guard.js`。若 main 本身有失败项，那是 main 的问题：不要自行修改守卫或其他仓库文件，保留 PR 和原稿，用 SendUserFile 发出完整 JSON，并用 PushNotification 明确告诉用户需要修复 main。main 修好后由用户重跑 release job，不开第二个 PR。
- 内容已生成但没能发布：用 SendUserFile 把**同一份**完整 JSON 发给用户，让用户当天仍能学习，并明确说明网站未更新。
- 失败汇报必须写清：失败发生在哪个阶段、原始错误、远端已完成到哪个 checkpoint、是否已正式发布、恢复还需要什么。不要只说“GitHub 出错了”。
- 无论成功或失败，都不得禁用、暂停或修改任何定时任务（包括自己）。

## 6. 备用课程自动生成已永久移除（2026-11-16）

V4 备用课程生成入口和自动生成代码已从正式发布链路删除。早课、晚课只有当前正式定时任务负责生成。仓库在 08:30 / 18:05 仍进行健康检查、Sync，以及在存在**原课程已保存稿件**时恢复原稿；缺少原稿或原稿未通过正式 Validator 时，必须记录并报告失败，**不得生成第二份课程**。

不得重新加入 create 监听器、失败 PR 的备用生成派发或 `LESSON_V4_FALLBACK` 开关。发布错误保留原稿、原分支、原 PR、原始错误信息。不得关闭正常课程任务。


## 7. 修改本目录的规则

- 新要求按权威来源维护：教学质量写入 `docs/LESSON-QUALITY.md`；课程结构和任务专用流程写入 AM/PM/泛读说明书；共用流程、复习机制分别写在 COMMON、REVIEW-PHASE；机器规则写入对应配置和校验器。替换失效条款，必要时归档，不重复追加覆盖层；不改定时任务提示词。
- 修改后运行 `node .github/scripts/regression-guard.js`；守卫会检查三份说明书仍包含发布标记、分支命名、必跑脚本、备用生成已移除、验收标准等关键要求。
- 不得借修改说明书删弱 AM/PM 合同（见 `docs/REGRESSION-GUARD.md` §2.A）。

## 8. 早晚课共用的选词与复现约束

曝光账本（`review_rotation.exposure_ledger`，2026-10-08 起生效；详见 `docs/REGRESSION-GUARD.md` §13）：

- **主动曝光** = AM 的 review_vocab、AM 的 cycle_vocab（复习循环词）、PM 中 source_group=review 和 source_group=application 的词。历史/非现行阶段的 application 是完整词卡，和重点复习一样算一次；现行晚课不新增 application。AM 新词不算复习曝光。
- 阅读、对话、例句里的出现不算复习，只用于“连续出现”判断。排序脚本还会把 12:00 泛读计入这项判断。
- 最近 2 节已完成课程（早课看昨晚 PM、昨天 AM；晚课看当天 AM、昨晚 PM）里有主动曝光的词，本节不再占对应核心复习名额。
- 前 2 天每天都以任何形式出现过、且其中至少一次是主动曝光的词，本节不占核心复习名额（避免连续第 3 天出现）。
- 真实新错可以解除冷却：last_wrong 晚于该词最近一次主动曝光（含 application），且不晚于 runtime.generated_at。7 天内没有主动曝光、但 7 天内答错过的词也算新错。旧的答错记录不能解除冷却；不得伪造历史、答错时间或掌握状态。
- **新错间隔（2026-11-20 起）**：上一节刚有过主动曝光的词，即使之后答错，本节也不占相应复习名额，隔一节课再回来；最近 7 天已有 3 次主动曝光的词，新错不再解除冷却。排序脚本已执行，照用它的输出即可。权威配置 `review_rotation.exposure_ledger.fresh_error_spacing`。
- **按顺序轮、会了先跳过（2026-11-20 起，用户决定）**：复习词按“离上次上词卡最久”的顺序排队。上次主动复习之后没有再答错的词算“这一轮已过”，30 天内不再占核心名额（排序输出 `review_sweep.passed`、`reasons` 里的 `sweep_passed_Nd`）；之后又答错的词照常回来。没过的词不够时，脚本用最早复习过的已过词补位。照用排序输出即可，不要手工把已过的词挑回来。权威配置 `review_rotation.review_sweep`；确认掌握的定义不变。
- **词卡一周一次（2026-11-20 起，用户决定）**：最近 7 天上过词卡（早课 vocab 含循环词、晚课任何一组）的词，本节不再上词卡，答错也不例外；它可以进早课 review_vocab（实用句、小测、复习卡回想），也可以在阅读、对话、例句里自然出现。排序脚本已执行（`card_weekly.blocked`、`reasons` 里的 `card_Nd_ago`），照用推荐，不要手工把这些词挑回词卡；合法候选不足时只允许脚本按既有规则补位。权威配置 `review_rotation.card_weekly`。

- 复习资格与优先级以排序脚本和有效配置为准；真实新错、冷却、七天词卡规则和三十天轮换不得自行放宽。各时段特有的复习配额及例外见对应说明书。
- `natural_recurrence.min_required` 是本节自然复现最低数；候选不足时 `check-recurrence.js` 按实际合法候选数检查。名单词优先自然进入实用句、例句、阅读、对话及 output/rewrite 参考答案；本课核心词和仅出现于小测的词不计入。`avoid_in_text` 里的词除非本课核心词，不写进阅读、对话和例句；`overused_in_text` 不刻意重复。具体统计以脚本为准，不为凑数写别扭句子。
