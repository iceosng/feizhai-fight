# Phase 9: local personal calibration and frozen evaluation

The new **个人动作学习与对比测试** panel is in the upper-body action comparison lab. It is an opt-in single-player tool: no camera images, account data, uploads, save modifications or live combat changes. The experimental model and clip fingerprints live only in this page's memory; refresh or reset clears them. Export contains counts and metrics only. The original raw landmark clip can separately be exported as before.

## How to use

1. Open the game's 动作对照台, select 上半身, and start the camera. Keep face, shoulders, elbows and wrists in view. Make light movements in clear space.
2. Record 3–5 repeats of each left/right straight, hook and uppercut, with a clear return to rest. Optionally collect slashes; record guard/rest and hand adjustments separately as no-attack clips.
3. Replay each clip; select the real action, pause at its actual peak, and mark each occurrence. Confirm **整段攻击都已标注** only after all attacks are reviewed. For no-attack clips confirm **整段无攻击**. Editing marks clears completeness automatically.
4. Press **用当前标注录像学习**. The panel shows matched samples by hand/action and unmatched labels; more samples may be necessary. Both hands need at least two classes with two matched candidates each before testing is enabled. Two-class/minimum coverage is NOT enough for release.
5. Record and annotate a fresh set of clips in the same mode. Press **用新录像测试**. Training is frozen on the first successful evaluation; never calibrate from a test clip and then count the same clip as a test. Test both attacking and no-attack clips. Export the summary when done. Reset to begin another independent study.

The panel rejects synthetic, full-body, unreviewed or unsupported attack clips; the projected model currently covers single-arm straight/hooks/uppercuts/slashes only. It rejects duplicate recordings and identical eight-frame overlapping sequences even if filenames, action metadata or timestamps change. These fingerprints are guardrails, not cryptographic proof of provenance or of independence; manually use separately recorded clips. The session accepts at most 40 clips and the underlying model caps examples per hand/class. Missed labels cannot become negative training examples, and ambiguous candidates near any labelled attack are excluded from negative training. A class with fewer than two examples abstains. No-attack segments with fewer than 50% usable fresh frames do not count as passed. Unusable clips with fewer than 12 usable frames are explicitly rejected, not silently scored.

The test uses a fixed one-to-one -350/+250 ms event window relative to manual peaks, comparing actual candidate emission times against baseline game events on the same replay. Extra attacks, including unsupported baseline strikes, count as false positives. Counts are pooled across all evaluated clips; no-denominator metrics show "—". Per-class F1, candidate coverage (not accuracy), abstentions, and frame quality are separately visible. Neither no-attack-only metrics nor sparse samples indicate production readiness.

## Verified with real previously recorded landmarks

Replayed the MIT Keyboard Warrior webcam fixtures (source b5295a4, as in phases 6–8) via the **same session code used by the UI**, 12 disjoint calibration excerpts + 12 later test excerpts from the same recorded person, including four no-attack defense clips. These are previously explored development traces, NOT independent participants, fresh video inference or Windows camera validation. Reinitializing both recognizers at the test clip start makes this baseline slightly different from phase 8 continuous-timeline comparison.

| Algorithm | TP | FP | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| Current game | 15 | 11 | 8 | 57.7% | 65.2% | 61.2% |
| Local personal experiment | 16 | 1 | 7 | 94.1% | 69.6% | 80.0% |

- 14 confirmed training candidates, 8 unambiguous negative candidates and 2 unmatched labels; test coverage 21/23 same-side candidates, 2,271/2,554 usable fresh frames, 5 abstentions.
- No-attack held-out clips: game 3/4, experiment 4/4. Left uppercut still 0/3, right straight 4/6; no slash samples. No claim of 95% or default gameplay improvement.
- Verified rejection of synthetic/full/unreviewed/unsupported clips, testing before training, duplicate and overlapping clip inputs, training after freeze and repeat testing, as well as completion flag JSON round-trip/invalidation on edit in implementation.
- Typecheck/build, pose-lab, arm-evidence and motion regressions pass. Browser automation could not connect to the cloud local preview; no physical camera or interactive Windows UI testing claimed. Added browser test assertions for profile isolation, disabled states and manual completion/undo when browser is available.

## Reproduce

```sh
python scripts/real-video/import-keyboard-fixtures.py ../keyboard-warrior-ref/tests/fixtures --output ../phase7-real
node scripts/real-video/run-ts.mjs personal-session-check ../phase7-real
node test/run.mjs pose-lab
npm run test:arm-evidence
npm run test:motion
npm run build
# On a computer with Chrome installed:
# CHROME_BIN=/path/to/chrome LAB_MOCK=1 node test/pose-lab.browser.mjs
```

The 95% release gate remains unchanged: genuinely independent players, both modes/all actions, sufficient positive/negative events, actual camera re-inference, and physical Windows usability/latency. This is a workflow for collecting better data and testing person-specific learning without corrupting default game behavior.
