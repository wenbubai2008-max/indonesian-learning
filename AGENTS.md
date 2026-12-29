# Repository change rules

Before changing this repository, **always** read:

1. `docs/REGRESSION-GUARD.md`
2. `data/learning-pool-rules.json`

Then follow this mandatory sequence:

1. **Lock the requested scope.** If the request is “only change time”, do not change layout, lesson structure, vocabulary logic, workflows, or unrelated code.
2. **Search the full impact surface first.** Search all relevant literals, selectors, task names, data fields, workflows, and compatibility code before editing.
3. **Change the source of truth, not the rendered symptom.** Prefer static HTML/CSS/data/rules over post-render DOM rewriting. Do not add a global `MutationObserver` to repair static text or layout after load.
4. **Make the smallest possible change.** Do not refactor unrelated code during a bug fix.
5. **Run the regression guard:** `node .github/scripts/regression-guard.js`.
6. **Inspect the diff.** Confirm only intended files/lines changed.
7. **For UI changes:** verify first paint, refresh behavior, card order/size, responsiveness, and that GitHub Pages deployment succeeds.
8. **For lesson/task changes:** verify 08:00 and 18:00 contracts, runtime.stats.master_unique=977 (original master bank count, not the unified personal bank size), single daily-vocab writer, tasks are not auto-disabled, and the latest real AM/PM JSON—not only the rule text—passes schema validation.
9. **Do not claim “all fixed” while a required workflow/deployment is still pending.** State what is verified and what is still waiting.

## Never reintroduce these failures

- Do not create temporary GitHub Actions/workflows for one-off debugging, recovery, or lesson generation.
- Do not add duplicate writers for `data/daily-vocab-data.js`; `sync-daily-vocab.yml` is the single writer.
- Lesson and reading generators (Antigravity Automations, replacing the former ChatGPT Work / Claude tasks) must not directly read/replace the large `weakness-sync.json` or `daily-vocab-data.js`; use `data/learning-runtime.json` for eligibility. The separate theme-list maintenance procedure may run the local read-only candidate membership check in `theme-word-pool.js --check-draft`; it returns only candidate-level exclusions, never dumps or rewrites source databases.
- Do not compress or simplify the AM/PM lesson contract while fixing an unrelated problem.
- Do not use whole-page/character-data MutationObservers to change static UI text, time labels, or layout.
- Do not render one layout first and then transform it into another with JS; critical first-paint layout must exist in early CSS.
- Do not change historical PM display semantics when changing the current schedule. PM switched from 19:00 to 18:00 starting `2026-09-16`; older history remains 19:00.
- Do not trust a generated lesson merely because it says `write_status="lesson_complete"`; validate the actual question/review schema before treating it as complete.
- Do not re-enable the disabled 20:00 fallback unless the user explicitly asks.
- V4 automatic backup-lesson generation has been permanently removed (2026-11-16). Do not reintroduce a create watcher, failed-PR backup dispatch, `LESSON_V4_FALLBACK` switch or another lesson generator. A failed original release must be reported and its saved original can be resumed, never replaced by a second lesson.

Scheduled-task behavior (08:00 / 12:00 / 18:00) is defined by the runbooks in `docs/tasks/`; the task prompts only bootstrap. Change task behavior there through a PR, never by editing the scheduled-task prompts.

If a proposed change conflicts with `docs/REGRESSION-GUARD.md`, stop and resolve the conflict before writing.
