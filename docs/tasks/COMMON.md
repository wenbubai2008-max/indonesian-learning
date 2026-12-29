# 定时任务共用规则（08:00 早课 · 18:00 晚课 · 12:00 泛读）

本目录是三个正式定时任务的完整说明书。任务提示词只负责添加仓库、clone、读说明书；规则通过 PR 维护，不把规则写回提示词或增加补充段落。每次先读本文件，再读本任务说明书。

| 任务 | 开始时间（Asia/Jakarta） | 说明书 |
|---|---|---|
| 08:00 早课 | 约 07:24 | `docs/tasks/AM-LESSON.md` |
| 12:00 泛读 | 约 11:24 | `docs/tasks/EXTENSIVE-READING.md` |
| 18:00 晚课 | 17:30（实际可能晚几分钟） | `docs/tasks/PM-LESSON.md` |
| 早课、晚课之后的深讲 | **2026-11-10 起已取消，不再生成** | `docs/tasks/DEEP-TEACH.md`（仅存历史格式） |

反重力（Antigravity Automations）作为早课、晚课、泛读唯一正式自动生成入口，不并行启用其他生成者、互不写对方产物。泛读按既有两天一次计划，每计划运行日最多一篇。主题词表独立维护见 [THEME-WORDS.md](THEME-WORDS.md)，不据此创建、恢复或启动定时任务。

## 1. 身份、日期与仓库

- 每次运行都是全新会话，没有之前的对话记忆。向用户汇报一律用简洁中文。反重力远程自动化目前按整点唤醒，早课 07:00、晚课 17:00、泛读 11:00 可先读规则，分别到 07:24、17:30、11:24 后再读取最终数据并生成。提前启动时等待到对应时间；无法等待或数据尚未同步时报告阻碍，不用过期数据。泛读仅在距 2026-12-25 为非负偶数个雅加达自然日时执行，其余日期直接结束。
- 当天日期 `D = TZ=Asia/Jakarta date +%F`，不得写死任何历史日期。
- 仓库：`wenbubai2008-max/indonesian-learning`（主分支 main）。使用反重力项目已挂载的仓库，确认 origin 和当前分支；如未挂载，按项目资源连接此仓库后运行。工作区已有仓库则复用并 fetch 最新 main，不重复 clone。部分回归测试需要较深历史，测试因缺提交失败时 `git fetch --no-tags --depth=1500 origin main`。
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
- **终端认证失败时的发布方式（早课、晚课、泛读共用）**：若登录检查显示终端没有可用 GitHub 认证，或 HTTPS 推送报 `could not read Username`，先用 GitHub 连接器回查 main、当天唯一分支、原稿路径与 PR。确认未完成且连接器已获仓库写入授权时，用连接器从最新 main 建分支（已有分支则按恢复规则复用），在该分支只提交同一份通过本地校验的原稿，回读内容并核对 Git blob SHA，再创建或复用带原定独立自动发布标记的 PR。建分支后立即提交原稿，连接器只支持分步操作时允许短暂存在空分支。本条仅替代各说明书里的 Git push 和 REST 开 PR 命令。已存在的同内容提交或 PR 直接续验。权限或安全拒绝按 §5 处理，不换接口绕过。
- **课程与泛读任务不自己合并**。仓库 `sync-daily-vocab.yml` 的 `lesson_release` / `extensive_reading_release` / `历史 teach_release（仅取消之前的日期）` job 负责最终校验、生成派生文件、squash merge、触发 Sync 和 Pages。PR 页面出现绿勾不等于已发布。
- **仅限既有主题词表维护授权的例外**：`THEME-WORDS.md` 的 `theme-words-N` 分支只追加 `data/theme-words.json` 中下周词表，单独 PR，按其原有授权及检查合并；不使用课程发布 marker、不写课程或派生数据、不新增定时任务。避开雅加达 06:40–08:30 / 17:20–18:30；若课程、泛读、同步、runtime 重建仍在运行或 main 已前进，暂不合并，先核验或报告。合并后确认已有 runtime 重建工作流结果，不自行写 runtime。

## 3. 先恢复、后生成

生成前查 main、当日分支/PR、运行中或刚失败的 release job，按最远已验证 checkpoint 恢复原稿，不重新选词或生成。早晚课详见 `docs/LESSON-RECOVERY.md`，泛读见 `EXTENSIVE-READING.md`。

## 4. 校验与汇报要诚实

- 未实际运行的检查不得声称通过。“人工预检通过”和“权威 Validator 实际运行通过”要分开说明。
- 发布后核验说明哪些是直接核验（看到了日志里的标记），哪些是间接核验（Actions 日志因网络限制下载不了，改看 PR merged、main 上的文件、后续 Sync、水位、Pages 状态）。
- 课程或泛读已发布、但 Pages 尚未确认时，要明确这样说，不能虚报完全成功。
规则以有效日期解析结果为准：`learning-state-rules.json` 管词汇基础状态，`data/learning-pool-rules.json` 管合法词池与排序约束，`review-phase.js` 管课程数量及日期合同，`rank-review-candidates.js` 管具体排序，Validator 管发布硬闸门；历史档案不作为当前任务合同，不自行放宽冲突。结构见 `docs/LESSON-JSON-SCHEMA.md`（只读本时段及共用部分），课程执行见 AM/PM，主题与复习共用见 `REVIEW-PHASE.md`，审稿见 `docs/LESSON-QUALITY.md`，恢复见 `docs/LESSON-RECOVERY.md`。历史/停用合同见原 [归档](archive/2026-12-10-before-consolidation/README.md)。本次压缩前完整说明和按需维护细节见 [2026-12-10 精简前快照](archive/2026-12-10-before-runbook-compaction/README.md)，不是每日额外必读材料。

## 5. 失败处理

- 失败先查远端，按 §3 恢复，禁止重做整节课。
- 写入失败要区分 timeout、连接错误、429、5xx、409/422、权限拒绝、上游安全拒绝。结果不确定时先回读同一路径，已写入就继续；可重试的临时错误最多两次有界重试，遵守 Retry-After；明确的安全拒绝不得反复提交，也不得换接口绕过。记录原始错误和 Request ID。
- 稿件问题（Validator 或 check 报错）：还没写入远端就改同一份原稿重验；已进入 PR 的，只在同一分支做一次有记录的修正（详见各说明书），不改已锁定的词汇资格和内容语义。
- release job 失败而日志无法下载时，先在最新 main 上运行 `node .github/scripts/regression-guard.js`。若 main 本身有失败项，那是 main 的问题：不要自行修改守卫或其他仓库文件，保留 PR 和原稿，在任务结果中附完整 JSON（平台支持附件时附文件），明确告诉用户需要修复 main。SendUserFile / PushNotification 在反重力中不可用时，以任务结果交付并报告。main 修好后由用户重跑 release job，不开第二个 PR。
- 内容已生成但没能发布：在任务结果中提供**同一份**完整 JSON（平台支持附件时附文件），让用户当天仍能学习，并明确说明网站未更新。
- 失败汇报必须写清：失败发生在哪个阶段、原始错误、远端已完成到哪个 checkpoint、是否已正式发布、恢复还需要什么。不要只说“GitHub 出错了”。
- 无论成功或失败，都不得禁用、暂停或修改任何定时任务（包括自己）。

## 6. 备用课程自动生成已永久移除（2026-11-16）

V4 备用生成已永久移除。08:30 / 18:05 健康检查与 Sync 只能恢复**原课程已保存稿件**；无原稿或原稿不通过正式 Validator，须记录、报告失败，不得生成第二份课程。禁止 create 监听器、失败 PR 的备用生成派发、`LESSON_V4_FALLBACK`。保留原稿、原分支、原 PR、原始错误；不得关闭正式任务。


## 7. 修改本目录的规则

- 规则通过 PR 按 §4 的权威来源维护，替换失效条款、必要时归档，不叠加覆盖层、不改任务提示词。运行 `node .github/scripts/regression-guard.js`，保留分支/发布标记、必跑脚本、恢复及验收要求；不得删弱 AM/PM 合同（`docs/REGRESSION-GUARD.md` §2.A）。

## 8. 早晚课共用的选词与复现约束

曝光账本（`review_rotation.exposure_ledger`，2026-10-08 起生效；详见 `docs/REGRESSION-GUARD.md` §6）：

- **主动曝光** = AM 的 review_vocab、AM 的 cycle_vocab（复习循环词）、PM 中 source_group=review 和 source_group=application 的词。历史/非现行阶段的 application 是完整词卡，和重点复习一样算一次；现行晚课不新增 application。AM 新词不算复习曝光。
- 阅读、对话、例句里的出现不算复习，只用于“连续出现”判断。排序脚本还会把 12:00 泛读计入这项判断。
- 最近 2 节已完成课程（早课看昨晚 PM、昨天 AM；晚课看当天 AM、昨晚 PM）里有主动曝光的词，本节不再占对应核心复习名额。
- 前 2 天每天都以任何形式出现过、且其中至少一次是主动曝光的词，本节不占核心复习名额（避免连续第 3 天出现）。
- 真实新错可以解除冷却：last_wrong 晚于该词最近一次主动曝光（含 application），且不晚于 runtime.generated_at。7 天内没有主动曝光、但 7 天内答错过的词也算新错。旧的答错记录不能解除冷却；不得伪造历史、答错时间或掌握状态。
- **新错间隔（2026-11-20 起）**：上一节主动曝光的词即使随后答错，本节也不占相应复习名额，隔一节再回来；7 天已有 3 次主动曝光的词，新错不解除冷却（`review_rotation.exposure_ledger.fresh_error_spacing`）。
- **30 天轮换（2026-11-20 起）**：离上次上词卡最久者优先；上次主动复习后没再答错的词，30 天内跳过核心名额（`review_sweep.passed`、`sweep_passed_Nd`），再错可回来；未过词不足由脚本用最早复习的已过词补位。按 `review_rotation.review_sweep`，不手工放回，掌握定义不变。
- **词卡一周一次（2026-11-20 起）**：7 天内上过 AM/PM 任一词卡的词不再上卡，答错也不例外；可进入 AM `review_vocab` 或合法自然复现。按 `review_rotation.card_weekly`、`card_weekly.blocked`、`card_Nd_ago`，不足只允许既有脚本补位。

- 复习资格与优先级按排序及有效配置，真实新错、冷却、7 天词卡和 30 天轮换不自行放宽；时段配额/例外见对应说明书。
- **独立重点词冷却（2026-11-04 起）**：按 `data/learning-pool-rules.json` 的 `lesson_focus_rotation`，读取 index 最近 7 天已完成课的 `lesson_focus.words`；72 小时内入选过或 7 天已入选 2 次默认不再入选。仅有时间证据的真实新错（`runtime.review_pool.last_wrong` 晚于最近重点及主动复习，并符合配置时间界限）可按原规则例外；普通旧错/旧 focus 标签不能突破。只在合法候选中替代，替代不足按原规则保留必要重复，不改词池、卡数、自然复现或学习状态。AM 强制新词优先不受旧错挤占；见各时段说明书与 `LESSON_FOCUS_COOLDOWN`。
- `natural_recurrence.min_required` 是本节自然复现最低数；候选不足时 `check-recurrence.js` 按实际合法候选数检查。名单词优先自然进入实用句、例句、阅读、对话及晚课 rewrite 参考答案；旧 AM output 只有历史课程才存在；本课核心词和仅出现于小测的词不计入。`avoid_in_text` 里的词除非本课核心词，不写进阅读、对话和例句；`overused_in_text` 不刻意重复。具体统计以脚本为准，不为凑数写别扭句子。

反重力泛读若无法完成，保留原稿和远端发布断点并报告；只允许原稿恢复，不启动其他生成者，不生成第二篇。

### 统一词汇调用（2026-12-29）
- 唯一资格入口为 learning-runtime.json。review_pool 完整包含全部已学 active 词，不再设置候选词数字上限；复现也用此集合。focus_pool 仅标记优先级，不是资格闸门。new_pool 为所有已入库、未教且合法开放的 active 词。来源不排序；主题仍按批准日期及每课释放数量，旧源记录仅用于入库追溯。
- 普通课文词汇自然表达，不受复现池限制；仍遵守当前主题词先教后用。历史未确认弱项只保留审计，不自动恢复。
