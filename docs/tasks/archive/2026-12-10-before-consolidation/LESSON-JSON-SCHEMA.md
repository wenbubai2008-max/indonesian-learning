# Lesson-generation JSON shape / 课程生成结构检查表

**Source of truth:** `.github/scripts/validate-lesson-candidate.js` plus `data/learning-pool-rules.json`. This is a generation-time key map, not a second validator or permission to simplify the lesson. Before writing ANY new release candidate, read that validator and the latest successfully published lesson of the **same session**. Copy its structural keys, not its words, review history, examples, dates or answers. Never mix AM question/sentence keys with PM dialogue/test keys.

## AM — 08:00

Required root: `date, session:"am", time:"08:00", day, title, vocab, review_vocab, sentences, reading, quiz, output, review`. Other legitimate metadata may be retained. Do not use PM's `daily_test`, `dialogue`, `rewrite` in place of these root keys.

- `vocab`: exactly 10 fully filled new-word cards. Each card **must** contain `word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, is_oral_new`. The `display` and `audio_text` strings must be nonempty (normally identical to `word`), and `is_oral_new` must be boolean. Optional `usage_note` is permitted. Do not replace these with the PM grouping fields.
- `review_vocab`: array of 4–6 taught active word strings, no repetition with today's new words; obey the 7-day rotation and previous PM cooldown.
- `sentences`: **5** objects with `{ "text": "Indonesian sentence", "cn": "中文句子" }`. The `id` key is **not** an AM sentence key.
- `reading`: `{ "text": "80–120 Indonesian words", "cn": "逐段中文" }`.
- `quiz`: exactly **3 multiple-choice questions**, each using `{ "question": "题干", "options": ["A","B","C","D"], "answer_index": 0, "answer": "A", "explain": "解释" }`. `answer`, when provided, must equal `options[answer_index]`. At least one correct option must be one of the actual `review_vocab` words. No PM-style `prompt` in place of `question` and no `fill` item. The question must not accidentally reveal the correct option.
- `output`: `{ "task": "...", "reference_answer": "...", "reference_cn": "..." }`.
- `review`: array of exactly three nonempty strings (NOT PM's `{title,steps}` object).
- `lesson_focus` (**required from the 2026-10-18 PM lesson on, AM and PM**; optional and absent on older lessons): `{ "words": [3 words of this lesson — AM: vocab / review_vocab / cycle_vocab; PM: any vocab word], "patterns": [2 × {"pattern":"Waktu masih …, …","cn":"……的时候","example":"<copied word for word from this lesson>","example_cn":"…"}] }`. AM examples come from sentences, reading, card examples or output.reference_answer; PM examples from reading, dialogue lines, card examples or rewrite reference answers. Errors: `LESSON_FOCUS_MISSING`, `LESSON_FOCUS_INVALID`, `LESSON_FOCUS_WORD`, `LESSON_FOCUS_PATTERN`. It adds no words or tasks. From **2026-11-05 AM**: if the lesson has 3+ new words, all three focus words MUST be in AM `vocab` excluding `cycle_vocab` (`AM_FOCUS_NEW_REQUIRED`). If fewer than 3 new words remain, highlight every new word, then fill from `cycle_vocab` before `review_vocab` (`AM_FOCUS_CYCLE_REQUIRED`). Older published AM and all PM focus-source rules remain unchanged.
- `review_cards` (optional, written every lesson since 2026-10-16): structured copy of the same three review points for the page's review cards. `{ "recall": [{"cn":"梳妆台","id":"meja rias"}] (4–12; every id is one of today's vocab / review_vocab / cycle_vocab words), "frames": ["Masukin …, mau hujan!"] (optional, ≤6), "contrasts": [{"items":[{"id":"gurih","cn":"好吃的咸鲜"},{"id":"asin","cn":"咸"}],"note":"gurih 是夸好吃"}] (1–6 groups of 2–3), "apply": [{"word":"antar","usage":"常用在请求里","examples":[{"id":"Nanti antar Nenek pulang, ya.","cn":"等会儿送奶奶回家哦。"}]}] (1–4, 1–3 examples) }`. Absent is valid; if present and malformed the validator fails with `AM_REVIEW_CARDS_INVALID` / `AM_REVIEW_CARDS_ANSWER` — fix once, otherwise delete the whole field.

## PM — 18:00

Required root: `date, session:"pm", time:"18:00", day, title, write_status:"lesson_complete", new_words, vocab, reading, dialogue, rewrite, daily_test, review`.

**Review phase overrides (when `review-phase.js --session pm` says `active: true`):** follow `docs/tasks/REVIEW-PHASE.md`. From **2026-12-02** (`pm_lite`, section 3.2) the PM has **no `review` key**, `reading` is the 25–60-word background `{ "title"?, "intro": true, "text", "cn" }`, 4–6 thin cards with no application group (`synonym_note` may be `""` but the key stays), every card word used in `dialogue.lines`, and an ordinary `daily_test` of 2 choice + 1 fill + 1 order (Sunday weekly quiz unchanged); the Sunday challenge is `{ "kind":"challenge", "mode":"retell", "words":[…], … }`.

- `vocab`: **from 2026-11-04: 11–14** full cards in normal PM lessons (historic lessons through 2026-11-03 stay at 10–12). Every card must contain `word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, usage_note, source_group, is_new, is_oral_new`. Group exactly **5** `source_group:"new"`, 4–6 `"review"`, 2–3 `"application"` starting 2026-11-04 when at least five legal new words remain; `is_new` true **only** for new. `new_words` must list exactly all and only the new-group word strings. `display` and `audio_text` must be nonempty. Application sourced from today's AM must be genuinely taught and marked `今天08:00已教`.
- `reading`: `{ "text": "80–120 Indonesian words", "cn": "中文" }`.
- `dialogue`: an **object**, not an array: `{ "title": "标题", "lines": [{ "speaker": "A", "id": "Indonesian dialogue line", "cn": "逐句中文" }, ...] }` with at least four lines. `id` here is intentionally correct; do not reuse it for AM sentences.
- `rewrite`: array of **3–4** `{ "task": "...", "reference_answer": "...", "reference_cn": "..." }`; NOT `rewrite_application`.
- `daily_test`: `{ "questions": [three choices, two fills, one order], "self_check": ["非空自查文字", ...] }`. Never use `items`.
  - PM choice: `{ "type": "choice", "prompt": "题干", "options": ["A","B","C","D"], "answer_index": 0, "answer": "A", "explain": "解释" }`. This deliberately uses `prompt`, unlike AM's `question`.
  - PM fill: `{ "type": "fill", "prompt": "填空：Saya _____.（目标词中文提示）", "answer": "...", "explain": "..." }`. Chinese hint must be inline in parentheses.
  - PM order: `{ "type": "order", "prompt": "按照中文排列印尼语：完整中文句子", "tokens": ["Saya","...", "...", "...", "..."], "answer": "space-joined ordered tokens", "answer_cn": "中文句子", "explain": "解释" }`; five to eight tokens, whose joined text must match `answer`.
- `review`: `{ "title": "最后5分钟复盘", "steps": ["...", "..."] }`. NOT the AM string array or PM legacy `items`.

## Generation-to-publication checks

1. Generate using the **same-session** published lesson as an exact key/layout model, replacing content only after validating current runtime eligibility, full lesson contract and completed seven-day review history. Use `validate-lesson-candidate.js` for truth rather than inferring shape from prose.
2. Before the first release write, audit every card/array/question against this key map. Check answer-index consistency and that actual answer words qualify.
3. Release PR preflight is mandatory and read-only. If its log reports a **pure JSON structure error** (such as missing display/audio_text, AM `id` vs `text`, AM `prompt` vs `question`), retain the original candidate and perform at most **one bounded correction on the SAME release branch**, preserving word identities, review selection and teaching content. Re-run the exact head-SHA PR preflight. Conversion of AM fill to choice needs a real answer/options, not blind renaming.
4. Stop rather than auto-repair if errors concern word eligibility, seven-day cooldown, wrong answer semantics, incomplete source history, stale runtime, changed published lesson or a second failed preflight. Never relax the validator to make invalid content pass.
5. Only approved unchanged candidate proceeds to two-file PR/squash publication. CI regression cases permanently exercise the historical AM/PM key mixups.

Existing correct structural examples: `data/daily/2026-09-28-am.json` and `data/daily/2026-09-27-pm.json`. The example content is **historical**, not a valid future word selection.

## Review cycle (2026-10-14)

The validator switches to the review cycle on its own; there is no flag to set.

- **08:00**: when fewer than 10 legal new words remain (`runtime.new_pool` ∩ (`new_pool_dont` ∪ `new_pool_fuzzy`), minus the previous PM's `new_words`), `vocab` still has exactly 10 cards: **every** remaining new word, plus review-cycle words. The review-cycle words are listed in an extra root field `cycle_vocab` (array of strings, exactly the vocab words that are not new). Each must be in `runtime.review_pool`, must not repeat `review_vocab`, and has `is_oral_new: false`. `review_vocab` (4–6), sentences, reading, quiz, output and review are unchanged. Outside the cycle, `cycle_vocab` must be absent or empty (`CYCLE_NOT_ACTIVE`).
- **18:00**: from 2026-11-04, when fewer than **5** legal new words remain (minus today's AM words), the `new` group holds **all** of them (0–4), `review` holds the original 4–9 and `application` 2–3, so the review-cycle lesson keeps **10–12** cards. Before 2026-11-04 the threshold remains 3, with 0–2 new words. `new_words` lists the new group as before.
- **Picking cycle words**: `rank-review-candidates.js --session am` returns `review_cycle.cycle_words` — half the weakest words, half the words longest unseen in any lesson, disjoint from `recommended_review`. For PM, `review_cycle.review_target` is the suggested review count.
- **Bookkeeping**: cycle words count as active reviews in the exposure ledger (like `review_vocab`); in the evening they are "今天08:00复习过的老词", not new words. A word leaves the cycle when it becomes mastered.
- Error codes: `CYCLE_NOT_ACTIVE`, `CYCLE_NEW_REQUIRED`, `CYCLE_VOCAB_MISMATCH`, `CYCLE_WORD_INELIGIBLE`, `CYCLE_ORAL_FLAG`; PM uses `PM_GROUP_COUNT` with the cycle counts.


## Review phase (2026-10-25, dormant)

Off by default. Applies only when `data/review-phase.json` has `active: true` and the lesson date is on/after `activated_at` (`node .github/scripts/review-phase.js --date D --session am|pm` tells). While off, nothing in this section is checked and none of these fields are needed. Full rules: `docs/tasks/REVIEW-PHASE.md`.

- Both sessions: root `phase: {theme_id, day_role}` matching `data/themes.json` for the date (`PHASE_TAG_MISSING`, `PHASE_TAG_MISMATCH`).
- **08:00**: `vocab` 5–7 cards (remaining new words first, the rest listed in `cycle_vocab`), reading 60–100 words, `review_cards` required (`PHASE_AM_CONTRAST_MISSING`).
  - **From 2026-11-17**: the reading is one episode of this week's serial story — 110–160 words, `reading.title` = episode title, root `story: {series, episode, previously_cn (from episode 2), next_cn?}`; `episode` = this theme week's published episodes + 1, `series` unchanged all week (`PHASE_AM_STORY_*`, `docs/tasks/REVIEW-PHASE.md` 2.1).
  - **From 2026-11-18 (slim back half)**: `output.frame` (the reference answer's skeleton with `……` blanks); `review_cards.recall` = 2–6 `review_vocab` words that are not word cards; no `review_cards.frames` / `apply`; `contrasts` 1–3 (`PHASE_AM_SLIM_*`, `docs/tasks/REVIEW-PHASE.md` 2.2).
  - **From 2026-11-18**: `review_cycle.groups` from the ranking (same-root / look-alike pairs, members adjacent in `cycle_words`); add one near-synonym / antonym pair when fewer than 2 groups; every group explained in `review_cards.contrasts` (`docs/tasks/REVIEW-PHASE.md` 2.3).
- **18:00**: `vocab` 6–8 (new = all remaining, at most 3; review 4–6; application 1–3), dialogue 8–12 lines with `dialogue.twist` = index of the turn where the situation changes, and at least one `rewrite[]` with `kind: "twist"` (`PHASE_PM_TWIST`).
  - **From 2026-11-17 (slim back half)**: `rewrite` = exactly one `{kind:"twist", task, frame (sentence skeleton with …… blanks), reference_answer, reference_cn}` (+ the Sunday `challenge`); no `daily_test.self_check`; `review = {title, steps:[one optional 30-second retell], retell_reference, retell_reference_cn}` (`PHASE_PM_SLIM_*`, `docs/tasks/REVIEW-PHASE.md` 3.1).
  - **From 2026-11-18**: `dialogue.practice = {role, lines:[{speaker,id,cn}]}` — 4–6 lines, each ≤12 words, the role ≥2 lines, at most half copied verbatim; the page's 藏台词 uses it (`PHASE_PM_PRACTICE`, `docs/tasks/REVIEW-PHASE.md` 3.1 item 5).
- **Sunday 18:00** (`day_role: weekly_test`): `daily_test.week_words` lists 6–12 words taught or reviewed since Monday, each tested by a question (`PHASE_WEEKLY_TEST`). Exactly one `rewrite[]` has `kind: "challenge"` and `functions: [ids]` naming 2+ of this week's functions (`PHASE_WEEKLY_CHALLENGE`).
- **Weekly functions** (both sessions): at least one `lesson_focus.patterns[]` carries `function: "<id>"`; its `pattern` is exactly one of that function's frames in `data/themes.json` for this week, and its `example` uses the frame's fixed parts in order (`PHASE_FUNCTION_MISSING`, `PHASE_FUNCTION_INVALID`).
- Counts come from `review-phase.json` `counts`; `PM_CORE_COUNT`, `PM_GROUP_COUNT`, `AM_CORE_COUNT`, `READING_INVALID`, `PM_DIALOGUE_INVALID` report them.

## 可选的深讲数据 `lesson_focus.teach`（初稿，2026-10-19）

`lesson_focus` 原有 words / patterns 合同不变；`teach` 是可选对象，缺少时旧课继续有效。本 PR **只读不写**课程 JSON。试点旁挂 `data/teach/2026-10-18-pm.json`、`2026-10-19-am.json` 是完整格式示例，来源为已认可的深讲原型，原样复制。

| 字段 | 结构与用途 |
| --- | --- |
| title / intro | 标题；开场消息数组 |
| items | 对应 lesson_focus 的 3 词 + 2 句型；每项 key、name、head、remind |
| items[].scene | quotes:[{speaker?, id, cn?}]（引用本课原文）、ask、options:[{t, ok, reply}] |
| items[].explain / simple / asks | 讲解、简明版本、可选追问 [{label, reply 或 from/word, remedy?, remedy_only?, src?}] |
| items[].check | q、options:[{t, v:right/ok/wrong, why:字符串数组}]，恰有一个 right；可选 backup 同结构。ok 要说明适用场合 |
| items[].say / recall / recall2 | prompt、kw（用 ` · ` 分隔）、可选带空白的 skel、ref、ref_cn?、notes?；回想必须换新场景；recall2 可选 |
| items[].final | cn、ref；最后一轮，不展示提示 |
| scan | 可选 {head?, intro?, words:[本课非重点词]} |
| reading | 可选 [{key?, sentence, cn?, chunks:[[原句片段,解释,提示?]], steal?, check?, say?}]，拆句须拼回本课原句 |
| dialogue | 可选 {head,intro,turns:[{line,scene?,intent,kw,skel?,notes?}],tail?}；line 为本课 dialogue.lines 的 0 起始索引 |
| tasks / next | 可选开口任务数组（同 say，另可带 key）；后续学习建议 |

消息支持字符串，或 quote / table / chunks / from+word / tip / scene / tag 对象。文字标记：`{{可朗读印尼语}}`、`[[加粗印尼语]]`、`**加粗**`、换行；先 HTML 转义再解释标记，不接受原始 HTML。

前端轻量形状检查失败即退回旧带学。离线完整校验：`node .github/scripts/validate-teach.js data/daily/D-S.json data/teach/D-S.json`，API 为 `validateTeach(lesson, teach) → {errors, warnings}`，每项错误保留 SCENE_QUOTE / CHECK_RIGHT / CHECK_WHY / CHECK_OK_REASON / SAY_SKEL_REF / RECALL_NOT_NEW / READING_CHUNKS / ITEM_MISSING / MARKUP 等原型错误码。本 PR 不接入课程候选校验器或生成任务。

- **Optional on every vocab card (2026-11-17)**: `everyday` — a short Chinese note on how Indonesians usually say it day to day (e.g. `日常多说 upload / di-upload；diunggah 偏书面`); shown on the card as 日常常说 (`VOCAB_EVERYDAY_INVALID` if empty; `docs/LESSON-QUALITY.md` 7e).
