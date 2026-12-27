# 08:00 早课任务说明书

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实等共用规则），再按本文件执行。

A2+→B1，约30分钟，以实用印尼语阅读、认词为主。07:24 左右启动；分支 `lesson-release-D-am`，文件 `data/daily/D-am.json`。只生成当天 08:00 早课，不碰晚课或泛读。

## 一、必读资料

规则：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`data/learning-pool-rules.json`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（含末尾 “Review cycle” 一节）、**`docs/LESSON-QUALITY.md`（教学审稿清单，必须逐条执行）**、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。

数据：`data/learning-runtime.json`（词汇资格与复习候选，唯一资格来源）、`data/lesson-context.json`、`data/daily/index.json`、前一天的 PM 课程、最近 7 天已完成的课程、最近一节成功发布的 AM 课程（只参考 JSON 结构，不复制单词、例句和答案）。不需要读完整的 977 词库、`daily-vocab-data.js` 或 `weakness-sync.json`，也不要自行重算词池。

## 现行合同与历史边界

运行 `node .github/scripts/review-phase.js --date D --session am`。复习阶段已于 2026-11-16 启用；以脚本输出为准。`active=true` 且 `am_lite`、`am_zh2id`、`am_slim`、`story` 生效时，直接执行下文（现行完整合同），并读 `docs/tasks/REVIEW-PHASE.md` 的共用主题/复习规则，不再叠加旧结构。若明确输出 `active=false`，或恢复早于现行减量规则的历史原稿，按日期读取 [旧早课说明书](archive/2026-12-10-before-consolidation/AM-LESSON.md)、[旧复习阶段说明书](archive/2026-12-10-before-consolidation/REVIEW-PHASE.md) 与 [旧质量标准](archive/2026-12-10-before-consolidation/LESSON-QUALITY.md)，以脚本有效合同为准。仅停用阶段的旧合同：vocab 恰好 10 张、自然复现至少 10 个；不是当前规则。

## 二、先恢复，后生成

先查 main/正式 index、当天唯一分支、PR 和运行中/刚失败的 lesson_release，按 `docs/LESSON-RECOVERY.md` 的 checkpoint 判断恢复、空分支复用、停止或首次生成。已发布只验收；完整原稿及已有 PR 只恢复，不重新生成；无可恢复稿件且不存在冲突才生成。

## 三、数据基线

固定本次使用的 main SHA，runtime、lesson-context、index、rules 尽量从同一个 SHA 读取。确认：`rules.version` 与 `runtime.version`、`runtime.rules_version` 一致（目前都是 4，以回归守卫为准）；`runtime.stats.master_unique=977`；`runtime.lesson_watermark` 等于 index 最后完成的课程（正常应是昨天 18:00）；`lesson-context.target` 为今天、am、08:00；`lesson-context.source` 里的 runtime/index/rules 版本与哈希和读取的数据一致。

runtime 尚未同步时，不得用过期词池生成新课；先确认现有 Sync 是失败了还是还没结束。

## 四、先选词，再写课程（强制顺序）

严禁先想主题、写阅读，再凭感觉挑词。

先运行排序脚本：

`node .github/scripts/rank-review-candidates.js --date D --session am`

以 `counts` 和排序输出 `review_cycle` 确定合法新词、循环词与复习词。现行词卡 5–7 张（目标 6），合法新词先教，其余按 `cycle_words` 补足；`review_vocab` 4–6 个，和词卡不重复。主题新词与先教后用见 REVIEW-PHASE 第四节，主题词通常每节 2 个，以 runtime 实际候选为准。

### 4.1 新词资格

第二词库阶段，已同步、active、未正式教过、未排除且有中文释义的阅读陌生词已由构建器纳入 `runtime.unfamiliar_new_pool` 与合法 `new_pool_dont`，按 dont-first 和原配额自动选，不另开词卡。审准中文释义、词根、搭配和例句，不照搬划词翻译；已教词只按 `review_pool` 冷却复习，未同步/mastered/训练排除者不入课，977 与第二库统计不变。

每个新词必须同时：属于 runtime.new_pool；属于 new_pool_dont 或 new_pool_fuzzy；不属于 new_pool_unclassified；不是 mastered；不是昨晚 PM 的新词。

**dont-first**：在合法配额内优先 dont，只有合法 dont 不足才用 fuzzy 补足；977 主库合法 dont 优先，主库不足才用第二库补给词。不为主题替换合法词。

### 4.2 口语新词

- 按 Validator 的 `ORAL_COUNT` / `ORAL_DONT_PRIORITY` 执行：在 dont-first 配额内有 2 个可行的合法口语候选时用 2 个，先用 oral_new_pool_dont；只有 dont 不足本节配额、需要 fuzzy 补位时才可用 oral_new_pool_fuzzy。合法候选不足 2 个就按实际数量，没有就是 0 个，不凑数（`docs/LESSON-QUALITY.md` §7b：口语改为随词学，不追求口语新词数量）。同一标准语↔口语组不占两个新词名额。
- `is_oral_new=true` 的词必须真实存在于 runtime.oral_new_pool，不能凭感觉标记。
按 Validator 归一化词条（字符串本身/数组首项/对象 word，trim、lowercase、标点归一）；不把口语形、标准形、派生词随意合并。

### 4.3 复习词：4–6 个（根字段 `review_vocab`，字符串数组）

资格：每个词必须属于 runtime.review_pool，不与本节词卡的词重叠。focus_pool 是高优先候选，不是独立资格来源。

以排序脚本输出的 recommended_review 为起点锁定复习词。

- **同词根成组（2026-10-15 用户决定）**：review_vocab 里放 1 组 2–3 个同词根的词（例如 mengeluh / ngeluh / keluhan）。排序输出 `review_groups` 列出当节可用的组，`recommended_review` 已尽量放进最优的一组（`review_group_applied`）；真实新错仍优先，不因成组被挤掉。有可用组却不用，复现检查会不通过。没有可用同词根组时，可选 1 对反义词，或 1 对近义词（近义词要在小测或复盘里讲清区别）。成组的词在阅读、句子和题目里尽量放在同一场景，让学习者看出词缀变化。

若要偏离推荐，写明理由，并确认仍满足下面的规则。脚本无法运行时按文字规则人工执行，并在报告中说明。

共用 `exposure_ledger`、新错间隔、30 天轮换、词卡一周一次及 `natural_recurrence` 见 COMMON §8；照排序脚本输出执行，不自行放宽。

- 错词配额：新错最多 2 个（复习 6 个时最多 3 个），其余名额给到期最久、最近曝光最少的词。没排上的新错下一节优先。
- 同等条件下的优先顺序：最近真实答错或重新标为不会 > memory_dont > memory_fuzzy > 其他 active；再优先核心曝光少、到期久、更值得主动输出训练的词。
- 排序输出 `hard=true` 的词（累计答错 ≥3 次）：在 quiz 或 output 里换一种用法考它，并在复盘里补一句辨析或典型搭配。

### 4.4 资格预检（写正文前，不得跳过）

锁词前列内部表（词、分组 new-dont/new-fuzzy/cycle/review、合法池、口语资格、历史/冷却、PASS/FAIL），核对 §4.1–4.3 及 COMMON §8：dont-first、昨晚 PM 新词排除、组间不重复、mastered/unclassified 排除、口语标记与 7 天规则；全部 PASS 才写正文。

### 4.5 复习循环

- `cycle_vocab` 恰好列出词卡中非新词；循环词必须在 runtime.review_pool，`is_oral_new=false`，不得与 review_vocab 重复；合法新词已足够填满本节卡片时，不得写非空 cycle_vocab。照 `review_cycle.cycle_words` 及有效配额，不让已学词冒充新词；一个词确认掌握后自动退出。
- 循环词的词卡同样要有完整的构词、搭配、例句和辨析，但写法按“复习”来：先让学习者回忆，再给新的语境和新的搭配，不要照抄该词以前课程里的例句。阅读和输出任务要让循环词在新场景里主动使用。
- Validator 错误码：CYCLE_NOT_ACTIVE、CYCLE_NEW_REQUIRED、CYCLE_VOCAB_MISMATCH、CYCLE_WORD_INELIGIBLE、CYCLE_ORAL_FLAG。

### 4.6 复习词卡成组（原复习阶段 2.3）（2026-11-17 用户决定，2026-11-18 早课起）


- **`review_cycle.groups`**：照 `cycle_words` 顺序排卡，最多 2 组、每组 2–3 个，先同词根 `same_root` 后形近 `look_alike`（字母换序或 5 个字母以上仅差一字母，如 mengenali / mengenai）。脚本只换 stale 填充词，不换最弱词/新错词；组员相邻。
- **脚本给的组不到 2 组时，自己补 1 对近义词或反义词**：从本课词卡词里挑一个，再从 `runtime.review_pool` 里找它真正常见的近义 / 反义搭档（例如 `seenggaknya ↔ paling tidak`、`ramai ↔ sepi`），用它替换 1 个 `stale` 词（不换 `weak` 词），同样写进 `cycle_vocab`，词卡相邻。没有合适的就不补，不硬凑。
- **每组都要在 `review_cards.contrasts` 里讲清区别**（意思、用法或拼写差在哪），算进下文 1–3 组辨析里；`lesson_focus` 的 3 个词尽量包含一组。
- 本集连载里，同组的词尽量出现在同一个情节里。
- 汇报里列出用了哪几组、各是什么关系。

## 五、现行课程 JSON 规范

完整 JSON 文件，结构与以往成功发布的 AM 课程一致；逐字段的键名表见 `docs/LESSON-JSON-SCHEMA.md` 的 AM 一节。要点：

- 根字段、词卡键名及类型按 `docs/LESSON-JSON-SCHEMA.md` 的 AM 节（含 cycle_vocab）；Day 按正式 index。**标题双语**：`08:00 早课｜印尼语标题 · 中文标题`，两种语言说同一件事，禁止混入 PM 字段。词卡构词优先准确关系、真实搭配和使用场景，不写空洞语法。
- **sentences**：恰好 5 句 `{"text","cn"}`，每句自然带一两个复习词，尽量复现当天核心词，围绕真实情境（日常沟通、购物交通、办公室、朋友、家庭等），不要 5 句互不相关的字典例句。至少 1 句是自然口语（`docs/LESSON-QUALITY.md` §7b）。

- `phase` 根字段：`{"theme_id":"...","day_role":"..."}` 照 `review-phase.js` 输出 `plan`；本周句型见 REVIEW-PHASE 第四节。

### 5.1 每周连载（原复习阶段 2.1）（2026-11-16 用户决定，2026-11-17 早课起）


（2026-12-02 起：连载里只能用此前已有正式学习证据的主题词和当天词卡上的，见 REVIEW-PHASE 第四节「先教后用」。周一定连载标题时也一样。）

- **一周一个故事**：跟本周主题走（`plan.theme_id` / `plan.scenes`），周一到周日同一批人物、同一个地方。给人物起好记的印尼名字，身份写清楚（店主、客服、快递员、顾客……）。
- **先读前几集再写**：按 `review-phase.js` 的 `story` 输出打开本周已发布各集的 `story` / `reading`，接续事件；首集定 series，整周不改。人物、身份、地点、已发生事实一致，不重演或重讲上一集。
- **每集一件完整的小事**：有起因、自然发展和结果；可以正常办事、闲聊、推进关系，也可以有麻烦或幽默，不必每集设置严重冲突。结尾可留小悬念或下一步（可选 `next_cn`），也可自然收尾。贴近成年人的生活，不说教、不写成课文腔；人物对话用引号，口语和情节照 `LESSON-QUALITY.md` §1、§3、§4。
- **词放进情节里**：本课词卡词和 `review_vocab` 在情节里自然出现（复现数照排序输出 `natural_recurrence.min_required`）；本周前几集出现过的复习词可以再出现，这正是连载的用处。不为塞词写别扭的句子。
- **长度**：110–160 个印尼语词（软目标优先 **120–140 词**、短句均长 8–12 词，不强行凑词或结尾说教，详见 `docs/LESSON-QUALITY.md` §1、§4），`reading.cn` 逐段对应。`reading.title` = 本集标题，`印尼语 · 中文`。
- `story` 键名见 Schema：`series`、`episode`（已发布集数+1，缺课顺延不跳号）、第 2 集起 `previously_cn` 必填（中文1–2句），可选 `next_cn`（中文一句）。实用句可取本集或同场景；小测至少 1 题必须读懂本集才能答对。按 `PHASE_AM_STORY_*` / `READING_INVALID` 的实际详情校正。页面布局说明保留在[精简前快照](archive/2026-12-10-before-runbook-compaction/AM-LESSON.md)，不改变网页。

### 5.2 小测（原复习阶段 2.5）里的「中文 → 选印尼语」（2026-11-17 用户决定，2026-11-18 早课起）


- **开关**：`review-phase.js` 输出 `am_zh2id: true` 时执行（`data/review-phase.json` 的 `am_zh2id.from` = 2026-11-18）。
- **`quiz` 仍是 3 题**：1 题照旧考读懂本集；**另外 2 题写成 `kind: "zh2id"`**：
  ```json
  {"kind": "zh2id", "question": "我已经习惯住在这里了。", "target": "terbiasa", "target_cn": "习惯了",
   "options": ["Aku sudah terbiasa tinggal di sini.", "Aku pernah terbiasa tinggal di sini.", "Aku sudah membiasakan tinggal di sini.", "Aku belum terbiasa tinggal di sini."],
   "answer_index": 0, "answer": "Aku sudah terbiasa tinggal di sini.", "point": "sudah / pernah / belum，terbiasa 的词缀",
   "explain": "中文说明：为什么 A 对、每个错项错在哪；口语里能说的变体也要提一句（例如 sudah biasa 也常说）。"}
  ```
- 按 Schema 的 zh2id 结构：自然完整中文题干，不加印尼语或提示；两个不同 target 来自词卡或 review_vocab，至少一个来自 review_vocab，原样进入正确句，target_cn 可选。4 个完整印尼语选项（≥3词），每个错项与正确项只差一个真实考点，≥40% 词重合（体貌/情态/连接词/词缀/介词/语序等）。错项须真的错，按质量 §5 独立作答、防猜测；point 写考点，explain 用中文说明对错及自然变体。校验码 `PHASE_AM_ZH2ID_*`。既有显示、按 target 记错（同课同词一次，答对不记录、不改掌握状态）保持不变，完整说明见[快照](archive/2026-12-10-before-runbook-compaction/AM-LESSON.md)。
- 汇报里写出 2 题各考什么。

### 5.3 主动输出、词卡与复习卡（原复习阶段 2.2、2.6）

- **薄词卡**：按 Schema 的字段/各 ≤150 字上限；formation 写词根、构词、两个常用搭配，synonym_note 仅在有易混词时写，否则保留空字符串；example 一句（软目标 6–12 词、单句一意、日常自然搭配，见 `docs/LESSON-QUALITY.md` §2）（`PHASE_AM_LITE_CARD`）。
- **主动输出**：按 Schema 的 3 句参考答案、2–3 个空和 task ≤100 字；task 只交代角色、对象、目的，词和句型放 frame；接本集、用至少 2 个本课重点词，骨架与答案一一对应（`PHASE_AM_LITE_OUTPUT`）。软目标按 `docs/LESSON-QUALITY.md` §6：参考答案优先 20–30 词（每句 6–12 词），`frame` 固定文字占 40%–60%，至少一空需独立组织 4 词以上表达，避免三空都只填单个词。
- **review_cards**：按 Schema 必填，实际 recall 4–6 个，只用未上词卡的 review_vocab；contrasts 1–3 组、每组 2–3 词，讲清组内关系；不写 frames/apply。`review` 保留 3 条备用文本（主动提取、易混词/搭配、实际应用）。`PHASE_AM_SLIM_OUTPUT` / `PHASE_AM_SLIM_REVIEW_CARDS`。
  - `AM_REVIEW_CARDS_INVALID` / `AM_REVIEW_CARDS_ANSWER` 按报错在原稿中修正，遵守原稿恢复协议的有界修正。当前复习阶段 `review_cards` 必填，不得通过删字段绕过。历史可选字段合同仍保留原容错：仅在 Validator 允许缺省的日期，改一次仍失败才**删掉整个 review_cards**，不改 review 或其他内容；网页退回 3 段备用文本。

- **lesson_focus（2026-10-18 晚课起每节必填）**：3 词、2 句型，标出现有内容的重点，不增词/任务。自 2026-11-05 起，若至少 3 个新词，三个重点全部从 `vocab` 排除 `cycle_vocab` 后的真新词选；不足则全部新词→cycle_vocab→review_vocab。优先实用、易忘、值得开口的词。真实新错只影响 review_vocab，不挤占新词重点。按 COMMON §8 独立重点冷却（2026-11-04 起），不足仅按既有规则退让，不破坏新词优先，不追溯历史。
  - `patterns` 按 Schema：用 `…` 标可替换部分，cn 为句型中文，example 必须**逐字取自本课**（sentences、reading、词卡例句或 output 参考答案），example_cn 对应；本周交流动作按 REVIEW-PHASE。
  - `AM_FOCUS_NEW_REQUIRED`、`AM_FOCUS_CYCLE_REQUIRED`、`LESSON_FOCUS_COOLDOWN`、`LESSON_FOCUS_MISSING`、`LESSON_FOCUS_INVALID`、`LESSON_FOCUS_WORD`、`LESSON_FOCUS_PATTERN` 按 Validator 详情修正，仅调整重点字段，不改合法选词、题目或其他内容。

## 六、教学质量

执行 `docs/LESSON-QUALITY.md` 全部适用条款（含 `node .github/scripts/check-collocations.js --candidate data/daily/D-am.json`）。 按 §0 同一次八项教学审稿，薄词卡侧重理解与辨析，逐词检查三次接触；不增加词卡、题量或输出句数。

## 七、写入前校验

完成 §4.4 资格预检与教学审稿，核对有效结构/配额、故事、题目答案、输出、复习卡、重点及日期/Day/时段/基线；以下检查真实运行、全部通过才写入。

1. 内容守卫：把全部印尼语文本（阅读、句子、例句、选项、参考答案）分词，与 runtime.new_pool 比对；出现不属于今天新词的未教词，就换成已学词或基础词。
2. 复现检查：`node .github/scripts/check-recurrence.js --candidate data/daily/D-am.json --date D --session am`（输出 RECURRENCE_CHECK，ok=true，即 达到排序输出 `natural_recurrence.min_required` 的名单词出现在课文里，且有可用同词根组时 review_vocab 里用了其中一组）。不够就按 suggestions 优先在例句、sentences、output 参考答案里自然补上再查；必须在推送前通过。
3. `node .github/scripts/validate-lesson-candidate.js --candidate data/daily/D-am.json --date D --session am`（ok=true）
4. `node .github/scripts/plan-lesson-publication.js --candidate data/daily/D-am.json --date D --session am --main-head "$(git rev-parse HEAD)"`（ok=true，status=ready）
5. `node .github/scripts/regression-guard.js`

发现错误，先改同一份尚未提交的原稿再重跑；不降低标准，不借修结构之名更换已锁定的合法核心词。

## 八、发布（唯一流程）

按 COMMON §2 和 `docs/LESSON-RECOVERY.md` 发布：最新 main 的 `lesson-release-D-am` 只提交 `data/daily/D-am.json`，一次性 push，回读核对完整性、结构、日期/时段/词数及 SHA；REST 开或复用唯一 PR，正文独立一行 `AUTO_PUBLISH_LESSON=1`。不自己合并/写 index；lesson_release 负责最新 main 下的两文件事务、Sync/Pages。核验最终 head 的 `RELEASE_PREFLIGHT`（ok=true,status=ready）和 `LESSON_RELEASE_PUBLISHED`，绿勾不等于发布；0-job bot 派生噪声不是失败。

### 八-B、深讲（2026-11-10 起已取消）

按 COMMON §2，不生成、不发布深讲；`docs/tasks/DEEP-TEACH.md` 仅历史。课程 PR 后直接验收。

## 九、失败与恢复

按 COMMON §5 和 `docs/LESSON-RECOVERY.md`：资格/结构错改同一原稿，远程只允许协议规定的一次有记录结构修正，不改已锁定词及语义；PR/Runner 失败、main 前进、已合并未同步或网页未更新，核对真实 head、原始错误和 checkpoint，只恢复相应环节，不重建课程/PR、不强推。

## 十、验收（轮询不超过约 40 分钟，超时如实报告当前 checkpoint）

全部确认才可报告 VERIFIED_COMPLETE：main 上有当天 AM JSON；index 当天 am=true；PR merged=true；RELEASE_PREFLIGHT ok；出现 LESSON_RELEASE_PUBLISHED；随后的 Sync 成功；runtime.lesson_watermark = "D 08:00"；本节新词（复习循环时只看新词部分）已全部退出 new_pool；lesson-context.target 为当天 18:00 pm；Pages 部署 success。

日志不可下载时按 COMMON §4 区分直接/间接核验，确认 PR merged、课程/index、Sync、水位、context、Pages，不虚报。

## 十一、汇报（简洁中文）

成功时报告：课程标题；新词（dont/fuzzy 与口语标记）；是否处于复习循环，若是则列出 cycle_vocab（哪些是 weak、哪些是 stale）和剩余新词数；复习词及选择理由（排序脚本是否运行、是否偏离推荐及原因、有无新错被顺延）；复现检查结果（带入了哪些 natural_recurrence 词、几个/要求几个，用了哪些 overused_in_text 词，复习词里用了哪一组同词根词或反义/近义词）；搭配黑名单检查结果；PR 编号；是否已正式发布；runtime 是否同步；Pages 是否成功；按 `docs/LESSON-QUALITY.md` 第 8 节写“全课跨句逻辑检查”和“第二遍教学审稿”两行；不再写深讲结果（深讲已于 2026-11-10 取消）。

失败时按 `docs/tasks/COMMON.md` §5 的要求说明。
