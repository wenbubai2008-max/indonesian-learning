# 复习阶段共用规则（2026-11-16 起已启用）

> **现行生效规则**：`2027-01-03` 及以后早晚课结构以 `data/review-phase.json#curriculum_v2` 及 [AM-LESSON.md](AM-LESSON.md) / [PM-LESSON.md](PM-LESSON.md) 的 `curriculum_v2` 章节为准；`2027-01-02` 及以前保持历史合同。

开关是 `data/review-phase.json` 的 `active`，以日期和脚本输出为准。本文件只负责共用主题、选词和启停；现行课程完整结构分别见 AM-LESSON.md / PM-LESSON.md。历史版本见 [归档](archive/2026-12-10-before-consolidation/README.md)。

## 一、先看开关（每节课都要做，必须实际运行）

```
node .github/scripts/review-phase.js --date D --session am|pm
```

- 输出 `"active": false`：**忽略本说明书全部内容**，按 AM/PM 说明书中的停用阶段归档入口及日期合同出课。
- 输出 `"active": true`：按 AM/PM 现行合同执行，并遵循本文件第四、五节。输出里的 `counts`、`plan`（本周主题和今天的分工）、`recurrence_min` 是准数，和本文不一致时以输出为准。
- 开关只认 `active` 是 `true` 且课程日期不早于 `activated_at`。课程 PR 里不得修改 `data/review-phase.json`、`data/themes.json` 或 `data/vocab-goals.json`。

## 二、早课

现行合同（含 `2026-12-28` 起以动态 `confusable_pair` 替换固定 `output`，以及 `2027-01-03` 起 `curriculum_v2` 五模块早课）见 [AM-LESSON.md](AM-LESSON.md) 与 [LESSON-JSON-SCHEMA.md](../LESSON-JSON-SCHEMA.md)，日常说法见质量 §7e。

## 三、晚课

现行合同（含 `2026-12-28` 起学习者角色实说共享句型、藏台词意图/关键词提示，以及 `2027-01-03` 起 `curriculum_v2` 五模块晚课与 `natural_expressions` 地道表达）见 [PM-LESSON.md](PM-LESSON.md) 与 [LESSON-JSON-SCHEMA.md](../LESSON-JSON-SCHEMA.md)。

## 四、主题周

- 主题表：`data/themes.json`，现有 14 个主题按顺序每周一个，从 `theme_start_date`（周一）开始轮换。
- **主题扩充规则（2026-12-24 用户决定）**：第 8 周（2027-01-04）起依次进入餐馆与点菜、菜市场与超市、交通与打车、旅游与酒店、银行、手机与账单、洗衣、家政与维修、理发、按摩与休闲。主题快用完时，先对照已有主题补充未覆盖的印尼日常常见新主题，实在找不到再向用户提出，不急着循环；扩充主题表通过独立 PR，保持每周词表维护授权不变。
- 一周分工（`day_role`）：周一到周三 `core` 核心场景；周四、周五 `variation` 同主题换情况；周六 `transfer` 把本周说法搬到别的场景；周日 `weekly_test`。
- **本周交流动作（2026-10-31 用户决定）**：每个主题配 2–3 个交流动作（见 `plan.functions`）。**每节课 `lesson_focus.patterns` 的 2 个句型里，至少 1 个必须逐字是本周的某个句型**，并加 `"function": "<动作 id>"`；`example` 真实使用该句型且从本课原文逐字摘。句型不占复习词名额，不硬写别扭句。
- 周日晚课 = 本周小测 + 开口挑战：
  - 按 Schema：`daily_test.week_words` 为本周周一起 6–12 个已教/复习词，每个真实考到；9 题（4 选择+3 填空+2 排序）。本周若有到期复测的易混词组合（`rank-confusable-pairs.js` 的 `retest_due`），优先复用现有 1–2 道题位换场景复测，不新增题量、不强行凑数。
  - 开口挑战为复述本周连载：`{"kind": "challenge", "mode": "retell", "words": [...], "task": "…", "reference_answer": "…", "reference_cn": "…"}`（不写 `functions`），用 3–6 个本周词全部进入 40–100 词口语复述，给 3–4 个已发布剧情锚点。`PHASE_WEEKLY_CHALLENGE`。

- 主题只决定场景，不决定选哪些词：核心复习词仍由排序脚本按轮换、冷却和错词规则选；主题词靠阅读、对话和例句自然复现。学过的词不会因为换周而退出复习。
- **主题新词（2026-11-21 用户同意）**：用户确认的 `data/theme-words.json` 只收未学词，用户划掉即删除。上周日晚课发布后 runtime 按列表顺序每节放最多 2 个未教主题词入 `new_pool`（dont）；按合法新词优先/循环规则自动选，不增词卡、不手挑。词卡依据 `runtime.theme_new_pool`（`[word, cn, formal, note, theme_id]`）：
  - 词卡的 `word` 写印尼人平时真说的形式（如 `ongkir`、`resi`、`COD`），`formal` 不为空时在释义或用法里用括号注正式说法（如「运费（正式：ongkos kirim）」）；`note` 是给你的用法提示，可以化用，不要原样整句照抄成内部说明。
  - 本课已选作正式新词卡的主题词要在本课阅读 / 对话里自然出现；尚未选入词卡的释放词继续等候，不提前出现，最好正好落在本周连载的情节里。
  - **先教后用（2026-12-02 起，`teach_first_from`）**：生成前运行 `node .github/scripts/theme-word-pool.js --date D --session S`；`not_yet_taught` 中除本课正式词卡要教的词，不得出现在任何课程学习文字（包括标题、释义、例句、辨析和参考答案）。旧词须有已完成课程词卡或早于目标课且水位一致的 runtime 旧词复习/自然复现池证据（不含新词池）；已教旧词不因换周重变新词，缺证据仍不得提前使用。需要时换已学说法（如 tempat tinggal 替代 domisili）或延后剧情。`THEME_WORD_NOT_TAUGHT_YET`。完整历史案例见[快照](archive/2026-12-10-before-runbook-compaction/REVIEW-PHASE.md)。
  - 按场景先后排序；每周日上午起草、去重、推送用户确认，用户划掉的词周一早课前删掉，按 [THEME-WORDS.md](THEME-WORDS.md) 的既有独立维护流程。不据此新开任务。教过后照常进复习（无 weakness 记录的主题词 priority 2），不另外处理。

## 五、选词

运行 `rank-review-candidates.js`，按其 `review_phase` 输出：用户确认的“会认”目标词移出核心卡/复习名额（仍可进阅读、对话）；“要快”加分，真实新错仍优先，`recurrence_min` 覆盖基础最低数。30 天轮换和词卡一周一次等见 COMMON §8。不得手工挑排序外核心复习词。

## 六、不变的部分

确认掌握的定义、弱词池、快速/听词/自动三个训练、跨设备同步、发布流程、质量规则（`LESSON-QUALITY.md`）、系统用语禁令都不变。深讲已于 2026-11-10 取消，不生成、不发布。复习阶段不重置、不覆盖任何学习记录。

## 七、启用步骤（仅用户明确要求重新启用时）

非每日生成步骤。启用日期、观察结果、词汇目标确认、配置、测试、合并窗口及通知的完整原步骤见[精简前快照第七节](archive/2026-12-10-before-runbook-compaction/REVIEW-PHASE.md#七启用步骤仅用户明确要求重新启用时)，照原步骤执行，日常任务不得操作。

## 八、停用 / 回退

仅用户明确授权时，按原流程将 active 改为 false，下一节按原停用合同及复习循环执行；不删除、不重置、不覆盖学习记录，已确认目标文件可以留存（关闭时程序不读取）。详见[快照第八节](archive/2026-12-10-before-runbook-compaction/REVIEW-PHASE.md#八停用--回退)。
