# 08:00 早课任务说明书

> **现行生效规则（优先级最高）**：`2027-01-03` 及以后以 **`curriculum_v2`（见文末第六节及 `data/review-phase.json#curriculum_v2`）**为准：短文 **85–100 词 / 2–3 段**、词汇目标 **6 张**、**2 个核心表达**（取消固定 5 句 `sentences`）、**1 组深度易混词辨析**（无候选须附合法 `confusable_skip_reason`）、复习与 **3 题小测（印词 ≤85）**。`2027-01-02` 及以前仍按第一至五节历史合同。

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实），再按本文件执行。A2+→B1，07:24 左右启动；分支 `lesson-release-D-am`，文件 `data/daily/D-am.json`，只生成当天 08:00 早课。

## 一、必读资料与现行开关

- **规则**：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`data/learning-pool-rules.json`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（结构唯一来源）、**`docs/LESSON-QUALITY.md`（教学质量与审稿唯一来源）**、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。
- **数据**：`data/learning-runtime.json`（唯一词汇资格来源）、`data/lesson-context.json`、`data/daily/index.json`、`data/confusable-words-index.json`（经排序脚本读取）、前一天已发布 PM（缺课则无）、近 7 天已完成课程、最近一节已发布 AM（只参考结构，不复制内容）。**不得直接读/重算 `weakness-sync.json` 或 `daily-vocab-data.js`**。
- **阶段开关**：先运行 `node .github/scripts/review-phase.js --date D --session am`。`active=true` 时读 `docs/tasks/REVIEW-PHASE.md` 并执行下文（`2026-12-28` 起 `am_confusable` 生效，以动态 `confusable_pair` 正式替代固定 `output`）。若明确输出 `active=false`，改读[停用阶段归档](archive/2026-12-10-before-consolidation/AM-LESSON.md)（仅在明确停用阶段时使用，非当前规则）。

## 二、先恢复，后生成；核对数据基线

- 按 `docs/LESSON-RECOVERY.md` 检查 main/index、当天分支 `lesson-release-D-am`、PR 与运行中工作流；已发布只验收，已有完整原稿/PR 只恢复不重建。
- 固定同一 main SHA，确认 `rules.version === runtime.version === runtime.rules_version`、runtime 来源统计有效（动态计算，不限制词库数量）、`runtime.lesson_watermark` 等于 index 最新完成课（正常为昨晚 18:00；若上一晚未发布，按实际已完成课程水位）、`lesson-context.target` 指向当天 `am / 08:00` 且来源哈希一致。若规范 context 仍指向缺失的旧课，执行 `node .github/scripts/build-lesson-context.js --date D --session am` 只读生成当天 context；不得补造旧课或修改历史 index。Sync 未完成时不拿过期词池出课。

## 三、先选词与易混词，再写课程（强制顺序）

运行两条只读排序脚本：
```bash
node .github/scripts/rank-review-candidates.js --date D --session am
node .github/scripts/rank-confusable-pairs.js --date D --session am
```
按 `counts` 与 `review_cycle` 锁定词卡 5–7 张（目标 6，合法新词先教，其余按 `cycle_words` 补足）与 `review_vocab` 4–6 个（与词卡不重）。主题新词与先教后用见 `REVIEW-PHASE.md` 第四节。

- **新词资格（dont-first）**：须属 `runtime.new_pool` 且属 `new_pool_dont` 或 `new_pool_fuzzy`（已含合法主题新词、`unfamiliar_new_pool`、重新激活词及合法 BIPA 筛选词），排除 `new_pool_unclassified`、`mastered` 和昨晚 PM 新词；`new_pool_dont` 优先，不足再用 `new_pool_fuzzy`。口语新词按 `ORAL_COUNT` / `ORAL_DONT_PRIORITY`（最多 2 个，不足按实数，`is_oral_new` 严按 `runtime.oral_new_pool`）。
- **复习词与成组**：均须属 `runtime.review_pool`。按 `recommended_review` 锁定，含 1 组 `review_groups` 同词根词（无可用组时可选反义/近义并讲清区别）。共用 `exposure_ledger`、新错间隔、30 天轮换、词卡一周一次与 `natural_recurrence` 见 `COMMON.md` §8；新错最多 2 个（复习 6 个时最多 3 个）；`hard=true` 词须在小测或辨析里换用法考。
- **复习循环与词卡成组**：`cycle_vocab` 恰好列出非新词卡（`is_oral_new=false`），照 `review_cycle.groups` 相邻排卡（最多 2 组，先同词根后形近；不足 2 组可从 `review_pool` 替换 1 个 `stale` 词配近/反义搭档，不换 `weak` 词）。
- **动态易混词辨析（`2026-12-28` 起）**：按 `rank-confusable-pairs.js` 输出选择至多 1 组（2 词为主，最多 3 词）。若 `skip_today=true` 或无高价值组合，**直接省略 `confusable_pair`**，不凑组、不恢复旧 `output`。若有 `retest_due`，优先在 `04｜小测` 复用 1 个合法题位换场景复测；只有实际完成辨析才记录 `confusable_retest_ids`，必须在真实正确答案中出现成员，并在解析中对比另一成员；target 不得代替答案。
- **资格预检（写正文前）**：内部核对所有词的分组、合法池、口语资格、昨晚 PM 排除、冷却与先教后用，全部 PASS 再写正文。

## 四、现行早课内容规范（字段详表见 `docs/LESSON-JSON-SCHEMA.md`）

- **标题双语**：`08:00 早课｜印尼语标题 · 中文标题`，禁混入 PM 字段。`phase` 照 `plan`。
- **01 本集词汇**：薄词卡（`formation`/`synonym_note` 各 ≤150 字，突出 2–3 个常用搭配，简单辨析留词卡，详细对比交 05）；`PHASE_AM_LITE_CARD`。
- **02 高频句子**：恰好 5 句 `{"text","cn"}`（至少 1 句自然口语），自然带入核心词与复习词；可为 `lesson_focus.patterns` 的 2 个重点句型各加 1–2 条 `extra_examples`（默认折叠）。
- **03 本周连载（`story` + `reading`）**：先读本周已发布各集，延续人物、地点与事实，`series` 整周不变，`episode` 顺延不跳号，第 2 集起填 `previously_cn`。110–160 词（软目标 120–140 词、短句均长 8–12 词），`reading.title` 双语。
- **04 当日小测（`quiz` 3 题）**：1 道读懂本集（印尼语题干）+ 2 道 `kind:"zh2id"`（完整中文题干、4 个印尼语选项、不同 `target` 且 ≥1 来自 `review_vocab`、≥40% 词重合、`PHASE_AM_ZH2ID_*`）。到期 `retest_due` 可复用其中一个合法题位。
- **05 易混词辨析（`confusable_pair`，`2026-12-28` 起正式替代固定 `output`）**：
  - 选出合格组合时按排序输出原样填写 `pair_id`、`relation_type`（type）、`mode`，再按 Schema 写 `words`（2–3 词，含中文、英文、必要词根/搭配、核心用法与 A2+–B1 印尼语解释）、同场景 `examples`（每句使用成员，覆盖全部成员）、一句话 `memory_tip`（可选 `summary_id/cn`）及 2–3 道即时 `checks`（不泄露答案）。控制在 1–2 分钟学完。
  - 无合适组合时**完整省略 `confusable_pair`**，页面自动隐藏并保持后续编号连续；**不得写入已取消的 `output` 或占位字段**（`PHASE_AM_OUTPUT_RETIRED`）。
- **06 课后复盘（`review` + `review_cards`）**：`review` 保留 3 条备用文本；`review_cards` 必填（`recall` 4–6 个不同的非词卡 `review_vocab`、`contrasts` 1–3 组，**不得与 05 重复同一组词**，不写 `frames`/`apply`）。`AM_REVIEW_CARDS_INVALID` 在同一原稿修正，现行课程不得删除必填的 review_cards。历史课程兼容只适用于旧日期。
- **`lesson_focus`（2026-10-18 晚课起每节必填）**：3 词（真新词优先 → `cycle_vocab` → `review_vocab`，遵守 2026-11-04 独立冷却 `LESSON_FOCUS_COOLDOWN`、`AM_FOCUS_NEW_REQUIRED`、`AM_FOCUS_CYCLE_REQUIRED`）+ 2 句型（≥1 逐字取自本周 `plan.functions`；`example` 必须**逐字取自本课**，`LESSON_FOCUS_PATTERN`）。

## 五、审稿、校验与发布

1. 执行 `docs/LESSON-QUALITY.md` §0 同一次八项教学审稿 + `node .github/scripts/check-collocations.js --candidate data/daily/D-am.json`。
2. 内容守卫：全课印尼语分词核对 `runtime.new_pool` 与 `theme-word-pool.js --date D --session am`，清除未教词。
3. 真实运行以下全部校验并全部通过：
   - `node .github/scripts/check-recurrence.js --candidate data/daily/D-am.json --date D --session am`
   - `node .github/scripts/validate-lesson-candidate.js --candidate data/daily/D-am.json --date D --session am`
   - `node .github/scripts/plan-lesson-publication.js --candidate data/daily/D-am.json --date D --session am --main-head "$(git rev-parse HEAD)"`
   - `node .github/scripts/regression-guard.js`
4. **唯一发布流程**：按 `COMMON.md` §2 与 `docs/LESSON-RECOVERY.md`，在 `lesson-release-D-am` 只提交 `data/daily/D-am.json`，一次性 push，REST 开/复用唯一 PR（正文独立一行 `AUTO_PUBLISH_LESSON=1`），不自己合并。深讲已于 2026-11-10 取消（`docs/tasks/DEEP-TEACH.md` 仅历史）。
5. **验收（轮询 ≤40 分钟）**：确认 main 课程与 index、PR merged、`RELEASE_PREFLIGHT`、`LESSON_RELEASE_PUBLISHED`、Sync、`runtime.lesson_watermark="D 08:00"`、新词退出 `new_pool`、`lesson-context.target` 指向当天 18:00 及 Pages success 后报告 `VERIFIED_COMPLETE`。
6. **简洁中文汇报**：标题、新词/循环词/复习词及选择理由、本次易混词辨析组（或跳过原因）与 `retest_due`、复现与搭配检查结果、PR/Sync/Pages 状态，以及 `docs/LESSON-QUALITY.md` §8 的**全课跨句逻辑检查**与**第二遍教学审稿**两行。

- 统一词汇资格：全部已学 active 词均参与复习排序，原目标、冷却和配额保持；两道词汇小测 target 必须为当节有效词，独立辨析检查的正确 target 必须在当前 new_pool 或 review_pool，已掌握/退出仅辅助对照。

## 六、新版早课 5 模块合同（`curriculum_v2`，`2027-01-03` 起生效）

当 `review-phase.js --date D --session am` 输出 `curriculum_v2` 非空时，以本节及 `data/review-phase.json` 的 `curriculum_v2` 字段为准（`2027-01-02` 及以前仍按上文历史合同）：

- **目标时长**：10–15 分钟（实际用时需用户验证）。
- **五个主模块**：
  1. **01｜今日短文**（`story` + `reading`）：**85–100 词**、**2–3 个自然段**；保留每周连载、人物连续性、全文/分段播放与中文翻译；`上集回顾` / `下集预告` 页面默认折叠；禁止为塞词硬编情节。
  2. **02｜今日词汇**（`vocab`）：默认目标 **6 张**（5–7 张合法范围）；已学词默认只显示印尼语与发音（先回忆→看答案→记得/模糊/忘了）；新词简洁展示印尼语、中文与发音；例句、词根、构词、英文与辨析折叠，不留大块空白。
  3. **03｜核心表达**（`lesson_focus.patterns`，**取消固定 5 句 `sentences` 必填**）：每天 **2 个**核心句型或高价值组合表达（如 `belum sempat`、`nggak jadi`、`malah jadi` 等，勿每天重复），每个 **1–2 个**自然例句（`example` + 可选 1 条 `extra_examples`），配中文与发音，至少 1 个具实用口语价值且 ≥1 个匹配本周 `plan.functions`。
  4. **04｜易混词辨析**（`confusable_pair`）：每天目标 **1 组**深度辨析（2–3 词，优先同根/近义/构词差异，与同日 PM `pair_id` 不得相同）；使用统一索引与长期覆盖账本（首轮未讲组优先）；无合法候选时省略并写明 `confusable_skip_reason`。
  5. **05｜复习与小测**（`review_cards.recall` + `quiz`）：`review_vocab` 目标 **5 个**且有效教学文本覆盖率 **100%**（仅在列表/中文/选项/元数据出现不算）；`review_cards.contrasts` 在新版为可选（不与 04 重复）；`quiz` 共 **3 题**（第 1 题短文理解印语题干 4 短选项；第 2 题 `zh2id` 中文选印语整句 4 选项；第 3 题词汇/搭配/语境辨析短填空或短选项），Q2/Q3 使用不同 `target` 且 ≥1 来自 `review_vocab`；三题印尼语题干+全部选项合计目标 **55–75 词**、**硬上限 85 词**（统一由 `countQuizIndonesianWords` 计算）。

