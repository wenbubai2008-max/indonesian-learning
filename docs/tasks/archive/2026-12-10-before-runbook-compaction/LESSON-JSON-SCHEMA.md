# Lesson-generation JSON shape / 课程生成结构检查表

**Source of truth:** `.github/scripts/validate-lesson-candidate.js`, date-effective `review-phase.js` and `data/learning-pool-rules.json`. This is a key map, not a second validator. Before writing any new candidate, run `node .github/scripts/review-phase.js --date D --session am|pm` and read the latest successfully published lesson of the same session. Copy structural keys only, never its words, dates or answers.

**Current contract (review phase active from 2026-11-16):** The sections below describe the current AM/PM shapes (AM lite from 2026-12-04, PM lite from 2026-12-02). Earlier dates, or a future explicitly disabled phase, use the date-effective validator and the [archived schema](tasks/archive/2026-12-10-before-consolidation/LESSON-JSON-SCHEMA.md), not the current counts. Full generation instructions: [AM](tasks/AM-LESSON.md), [PM](tasks/PM-LESSON.md), [shared review phase](tasks/REVIEW-PHASE.md).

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
- Natural recurrence: use `rank-review-candidates.js` output `natural_recurrence.min_required` and `check-recurrence.js` (current AM/PM 6/6, fewer only as the existing checker allows). Historical base thresholds stay unchanged.
- Theme teach-first: follow REVIEW-PHASE §四 and the read-only theme-word check; genuinely untaught listed theme words cannot appear before their cards. Earlier formal learning evidence is not a new-word slot.
- Deep teach cancelled 2026-11-10: do not generate `lesson_focus.teach`, sidecar teach files, or deep-teach PRs. Historical format only: [archived schema](tasks/archive/2026-12-10-before-consolidation/LESSON-JSON-SCHEMA.md) and [DEEP-TEACH](tasks/DEEP-TEACH.md).

## Generation-to-publication checks

1. Generate using the **same-session** published lesson as an exact key/layout model, replacing content only after validating current runtime eligibility, full lesson contract and completed seven-day review history. Use `validate-lesson-candidate.js` for truth rather than inferring shape from prose.
2. Before the first release write, audit every card/array/question against this key map. Check answer-index consistency and that actual answer words qualify.
3. Release PR preflight is mandatory and read-only. If its log reports a **pure JSON structure error** (such as missing display/audio_text, AM `id` vs `text`, AM `prompt` vs `question`), retain the original candidate and perform at most **one bounded correction on the SAME release branch**, preserving word identities, review selection and teaching content. Re-run the exact head-SHA PR preflight. Conversion of AM fill to choice needs a real answer/options, not blind renaming.
4. Stop rather than auto-repair if errors concern word eligibility, seven-day cooldown, wrong answer semantics, incomplete source history, stale runtime, changed published lesson or a second failed preflight. Never relax the validator to make invalid content pass.
5. Only approved unchanged candidate proceeds to two-file PR/squash publication. CI regression cases permanently exercise the historical AM/PM key mixups.

Current structural examples: `data/daily/2026-12-10-am.json` and `data/daily/2026-12-10-pm.json` (use the newest same-session example each run). Older examples are historical only.

## Review cycle (date-effective)

Use `review-phase.js` and ranking output; no manual flag. For current AM keep 5–7 cards and list cycle words in cycle_vocab, disjoint from review_vocab, is_oral_new=false. For current PM use 4–6 cards with zero application and remaining eligible new words up to the effective cap. Cycle words count as active reviews, not new; mastered words exit. Legacy 10-card / 10–12-card contracts and pre-lite intermediate formats are preserved in the archived schema for their effective dates.
