# 08:00 早课任务说明书

先读 `docs/tasks/COMMON.md`（仓库访问、写入边界、失败处理、V4 停用、汇报诚实等共用规则），再按本文件执行。

用户在学印尼语（A2+ → B1，约 30 分钟一节，目标是实用的日常印尼语，中文是工作语言）。本任务的工作不是随手写一篇课文，而是：按用户真实的词汇状态选出合格词汇 → 做出完整课程 JSON → 交给仓库现有的校验与发布流程 → 核实词库同步和网页部署。首要目标是每天真正完成一节合格、能在网站上学习的 08:00 早课。

本任务约 07:24 开始；分支 `lesson-release-D-am`，课程文件 `data/daily/D-am.json`。18:00 晚课和 12:00 泛读由另外两个任务负责，本任务不碰它们。

## 一、必读资料

规则：`AGENTS.md`、`docs/REGRESSION-GUARD.md`、`data/learning-pool-rules.json`、`docs/LESSON-RECOVERY.md`、`docs/LESSON-JSON-SCHEMA.md`（含末尾 “Review cycle” 一节）、**`docs/LESSON-QUALITY.md`（教学审稿清单，必须逐条执行）**、`.github/scripts/validate-lesson-candidate.js`、`.github/scripts/plan-lesson-publication.js`。

数据：`data/learning-runtime.json`（词汇资格与复习候选，唯一资格来源）、`data/lesson-context.json`、`data/daily/index.json`、前一天的 PM 课程、最近 7 天已完成的课程、最近一节成功发布的 AM 课程（只参考 JSON 结构，不复制单词、例句和答案）。不需要读完整的 977 词库、`daily-vocab-data.js` 或 `weakness-sync.json`，也不要自行重算词池。

## 现行合同与历史边界

运行 `node .github/scripts/review-phase.js --date D --session am`。复习阶段已于 2026-11-16 启用；以脚本输出为准。`active=true` 且 `am_lite`、`am_zh2id`、`am_slim`、`story` 生效时，直接执行下文（现行完整合同），并读 `docs/tasks/REVIEW-PHASE.md` 的共用主题/复习规则，不再叠加旧结构。若明确输出 `active=false`，或恢复早于现行减量规则的历史原稿，按日期读取 [旧早课说明书](archive/2026-12-10-before-consolidation/AM-LESSON.md)、[旧复习阶段说明书](archive/2026-12-10-before-consolidation/REVIEW-PHASE.md) 与 [旧质量标准](archive/2026-12-10-before-consolidation/LESSON-QUALITY.md)，以脚本有效合同为准。仅停用阶段的旧合同：vocab 恰好 10 张、自然复现至少 10 个；不是当前规则。

## 二、先恢复，后生成

先查远端真实状态：main 上是否已有当天 AM 课程、index 是否已标 am=true、当天分支是否存在且有课程文件、是否已有同日 PR、是否有正在运行或刚失败的 lesson_release。

- **已正式发布**：不重新生成，只核验 Sync、runtime、lesson-context 和 Pages。
- **PR 已存在**：不重建、不开第二个 PR；核对 PR 状态、head SHA 和 Runner 日志，从断点继续。
- **分支有完整课程但没有 PR**：保留原课程，核对资格和结构后为同一分支开 PR。
- **只有分支、没有课程文件**：确认相对 main 的 ahead_by=0、无 index 改动、无同日 PR，才可当空分支复用；否则停止并保留证据。
- **什么都没有**：才进入生成。

## 三、数据基线

固定本次使用的 main SHA，runtime、lesson-context、index、rules 尽量从同一个 SHA 读取。确认：`rules.version` 与 `runtime.version`、`runtime.rules_version` 一致（目前都是 4，以回归守卫为准）；`runtime.stats.master_unique=977`；`runtime.lesson_watermark` 等于 index 最后完成的课程（正常应是昨天 18:00）；`lesson-context.target` 为今天、am、08:00；`lesson-context.source` 里的 runtime/index/rules 版本与哈希和读取的数据一致。

runtime 尚未同步时，不得用过期词池生成新课；先确认现有 Sync 是失败了还是还没结束。

## 四、先选词，再写课程（强制顺序）

严禁先想主题、写阅读，再凭感觉挑词。

先运行排序脚本：

`node .github/scripts/rank-review-candidates.js --date D --session am`

以 `counts` 和排序输出 `review_cycle` 确定合法新词、循环词与复习词。现行词卡 5–7 张（目标 6），合法新词先教，其余按 `cycle_words` 补足；`review_vocab` 4–6 个，和词卡不重复。主题新词与先教后用见 REVIEW-PHASE 第四节，主题词通常每节 2 个，以 runtime 实际候选为准。

### 4.1 新词资格

**2026-11-05 起阅读陌生词自动进新词卡**：第二词库阶段，已同步到云端的主动标记陌生词，若仍为 active、尚未正式教过、未排除且有中文释义，构建器会先放入 `runtime.unfamiliar_new_pool`，同时按合法 `dont` 放进 `runtime.new_pool_dont`。按本节有效新词名额和 dont-first 自动选，不单独再开一批词卡；必须写出可靠的中文释义、词根、常用搭配和例句，不可照搬用户初次划词时可能不准确的机器翻译。已正式学过的陌生词只从 `review_pool` 按原冷却规则复习，不得当作新词。未同步、已掌握或训练排除的陌生词不入课。977主库/第二库统计各自保持原口径。

每个新词必须同时：属于 runtime.new_pool；属于 new_pool_dont 或 new_pool_fuzzy；不属于 new_pool_unclassified；不是 mastered；不是昨晚 PM 的新词。

**dont-first**：在合法配额内优先 dont，只有合法 dont 不足才用 fuzzy 补足；977 主库合法 dont 优先，主库不足才用第二库补给词。不为主题替换合法词。

### 4.2 口语新词

- 按 Validator 的 `ORAL_COUNT` / `ORAL_DONT_PRIORITY` 执行：在 dont-first 配额内有 2 个可行的合法口语候选时用 2 个，先用 oral_new_pool_dont；只有 dont 不足本节配额、需要 fuzzy 补位时才可用 oral_new_pool_fuzzy。合法候选不足 2 个就按实际数量，没有就是 0 个，不凑数（`docs/LESSON-QUALITY.md` §7b：口语改为随词学，不追求口语新词数量）。同一标准语↔口语组不占两个新词名额。
- `is_oral_new=true` 的词必须真实存在于 runtime.oral_new_pool，不能凭感觉标记。
- 词条可能是字符串、数组或对象。按 Validator 的 word 归一化识别：字符串取本身，数组取第一个元素，对象取 word 字段，再 trim、lowercase 并做标点归一化。口语形、标准形和派生词不能随意当成同一个词条。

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

列一张内部选词表（单词｜分组 new-dont/new-fuzzy/cycle/review｜是否在合法池｜口语资格｜历史与冷却｜PASS/FAIL），逐项确认：新词全部合法；严格执行 dont-first；不与昨晚 PM 新词重复；口语标记真实；4–6 个复习词全部在 review_pool；词卡词与复习词不重复；冷却与 7 天规则满足；没有 mastered 或 unclassified。全部 PASS 才能锁定词表。

### 4.5 复习循环

- `cycle_vocab` 恰好列出词卡中非新词；循环词必须在 runtime.review_pool，`is_oral_new=false`，不得与 review_vocab 重复；合法新词已足够填满本节卡片时，不得写非空 cycle_vocab。照 `review_cycle.cycle_words` 及有效配额，不让已学词冒充新词；一个词确认掌握后自动退出。
- 循环词的词卡同样要有完整的构词、搭配、例句和辨析，但写法按“复习”来：先让学习者回忆，再给新的语境和新的搭配，不要照抄该词以前课程里的例句。阅读和输出任务要让循环词在新场景里主动使用。
- Validator 错误码：CYCLE_NOT_ACTIVE、CYCLE_NEW_REQUIRED、CYCLE_VOCAB_MISMATCH、CYCLE_WORD_INELIGIBLE、CYCLE_ORAL_FLAG。

### 4.6 复习词卡成组（原复习阶段 2.3）（2026-11-17 用户决定，2026-11-18 早课起）

为什么：近义词、反义词、长得像的词放在一起学，更容易分清，也记得牢。

- **排序输出的 `review_cycle.groups`**：选词脚本最多给 2 组（每组 2–3 个）：先找同词根（`same_root`），再找长得像的（`look_alike`：字母相同只是顺序不同，或 5 个字母以上只差一个字母，例如 `mengenali / mengenai`）。脚本只拿“最久没见”的填充词去换搭档，**最弱的词和答错的词从不被换掉**；组员在 `cycle_words` 里已经排在一起。直接照用 `cycle_words`，词卡按这个顺序排，组员相邻。
- **脚本给的组不到 2 组时，自己补 1 对近义词或反义词**：从本课词卡词里挑一个，再从 `runtime.review_pool` 里找它真正常见的近义 / 反义搭档（例如 `seenggaknya ↔ paling tidak`、`ramai ↔ sepi`），用它替换 1 个 `stale` 词（不换 `weak` 词），同样写进 `cycle_vocab`，词卡相邻。没有合适的就不补，不硬凑。
- **每组都要在 `review_cards.contrasts` 里讲清区别**（意思、用法或拼写差在哪），算进下文 1–3 组辨析里；`lesson_focus` 的 3 个词尽量包含一组。
- 本集连载里，同组的词尽量出现在同一个情节里。
- 汇报里列出用了哪几组、各是什么关系。

## 五、现行课程 JSON 规范

完整 JSON 文件，结构与以往成功发布的 AM 课程一致；逐字段的键名表见 `docs/LESSON-JSON-SCHEMA.md` 的 AM 一节。要点：

- **根字段**：date、session="am"、time="08:00"、day（按正式 index 确认，不是运行天数）、title（以 "08:00" 开头；标题双语（2026-10-17 用户要求）：`时间 早课/晚课｜印尼语标题 · 中文标题`，两种语言说同一件事，例如 `08:00 早课｜Main ke Rumah Baru Tante Lia · 去莉亚阿姨的新家做客`）、vocab、review_vocab、sentences、reading、quiz、output、review；复习循环时另加 cycle_vocab。可保留 Schema 允许的其他元数据，不得混入 PM 结构。
- **vocab**：按有效 `counts`（5–7 张）。每张有 word、display、audio_text（通常同 word，非空）、cn、en、root、root_cn（root 非空时必填）、formation（优先写构词关系、真实搭配和使用场景，不写空洞语法描述）、example、example_cn、synonym_note（实用辨析）、is_oral_new（布尔值）。
- **sentences**：恰好 5 句 `{"text","cn"}`，每句自然带一两个复习词，尽量复现当天核心词，围绕真实情境（日常沟通、购物交通、办公室、朋友、家庭等），不要 5 句互不相关的字典例句。至少 1 句是自然口语（`docs/LESSON-QUALITY.md` §7b）。

- `phase` 根字段：`{"theme_id":"...","day_role":"..."}` 照 `review-phase.js` 输出 `plan`；本周句型见 REVIEW-PHASE 第四节。

### 5.1 每周连载（原复习阶段 2.1）（2026-11-16 用户决定，2026-11-17 早课起）

为什么：学过的词要在不同的文章里碰到很多次才记得住；有情节的故事读起来不枯燥，会想知道后面发生什么。所以早课的阅读不再是一篇孤立的短文，而是**一周一个故事，每天一集**。

（2026-12-02 起：连载里只能用此前已有正式学习证据的主题词和当天词卡上的，见 REVIEW-PHASE 第四节「先教后用」。周一定连载标题时也一样。）

- **一周一个故事**：跟本周主题走（`plan.theme_id` / `plan.scenes`），周一到周日同一批人物、同一个地方。给人物起好记的印尼名字，身份写清楚（店主、客服、快递员、顾客……）。
- **先读前几集再写**：运行 `review-phase.js --date D --session am`，输出里的 `story` 给出本周第几集（`episode`）、连载名（`series`，第 1 集由你起名，之后整周照抄）和前几集的日期、标题。打开这些日期的 `data/daily/<日期>-am.json`，读它们的 `story` 和 `reading`，**接着写下一集**：人名、身份、地点、已经发生的事前后一致，不重复上一集的情节，也不把上一集重讲一遍。
- **每集一件完整的小事**：有起因、自然发展和结果；可以正常办事、闲聊、推进关系，也可以有麻烦或幽默，不必每集设置严重冲突。结尾可留小悬念或下一步（可选 `next_cn`），也可自然收尾。贴近成年人的生活，不说教、不写成课文腔；人物对话用引号，口语和情节照 `LESSON-QUALITY.md` §1、§3、§4。
- **词放进情节里**：本课词卡词和 `review_vocab` 在情节里自然出现（复现数照排序输出 `natural_recurrence.min_required`）；本周前几集出现过的复习词可以再出现，这正是连载的用处。不为塞词写别扭的句子。
- **长度**：110–160 个印尼语词，`reading.cn` 逐段对应。`reading.title` = 本集标题，`印尼语 · 中文`。
- **根字段 `story`**：
  ```json
  "story": {"series": "Toko Bu Narti · 纳尔蒂太太的网店", "episode": 2, "previously_cn": "上集：……（中文 1–2 句）", "next_cn": "下集：……（中文一句，可选）"}
  ```
  `episode` 必须等于输出的 `story.episode`（本周已发布的连载集数 + 1；某天没发出来就顺延，不跳号）。第 2 集起 `previously_cn` 必填，让没看上一集的人也接得上。
- **其余部分不变**：`sentences` 5 句（可以取自本集，也可以是同场景的常用句；网页每句都有朗读按钮）、`quiz`、`output`、`review_cards`、`lesson_focus` 照旧。小测里至少 1 题要靠读懂本集才能答对。
- **页面**：带 `story` 的早课先显示本集（上集回顾 → 正文 → 下集预告），再显示词卡和其余部分。
- 校验码：`PHASE_AM_STORY_MISSING`（缺 story）、`PHASE_AM_STORY_INVALID`（字段不全、缺本集标题或第 2 集起缺上集回顾）、`PHASE_AM_STORY_EPISODE`（集数不对）、`PHASE_AM_STORY_SERIES`（连载名和本周前几集不同）、`READING_INVALID`（不在 110–160 词）。

### 5.2 小测（原复习阶段 2.5）里的「中文 → 选印尼语」（2026-11-17 用户决定，2026-11-18 早课起）

为什么：复习阶段的目标是能用印尼语说出来。只看印尼语选中文，练的是认得；先看中文、在心里说出印尼语、再从相近的句子里挑对，更接近真正开口，又不会多数题都答不上来。

- **开关**：`review-phase.js` 输出 `am_zh2id: true` 时执行（`data/review-phase.json` 的 `am_zh2id.from` = 2026-11-18）。
- **`quiz` 仍是 3 题**：1 题照旧考读懂本集；**另外 2 题写成 `kind: "zh2id"`**：
  ```json
  {"kind": "zh2id", "question": "我已经习惯住在这里了。", "target": "terbiasa", "target_cn": "习惯了",
   "options": ["Aku sudah terbiasa tinggal di sini.", "Aku pernah terbiasa tinggal di sini.", "Aku sudah membiasakan tinggal di sini.", "Aku belum terbiasa tinggal di sini."],
   "answer_index": 0, "answer": "Aku sudah terbiasa tinggal di sini.", "point": "sudah / pernah / belum，terbiasa 的词缀",
   "explain": "中文说明：为什么 A 对、每个错项错在哪；口语里能说的变体也要提一句（例如 sudah biasa 也常说）。"}
  ```
- **`question`** 是一句自然的中文（日常或工作里真会说的话，最好接本集故事或本周主题），不写印尼语，不写提示。
- **`target`** 是本课词卡词或 `review_vocab` 里的词，原样出现在正确句子里；2 题的 `target` 不同，**至少 1 题的 `target` 在 `review_vocab` 里**（这样就满足“至少一题考复习词”）。`target_cn` 可选，写这个词的中文。
- **4 个选项都是完整的印尼语句子**（3 个词以上），**错项只能和正确句子差一个点**：`sudah / belum / pernah / masih`、`bisa / boleh / sempat`、`karena / supaya / sehingga`、词缀（`ter- / me- / di-`、`-kan / -i`）、语序、搭配的介词。不要用意思完全不同、一眼就能排除的句子。校验要求每个错项和正确句子至少有 40% 的词相同。
- 错项必须真的错（或在这个意思下不对）。按 `LESSON-QUALITY.md` §5 独立作答、验证唯一正确答案；优先真实词形、搭配、语义错误，不把口语里同样能说的表达当错项。理解题执行已有 12 月 7 日防猜测要求，正确项转述，错项用故事中的真实元素但错在事实或因果。
- **`point`** 一句话写考点；**`explain`** 用中文讲为什么对、错项错在哪。
- **页面**：先显示中文和「先在心里用印尼语说一遍」，点「看选项」才出现 4 个选项；答完显示考点和 🔊。答错时，对 `target` 记一次课程错词（同一课同一个词最多一次，和「忘了」一样），不改掌握状态；答对不记录。
- 校验码：`PHASE_AM_ZH2ID_COUNT`（不是恰好 2 题，或 2 题 target 相同）、`PHASE_AM_ZH2ID_INVALID`（字段不全、题干不是中文、选项不是印尼语句子、target 不在本课词里或不在正确句子里）、`PHASE_AM_ZH2ID_EASY`（错项和正确句子差太多）。
- 汇报里写出 2 题各考什么。

### 5.3 主动输出、词卡与复习卡（原复习阶段 2.2、2.6）

- **词卡变薄**：字段不变；`formation` 一行（词根 + 构词 + 最常用的 2 个搭配），**不超过 150 字**；`synonym_note` 只在真有容易混的词时写，不超过 150 字，没有就写 `""`（字段保留）；`example` 一句。校验码 `PHASE_AM_LITE_CARD`。
- **主动输出 3 句**：`reference_answer` 正好 **3 句**；`frame` 是它的骨架，**2–3 个** `……`；`task` **不超过 100 字**，只交代你是谁、跟谁说、要办成什么——要用的句型和词放进 `frame`，不在 `task` 里再列一遍。仍然接着本集故事。校验码 `PHASE_AM_LITE_OUTPUT`。
- `output` 含 task、frame、reference_answer、reference_cn；任务使用至少 2 个本课重点词；骨架与参考答案一一对应。
- `review_cards` 按现行要求必填；`recall` 2–6 个 `{cn,id}`（现行 Validator 还同时检查旧版 4–12 范围，因此实际填 4–6 个可同时满足两项检查），只放 `review_vocab` 中未上词卡的词；`contrasts` 1–3 组（每组 2–3 个词，格式 `{items:[{id,cn}],note}`），不写 `frames` / `apply`。同组辨析见上。仍写 `review` 3 条备用文本（3 秒主动提取、易混词或搭配、实际应用）。校验码 `PHASE_AM_SLIM_OUTPUT`、`PHASE_AM_SLIM_REVIEW_CARDS`。
  - 预检报 `AM_REVIEW_CARDS_INVALID` / `AM_REVIEW_CARDS_ANSWER` 时，按报错改一次；仍不通过就**删掉整个 review_cards**（既有校验和网页容错：仅在改一次仍无法通过时使用，正常生成仍按现行要求写齐；网页退回显示 3 段文字），不得为此改动 review 或其他内容。

- **lesson_focus**（今天的重点，2026-10-18 用户决定；**2026-10-18 晚课起每节必填**）：**不新增任何词或任务**，只是从本课已有内容里标出最值得掌握的部分（不是多学五项）。格式 `{"words":[3 个词],"patterns":[2 个 {pattern, cn, example, example_cn}]}`：
  - **2026-11-05 起早课强制新词优先**：words 恰好 3 个；本课至少有 3 个新词时，3 个必须全部从本课新词 `vocab`（扣除 `cycle_vocab`）中挑选。昨晚答错、近期很弱的老词仍留在 `review_vocab`、题目及回顾中，不得挤占今天新词的3个重点；选新词时优先实用、易忘、值得主动说出口的词。合法新词不足3个时，把这些新词**全部**列为重点，其余位置优先从本课 `cycle_vocab` 补足；循环词也不足时才从 `review_vocab` 补。11月4日及以前的已发布早课不追溯改动。
  - **2026-11-04 起独立重点冷却**（权威配置 `data/learning-pool-rules.json` 的 `lesson_focus_rotation`）：从 `data/daily/index.json` 中最近 7 天已完成的早晚课读取 `lesson_focus.words`；最近 72 小时内入选过重点的词默认不再选，最近 7 天已经入选 2 次的词也不再占重点。只限制“今天的重点”3 个位置，不影响合法新词、核心复习、应用词和阅读/对话自然复现。
  - **早课与晚课区分**：原来的“真实新错优先、到期弱词其次、新词最后”仅作为晚课重点选择的指导；早课以当天新词优先为硬条件，真实新错只影响当节 `review_vocab` 选取，不得突破该来源限制。早课复习循环时，循环词仍遵守72小时冷却；候选不足的既有冷却退让不改变“新词必须优先”的硬规则。
  - 生成后执行 `validate-lesson-candidate.js`；`AM_FOCUS_NEW_REQUIRED` 表示有足够的当天新词却没有优先占满3个重点，`AM_FOCUS_CYCLE_REQUIRED` 表示新词不足3个时没有先用 `cycle_vocab` 补重点；这两项从2026-11-05早课起生效。`LESSON_FOCUS_COOLDOWN` 是独立的72小时/7天重复重点检查（从11月4日起），修改时仅调整 `lesson_focus.words`，不改新词、复习、应用和历史课程。
  - patterns：恰好 2 个句型。pattern 用 `…` 标出可替换的部分（如 `Waktu masih …, …`），cn 是句型的中文意思；example 必须**逐字取自本课**（sentences、reading、词卡例句或 output 参考答案），example_cn 是它的中文。
  - 校验器检查：`LESSON_FOCUS_MISSING`（缺字段）、`LESSON_FOCUS_INVALID`（数量或字段不对）、`LESSON_FOCUS_WORD`（词不是本课的）、`LESSON_FOCUS_PATTERN`（例句不在本课里）。按报错改正，不得为此改动选词、题目或其他内容。

## 六、教学质量

执行 `docs/LESSON-QUALITY.md` 全部适用条款（含 `node .github/scripts/check-collocations.js --candidate data/daily/D-am.json`）。 按 §0 同一次五项教学审稿，薄词卡侧重理解与辨析，逐词检查三次接触；不增加词卡、题量或输出句数。

## 七、写入前校验

写正文前先做资格预检（4.4）。审稿后核对本说明书现行结构、有效配额、故事、句数、词卡、复习词、题目及答案、输出、复习卡、重点和日期/Day/时段/基线，再按以下顺序真实运行，全部通过才写入。

1. 内容守卫：把全部印尼语文本（阅读、句子、例句、选项、参考答案）分词，与 runtime.new_pool 比对；出现不属于今天新词的未教词，就换成已学词或基础词。
2. 复现检查：`node .github/scripts/check-recurrence.js --candidate data/daily/D-am.json --date D --session am`（输出 RECURRENCE_CHECK，ok=true，即 达到排序输出 `natural_recurrence.min_required` 的名单词出现在课文里，且有可用同词根组时 review_vocab 里用了其中一组）。不够就按 suggestions 优先在例句、sentences、output 参考答案里自然补上再查；必须在推送前通过。
3. `node .github/scripts/validate-lesson-candidate.js --candidate data/daily/D-am.json --date D --session am`（ok=true）
4. `node .github/scripts/plan-lesson-publication.js --candidate data/daily/D-am.json --date D --session am --main-head "$(git rev-parse HEAD)"`（ok=true，status=ready）
5. `node .github/scripts/regression-guard.js`

发现错误，先改同一份尚未提交的原稿再重跑；不降低标准，不借修结构之名更换已锁定的合法核心词。

## 八、发布（唯一流程）

1. 从最新 origin/main 在本地建分支 `lesson-release-D-am`，只提交 `data/daily/D-am.json` 这一个文件，**一次性** push（不要先推空分支，不要 force push）。推送后回读远端文件，确认内容完整、可解析、日期/session/time/词数正确，并记下 commit SHA。
2. 用 REST 开 PR：base=main，head=该分支，正文单独一行 `AUTO_PUBLISH_LESSON=1`。同一分支已有 PR 就复用，不开第二个。
3. 不要自己合并，也不要写 index。仓库 `sync-daily-vocab.yml` 的 lesson_release job 会验证作者、分支名和标记，基于最新 main 用权威 planner 校验，生成 index，执行 RELEASE_PREFLIGHT，按最终 head SHA squash merge，再触发 Sync（更新 daily-vocab、runtime、lesson-context）和 Pages 部署。
4. 核对的必须是最新 head SHA 的运行结果：RELEASE_PREFLIGHT `{"ok":true,"status":"ready"}` 和 LESSON_RELEASE_PUBLISHED。PR 页面出现绿勾不等于课程已发布。release PR 上偶尔会多出 0 个 job 的失败运行，那是 bot push 派生的无害噪声（`docs/REGRESSION-GUARD.md` “课程 release 的 main 前进与 bot 批准运行”），不要据此判断失败。

### 八-B、深讲（2026-11-10 起已取消）


2026-11-10 用户决定：深讲已取消。按 COMMON §2 执行；`docs/tasks/DEEP-TEACH.md` 仅历史记录。课程 PR 后直接验收。

## 九、失败与恢复

共用原则见 `docs/tasks/COMMON.md` §5，完整协议见 `docs/LESSON-RECOVERY.md`。早课补充：

- **资格或结构错误**（如 NEW_WORD_INELIGIBLE、ORAL_INELIGIBLE、REVIEW_INELIGIBLE、READING_INVALID、AM_CORE_COUNT、AM_QUIZ_COUNT、ANSWER_MISMATCH、CYCLE_*）：还没写入远端就改稿重验；已进入 PR 的，只按恢复协议在同一分支做有记录的修正，不改已确定的词汇资格和课程语义。
- **PR 或 Runner 失败**：不关闭原 PR、不开第二个；查原文件、当前 head SHA、Runner 原始日志，以及 main 是否已由合法流程完成。只是同步没完成，就恢复同步，不重做课程。
- **main 在发布中前进**：不强推。读取最新 main：课程已发布就转入验收；未发布就核对原候选在新基线下是否仍合法，复用原分支和 PR。
- **已合并但网页没更新**：只检查并修复真正失败的环节（Sync、runtime、lesson-context、Pages），不生成第二份课程。

## 十、验收（轮询不超过约 40 分钟，超时如实报告当前 checkpoint）

全部确认才可报告 VERIFIED_COMPLETE：main 上有当天 AM JSON；index 当天 am=true；PR merged=true；RELEASE_PREFLIGHT ok；出现 LESSON_RELEASE_PUBLISHED；随后的 Sync 成功；runtime.lesson_watermark = "D 08:00"；本节新词（复习循环时只看新词部分）已全部退出 new_pool；lesson-context.target 为当天 18:00 pm；Pages 部署 success。

Actions 日志可能因网络限制无法下载。此时以 PR merged=true、main 上的课程与 index、Sync 成功、watermark、lesson-context、Pages 成功作为间接依据，并说明哪些是直接核验、哪些是间接核验。

## 十一、汇报（简洁中文）

成功时报告：课程标题；新词（dont/fuzzy 与口语标记）；是否处于复习循环，若是则列出 cycle_vocab（哪些是 weak、哪些是 stale）和剩余新词数；复习词及选择理由（排序脚本是否运行、是否偏离推荐及原因、有无新错被顺延）；复现检查结果（带入了哪些 natural_recurrence 词、几个/要求几个，用了哪些 overused_in_text 词，复习词里用了哪一组同词根词或反义/近义词）；搭配黑名单检查结果；PR 编号；是否已正式发布；runtime 是否同步；Pages 是否成功；按 `docs/LESSON-QUALITY.md` 第 8 节写“全课跨句逻辑检查”和“第二遍教学审稿”两行；不再写深讲结果（深讲已于 2026-11-10 取消）。

失败时按 `docs/tasks/COMMON.md` §5 的要求说明。
