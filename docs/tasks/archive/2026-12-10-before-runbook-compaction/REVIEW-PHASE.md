# 复习阶段共用规则（2026-11-16 起已启用）

开关是 `data/review-phase.json` 的 `active`，以日期和脚本输出为准。本文件只负责共用主题、选词和启停；现行课程完整结构分别见 AM-LESSON.md / PM-LESSON.md。历史版本见 [归档](archive/2026-12-10-before-consolidation/README.md)。

## 一、先看开关（每节课都要做，必须实际运行）

```
node .github/scripts/review-phase.js --date D --session am|pm
```

- 输出 `"active": false`：**忽略本说明书全部内容**，按 AM/PM 说明书中的停用阶段归档入口及日期合同出课。
- 输出 `"active": true`：按 AM/PM 现行合同执行，并遵循本文件第四、五节。输出里的 `counts`、`plan`（本周主题和今天的分工）、`recurrence_min` 是准数，和本文不一致时以输出为准。
- 开关只认 `active` 是 `true` 且课程日期不早于 `activated_at`。课程 PR 里不得修改 `data/review-phase.json`、`data/themes.json` 或 `data/vocab-goals.json`。

## 二、早课

2.1 连载、2.2 输出及复习卡、2.3 成组、2.5 zh2id、2.6 减量：均已整理进 [AM-LESSON.md](AM-LESSON.md)，适用日期与原来一致。2.4 日常说法统一见质量标准 §7e。

## 三、晚课

3.1 藏台词与转折、3.2 减量及早晚共享句型：均已整理进 [PM-LESSON.md](PM-LESSON.md)，适用日期与原来一致。历史日期的完整旧条文只从归档读取。

## 四、主题周

- 主题表：`data/themes.json`，7 个主题按顺序每周一个，从 `theme_start_date`（周一）开始轮换。
- 一周分工（`day_role`）：周一到周三 `core` 核心场景；周四、周五 `variation` 同主题换情况；周六 `transfer` 把本周说法搬到别的场景；周日 `weekly_test`。
- **本周交流动作（2026-10-31 用户决定）**：每个主题配 2–3 个交流动作（如网店客服周：说明问题、解释原因、提出办法），每个动作有 2–3 个固定句型，见 `themes.json` 的 `functions`，`review-phase.js` 输出的 `plan.functions` 就是本周的。**每节课 `lesson_focus.patterns` 的 2 个句型里，至少 1 个必须逐字是本周的某个句型**，并加 `"function": "<动作 id>"`；它的 `example` 要真的用上这个句型（固定部分按顺序出现），照常从本课原文逐字摘。另一个句型照旧自由选。这样同几个句型一周里在不同情况下反复出现。句型不占复习词名额；为套句型写出别扭的句子就换本周另一个句型，不硬写。
- 周日晚课 = 本周小测 + 开口挑战：
  - `daily_test` 另加 `week_words`，列出 6–12 个本周（周一起）课程里教过或复习过的词，每个词都要在某道题里真的考到。**2026-11-29 起（2026-11-22 用户决定，`weekly_test_size`）周日小测加量到 9 题：4 选择 + 3 填空 + 2 排序**（每种题型的写法和平时一样，`week_words` 也随之可以多列几个、最多 12 个）。网页会把这一节标成「本周小测」并列出 `week_words`，把挑战题单独标成「🎤 开口挑战」。

  - **2026-12-06 起（`pm_lite`，见 PM-LESSON.md 现行合同）开口挑战为复述本周连载**：`{"kind": "challenge","mode":"retell","words":[3–6 个提示词],"task":"……","reference_answer":"……","reference_cn":"……"}`，不写 `functions`。`task` 一两句中文：不看参考，按顺序说说这一周连载里发生了什么；在同一 `task` 内给 3–4 个按实际已发布集数顺序排列的简短中文剧情锚点（用短语或箭头串联，不透露完整参考答案），实际可用事件不足时只写真实事件，不硬编未发布剧情；`words` 是本周（周一起）早晚课教过或复习过的词，每个都要用在参考复述里；`reference_answer` 是 40–100 词的印尼语参考复述（按集数顺序、口语化），`reference_cn` 是中文。网页标成「🎤 开口挑战」并列出提示词。校验码仍是 `PHASE_WEEKLY_CHALLENGE`。

- 主题只决定场景，不决定选哪些词：核心复习词仍由排序脚本按轮换、冷却和错词规则选；主题词靠阅读、对话和例句自然复现。学过的词不会因为换周而退出复习。
- **主题新词（2026-11-21 用户同意）**：主题周另配一张用户确认过的场景高频词表 `data/theme-words.json`（只收没学过的词；用户划掉的直接删除）。它们不用你挑：runtime 在上周日晚课发布后，每次只把下 2 个未教的主题词放进 `new_pool`（归为 dont），所以早课、晚课照现有规则「先教合法新词，其余是复习循环词」就会每节教 2 个，词卡总数不变。写这两张词卡时看 `runtime.theme_new_pool`（`[word, cn, formal, note, theme_id]`）：
  - 词卡的 `word` 写印尼人平时真说的形式（如 `ongkir`、`resi`、`COD`），`formal` 不为空时在释义或用法里用括号注正式说法（如「运费（正式：ongkos kirim）」）；`note` 是给你的用法提示，可以化用，不要原样整句照抄成内部说明。
  - 这两个词要在本课阅读 / 对话里自然出现，最好正好落在本周连载的情节里。
  - **先教后用（2026-12-02 用户同意，`theme-words.json` 的 `teach_first_from` 起）**：本周词表中此前尚无正式学习证据的主题词，不能出现在课文的任何地方——阅读、连载标题、句子、对话、词卡释义/例句/辨析、参考答案都算。生成前运行 `node .github/scripts/theme-word-pool.js --date D --session S`：`not_yet_taught` 里除了今天要教的（就是 `runtime.theme_new_pool`）都不能写；已教词证据包括已完成课程的词卡、目标课之前且水位一致的 runtime 旧词复习/自然复现池（不包括新词池）。错误收入本周词表的已教旧词不因周界重变成新词；缺少证据时仍不得提前使用；剧情需要时换成学过的说法（如 tempat tinggal 代替 domisili、antre 代替 nomor antrean），或把那段情节放到教过以后。起因：11-30 那周周一的连载就用了 5 个还没教的主题词，用户先在课文里碰到，过一两天才在词卡上见到。校验码 `THEME_WORD_NOT_TAUGHT_YET`。
  - 词表的顺序就是教的顺序，所以起草时按场景先后排（先出现的环节在前，如先取号、填表，再盖章、领证）。
  - 教过以后它们和别的词一样进复习（没有 weakness 记录的主题词以 priority 2 出现在 `review_pool`），不用另外处理。
  - 每周日上午由定时任务按下周主题起草下一张词表（先和全部学过 / 标过的词逐个比对，去掉学过的），推送给用户看；用户要划掉的词，下周一早课前删掉即可。

## 五、选词

照原说明书运行 `rank-review-candidates.js`。开关打开后它的输出会带 `review_phase`，并且已经：

- 用 `data/vocab-goals.json`（启用时由用户确认的词汇目标）把目标是“会认”的词移出核心词卡和复习名额（它们仍可以出现在阅读、对话里）；
- 给“要快”的词加分；真实新错照旧优先；
- 把自然复现最低数改成 `recurrence_min`。
- 30 天轮换和词卡一周一次等共用规则见 COMMON §8，照排序输出。

不得手工挑出排序结果以外的核心复习词。

## 六、不变的部分

确认掌握的定义、弱词池、快速/听词/自动三个训练、跨设备同步、发布流程、质量规则（`LESSON-QUALITY.md`）、系统用语禁令都不变。深讲已于 2026-11-10 取消，不生成、不发布。复习阶段不重置、不覆盖任何学习记录。

## 七、启用步骤（仅用户明确要求重新启用时）

1. 先把观察期结果和启用日期发给用户确认；启用日期取下一个周一（或用户指定的周一）。
2. 用户决定待确认的词汇目标后，从 `data/vocab-goals-suggested.json` 生成 `data/vocab-goals.json`：每个词 `{goal, fast}`，`observation_only` 不写或为 `false`，另记 `confirmed_at`。
3. 改 `data/review-phase.json`：`active: true`，`activated_at` 和 `theme_start_date` 都写启用的那个周一。
4. 跑全部测试和 `regression-guard.js`，确认 `review-phase.js --date 启用日 --session am` 输出 `active: true` 和正确的主题。
5. 开 PR 合并；避开 06:40–08:30 和 17:20–18:30。
6. 告诉用户从哪天哪节课开始变化。

## 八、停用 / 回退

把 `data/review-phase.json` 的 `active` 改回 `false` 即可：下一节课起按 AM/PM 的停用阶段归档入口恢复原规则（新词不足时按 10-14 的复习循环）。不删除、不改动任何学习记录；`data/vocab-goals.json` 可以留着，关闭期间没有程序读取它。
