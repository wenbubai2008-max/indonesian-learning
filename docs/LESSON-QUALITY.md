# 课程教学质量与审稿清单（08:00 早课、18:00 晚课共用）

早晚课共用教学审稿要求，凡写“必须”均不放宽。AM 以 sentences/output/quiz 对应 PM 的 dialogue/rewrite/choice。资格、数量、结构以有效规则、Schema 和 Validator 为准；不增题/字段、不改程序与词库，不追改历史课程或已保存原稿。历史背景和完整反例见[精简前快照](tasks/archive/2026-12-10-before-runbook-compaction/LESSON-QUALITY.md)，按需查阅。

## 0. 固定执行顺序

锁定合法词表 → 写初稿 → 第二遍教学审稿（下列五项是同一次审稿的检查维度，不是重新生成五次）→ 搭配黑名单检查 → 复现检查（`check-recurrence.js`）→ 内容守卫脚本、Validator、planner、回归守卫 → 提交 GitHub 发布。

1. **语言自然度（§1、§7b、§7e）**：逐句检查人物关系、场合、语序和真实搭配，朗读晚课台词并修正教材腔和凑词痕迹。
2. **词卡准确性（§2）**：核对词义、词根、词缀、语域、典型搭配与易混词，使用反例检验。
3. **情节与翻译（§3、§4、§7c）**：核对人物、时间、因果、中文对应及连载连续性，区分独立例句和同一事件。
4. **练习有效性（§5–7）**：遮住答案独立作答，核对唯一正确项、干扰项、输出的迁移价值及新词三次接触。
5. **学习负担**：核对有效数量、字数上限和板块重复；晚课长台词优先精简（行长只是软目标，不新增阻断校验）。

发现问题实际修改同一份原稿，再做原有技术检查；只使用现有 §8 两行汇报简述实际改动，不额外生成审稿报告或课程。

**搭配黑名单检查（2026-10-14）：** `node .github/scripts/check-collocations.js --candidate <课程或泛读 JSON>`；对照 `data/lesson-collocation-watchlist.json`，有警告就改句，改不了如实报告（不阻断发布）。以后点评新增不自然搭配由维护流程追加清单。

先按有效资格和排序锁定合法核心词，再根据语义关系设计场景。晚课锁词前遵守 PM 说明书已有的口语适用性要求；锁词后不借审稿擅改核心词。写台词先问角色要办什么事、为什么此刻会这么说，再用自然搭配表达；非必需复现可放到更合适的合法板块，不为词编情节。

## 1. 逐句母语化审稿

把全课所有印尼语（词卡例句、sentences、阅读、对话、选项、fill/order、rewrite / output 参考答案）逐句重读，问：

- 印尼成年人真实聊天会这样说吗？有没有中文直译痕迹？有没有“语法没错但本地人很少这么说”的句子？
- 根据人物关系选语域：朋友、家人常用 aku/kamu，服务场合或上级沟通可用 saya、Pak/Bu、Mbak/Mas 等；保持角色表达一致，允许有理由的语域切换。saya 与 nggak 的自然组合不算错误，不为口语化硬塞俚语或英文。
- 印尼语例句与中文翻译是否真正一致？ 保留人称、体貌、否定、情绪程度和语气；不机械逐词对应，也不补入原句没有的信息。

真实反例（示例只说明语言写法，不是当天词表，不得绕过未教词限制）：

- 2026-12-10 晚课 `Saya kira percakapan ini bakal menegangkan, ternyata Ibu bantu cari jalan keluar.` 在办事结束时略显刻意。更自然如 `Tadi saya sempat khawatir. Untung Ibu bantu cari solusinya.` 若原词必须覆盖，应另找自然台词或合规复现位置，并重新检查覆盖及重点例句；不得因改写丢掉必用词。
- 2026-12-24 早课反例：方位词与中文须一致（“扎在纸箱侧面”用 `menancap di sisi kardus`，`di samping` 意为“在旁边”）；中文不补原文没有的信息（`tetap datang pagi` 译“还是/仍然一早到了”，不加“准时”）；词卡例句不得为塞自然复现词硬拼无关场景（如 `pedagang kecil` 硬拼 `mengangsur motornya`，应放回市场/顾客/订单等日常情境，该复现词换句或跳过）。
- 典型搭配：mengambil/membuat keputusan（不用 menghasilkan keputusan）；harganya sepadan dengan kualitasnya（口语 worth it）；barang yang cuma saya inginkan（不用残缺的 barang yang hanya ingin）；terpeleset karena menginjak kulit pisang；Udah nanggung, jangan berhenti sekarang!；tidak boleh mengikuti ujian / kehilangan hak untuk mengikuti ujian。完整原反例与改法见快照及搭配清单。

凡是把名词直接接在不及物/被动动词后面、或自己造出来的“固定搭配”，都要问一遍本地人是否真这样说；不确定就改成更完整、更常见的说法。

**目标词入句检查（Day 48，必须）：** 逐个核心词核对阅读、对话、例句、输出的真实搭配，不为复现、展示词根或俚语造生硬句；非必需刻意复现宁可删，必需词自然改写。反例：放弃的是工作机会，写 `Melepaskan tawaran dengan gaji yang lebih besar`，不是 melepaskan gaji；劝人别急说 `Santai aja dulu`，nyantai 作动作 `Kita nyantai dulu aja`。

**新词首日搭配从严（Day 54，必须）：** 新词每次出现（例句、实用句、阅读、复盘示范等）均用典型搭配，不能“能懂但不地道”；正文与词卡规则一致。反例及改法：
- suhu panas → `Suhu siang ini tinggi banget` / `Siang ini panas banget`（温度高，不是温度热）。
- bermotif khas batik Solo → `bermotif batik khas Solo`；`Kain bermotif khas Jawa ini…` / `Kain dengan motif khas Jawa ini…`，khas 紧跟所修饰名词。
- menerapkan harga khusus / pembeli langganan → `memberlakukan harga khusus`（口语 kasih harga khusus）/ `pelanggan tetap`；menerapkan 搭配 strategi/sistem/aturan。
- `Terus gimana?` 为日常“然后呢”；kemudian 用于叙述/步骤，口语优先 terus/lalu。

**句子简洁与日常背景词（2026-12-26 用户决定，软目标，早晚课共用）：**
- **压短句、少堆砌**：早课高频句尽量控制在 **8–13 词/句**，一句只讲一件事，不把三四个复习词和多层从句（`karena … supaya … dan …`）硬塞进同一句；早课连载短文以短句为主（均长约 **8–12 词**），方便跟读；晚课对话继续守在 **8–15 词/行**。
- **背景词优先用熟词和基础日常词**：除本课目标词和合法复习词外，短文、句子、例句和对话里**不顺手带入未教过的书面、文艺或冷僻词**（例如用 `sambil` 替代 `seraya`，用 `telat` 替代 `keterlambatan`，用 `tarik napas` 替代 `menghela napas`，用 `satu` 替代 `sebatang`）；晚课对话优先挑口语里真会说的复习词，偏书面的复习词留给早课阅读。本条为写作与审稿软目标，不新增硬校验，不更换已锁定的合法核心词。

## 2. 词卡准确性审稿 + 反例测试

每张词卡检查：核心含义有没有讲窄或讲过头；“常见倾向”有没有被写成“绝对规则”；口语形式与规范形式有没有说清；近义/易混辨析是否真正成立。每个词至少想一个反例来验证解释。 现行薄词卡保留所有字段与原上限（formation、synonym_note 各 ≤150 字），集中写准确构词、两个常用搭配、一句可模仿的例句；只在确有易混或常用语域差异时辨析，不重复释义、不罗列低频派生词。早课侧重理解与辨析，晚课侧重开口搭配；没有辨析时按合同保留空字符串。

- 2026-12-08 早课 lemas：capek 不应解释为“累了，歇一歇就好”。更准确：capek 强调疲劳、劳累；lemas 强调身体无力、发软；两者可同时出现。

- 真实反例：把 sekadar 写成“带‘随便、不认真’意味”，但 “Ini sekadar informasi.” 并不表示不认真；应写成“只是（程度有限、不多不重）；在 lihat-lihat、basa-basi 等搭配里才带‘随便’的味道”。
- 解释里凡出现“总是 / 一定 / 带……意味”等绝对化说法，都要用反例检验。
- **近义辨析不绝对化（2026-10-22 点评，必须）**：“只能用 A”“不说 B”“固定用 A”这类说法，只在两词确实不能互换时才写。有重叠的写成“A 多用于……；在……场合两者都可以”。真实反例：词卡和深讲把 lolos / lulus 讲成“筛选过关固定说 lolos seleksi”，但官方公告常写 *dinyatakan lulus seleksi administrasi*。准确讲法：lolos 偏“过关、进入下一轮、逃脱”，lulus 偏“达到考试、毕业或审核标准”，选拔场合两者都能用。题目里也不得把这种可以互换的说法判为错误（可以设成“也可以”的选项并说明场合）。

**构词说明必须准确。** 涉及 meN-、peN-、ber-、ke-an、pe-an 等词缀时，检查词根与鼻音变化：pencuri＝peN- + curi（不是“pe- + curi”），menulis＝meN- + tulis，mengetik＝meN- + ketik，memukul＝meN- + pukul（p 脱落），penulis＝peN- + tulis。root 必须是真正的词根（如 curi），root_cn 对应；formation 的派生说明要经得起推敲。

**不要编造音变规则（Day 54 点评，必须）：** 真实反例：词卡写 `pedagang = peN- + dagang（peN- 遇 d 变 pe-）`，这是错的。peN- 遇 d 规则上变 pen-（penduduk、pendaftar）。pedagang 属于 pe- 直接加词根、对应 ber- 动词的一类：berdagang → pedagang，bertani → petani，berlari → pelari。说不清规则时，就写成“dagang（买卖）→ pedagang（做买卖的人），对应动词 berdagang”，不要为了解释自造一条规则。

## 3. 全课事实一致性与因果

先列一张内部“事实表”（谁、何时、做什么、原因、结果），把阅读、对话 / sentences、rewrite / output 参考答案、词卡例句逐项对照，不得有人物、时间、事件状态、因果矛盾。 独立例句可换人物与场景，但不能与同一事件混淆；转折任务改变条件时明确区分主对话事实和假设情境。

- 真实反例：第 1 句“我爷爷上个月去世了”，第 4 句却“爷爷的病相当严重，到现在体力还没恢复”。发现矛盾就改句子（例如改成 “Sebelum meninggal, kondisi kakek rupanya sudah cukup parah. Kekuatan tubuhnya makin berkurang.”），保留已锁定的核心词，不得更换合法核心词。
- 人物的情绪、评价或决定（如 rugi banget、kesel、terpaksa）出现前，必须已交代原因。真实反例：Bu Sari 突然说 “Aduh, rugi banget hari ini!”，前面应补 “Karena harus ke UGD, warungnya terpaksa tutup lebih awal.”。在事实表里给每个情绪/评价句标出“原因句”，没有就补，篇幅仍控制在要求范围内。
- **早课来源回查（Day 48，必须）：** 任何学习文字写“今天早课学过 / 今天08:00新学 / 今天08:00复习过”的词（含历史 application），逐词回查当日 AM `vocab` 与 `review_vocab`（cycle 为旧词）。反例：ngeh 未在当天 AM 出现却标今日已学；来源不符写“此前已学的弱项词”或不提，不伪标。
- **物体称呼与状态衔接一致（2026-12-24）：** 同一事件的物体称呼前后统一（如全文用 `kardus`，不在后文或题目里突然改称 `kotak`）；小测若沿用短文情节并考察持续状态（如 `masih`），短文也应先交代该状态，或与题干表述对齐。

## 4. 阅读

- 按有效 `review-phase.js` / Validator 和 Schema 长度，实际空白分词统计；历史日期按对应合同。
- 围绕完整场景：人物、行动、原因、结果自然衔接，不拼接无关主题，中文完整对应。早课连载可以是正常办事、闲聊、人物关系推进，不必每集制造严重麻烦或反转；允许悬念，也允许自然收尾。晚课背景只交代办事所需信息，不提前重述整段对话。
- **只把自然放得进去的词写进阅读（2026-10-22 点评，必须）**：阅读不要求、也不应该把全部新词都塞进去。早课按实际新词数选择自然适用的词进阅读；现行主题新词按 REVIEW-PHASE 第四节出现，其余新词放在实用句、词卡例句或输出里完成“三次接触”（第 7 节）。真实反例：为了同时放进 silsilah keluarga 和 golongan darah，写出“科学竞赛前老师要求每人画家谱、写全家血型”，参赛准备和这项作业毫无关系；结尾又一句列出长颈鹿、麂、黑豹、袋鼠四种动物。这两处应改为：家谱、血型放进实用句里的独立生活场景，动物只写一两种进阅读，其余放例句。
- **情节合理性检查**：写完阅读，逐个事件问“为什么会这样、真实生活里会不会这样”。讲不通就改情节，或者把那个词移出阅读，不要用不合理的情节换覆盖率。
- 自然复现统计范围按 COMMON §8 和 `check-recurrence.js`，不全压在阅读，优先实用句、例句等自然位置。

## 5. 题目设计

- **普通选择题题干语言（2026-12-17 起，必须）**：早课非 zh2id 的 quiz.question 与晚课 choice.prompt 必须用完整、自然的印尼语，不出现汉字或中文翻译；选项仍用印尼语，解析仍用中文。早课按有效合同设置的 zh2id 保留完整中文题干；晚课 fill 的同行中文提示、order 的中文题干不变。Validator 报 `CHOICE_PROMPT_LANGUAGE` 时只修正原稿题干并重验，不改词卡、选项或答案。不追改历史课程。

- 选择题（晚课按有效 `test`（现行平时 2 道 choice，周日 4 道）/ 早课 3 道 quiz）：正确答案位置分散（answer_index 不要全相同）；answer 严格等于 options[answer_index]；不要为打乱位置牺牲题目质量。
- **读懂本集的理解题不能靠“挑最长的、挑照抄原文的”猜对（必须）**：正确项转述、长度接近错项，不总最长或照抄；错项用原文真实人物、地点、词，错在事实/因果。explain 的 A/B/C/D 按原 options 顺序写，网页会转换显示字母。12-07 复查统计及案例见快照。
- 干扰项针对真实词义、词形、搭配、语序或语境错误，尽量同词性、同句式、长度相近；除非考点就是词形/语法，不用明显语法不通或无关选项凑数。审稿先遮住答案独立答题，再逐项替换验证：题干限定的意思下必须只有一个成立；两个都自然合理就补情境或换错项，不把可用口语变体判错。zh2id 保留原合同（只差一个关键点、至少 40% 词重合、完整中文题干）。
- 普通选择题尽量覆盖词义识别、搭配辨析、场景应用；早课现行 1 道本集理解 + 2 道 zh2id，句型/词形/搭配辨析按其题型完成；晚课普通选择题中**至少 1 道**是“同一真实语境下，从词形/近义/搭配里选最自然的一项”，例如 “Payung ini ternyata ___ banget waktu hujan.”，选项 kepake / dipakai / terpakai / memakai，并在 explain 里说明其他项为什么不合适。
- 早课另须满足：至少一题正确答案或 zh2id 的 `target` 是真实 review_vocab 词；题干不得泄露答案（AM_QUIZ_ANSWER_LEAK）。
- **题干不给答案的中文（2026-10-22 点评，必须）**：普通选择题（早课非 zh2id quiz、晚课 choice）的题干和括号说明里，不得写出正确答案的中文意思或等价提示。真实反例：题干注明“委婉建议‘最好……’”，答案 sebaiknya 一眼可猜；题干写“意思是有效期至……”，答案 berlaku sampai 也被直接点破。这样只考认不认得中文，不考会不会用。普通题中**至少 1 道是完整情境判断**（早课现行以本集理解题及 zh2id 的情境要求执行）：只给一段对话或场景（2026-12-17 起普通选择题不附中文翻译，也不单独点出空格的中文；此前按原合同），让学习者判断最自然的说法。晚课 fill 按合同保留同一行括号中文提示，不受本条限制。早课 `kind: "zh2id"` 同样不受禁止中文的条款限制：完整中文句子是题干，不另加印尼语或泄露答案的提示，按 AM 说明书执行。
- PM fill 保留同行括号中文提示；order 的结构和 tokens 一致性按 Schema。填空考真正需回忆的本课词；排序不误判自然语序，必要时换句/合并固定搭配 token。解析突出考点及关键错因，PM ≤90 字。

## 6. 主动输出（晚课 rewrite / 早课 output）

- 不只是模仿课文：要有一点独立思考和组织语言，例如介绍最近买过的一件东西并解释值不值得。 早课输出仍接本集故事；晚课转折题仍是同一办事场景，但改变一个有实际影响的条件（拒绝、时间变化、文件格式限制等），让学习者调整说法、解释或提出办法，不只重拼原台词。骨架与新参考答案对应，保留关键空位，题量与字数不变。
- 每项要求使用至少 2 个本课目标词，鼓励 2–3 句自然印尼语，贴近用户真实生活，不要求照抄阅读。
- 参考答案单独审：是否完成 task 的全部要求、是否用了要求的目标词、是否自然、人称是否统一、逻辑是否成立、难度是否超出所需、是否照抄课文。不能因为是“参考答案”就降低标准。

## 7. 记忆强化（不增加题量）

- **新词三次接触**：词卡理解 → 阅读/对话/sentences 真实语境 → 现有选择、fill、order、rewrite/output 或 AM 3 秒主动提取。逐词检查正确用法、提取或使用，仅词卡例句或错误选项不算第三次；仅词卡+一句例句不合格。用原有板块补齐，不增题，不与自然复现混计。
- 只在词卡（和实用句）里出现过的核心词，必须在题目、主动输出或复盘的“3 秒主动提取”里至少再复现一次。
- **复习词不必硬塞进阅读和对话**：现行晚课所有词卡词必须进主对话；在锁词前按合法排序候选选能自然用于口语的词。其他复习词按各时段合同在相应板块自然出现即可。真实反例：“Saya nggak niat nyinggung, Bu, tapi lain kali jangan dikejar sendiri.” 能懂但很刻意（nyinggung 已在复习题里），更自然的是 “Maaf ya, Bu, bukan mau nyalahin, tapi lain kali jangan kejar pencurinya sendiri. Bahaya.”。写不自然的非必需复现就删掉；现行 PM 必须出现的词卡词要改写成自然台词，不得直接删掉覆盖要求。
- `avoid_in_text`（核心词例外）、`overused_in_text`、`natural_recurrence.min_required` 和预检按 COMMON §8/对应时段说明书；优先词卡例句、实用句、输出参考答案，不自然就换名单下一个。
- 核心复习成组按 AM/PM 选词要求；有可用同根组放 1 组 2–3 词，无则可选反义/近义，近义必须讲清区别。
- 复盘重点放在 3 秒主动提取、易混词、薄弱词和真实表达，不是让学习者重读词卡。
- 现行晚课不写 self_check 或 review；旧日期和复习阶段停用时的自检/复盘分工见 [历史质量说明书](tasks/archive/2026-12-10-before-consolidation/LESSON-QUALITY.md) §7。早课复习卡按 AM 现行结构执行。

## 7b. 口语随词学（2026-10-14 用户决定，必须）

口语随词学，不单独追求额外新词数。`runtime.oral_new_pool` 有合法候选按 Validator（`ORAL_COUNT` / `ORAL_DONT_PRIORITY` / `PM_ORAL_COUNT`），没有即0，不凑数或补候选，`is_oral_new` 只按 runtime。

- 核心词有雅加达真实常用口语形，在 `synonym_note` 末尾注明“口语说法：……”及标准形语域（如 membeli→beli、mengerti→ngerti、tidak→nggak、sudah→udah、memberikan→ngasih、membersihkan→bersihin）。无常用差异不硬造，遵守 150 字及空字符串合同，不新增字段。
- **早课**：5 句 sentences 里至少 1 句是朋友、家人或同事之间的自然口语，句中的口语形式在该句 `cn` 末尾用括号注明标准形，例如“（nggak = tidak，udah = sudah）”。阅读保持标准语。
- **晚课**：`dialogue` 一律用自然的雅加达日常口语（aku/kamu 或 gue/lo 按人物关系选，同一段对话保持一致；长辈、顾客、上级之间用 saya/Bapak/Ibu 加口语语气词）。每个口语形式第一次出现时，在那一行 `cn` 末尾用括号注明标准形。阅读保持标准语。
- 口语形式不算新词或复习词，不计入任何名额，也不标 `is_oral_new`。
- 审稿时检查：口语形式用在人物和场合都对得上的地方；同一句里不要标准形、口语形无理由混用；括号注明的标准形写对。

## 7e. 用印尼人日常真正说的词（2026-11-17 用户决定，必须，早晚课共用）

- **正式词日常很少说时，首现用日常形加括号正式形**（如 `Fotonya udah di-upload (diunggah) belum, Kak?`；download/unduh、online/daring、email/surel）；以后只写日常形。新闻、公告、合同等正式文本照用正式词。
- 只在真的更常用时替换；不确定就保留，不硬塞英文。pesan/kirim/bayar 等本身常用照写。
- `everyday` 可选短中文，注明日常说法及正式形语域，如“日常多说 upload / di-upload；diunggah 偏书面”；本身常用就省略，既有显示不变。
- 题目答案以本课教的形式为准；如果题目情境是日常聊天，选项里的日常说法也算对，不要把它当错误选项。
- 自然复现照算：括号里的正式词也算出现。

## 7c. 晚课换场景（2026-10-21 用户决定，必须）

晚课换场景按 PM §6：不得沿用当天 AM 的故事/人物/事件，写完对照 AM 标题及阅读。若早课词在晚课自然出现，须换完全不同生活情境（如音乐会学 nuansa，晚课介绍咖啡店风格），不重演同一场景；不是额外要求当天词汇重复。

## 7d. 不让系统用语出现在课程里（2026-10-22，必须）

给学习者看的文字（词卡、阅读、句子、题目、对话、输出、复盘等）禁 runtime、`*_pool`、source_group、is_oral_new、application 分组名、（hard）、validator 等系统内部用语。来源用人话（“今天08:00新学”“最近常错的词”）；`LEARNER_JARGON` 自 2026-10-23 拦截。原反例及历史应用说法见快照。

## 7f. 节假日自然融入（2026-12-26 用户决定，软建议，早晚课共用）

- **适用时机**：课程日期 `D`（Asia/Jakarta）恰逢印尼法定节假日、主要传统节日或常见长假当天及前后 1–2 天（如元旦 Tahun Baru、春节 Imlek、宁静日 Nyepi、斋月/开斋节 Ramadan/Lebaran、古尔邦节 Iduladha、卫塞节 Waisak、独立日 17 Agustus、圣诞节 Natal、以及常见 `cuti bersama / long weekend`）。普通日期照常写，不硬编节日。
- **融入方式**：
  - **早课连载短文**：不改变本周主题、人物和连载主线，只把节日作为当天的现实背景或生活细节（如假期门店提前打烊/排长队、快递变慢、路上堵车、人物顺带互道祝福）。
  - **晚课对话**：在“同主题换场景”框架下，可自然选用节假日或节前后的办事/聊天情境（如假期改预约、采购准备、聊出行或值班安排）。
- **边界不变**：本条为软建议，不进硬校验；不得为了写节日更换已锁定的合法核心词、偏离本周主题或破坏连载连续性，也不得因此引入 `runtime.new_pool` 中未正式教过的新词或尚未教过的主题词（仍须遵守内容守卫与“先教后用”）。

## 8. 汇报里的两行（必须）

- **全课跨句逻辑检查**：已通读全课、未发现矛盾，或列出改了哪几句。
- **第二遍教学审稿**：按 §0 五项实查后简述有代表性的实际修订（构词/辨析、自然搭配、情节、题目或输出、学习负担）；确实没发现问题才写无修改。必需覆盖缺口先在原稿内补齐，不只在汇报中承诺修正。
