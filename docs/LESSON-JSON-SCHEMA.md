# Lesson-generation JSON shape / 课程生成结构检查表

> **2027-01-03 及以后以 `curriculum_v2`（见文末章节及 `data/review-phase.json#curriculum_v2`）为准**：早课 85–100 词短文/2–3 段、取消固定 5 句 `sentences`、2 个核心表达、3 题小测印词 ≤85、可选 AM 填空 Q3；晚课 15–25 词背景、`natural_expressions` 替代日常 `twist`、2 词快速易混词且与同日 AM 不重。`2027-01-02` 及以前仍按下方历史合同。

**Single structural source:** `.github/scripts/validate-lesson-candidate.js`, date-effective `review-phase.js`, `data/learning-pool-rules.json`. Run phase CLI; copy keys only (never words, dates or answers) from the newest same-session published lesson. Review phase active `2026-11-16`; AM lite `2026-12-04`, PM lite `2026-12-02`, AM `confusable_pair` (retiring fixed `output`) & PM `pm_interact` effective `2026-12-28`, **`curriculum_v2` effective `2027-01-03`**. Historical/off contracts: [archived schema](tasks/archive/2026-12-10-before-consolidation/LESSON-JSON-SCHEMA.md).

## AM — 08:00 (current, effective `2026-12-28`)

- **Required root:** `date, session:"am", time:"08:00", day, title, vocab, review_vocab, sentences, reading, quiz, review, review_cards, story, lesson_focus, phase`; `cycle_vocab` lists non-new cards when applicable. **Optional:** `confusable_pair` (replaces retired `output`; omit completely when no eligible pair exists — never write `output` or empty placeholders on `2026-12-28+`), `confusable_retest_ids` (string[] when a due pair is retested in `quiz`). Never use PM keys.
- **`vocab`:** 5–7 cards (target 6); eligible new words first, rest from `cycle_words`. Keys: `word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, is_oral_new`; optional `usage_note`, `everyday`. `formation` and `synonym_note` each ≤150 chars (`synonym_note` may be `""` when no contrast). Cycle cards have `is_oral_new=false`.
- **`review_vocab`:** 4–6 eligible taught strings, disjoint from `vocab`. **`sentences`:** exactly 5 `{text, cn}` objects (not `id`).
- **`reading: {title, text, cn}`:** 110–160 Indonesian words (soft target 120–140), bilingual title. **`story: {series, episode, previously_cn?, next_cn?}`:** same `series` all week, `episode` = published episodes + 1, `previously_cn` required from episode 2.
- **`quiz`:** exactly 3 items — 1 story comprehension `{question, options, answer_index, answer, explain}` (Indonesian prompt) + 2 `{kind:"zh2id", question, target, target_cn?, options, answer_index, answer, point, explain}` (Chinese prompt, 4 Indonesian options ≥3 words, ≥40% token overlap, distinct targets with ≥1 in `review_vocab`). A due confusable retest may use one legal slot without adding questions.
- **`confusable_pair` (optional, replaces `output` from `2026-12-28`):**
  - `{pair_id, relation_type, mode, words, examples, memory_tip, summary_id?, summary_cn?, checks}`
  - `pair_id`, `relation_type`, `mode` must match the eligible ranking (mode `first` or `refresh`); the full word set must match. Retest IDs must be due and each have its own existing quiz item with a pair member in the actual correct answer and another member in the contrast explanation. Metadata such as target cannot substitute for the correct answer. AM at most one, PM at most two.
  - `words`: 2–3 distinct objects `{word, cn, en?, root?, collocations?, core, id_explain?}` (concise A2+/B1 Indonesian explanation when helpful).
  - `examples`: ≥2 same-scene bilingual `{word?, id, cn}` sentences: each uses a pair member (including attached clitics such as -nya), and together cover every member.
  - `memory_tip`: one-sentence Chinese memory logic; optional `summary_id` / `summary_cn`.
  - `checks`: 2–3 instant multiple-choice items `{question, options (2–3), answer_index, target (the correct option, in words), explain}` with no answer leak in `question`.
  - Historical AM (`< 2026-12-28`) keeps `output: {task, frame, reference_answer, reference_cn}`.
- **`review`:** 3 nonempty fallback strings. **`review_cards: {recall:[{cn,id}], contrasts:[{items:[{id,cn}], note}]}`:** required in review phase; 4–6 distinct recall items (non-card `review_vocab` only); 1–3 contrast groups of distinct words (do not repeat the pair already taught in `confusable_pair`); no `frames`/`apply`.

## PM — 18:00 (current, effective `2026-12-28`)

- **Required root:** `date, session:"pm", time:"18:00", day, title, write_status:"lesson_complete", new_words, vocab, reading, dialogue, rewrite, daily_test, lesson_focus, phase`. Optional: `confusable_retest_ids`. **No `review` key or `daily_test.self_check`**.
- **`vocab`:** 4–6 cards (target 5), legal new up to 3 + review per ranking, **0 application cards**. Keys: `word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, usage_note, source_group, is_new, is_oral_new`; optional `everyday`. Non-new cards have `is_oral_new=false`. `formation`/`synonym_note` ≤150 chars.
- **`reading: {title?, intro:true, text, cn}`:** 25–60 Indonesian words (2–3 background sentences).
- **`dialogue: {title, lines:[{speaker,id,cn}], twist, practice:{role, lines:[{speaker,id,cn,intent_cn?,keywords?}]}}`:** 8–10 main lines, `twist` = non-zero turn index, all card words in main dialogue. `practice` = 4–6 lines (≤12 words/line), `role` has ≥2 lines, ≥50% reworded; learner lines should include `intent_cn` (short Chinese communicative intent) and `keywords` (1–3 Indonesian keyword hints).
- **`rewrite`:** 1 `{kind:"twist", prompt_id?, task, hints?, frame?, reference_answer, reference_cn}` on ordinary days (+ Sunday `challenge` below). `task` ≤120 chars; provide `hints` (1–3 keywords/phrases) and/or `frame` (2–4 `……` blanks, hidden behind「提示」by default on web). Never use `rewrite_application`.
- **`daily_test: {questions:[...]}`:** ordinary days 2 choice + 1 fill + 1 order; Sundays 4 choice + 3 fill + 2 order (may use 1–2 existing slots for due confusable retests, no added questions). Never use `items`. Each `explain` ≤90 chars.
  - `choice`: `{type:"choice", prompt, options, answer_index, answer, explain}` (Indonesian prompt).
  - `fill`: `{type:"fill", prompt, answer, explain}` (exactly one underscore blank and inline parenthesized Chinese hint).
  - `order`: `{type:"order", prompt, tokens, answer, answer_cn, explain}` (Chinese prompt, 5–8 tokens).
- **Sunday (`day_role="weekly_test"`):** `daily_test.week_words` (6–12 distinct words from this week, all tested) + 1 `rewrite` `{kind:"challenge", mode:"retell", words (3–6), task, reference_answer (40–100 words), reference_cn}` (no `functions` field).

## Both sessions

- **`day`:** same existing index day or latest earlier index day + 1; never invented by the generator.
- **`phase: {theme_id, day_role}`** matches `review-phase.js` output.
- **`lesson_focus: {words:[3], patterns:[2]}`:** patterns `{pattern, cn, example, example_cn, function?, extra_examples?}`; `example` verbatim from permitted lesson text; optional `extra_examples: [{id, cn}]` (1–2 short everyday examples per pattern, collapsed by default on AM `02 高频句子`). At least 1 pattern verbatim from weekly `plan.functions` with `function` id. From `2026-12-03` PM shares ≥1 same-day AM pattern; **from `2026-12-28` that shared pattern must be spoken by the learner's role** in `dialogue.lines`, `dialogue.practice.lines`, or `rewrite[].reference_answer` (`PHASE_PM_LEARNER_PATTERN`).
- **Non-structural & cancelled rules:** natural recurrence (`check-recurrence.js`), teach-first (`theme-word-pool.js`), and recovery follow [COMMON](tasks/COMMON.md), [REVIEW-PHASE](tasks/REVIEW-PHASE.md), and [LESSON-RECOVERY](LESSON-RECOVERY.md). Deep teach cancelled `2026-11-10` (no `lesson_focus.teach` or teach PR).
- **Review cycle (date-effective):** driven by `review-phase.js` + `rank-review-candidates.js` (no manual flag). Historical 10-card / 10–12-card contracts remain archived: [snapshot](tasks/archive/2026-12-10-before-runbook-compaction/LESSON-JSON-SCHEMA.md).

## `curriculum_v2` (effective `2027-01-03`)

Single source of truth: `data/review-phase.json#curriculum_v2` + `RP.curriculumV2(phase, date)` + `validate-lesson-candidate.js`. Dates `<= 2027-01-02` stay on the historical contracts above.

- **AM 5 modules (`2027-01-03+`):**
  - `reading`: 85–100 Indonesian words (`RP.countIndonesianWords`), 2–3 natural paragraphs (`\n\n` separated).
  - `sentences`: optional (fixed 5-sentence requirement retired).
  - `lesson_focus.patterns`: 2 core patterns `{pattern, cn, example, example_cn, function?, is_oral?, extra_examples?}` (1–2 examples total per pattern; self-contained fresh scenes allowed).
  - `review_vocab`: target 5 (4–6 valid), **100% effective coverage** in teaching text (`reading.text`, `vocab[].example`, `lesson_focus.patterns[].example` / `extra_examples`, `confusable_pair.examples` / `summary_id`, optional legacy `sentences`).
  - `review_cards.contrasts`: optional (0–3 groups; never duplicates `confusable_pair`).
  - `quiz`: 3 items (Q1 reading comprehension Indonesian prompt + 4 short options; Q2 `zh2id` Chinese prompt + 4 options; Q3 vocab/collocation/context fill or short choice). Q2 & Q3 use distinct targets with ≥1 in `review_vocab`. Total Indonesian words (`RP.countQuizIndonesianWords`) **≤ 85** (soft target 55–75).
  - `confusable_pair`: optional deep contrast (2–3 words); omit with `confusable_skip_reason` when none eligible.
- **PM 5 modules (`2027-01-03+`):**
  - `reading`: `intro: true`, 15–25 Indonesian words (1–2 sentences).
  - `dialogue.lines`: 8–10 lines; `dialogue.practice`: 4–6 lines (≤12 words/line).
  - `natural_expressions` (replaces daily `rewrite` `kind:"twist"`): `{source_type:"dialogue"|"practice", line_index, speaker, original_id, original_cn?, context_cn, direction, options:[{label, id, cn, note?}]}` (2–3 meaningfully distinct options, each `id` ≤ 18 Indonesian words).
  - `rewrite`: daily `kind:"twist"` **forbidden** (`V2_PM_TWIST_RETIRED`); Sunday `kind:"challenge", mode:"retell"` preserved.
  - `confusable_pair`: optional quick contrast (**2 words**, `examples` covering both, `memory_tip`; `checks`/`id_explain` optional); `pair_id` must differ from same-day AM (`CONFUSABLE_SAME_DAY_DUPLICATE`).
  - `daily_test`: unchanged (ordinary 2+1+1 = 4Q; Sunday 4+3+2 = 9Q + `week_words`).

