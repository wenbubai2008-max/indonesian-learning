# 18:00 晚课任务说明书

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实等共用规则），再按本文件执行。按有效日期合同执行下文。

17:30（Asia/Jakarta）开始生成当天 18:00 晚课，课程标注仍为 18:00。分支 `lesson-release-D-pm`，文件 `data/daily/D-pm.json`，不碰早课或泛读。

## 1. 目标

同主题换场景、不同人物，训练真实办事、聊天、听力和临场表达，不重演早课故事。页面顺序及历史背景见[精简前快照](archive/2026-12-10-before-runbook-compaction/PM-LESSON.md)。

## 2. 每次开始时必须读取的权威资料

首先读取仓库 main 分支的最新状态，并固定当前 main SHA。

必须遵守：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（含末尾 “Review cycle” 一节）、`docs/LESSON-QUALITY.md`（教学审稿清单）、`data/learning-pool-rules.json`、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。

并读取：`data/daily/index.json`、`data/learning-runtime.json`、`data/lesson-context.json`、`data/daily/YYYY-MM-DD-am.json`（当天正式早课）、前一天正式 PM 课程、最近 7 天已经完成的 AM/PM 核心复习记录、最近一节正式 PM 课程（作为 JSON 结构参考，只参考结构，不复制其单词、例句和答案）。


运行 `node .github/scripts/review-phase.js --date D --session pm`。复习阶段已于 2026-11-16 启用；以脚本输出为准。`active=true` 且 `pm_lite` 生效时直接执行现行下文，并读 `docs/tasks/REVIEW-PHASE.md` 的共用主题/复习规则。若输出 `active=false`，或恢复早于现行减量规则的历史原稿，按日期读取 [旧晚课说明书](archive/2026-12-10-before-consolidation/PM-LESSON.md)、[旧复习阶段说明书](archive/2026-12-10-before-consolidation/REVIEW-PHASE.md) 与 [旧质量标准](archive/2026-12-10-before-consolidation/LESSON-QUALITY.md)，以脚本有效合同为准。仅停用阶段旧合同：复习循环 10–12 张、3 道 choice + 2 道 fill + 1 道 order、self_check 和 review.steps、自然复现至少 15 个；均不是当前要求。

日期 D 按 COMMON §1（Asia/Jakarta），不写死。

必须确认：

- 当天正式 AM 已发布，index.am=true。
- 当天 PM 尚未正式发布。
- runtime.lesson_watermark 已更新到当天 08:00。
- lesson-context.target 准确指向当天 pm、18:00 及对应 Day。
- context 中的 runtime/index/rules 来源版本和哈希与当前数据一致。
- runtime 版本和 rules 版本符合仓库要求，主词库仍为 977。
- 若已有当天 PM 草稿、发布分支或 PR，应优先恢复原稿，不重新生成第二节课程。

如果 AM 未完成、同步未完成或 context 已经过期，先检查现有 Sync 是否仍在运行。不得拿昨天的词池凑出今天的课程。

## 3. 晚课选词规则

锁定词表前必须先运行排序脚本：

`node .github/scripts/rank-review-candidates.js --date YYYY-MM-DD --session pm`

按复习阶段脚本输出的 `counts`、`test` 和排序脚本的 `review_cycle` 选词。**词卡 4–6 张，目标 5 张，没有应用卡**：新词 = 合法新词（主题新词通常 2 个，最多 3 个）；复习词 = 排序输出的 `review_cycle.review_target`（一般 3 个，没有新词时 5 个）；`application` 0 个（排序输出的 `application_candidates` 在这一天是空的）。复习词优先选**办事、聊天时真会说的词**；偏书面的词（如 seraya、berangsur）写不进口语对话就换排序推荐里的下一个，交给早课的连载阅读去复习。

**A. 新词资格**

第二库合法 `runtime.unfamiliar_new_pool` 已归入 dont；早课未正式教过的优先用本节合法 new 名额（有合法候选时至少1个），不增卡、不挤复习配额。已教词按 `review_pool` 原冷却复现，不再算新；审准中文释义、搭配、口语差异、例句，不照搬划词翻译。

必须属于 runtime.new_pool 以及 new_pool_dont 或 new_pool_fuzzy；按有效配额和 Validator 选：当合法 fuzzy 至少 2 个且 dont 至少 1 个时，遵守 `PM_FUZZY_PRIORITY`、`PM_DONT_REQUIRED`（至少 2 个 fuzzy 和 1 个 dont），其余按合法候选补足。不得选用 unclassified、mastered 或当天早课已正式学过的词。合法新词不足不凑数、不让旧词冒充新词。

口语新词按 Validator 的 `PM_ORAL_COUNT` 执行：当晚有合法口语新词候选时至少用 1 个（最多 2 个，结合当天 08:00 已用的口语新词数；不另加新词名额）；没有就是 0 个，不凑数（`docs/LESSON-QUALITY.md` §7b）。is_oral_new 必须以 runtime.oral_new_pool 为准，绝不能凭个人感觉标记（读取时按 Validator 的 word 归一化：字符串直接取词，数组取第一个元素，对象取 word 字段，再 trim/lowercase）。

**B. 重点复习**

每个词都必须属于当前 runtime.review_pool。优先从合法的 focus_pool 选择 2–3 个，再由低曝光、复习到期、确实不稳定的词补足。

优先级参考：真实的新答错或重新标记不会；memory_dont；memory_fuzzy；其他仍处于 active 状态的已教词。同等条件下优先复习到期更久、最近核心曝光更少的词。口语高频价值只作为最后的平局排序条件，不得越过资格与冷却规则。

以排序输出的 recommended_review 为起点锁定重点复习词（含同词根组，见下），现行没有 application 词卡；如要偏离推荐，必须写明理由，并确认仍满足下面的规则。脚本无法运行时，按下面的文字规则人工执行，并在报告中说明。


- **同词根成组（2026-10-15 用户决定）**：重点复习（source_group=review）里放 1 组 2–3 个同词根的词（例如 mengeluh / ngeluh / keluhan）。排序输出 `review_groups` 列出当节可用的组，`recommended_review` 已尽量放进最优的一组（`review_group_applied`）；真实新错和 focus 2–3 个的配额仍优先。有可用组却不用，复现检查会不通过。没有可用同词根组时，可选 1 对反义词，或 1 对近义词（近义词必须配一道辨析题，写清区别）。成组的词在词卡 formation / synonym_note 里互相指明构词关系。

共用 `exposure_ledger`、新错间隔、30 天轮换、词卡一周一次及 `natural_recurrence` 见 COMMON §8。
- 原有规则保留：今天 AM.review_vocab 和 AM.cycle_vocab 不作 PM review；连续两次 PM 主动出现后冷却 3 天；最近 7 天主动曝光 ≥3 次的词，在合法替代充足时每晚最多 1 个。
- 错词配额：新错每晚最多 2 个（复习 6 个时最多 3 个），其余名额给到期最久、最近曝光最少的词；没排上的新错列在 fresh_errors_deferred，下一节优先。
- 排序输出 hard=true 的词（累计答错 ≥3 次）：不要只重复词卡，换题型（造句、中译印、辨析题），并在 synonym_note 或 usage_note 里补一句近义辨析或典型搭配。

**C. 当天早课来源**

`application_candidates` 为空，不生成应用卡；所有组不重复，不用 mastered。凡写“今天08:00新学”或“今天08:00复习过的老词”，按质量 §3 回查当日 AM；cycle_vocab 是老词，不得伪标。

## 4. 与其他三个训练模块的联动

只依据已同步、重建且水位一致的 runtime 判断资格：`quick_wrong` / `automation_fail` / `lesson_wrong` 等真实新错按既有排序；听词的 `listening_wrong` / `listening_slow` 优先合法自然复现，`listening_focus_pool` 仅为非核心补充信号，不让 mastered 重新占 PM review/application 名额。自动训练弱词要练主动使用，不只重复中文；识别答对不等于 mastered，历史自检错与 quick_wrong 同级。训练与阅读反馈经现有 WeaknessPool → weakness-sync → runtime → lesson-context；不读 localStorage、不重算大文件、不编造未同步反馈或因单次答对删弱词。不改三个训练的计划、到期选题、状态、冷却。训练题量/内部机制详见[精简前快照 §4](archive/2026-12-10-before-runbook-compaction/PM-LESSON.md)，按需阅读，不增加训练规则。

## 5. 教学质量与内容结构

执行 `docs/LESSON-QUALITY.md` 全部适用条款，不为了覆盖率牺牲自然度。 按 §0 同一次八项教学审稿，词卡侧重实际搭配、题目唯一答案及逐词三次接触；不得删去必须出现的词卡词或降低有效复现要求。

## 6. 现行晚课 JSON

- 根字段、词卡键名和分组按 `docs/LESSON-JSON-SCHEMA.md` PM 节，**标题双语**：`18:00 晚课｜印尼语标题 · 中文标题`，两种语言说同一件事。`phase` 按 plan；不写 review，application=0；new_words 恰好对应 new 组。dialogue.lines 的 id 是印尼语台词，不是编号。

- **薄词卡**：按 Schema 的字段及各 ≤150 字限制，formation 写词根/构词/两个常用搭配；确无易混词时 synonym_note 留空但保留字段。例句一句（软目标 6–12 词、单句一意，见 `docs/LESSON-QUALITY.md` §2），usage_note/everyday 简短。
- **对话背景**：`reading.intro=true`，按 Schema 25–60 词、2–3句及对应中文；交代谁/在哪/为什么，直入对话，不重复情节；title 可省。
- **每个词卡词都要在对话里出现**（可带 -nya 等后缀，多词短语原样出现），最好两个角色都用到；能放进藏台词或转折题参考答案的也放进去。对话 **8–10 行**（`dialogue.twist` 是转折行从 0 开始的下标，不能为 0；围绕一件要办成的事）。行长与口语节奏审稿软目标按 `docs/LESSON-QUALITY.md` §7b：正常台词通常 8–15 个印尼语词（尽量不超过 18），每节建议安排 **2–3 句 3–7 词的自然短回应/追问/确认**，长短句交替，不轮流发小作文；不增加总行数，不为长度丢掉必用词、关键事实或自然表达，不作硬校验或发布阻断条件。
- **转折应对**：按 Schema 写唯一 `kind: "twist"`（周日另加 challenge）；task ≤120 字，只交代新条件与要完成的步骤，词/句型放进 frame。frame 留开头、连接词、本周句型及 2–4 个 `……`，参考答案完整对应；按 `docs/LESSON-QUALITY.md` §6 真正改变条件、完成全部任务意图，普通转折题参考答案优先 25–35 词（2–4 短句、单句 ≤15 词）、frame 固定文字占 40%–60%（周日 40–100 词复述挑战不受此限），不照抄主对话。
- **小测**：按有效 test（平时2选择+1填空+1排序，周日9题），题型字段依 Schema；每题 explain ≤90 字，说明为何对、关键错因，不写 items/self_check。不写 review，复述在周日挑战；重点例句取自本课。

### 藏台词：`dialogue.practice`（2026-11-18 晚课起）

按 Schema 的字段、4–6 行（每行≤12词）、角色及至少一半改写要求，依原对话顺序精简同一事件，挑本课词、本周句型和自然口语反应；cn 为自然中文，不透露印尼语答案。`PHASE_PM_PRACTICE`。

- **自然复现最低数以排序输出 `natural_recurrence.min_required` 为准**：放进对话（两个角色都要有）、背景和词卡例句；背景只有两三句，复现主要靠对话。
- **（2026-12-03 起）不重演早课的故事**：晚课不能再演当天早课连载里的同一件事、同一批人物（例如早课拉卡在区公所窗口交材料，晚课就不要再是去区公所交材料）。同一主题里换一个小场景、换角色，最好让学习者自己当主角（「你」去办自己的事、帮同事问、接电话、遇到黄牛搭话……）。早课是读别人的故事，晚课是自己开口。
- **（2026-12-03 起，`pm_lite.am_pattern_from`）用一个早课句型**：`lesson_focus.patterns` 的 2 个句型里，至少 1 个是当天早课 `lesson_focus.patterns` 里的句型（`pattern` 原样照抄），并且在对话或转折题参考答案里真的用上（`example` 照旧从本课逐字摘）。早上在故事里读到，晚上自己说出来。校验码 `PHASE_PM_SHARE_AM_PATTERN`。

校验码 `PHASE_PM_LITE_CARD` / `_INTRO` / `_DIALOGUE_WORDS` / `_TWIST` / `_EXPLAIN` / `_REVIEW`、`READING_INVALID`、`PM_CORE_COUNT` / `PM_GROUP_COUNT`、`PM_TEST_SCHEMA` 按 Validator 实际详情修正。

- **lesson_focus（2026-10-18 晚课起每节必填）**：3 词、2 句型，只标本课已有内容，不增词/任务。words 均来自本课词卡，优先有时间证据的新错→久未重点练的到期弱词→实用易忘的本课新词。按 COMMON §8 独立重点冷却（2026-11-04 起），旧错/旧 focus 标签不能突破，合法替代不足才保留必要重复，不删卡/减复习/阻断课程。
  - patterns 按 Schema，用 `…` 标可替换部分，cn 为中文；example 必须**逐字取自本课**（背景/对话/词卡例句/rewrite 参考答案），example_cn 对应；优先真正要开口的表达，满足本周及早课共享句型要求。
  - `LESSON_FOCUS_COOLDOWN`、`LESSON_FOCUS_MISSING`、`LESSON_FOCUS_INVALID`、`LESSON_FOCUS_WORD`、`LESSON_FOCUS_PATTERN` 按 Validator 详情调整重点及必要对应表达，不改词卡资格、题目和其他内容，不追溯历史。

生成过程中不得混用早课和晚课的 JSON 结构，也不得为了通过验证删除教学内容。

## 7. 生成完成后的双重检查

第一次远程写入前执行质量标准的第二遍审稿，再运行 `node .github/scripts/check-collocations.js --candidate data/daily/YYYY-MM-DD-pm.json`（警告先修，无法修则说明）。核对资格、分组、冷却、有效数量、字段、题目答案和实际词数。以下检查必须在本地真实运行，通过后才可推送：
  1. `node .github/scripts/validate-lesson-candidate.js --candidate data/daily/D-pm.json --date D --session pm`（ok=true）
  2. `node .github/scripts/plan-lesson-publication.js --candidate data/daily/D-pm.json --date D --session pm --main-head "$(git rev-parse HEAD)"`（ok=true，status=ready）
  3. `node .github/scripts/regression-guard.js`
  4. 复现检查：`node .github/scripts/check-recurrence.js --candidate data/daily/D-pm.json --date D --session pm`（输出 RECURRENCE_CHECK，ok=true，即达到排序输出 `natural_recurrence.min_required` 的名单词出现在课文里，且排序脚本判定有可用同词根组时重点复习里用了其中一组）。不够就按 suggestions 优先在例句、rewrite 参考答案里自然补上再查；必须在推送前通过。
- 内容守卫：课程中所有印尼语文本（阅读、对话、例句、选项、参考答案）不得出现 runtime.new_pool 中、但不属于今晚核心词的未教词。用脚本把文本分词后与 new_pool 比对，发现就换成已学或基础词。

任何资格或内容错误，先修改同一份尚未提交的原稿；不降低 validator 标准，不借修复结构之名更换已锁定的合法核心词。

## 8. 唯一正式发布流程

先按 `docs/LESSON-RECOVERY.md` 与 COMMON §2、§3、§5 检查并恢复原 checkpoint（无可恢复稿件且无冲突才生成）。唯一分支 `lesson-release-YYYY-MM-DD-pm` 只写 `data/daily/YYYY-MM-DD-pm.json`，从最新 main 一次 push 后回读原稿及 SHA；REST 开/复用唯一 PR，正文独立一行 `AUTO_PUBLISH_LESSON=1`。不直接写 main/index/派生数据、不自行合并。lesson_release 负责最新 main 下的 `RELEASE_PREFLIGHT`、最终 head 两文件 squash merge、`LESSON_RELEASE_PUBLISHED`、Sync/Pages；未知结果、main 前进、重试/安全拒绝按 COMMON §5 与恢复协议。

### 8-B. 深讲（2026-11-10 起已取消）

按 COMMON §2，不生成、不发布深讲；`docs/tasks/DEEP-TEACH.md` 仅历史。课程 PR 后直接验收。

## 9. 最终验收及反馈

必须确认以下事实，才能报告完整发布成功（VERIFIED_COMPLETE）：

1. 正式 PM 课程及 index 都已经进入 main。
2. RELEASE_PREFLIGHT 通过，且日志包含 LESSON_RELEASE_PUBLISHED（日志不可下载时按上文间接核验并说明）。
3. 后续 Sync 成功。
4. runtime.lesson_watermark 更新为当天 18:00。
5. 本节 PM 所有 new_words 均已退出 new_pool。
6. lesson-context 正确指向次日 08:00。
7. GitHub Pages 最终部署成功。

若课程已发布并同步但 Pages 尚未独立确认，须明确说明，不能虚报完全成功。


完成后用简洁中文报告：课程标题、Day、实际生成者；是否处于复习循环（若是，剩余新词数和 review 数）；新词及来源；核心复习词与选择理由（排序脚本是否运行、是否偏离推荐及原因、有无新错被顺延）；复现检查结果（带入了哪些 natural_recurrence 词、几个/要求几个，用了哪些 overused_in_text 词，重点复习里用了哪一组同词根词或反义/近义词）；如有注明上午来源的词，核对来源；最新训练弱项如何影响本课；按 `docs/LESSON-QUALITY.md` 第 8 节写“全课跨句逻辑检查”和“第二遍教学审稿”两行；搭配黑名单检查结果；实际 PR、最终 commit 和 Pages 状态；未通过的检查或仍然存在的限制；不再写深讲结果（深讲已于 2026-11-10 取消）。失败时按 `docs/tasks/COMMON.md` §5 说明。

遵守 COMMON 的唯一生成者、写入边界、失败报告和同一份 JSON 交付；不重建项目、不新增任务/工作流、不改规则。轮询不超过约 40 分钟，超时如实报告 checkpoint；0-job bot 派生噪声不算失败。日志不可下载按 COMMON §5 核查最新 main 守卫，按 §4 区分直接/间接核验（PR merged、main 课程/index、Sync、水位、context、Pages）。
