# Lesson-generation JSON shape / 课程生成结构检查表

**Current key map:** `.github/scripts/validate-lesson-candidate.js`, date-effective `review-phase.js`, `data/learning-pool-rules.json`. Run phase CLI; copy keys only (not words, dates or answers) from the newest same-session published lesson. Review phase active 2026-11-16; current AM lite 2026-12-04, PM lite 2026-12-02. Earlier/off dates use the date-effective validator and [archived schema](tasks/archive/2026-12-10-before-consolidation/LESSON-JSON-SCHEMA.md). Execution: [AM](tasks/AM-LESSON.md), [PM](tasks/PM-LESSON.md), [REVIEW-PHASE](tasks/REVIEW-PHASE.md).

## AM — 08:00 (current)

- Required root: `date, session:"am", time:"08:00", day, title, vocab, review_vocab, sentences, reading, quiz, output, review, review_cards, story, lesson_focus, phase`; `cycle_vocab` lists non-new cards when applicable. Do not use PM keys.
- `vocab`: 5–7 cards (target 6); all eligible remaining new words first, rest from legal cycle words according to ranking and effective counts. Each card: `word, display, audio_text, cn, en, root, root_cn, formation, example, example_cn, synonym_note, is_oral_new`; optional `usage_note`, `everyday`. Nonempty display/audio_text, boolean oral flag, root_cn if root nonempty. `formation` and `synonym_note` each ≤150 characters; synonym_note may be empty but key stays. Cycle cards have is_oral_new=false.
- `review_vocab`: 4–6 eligible taught word strings, disjoint from cards; follow the ranking/rotation. `sentences`: exactly 5 `{text,cn}` objects, not `id`.
- `reading: {title,text,cn}`: 110–160 Indonesian words, corresponding Chinese; bilingual episode title. `story: {series,episode,previously_cn?,next_cn?}`; series stays the same throughout this theme week, episode = earlier published episodes + 1, previously_cn required from episode 2.
- `quiz`: exactly 3 questions, one story comprehension `{question,options,answer_index,answer,explain}` and two `{kind:"zh2id",question,target,target_cn?,options,answer_index,answer,point,explain}`. The latter have different targets (card or review_vocab word present in correct sentence), at least one target in review_vocab; four complete Indonesian options, Chinese question, wrong options differ in one point and satisfy the validator's ≥40% token similarity. Correct index and answer agree. See AM §5.2 and quality §5.
- `output: {task,frame,reference_answer,reference_cn}`: task ≤100 characters, frame 2–3 blanks `……`, exactly 3 sentences in reference_answer, corresponding Chinese. Use at least two lesson target words.
- `review`: exactly three nonempty fallback strings. `review_cards: {recall:[{cn,id}],contrasts:[{items:[{id,cn}],note}]}`: recall only non-card review_vocab words. The current phase allows 2–6 recall items but the common validator also checks 4–12, so fill 4–6. Contrasts 1–3 groups of 2–3; no frames/apply. Required in review phase; fix malformed data instead of relying on legacy optional-field fallback. Preserve ranking groups and explain their relation.

## PM — 18:00 (current)

- Required root: `date, session:"pm", time:"18:00", day, title, write_status:"lesson_complete", new_words, vocab, reading, dialogue, rewrite, daily_test, lesson_focus, phase`. **No review key or daily_test.self_check**.
- `vocab`: 4–6 cards (target 5), legal new words up to 3 and review per effective ranking, **zero application cards**. Each card: `word,display,audio_text,cn,en,root,root_cn,formation,example,example_cn,synonym_note,usage_note,source_group,is_new,is_oral_new`; optional everyday. source_group=new/review, is_new=true only for new, new_words exactly all new cards. Nonempty display/audio_text; root_cn if root nonempty; both notes ≤150 characters (synonym_note can be empty, not missing).
- `reading: {title?,intro:true,text,cn}`: 25–60 Indonesian words (2–3 background sentences), corresponding Chinese.
- `dialogue: {title,lines:[{speaker,id,cn}],twist,practice:{role,lines:[{speaker,id,cn}]}}`: 8–10 main lines, id = Indonesian text, twist = zero-based noninitial turn index, all card words in main dialogue. Practice = 4–6 lines of ≤12 Indonesian words, role one of original speakers with ≥2 lines, at least half reworded, same event. Main line length guidance in PM §6 is editorial, not a hard validator.
- `rewrite`: exactly one `{kind:"twist",task,frame,reference_answer,reference_cn}` on ordinary days, plus Sunday challenge below. task ≤120 characters, 2–4 frame blanks, corresponding answer and translation. Never use rewrite_application.
- `daily_test: {questions:[...]}`: ordinary days 2 choice + 1 fill + 1 order; Sundays 4 choice + 3 fill + 2 order. Never use items. Each explain ≤90 characters.
  - choice: `{type:"choice",prompt,options,answer_index,answer,explain}`; correct answer and index agree.
  - fill: `{type:"fill",prompt,answer,explain}`; inline parenthesized Chinese target hint.
  - order: `{type:"order",prompt,tokens,answer,answer_cn,explain}`; full Chinese prompt, 5–8 tokens, space-joined answer matches.
- Sunday (`phase.day_role="weekly_test"`): `daily_test.week_words` lists 6–12 words taught or reviewed since Monday, each actually tested. Add exactly one `rewrite` item `{kind:"challenge",mode:"retell",words,task,reference_answer,reference_cn}` with 3–6 hint words from this week's lessons, all used in a 40–100-word Indonesian retell; task includes 3–4 short Chinese plot anchors from actual published episodes (fewer if unavailable). No functions field in this challenge.

## Both sessions

- `phase: {theme_id,day_role}` matches the effective plan.
- `lesson_focus: {words:[3 words],patterns:[2 objects]}`. Patterns `{pattern,cn,example,example_cn,function?}`; examples verbatim from permitted lesson text. AM focus prioritizes actual new cards, then cycle, then review_vocab; PM focus only vocab; existing independent cooldown applies. At least one pattern exactly from the weekly functions with its function id and fixed parts in the example. From 2026-12-03 PM also uses one of the same day's AM patterns in dialogue or rewrite reference answer. No new word slot or task.
- Optional `vocab[].everyday` is a nonempty short Chinese usage note (VOCAB_EVERYDAY_INVALID if empty).
- Non-structural rules: natural recurrence (`natural_recurrence.min_required`, current 6/6), teach-first and valid prior learning evidence follow COMMON / REVIEW-PHASE. Deep teach cancelled 2026-11-10: no `lesson_focus.teach`, sidecar or teach PR; historical format in original archive/DEEP-TEACH.

## Generation-to-publication checks

Use latest same-session structure, effective runtime eligibility, full contract and completed seven-day history. Before first release write audit all keys, arrays, answer/index consistency and target eligibility; actually run Validator and required AM/PM checks. Follow [LESSON-RECOVERY.md](LESSON-RECOVERY.md) for exact-head read-only preflight, at most one auditable same-branch structure-only correction (not semantic/eligibility/history/stale-runtime changes), unchanged original and two-file release. AM fill-to-choice requires real options/answer, not blind renaming. Stop on second failed preflight; never weaken Validator.

## Review cycle (date-effective)

Use phase/ranking output, no manual flag. Current counts and `cycle_vocab` / `new_words` follow AM/PM sections above; cycle words are active reviews, not new; mastered exit. Historical 10-card / 10–12-card and intermediate contracts remain in the original archive. Full pre-compaction key map and recovery explanation: [snapshot](tasks/archive/2026-12-10-before-runbook-compaction/LESSON-JSON-SCHEMA.md).
