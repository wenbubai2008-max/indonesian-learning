# 18:00 晚课任务说明书

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实等共用规则），再按本文件执行。按有效日期合同执行下文。

本任务每天 17:30（Asia/Jakarta）开始运行，目标是让 18:00 的正式晚课尽量提前准备好。17:30 是开始生成和发布的时间，不是课程页面显示时间，课程标注时间始终是 18:00。分支 `lesson-release-D-pm`，文件 `data/daily/D-pm.json`。早课（约 07:24 开始）和 12:00 泛读另有任务，本任务都不要碰。

## 1. 目标

晚课把已学词转成真实办事、聊天、听力和临场表达能力；同主题换场景、不同人物，不重演早课故事。当前页面顺序：今日重点 → 词卡 → 对话背景 → 对话 + 藏台词 → 转折应对 → 小测。

## 2. 每次开始时必须读取的权威资料

首先读取仓库 main 分支的最新状态，并固定当前 main SHA。

必须遵守：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（含末尾 “Review cycle” 一节）、`docs/LESSON-QUALITY.md`（教学审稿清单）、`data/learning-pool-rules.json`、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。

并读取：`data/daily/index.json`、`data/learning-runtime.json`、`data/lesson-context.json`、`data/daily/YYYY-MM-DD-am.json`（当天正式早课）、前一天正式 PM 课程、最近 7 天已经完成的 AM/PM 核心复习记录、最近一节正式 PM 课程（作为 JSON 结构参考，只参考结构，不复制其单词、例句和答案）。


运行 `node .github/scripts/review-phase.js --date D --session pm`。复习阶段已于 2026-11-16 启用；以脚本输出为准。`active=true` 且 `pm_lite` 生效时直接执行现行下文，并读 `docs/tasks/REVIEW-PHASE.md` 的共用主题/复习规则。若输出 `active=false`，或恢复早于现行减量规则的历史原稿，按日期读取 [旧晚课说明书](archive/2026-12-10-before-consolidation/PM-LESSON.md)、[旧复习阶段说明书](archive/2026-12-10-before-consolidation/REVIEW-PHASE.md) 与 [旧质量标准](archive/2026-12-10-before-consolidation/LESSON-QUALITY.md)，以脚本有效合同为准。仅停用阶段旧合同：复习循环 10–12 张、3 道 choice + 2 道 fill + 1 道 order、self_check 和 review.steps、自然复现至少 15 个；均不是当前要求。

日期 YYYY-MM-DD 按 Asia/Jakarta 当日自动确定，不得写死。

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

**2026-11-05 起阅读陌生词直接融入晚课**：第二词库阶段，`runtime.unfamiliar_new_pool` 中用户主动标记且尚未正式学过的陌生词已经属于合法 `runtime.new_pool_dont`；早课当日未用到的应优先纳入本节合法 new 名额（有合法候选时至少1个），不额外增加总词卡数量、不挤占有效复习配额。若早课已正式教过，该词必须进入 `review_pool` 按原冷却复现，不能再次算新。中文释义、搭配、口语差异、例句按正式晚课词卡质量完整审稿；不要机械采用划词时的初始翻译。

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
- 阅读、对话、例句里的出现不推进复习，只用于上面的冷却判断。

**C. 当天早课来源**

当前 `application_candidates` 为空，不生成应用卡；若任何学习文字注明“今天08:00新学”或“今天08:00复习过的老词”，必须回查当天 AM，`cycle_vocab` 是老词，不得伪标。具体审稿见质量标准 §3。所有组不重复，不使用 mastered。

## 4. 与其他三个训练模块的联动

晚课必须理解以下数据来源，但不能直接篡改这些模块的计划或训练记录。

- 快速练习：主要验证视觉识别与到期词，单轮最多 10 题。答错记录 quick_wrong；连续答对只是识别能力证据，不得直接等于 mastered。
- 自动训练：每天最多 8 个词，重点包括看中文选词、句子选词（四选一）、点词拼句子和先想再选（限时四选一，2026-11-30 起不再打字）。真实失败会产生 automation_fail。晚课应适当强化这些词的主动使用，而不只是重复提供中文意思。
- 听词训练：关注只听声音时的词义识别、反应时间和重复播放。连续答错或反应慢可能形成 listening_wrong、listening_slow。优先通过晚课对话自然复现合法的听觉弱词。listening_focus_pool 可以作为非核心补充信号；如果某词已经 mastered，不得因为单纯的听觉弱项而重新占用 PM review 或 application 核心名额。
- 课程小测：早课小测、晚课选择/填空/排序答错，以及历史晚课自检里点“卡住了”，会记为 lesson_wrong（与 quick_wrong 同级的真实新错）。

上述训练和阅读中的明确陌生词标记会进入 WeaknessPool；同步后由现有 GitHub 构建链形成 `data/weakness-sync.json` → `data/learning-runtime.json` → `data/lesson-context.json`。

生成晚课时，只以当前已同步、已重建且有效的 runtime 为正式选词资格来源。不要直接读取浏览器 localStorage，不要重新解析整个 weakness-sync.json 或 daily-vocab 大文件来自行推算资格。没有及时同步的训练结果不能凭空补造，也不能因为某个词今天在快速练习中答对一次就自行删除其弱词身份。保持三个训练各自独立的到期选题逻辑，不改变它们的每日计划、状态或冷却周期。

## 5. 教学质量与内容结构

执行 `docs/LESSON-QUALITY.md` 全部适用条款，不为了覆盖率牺牲自然度。 按 §0 同一次五项教学审稿，词卡侧重实际搭配、题目唯一答案及逐词三次接触；不得删去必须出现的词卡词或降低有效复现要求。

## 6. 现行晚课 JSON

- 根字段：date、session:"pm"、time:"18:00"、day、title（必须以 18:00 开头；标题双语（2026-10-17 用户要求）：`时间 早课/晚课｜印尼语标题 · 中文标题`，两种语言说同一件事，例如 `18:00 晚课｜Kemah di Bogor: Tenda Kena Longsor Kecil · 茂物露营夜：没听劝的帐篷遇上小滑坡`）、write_status:"lesson_complete"、new_words、vocab、reading、dialogue、rewrite、daily_test；`phase` 根字段照 `review-phase.js` 的 `plan`（theme_id、day_role）。当前不写 review。
- vocab 按有效配额 4–6 张，每张含：word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, usage_note, source_group, is_new, is_oral_new。source_group 只能是 new、review、application。is_new 只能在 source_group=new 时为 true。根字段 new_words 必须恰好列出所有 new 组词汇，不能混入 review 或 application。当前只有 new 和 review，application 为 0。
- dialogue 必须是 {title,lines:[{speaker,id,cn},...]}，其中 id 存放印尼语台词，不是数字编号。

- **词卡变薄**：字段不变（缺字段仍然报错），但
   - `formation` 一行：词根 + 构词 + 最常用的 2 个搭配，**不超过 150 字**；
   - `synonym_note` 只在真有容易混的词时写，不超过 150 字；没有就写空字符串 `""`（字段要保留）；
   - `example` 一句，`usage_note`、`everyday` 照旧简短。
- **对话背景**：`reading` 仍是 `{title, text, cn}`，另加 `"intro": true`；`text` 是 2–3 句、**25–60 个印尼语词**的背景，交代谁、在哪、为什么要办这件事，直接接到对话第一句；`cn` 是对应中文（网页先折起来）。`title` 可以写短一点或省掉，网页标题显示「对话背景」。
- **每个词卡词都要在对话里出现**（可带 -nya 等后缀，多词短语原样出现），最好两个角色都用到；能放进藏台词或转折题参考答案的也放进去。对话 **8–10 行**（`dialogue.twist` 是转折行从 0 开始的下标，不能为 0；围绕一件要办成的事）。 行长审稿软目标：通常 8–15 个印尼语词，尽量不超过 18；自然的短回应可以只有两三个词。长独白优先拆成问答或删去重复信息，保持双方都有值得模仿的台词；不增加总行数，不为长度丢掉必用词、关键事实或自然表达，不作硬校验或发布阻断条件。
- **转折应对**：仍只 1 个 `kind: "twist"`，带 `frame`；`task` 的中文说明**不超过 120 字**（两三句：发生了什么、你要做到哪几步），要用的句型和词交给 `frame`，不在 `task` 里再列一遍。 按 `LESSON-QUALITY.md` §6 改变一个真实条件，让答案需要新的解释、请求或办法（如原对话允许发照片，转折题只接受 PDF）；保留本课目标词及句型，骨架和新参考答案对应，不直接照抄主对话。
- **小测**：平时 **2 选择 + 1 填空 + 1 排序**；周日本周小测仍是 REVIEW-PHASE 第四节的 9 题。每题 `explain` **不超过 90 字**（一两句：为什么对、最容易错成什么）。
- **不写 `review`**（30 秒复述去掉，挪到周日开口挑战，见 REVIEW-PHASE 第四节）。`lesson_focus` 照旧：句型 `example` 从背景、对话、词卡例句或转折题参考答案里逐字摘。

- `rewrite` 只写 1 个 `kind: "twist"`（周日另加一个 challenge），格式 `{kind,task,frame,reference_answer,reference_cn}`。
  - `frame` = 参考答案的**句子骨架**：保留开头、连接词和本周句型，把关键内容换成 `……`（2–4 处），让学习者只填关键部分。例：`Mohon maaf, Kak, …… . Saya mau menegaskan bahwa …… . Kakak bebas pilih: …… atau …… .`
  - `reference_answer` 是填好的完整版，和 `frame` 一一对应。
  - 周日（`day_role` = `weekly_test`）另加 REVIEW-PHASE 第四节的挑战题（`kind: "challenge"`），共 2 个。不写别的改写题。
- `daily_test.questions`（禁用 items）按下列格式；不写 `self_check`：
  - choice：{type:"choice",prompt,options,answer_index,answer,explain}
  - fill：{type:"fill",prompt,answer,explain}
  - order：{type:"order",prompt,tokens,answer,answer_cn,explain}

### 藏台词：精简版 `dialogue.practice`（2026-11-17 用户决定，2026-11-18 晚课起）：网页的「藏台词」不再整段照搬原对话，而是用这一段。
   ```json
   "practice": {"role": "学习者要说的角色（必须是对话里的一个 speaker）", "lines": [{"speaker": "……", "id": "……", "cn": "……"}]}
   ```
   - 放在 `dialogue` 里面；4–6 句，按原对话的顺序把事情精简地走一遍，`role` 至少 2 句。
   - 每句不超过 12 个印尼语词，挑最值得开口练的说法（本课词、本周句型、口语反应）。
   - **不照抄原句**：至少一半的句子是改写过的短句（换个说法、缩短、合并），不是原对话里一模一样的句子。
   - `cn` 是自然中文，学习者看着它说印尼语；不在中文里透露印尼语答案。
   - 校验码 `PHASE_PM_PRACTICE`。

- **自然复现最低数以排序输出 `natural_recurrence.min_required` 为准**：放进对话（两个角色都要有）、背景和词卡例句；背景只有两三句，复现主要靠对话。
- **（2026-12-03 起）不重演早课的故事**：晚课不能再演当天早课连载里的同一件事、同一批人物（例如早课拉卡在区公所窗口交材料，晚课就不要再是去区公所交材料）。同一主题里换一个小场景、换角色，最好让学习者自己当主角（「你」去办自己的事、帮同事问、接电话、遇到黄牛搭话……）。早课是读别人的故事，晚课是自己开口。
- **（2026-12-03 起，`pm_lite.am_pattern_from`）用一个早课句型**：`lesson_focus.patterns` 的 2 个句型里，至少 1 个是当天早课 `lesson_focus.patterns` 里的句型（`pattern` 原样照抄），并且在对话或转折题参考答案里真的用上（`example` 照旧从本课逐字摘）。早上在故事里读到，晚上自己说出来。校验码 `PHASE_PM_SHARE_AM_PATTERN`。

校验码：`PHASE_PM_LITE_CARD`（formation / synonym_note 太长或缺 synonym_note 字段）、`PHASE_PM_LITE_INTRO`（`reading.intro` 不是 true）、`READING_INVALID`（背景不是 25–60 词或缺中文）、`PHASE_PM_LITE_DIALOGUE_WORDS`（有词卡词没进对话）、`PHASE_PM_LITE_TWIST`（转折题说明太长）、`PHASE_PM_LITE_EXPLAIN`（解析太长）、`PHASE_PM_LITE_REVIEW`（还写了 review）、`PM_CORE_COUNT` / `PM_GROUP_COUNT`（不是 4–6 张或有应用卡）、`PM_TEST_SCHEMA`（不是 2 + 1 + 1）。

- lesson_focus（今天的重点，2026-10-18 用户决定；**2026-10-18 晚课起每节必填**）：**不新增任何词或任务**，只是从本课已有内容里标出最值得掌握的部分（不是多学五项）。格式 `{"words":[3 个词],"patterns":[2 个 {pattern, cn, example, example_cn}]}`：
  - words：恰好 3 个，必须是本课的词（vocab 里任一组的词），优先选实用、容易忘、值得主动说出口的词。
  - **2026-11-04 起独立重点冷却**（权威配置 `data/learning-pool-rules.json` 的 `lesson_focus_rotation`）：从 `data/daily/index.json` 中最近 7 天已完成的早晚课读取 `lesson_focus.words`；最近 72 小时内入选过重点的词默认不再选，最近 7 天已经入选 2 次的词也不再占重点。只限制“今天的重点”3 个位置，不影响合法新词、核心复习、应用词和阅读/对话自然复现。
  - **选词顺序与例外**：先看有时间证据的真实新错（`runtime.review_pool` 的 `last_wrong` 必须晚于最近一次重点和主动复习）、再选久未重点练过的到期弱词，最后从本课的新词中选实用表达；普通旧错、旧 `focus_pool` 标签不能自动突破冷却。若本课词卡里没有足够的未冷却替代词，可保留必要重复，不能为了重点冷却删除词卡、减少复习或阻断课程。
  - 生成后执行原有 `validate-lesson-candidate.js`；`LESSON_FOCUS_COOLDOWN` 表示本节有可用未冷却替代词却仍重复重点，只替换 `lesson_focus.words`（并同步调整相关句型/输出的自然表达），不改新词/复习/应用资格。该检查只对 2026-11-04 起的新课程生效，已发布历史不追溯。
  - patterns：恰好 2 个句型。pattern 用 `…` 标出可替换的部分（如 `Waktu masih …, …`），cn 是句型的中文意思；example 必须**逐字取自本课**（reading、dialogue 台词、词卡例句或 rewrite 参考答案），example_cn 是它的中文。
  - 校验器检查：`LESSON_FOCUS_MISSING`（缺字段）、`LESSON_FOCUS_INVALID`（数量或字段不对）、`LESSON_FOCUS_WORD`（词不是本课的）、`LESSON_FOCUS_PATTERN`（例句不在本课里）。按报错改正，不得为此改动选词、题目或其他内容。
  晚课重点优先放对话和输出里真正要用的表达。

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

发布前先检查：main 是否已有正式 PM；当天唯一 release 分支是否存在；是否已有完整原稿或 PR。若已有可恢复原稿，只恢复原稿，不重新选词或生成第二课（按 `docs/LESSON-RECOVERY.md` 的 checkpoint 规则：正式课程已在 main → 只核验 Sync/runtime/context/Pages；PR 已存在 → 不重建，核对该 PR head SHA 继续；分支有完整课程无 PR → 核对后创建同一个 PR；只有 ahead_by=0 的空分支才可复用；分支有非空改动但无可恢复课程 → 停止并保留证据）。

若确实没有，使用分支 lesson-release-YYYY-MM-DD-pm，仅在该分支创建 data/daily/YYYY-MM-DD-pm.json（分支创建和课程文件在同一次 push 中完成），创建到 main 的唯一授权 PR，PR 正文必须独立包含 AUTO_PUBLISH_LESSON=1。

不要自行修改 data/daily/index.json；不要直接写 main；不要直接修改 daily-vocab、runtime、lesson-context 或 weakness；不要自行 merge_pull_request。

由仓库现有 sync-daily-vocab.yml 中的 lesson_release 负责：根据最新 main 生成 index；执行权威 RELEASE_PREFLIGHT；按最终 head SHA 严格校验；squash 合并 lesson+index；显式触发后续 Sync；完成 runtime/context 更新和 Pages 部署。

如果写入遇到 timeout 或结果不确定，先回读同一远端路径再决定是否重试（最多两次有界重试，遵守 Retry-After）。如果遇到明确的上游安全拒绝，停止该写入，保留错误和已完成的 checkpoint；不换接口或其他写入方式绕过。

### 8-B. 深讲（2026-11-10 起已取消）


2026-11-10 用户决定：深讲已取消。按 COMMON §2 执行；`docs/tasks/DEEP-TEACH.md` 仅历史记录。课程 PR 后直接验收。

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

整个过程中，不重建项目、不增加备用课程、不新增定时任务或工作流、不改变学习规则。首要目标是每天交付高质量、符合个人学习状态且真正发布成功的 18:00 课程。


Actions 日志无法下载时按 COMMON §5 核查最新 main 的回归守卫；核验须区分直接与间接依据（PR merged、main 课程与 index、Sync、水位、context、Pages），轮询不超过约 40 分钟，超时如实报告 checkpoint；0 job 的 bot 派生噪声不代表失败。未发布时按 COMMON 发同一份 JSON，不另生成。
