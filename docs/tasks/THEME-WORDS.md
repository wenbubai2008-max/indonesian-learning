# 主题新词表起草（既有每周维护流程）

用户决定（2026-11-21）：复习阶段每个主题周配一张场景高频、但用户没学过的词表 `data/theme-words.json`，每节课由 runtime 放出 2 个（规则见 `docs/tasks/REVIEW-PHASE.md` 第四节「主题新词」）。本任务每周日上午起草**下周**的词表。

先读 `docs/tasks/COMMON.md` 第 1、2、4、5 节（身份、写入授权、核验、失败处理）；本流程不属于课程发布任务，不据此新建或启动定时任务。不写课程、泛读、runtime、weakness 和 daily-vocab。

## 步骤

1. `D = TZ=Asia/Jakarta date +%F`，`N` = D 之后的那个周一。运行 `node .github/scripts/review-phase.js --date N --session am`，取 `plan.theme_id`、`plan.theme_cn`、`plan.scenes`、`plan.functions`。`active` 不是 true 就只汇报“复习阶段未开启”，结束。若 `plan.week` 已超过 `data/themes.json` 现有主题数（即将循环回旧主题），按 `docs/tasks/REVIEW-PHASE.md` 第四节「主题扩充规则」先补充新的日常常见主题（找不到再向用户提出），再起草对应词表。
2. `data/theme-words.json` 里已有 `start_date = N` 的周：只汇报已存在，结束（不重复起草，不改用户删过的表）。
3. 起草 16 个左右候选：这个主题的场景里印尼人日常真说的词或短语（口语里直接用的英语借词也算，比如 refund、COD），`formal` 填正式说法（没有就空），`cn` 写简短中文，`note` 写一句真实用法例句或场景提示（中文 + 印尼语短句）。不要冷僻书面词，不要人名地名，A2–B1 能用得上。**按场景先后排序**：词表顺序就是每节课放出、教的顺序（每节 2 个），而本周连载只能用已经教过的主题词（「先教后用」，2026-12-02 起），所以场景骨架词（必需场所、人物、关键动作）和剧情先用到的环节放前面（如先取号、填表，再盖章、领证）。已学词直接正常使用，不重收为新词。数量保持最多16个、每节2个；不要求整周每天有主题新词。
4. **和学过的词逐个比对**：将候选对象数组存于仓库外临时 JSON，运行 `node .github/scripts/theme-word-pool.js --check-draft /tmp/theme-draft.json`。本地只读脚本逐个比对正式已教词、mastered、主库与现有第二库、以前的主题表和本次重复项；仅输出候选词及排除原因，不把大文件读入模型或打印原始记录。排除已有词后不足 10 个再补候选重查，最终最多 16 个。不得仅凭截断的 runtime 池或本周词卡判断未学。
5. 在分支 `theme-words-N` 上只改 `data/theme-words.json`：追加 `{"theme_id", "start_date": N, "approved": true, "approved_note": "D 起草，用户可在周一早课前划掉", "words": [...]}`，跑 `node .github/scripts/test-theme-word-pool.js` 和 `node .github/scripts/regression-guard.js`，通过后开 PR；仅按 COMMON §2 的主题词表维护例外合并（原有授权不扩大），避开课程窗口并确认没有运行中的课程/泛读发布和数据重建、main 没有前进。若条件不满足保留 PR 并报告，不强推。合并后检查 Build learning runtime 工作流，不手写派生文件。
6. 向用户汇报（简洁中文，这条汇报就是给用户看的词表）：下周主题；每行一个词：印尼语 —— 中文（正式说法）；最后一句“不需要的词告诉我，周一早课前删掉”。

失败时：不要动其他文件，不要开第二个 PR，说明卡在哪一步。
