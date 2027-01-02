# 18:00 晚课任务说明书

> **现行生效规则（优先级最高）**：`2027-01-03` 及以后以 **`curriculum_v2`（见文末第 5 节及 `data/review-phase.json#curriculum_v2`）**为准：词汇目标 **5 张**、背景 **15–25 词**、主对话 **8–10 行** + 藏台词 **4–6 行**、**`natural_expressions` 地道表达**（取消日常 `kind:"twist"` 改写；保留周日 `challenge` 复述）、**1 组快速易混词辨析（2 词，与同日早课不重，无候选须附合法 `confusable_skip_reason`）**、测试不变（普通 4 题 / 周日 9 题）。`2027-01-02` 及以前仍按第 1–4 节历史合同。

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实），再按本文件执行。17:30（Asia/Jakarta）启动，课程标注 18:00，分支 `lesson-release-YYYY-MM-DD-pm`，文件 `data/daily/D-pm.json`。侧重真实日常口语、对话理解、快速回应、句型迁移与实际情景应答，同主题换场景、不重演早课故事。

## 1. 必读资料、阶段开关与前置检查

- **规则**：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（结构唯一来源）、`docs/LESSON-QUALITY.md`（教学质量与审稿唯一来源）、`data/learning-pool-rules.json`、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。
- **数据**：固定同一 main SHA 读取 `data/daily/index.json`、`data/learning-runtime.json`、`data/lesson-context.json`、`data/daily/D-am.json`（当天早课）、前一天 PM、近 7 天已完成课程、最近一节已发布 PM（只参考结构）。**不得直接读/重算 `weakness-sync.json` 或 `daily-vocab-data.js`**。
- **阶段开关**：运行 `node .github/scripts/review-phase.js --date D --session pm`。`active=true` 时读 `docs/tasks/REVIEW-PHASE.md` 并执行下文（`2026-12-28` 起 `pm_interact` 生效）。若输出 `active=false`，改读[停用阶段归档](archive/2026-12-10-before-consolidation/PM-LESSON.md)（仅在明确停用阶段时使用，非当前要求）。
- **前置核对**：当天 AM 已发布且 `index.am=true`、`runtime.lesson_watermark` 为当天 08:00、`lesson-context.target` 指向当天 `pm / 18:00` 且来源哈希一致、runtime 来源统计有效（动态计算，不限制词库数量）；按 `docs/LESSON-RECOVERY.md` 先查恢复，不重建已存在稿件。

## 2. 选词与易混词复测检查

运行排序脚本：
```bash
node .github/scripts/rank-review-candidates.js --date YYYY-MM-DD --session pm
node .github/scripts/rank-confusable-pairs.js --date D --session pm
```
按 `counts` 与 `review_cycle` 锁定 **4–6 张词卡（目标 5，0 张 application 卡）**：新词最多 3 个 + 复习词按 `review_target`。优先选口语里真会说的复习词，偏书面词留给早课。

- **新词资格**：属 `runtime.new_pool`（`unfamiliar_new_pool` 已归 dont），排除 `unclassified`、`mastered` 和当天早课新词；合法 fuzzy ≥2 且 dont ≥1 时遵守 `PM_FUZZY_PRIORITY` / `PM_DONT_REQUIRED`。复习卡的 `is_oral_new=false`。口语新词按 `PM_ORAL_COUNT`（1–2 个，无候选即 0，`is_oral_new` 严按 `runtime.oral_new_pool`）。
- **重点复习**：属 `runtime.review_pool`，优先 `focus_pool` 2–3 个 + 到期低曝光弱词；按 `recommended_review` 含 1 组 `review_groups` 同词根词（无则反/近义并辨析）。遵守 `COMMON.md` §8（`exposure_ledger`、30 天轮换、词卡一周一次、`natural_recurrence`）；当天 `AM.review_vocab` / `AM.cycle_vocab` 不作 PM review；连续两次 PM 主动出现后冷却 3 天；新错最多 2 个（复习 6 个时最多 3 个）；`hard=true` 词换题型考。
- **来源核对与训练联动**：无应用卡；凡提及“今天08:00新学”或“今天08:00复习过的老词”须回查当天 AM（`cycle_vocab` 是老词）。快速/听词/自动训练反馈已汇总到 `runtime`，不读 localStorage、不改训练规则。

## 3. 现行晚课内容规范（字段详表见 `docs/LESSON-JSON-SCHEMA.md`）

- **标题双语**：`18:00 晚课｜印尼语标题 · 中文标题`。`phase` 照 `plan`；不写 `review` 和 `self_check`。
- **词卡与背景**：薄词卡（`formation`/`synonym_note` ≤150 字，突出常用搭配）；`reading.intro=true`（25–60 词、2–3 句背景，不剧透对话）。
- **情景对话（8–10 行）与藏台词（`dialogue.practice` 4–6 行）**：
  - 同主题换场景、换人物，不重演早课故事；所有词卡词必须进主对话（`PHASE_PM_DIALOGUE_WORDS`）；`dialogue.twist` 为非 0 转折下标；长短句交替，安排 2–3 句 3–7 词自然短回应（详 `LESSON-QUALITY.md` §7b）。
  - 藏台词（`PHASE_PM_PRACTICE`）：4–6 行、每行 ≤12 词、≥50% 改写；学习者台词配简短中文交流意图 `intent_cn` 与 1–3 个关键词提示 `keywords`（不泄露整句），鼓励用自己的话说出同一意图。
- **主动改写（`rewrite`）**：平时 1 道 `kind:"twist"`（周日另加 `kind:"challenge", mode:"retell"` 40–100 词连载复述）。提供对方消息 `prompt_id`（可选）+ 中文目的 `task`（≤120 字）+ 关键词 `hints` 和/或骨架 `frame`（网页默认折叠在「提示」内，与「参考答案」分开）。普通转折软目标 25–35 词、真正改变条件并完成全部意图。
- **当日小测（`daily_test.questions`）**：平时 2 选择 + 1 填空 + 1 排序（填空必须有一个下划线空位）；周日 9 题（4 选择 + 3 填空 + 2 排序 + `week_words` 6–12 词）。若 `rank-confusable-pairs.js` 返回 `retest_due`，优先复用 1–2 个现有题位做换场景辨析（不增题），只有实际完成才写 `confusable_retest_ids`，每组对应独立题位，真实正确答案含成员且解析对比另一成员（见 Schema）。每题 `explain` ≤90 字。
- **`lesson_focus`（2026-10-18 晚课起每节必填）**：3 词（来自本课词卡，遵守 2026-11-04 独立冷却 `LESSON_FOCUS_COOLDOWN`）+ 2 句型（≥1 来自本周 `plan.functions`；≥1 逐字共享当天早课句型 `PHASE_PM_SHARE_AM_PATTERN`；**自 `2026-12-28` 起共享句型必须由学习者扮演的角色在对话、藏台词或改写参考答案中实际说出** `PHASE_PM_LEARNER_PATTERN`；`example` **逐字取自本课**，`LESSON_FOCUS_PATTERN`）。

## 4. 审稿、校验与发布

1. 执行 `docs/LESSON-QUALITY.md` §0 同一次八项教学审稿 + `node .github/scripts/check-collocations.js --candidate data/daily/D-pm.json`。
2. 内容守卫：全课印尼语核对 `runtime.new_pool` 与 `theme-word-pool.js --date D --session pm`，清除未教词。
3. 本地真实运行以下全部校验并通过：
   - `node .github/scripts/validate-lesson-candidate.js --candidate data/daily/D-pm.json --date D --session pm`
   - `node .github/scripts/plan-lesson-publication.js --candidate data/daily/D-pm.json --date D --session pm --main-head "$(git rev-parse HEAD)"`
   - `node .github/scripts/regression-guard.js`
   - `node .github/scripts/check-recurrence.js --candidate data/daily/D-pm.json --date D --session pm`
4. **唯一发布流程**：按 `COMMON.md` §2 与 `docs/LESSON-RECOVERY.md`，在 `lesson-release-YYYY-MM-DD-pm` 只写 `data/daily/D-pm.json`，一次性 push，REST 开/复用唯一 PR（正文独立一行 `AUTO_PUBLISH_LESSON=1`），不自行合并。深讲已于 2026-11-10 取消（`docs/tasks/DEEP-TEACH.md` 仅历史）。
5. **验收（轮询 ≤40 分钟）**：确认 main 课程与 index、PR merged、`RELEASE_PREFLIGHT`、`LESSON_RELEASE_PUBLISHED`、Sync、`runtime.lesson_watermark="D 18:00"`、`new_words` 退出 `new_pool`、`lesson-context` 指向次日 08:00 及 Pages success 后报告 `VERIFIED_COMPLETE`。
6. **简洁中文汇报**：标题/Day、新词/复习词及理由、共享句型由学习者实说位置、复现与搭配检查结果、PR/commit/Pages 状态，以及 `docs/LESSON-QUALITY.md` §8 的**全课跨句逻辑检查**与**第二遍教学审稿**两行。

- 从2026-12-29起，普通晚课每道 daily_test.questions 显式写 target（当课有效词），该词必须在真实正确答案中出现；周日 target 属于 week_words，week_words 中每个词须在本周实际学过且仍具备训练资格，并出现在真实正确答案。到期辨析只在有效课内/周内 target 符合时复用题位，不得强凑。

## 5. 新版晚课 5 模块合同（`curriculum_v2`，`2027-01-03` 起生效）

当 `review-phase.js --date D --session pm` 输出 `curriculum_v2` 非空时，以本节及 `data/review-phase.json` 的 `curriculum_v2` 字段为准（`2027-01-02` 及以前仍按上文历史合同）：

- **目标时长**：12–15 分钟（实际用时需用户验证）。
- **五个主模块**：
  1. **01｜今日词汇**（`vocab`）：默认目标 **5 张**（4–6 张合法范围，0 张 application）；简洁可展开卡片与早课一致；所有词卡词必须进入主对话。
  2. **02｜情景对话（含藏台词）**（`reading` 背景 + `dialogue`）：背景 `reading.intro=true` 压缩至 **15–25 词**（1–2 句）；主对话 **8–10 行**（逐句发音、单句/全部中文切换）；藏台词 `dialogue.practice` **4–6 行**（每行 ≤12 词、≥50% 改写、配 `intent_cn` 与 1–3 个 `keywords`）。
  3. **03｜地道表达**（`natural_expressions`，**取消日常 `kind:"twist"` 主动改写**）：必须直接关联当天主对话或藏台词中的某一行（`source_type: "dialogue"|"practice"`、`line_index`、`speaker`、`original_id`、`original_cn`、`context_cn`、`direction`）；提供 **2–3 种**自然表达 `options: [{label, id, cn, note?}]`（每条 `id` ≤ **18 词**，标签与实质措辞必须有真实区别，禁止只改语气词）。周日 `kind:"challenge", mode:"retell"` 保留。
  4. **04｜易混词辨析**（`confusable_pair`）：每天目标 **1 组**快速辨析（原则上 **2 个词**，优先形近/音近/易听错/口语与正式形式）；必须与同日早课 `pair_id` 不同（候选充足时避免成员重复）；展示双词发音、简短中文区别、每词 1 个短例句与发音、1 句 `memory_tip`；不额外增加答题数量；无合法候选时省略并写明 `confusable_skip_reason`。
  5. **05｜今日测试**（`daily_test`）：普通晚课 **4 题**（2 选择 + 1 填空 + 1 排序），周日 **9 题**（4 选择 + 3 填空 + 2 排序 + `week_words` + 开口挑战）。到期 `retest_due` 不得重复占用同日早课已完成的复测。
- **早晚课句型联动**：晚课 2 个重点句型至少 1 个与当天早课逐字共享，且由学习者角色在对话、藏台词、`natural_expressions` 或周日复述中实际说出。

