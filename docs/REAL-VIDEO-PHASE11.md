# Phase 11 — fresh exercise negatives, false-jab fix and real-data collection

## New video tests

Eight original public-domain/CC-licensed **exercise** videos (seven CDC instructional sources and one Taco Fleur CC BY-SA 4.0 video; see exact URLs, authors, clip windows and crops in `scripts/real-video/exercise-negative-manifest.json`). Source metadata and licenses checked on Wikimedia Commons; no raw media or pose traces are stored in the project. Videos were trimmed/transcoded without audio to 25 FPS, with a person-focused crop on the home curl and chair stand. Actual CPU MediaPipe Lite extraction with the game's task file, **4,123 decoded frames / 3,885 frames with a detected pose**, replayed independently through both game profiles. Same CDC demonstrators appear across videos. This is attack-only development stress data; not eight independent players, and no verified intentional punches are present. Guard/duck-like exercise movements are out of the attack-only score scope, not declared correct.

| Clip | Frames | Full false attacks before → after | Upper false attacks before → after |
|---|---:|---:|---:|
| Seated biceps curl | 350 | 3 → 3 | 3 → 3 |
| Seated arm extension | 424 | 1 → 1 | 2 → 2 |
| Home biceps curl (focused crop) | 450 | 3 → 0 | 0 → 0 |
| Single arm kettlebell high swing | 850 | 1 → 1 | 0 → 0 |
| Chair stand (focused crop; possible other person) | 725 | 4 → 4 | 2 → 2 |
| Chest press | 425 | 1 → 1 | 0 → 0 |
| Seated leg press | 400 | 0 → 0 | 0 → 0 |
| Overhead press | 499 | 2 → 2 | 0 → 0 |
| **Total** | **4,123** | **15 → 12** | **7 → 7** |

First four clips used for investigation, last four additional cases replayed after the curl fix was frozen. They are additional exercise cases, not an independent participant split. No further change was made from them. Upper-negative leg press had zero ready frames and cannot prove discrimination; report framing quality separately. Other false positives remain (notably seated side-view, arms crossed, and movements with similar trajectories to a gameplay attack).

Fix: outside close-range track, both metric and image evidence must not show a lowering bent arm below the shoulder with little horizontal and forward drive. This eliminated three falsely classified jabs in the home curl rather than loosening the punch threshold. A tentative additional close hook gate did not improve the new clips and was removed. All 12 previously used Keyboard Warrior landmark timelines in both profiles were exact record-for-record unchanged. The existing 3,900 seeded full-body recognition checks passed, but one live rig follow subcase reported 98/100; not a claim that all animation checks are perfect. 16 new synthetic curl-return repetitions, metric arm/leg, motion and pose-lab tests and build passed.

Other sources investigated: [AI Boxing Trainer](https://github.com/jplanetx/AI-Boxing-Trainer) MIT code repo contains a guided recorder and a few very short real webcam test files plus synthetic mock footage. Video labels/frame counts were inconsistent (e.g. first raw clip 164 frames versus labels up to 450); no separate video data license was established. No training or accuracy score used those files. [Zenodo fitness motion dataset](https://zenodo.org/records/18399031) and several other dataset API requests returned HTTP 403; no access bypass. Stock-video service conditions limit ML data collection, so do not treat them as freely available training corpora. New appropriately licensed, accurately labelled front-facing boxing positives are still needed.

## Guided two-mode sample collection

The existing pose lab now offers **按提示录3次**, a timed 11-second clip with three visual cues (2, 5, 8 seconds). Cues are prompts only, never actual labels. Record comfortable low-impact actions, return to neutral, replay and mark each real action peak. Select **已核对：整段攻击、格挡和闪避等事件全部标注** after checking the complete clip, including negative recordings. Edits invalidate completeness. Cue seeking is just a navigation shortcut.

**批量采集真人测试样本** keeps reviewed clips in one local, in-memory batch (max 30 clips, max 16 MiB), counts observed labels separately for full and upper modes, rejects synthetic/unreviewed/duplicate/unsupported upper leg samples. Export one JSON with keypoints, timestamps, cues and labels; no videos, images, names or audio. Use a separate batch for each consenting adult participant. Do not count the prompts as actions. Continuous walk is separate from discrete event labels. Refresh clears the batch; save before resetting.

Importer requires explicit pseudonym and development/validation split, exports all-event traces and manifest. Merge rejects participant split leaks and duplicate content IDs even when renamed or assigned a different participant. Actual recorded fixture imported and duplicate-content rejection verified (mechanics only, not a new validation score).

```sh
node scripts/real-video/run-ts.mjs import-study-batch person01.json ../review person01 development
python scripts/real-video/merge-manifests.py ../review/combined.json ../review/person01-development-study-manifest.json ../review/person02-validation-study-manifest.json
node scripts/real-video/replay.mjs ../review
python scripts/real-video/score.py ../review/combined.json ../review --tolerance-ms 0 --release-gate
python -B scripts/real-video/test-release-gate.py
```

## Explicit 95% gate

The scorer now emits separate upper/full event gates and exits 2 with `--release-gate` when either fails: all-event validation, ≥5 independent participant groups, ≥100 annotated events across ≥5 participants for each required class, ≥95% precision/recall/F1 per class and in aggregate, ≥20 reviewed no-event clips with ≥95% pass (less than 50% visible/ready frames counts as not passed), raw-video inference rather than landmarks only, exact scoring windows. Contract tests reject missing classes, low recall, missing participants and landmark-only traces. This event gate is NOT a physical Windows camera, continuous walk, or latency certificate. Browser UI and Windows camera not verified in this environment; build/unit/replay only.

For source reproduction trim original licensed downloads as listed in manifest (silent CFR25); extract using `scripts/real-video/extract.py`; run replay and score with the negative manifest. Do not upload the source media, subject data, or traces into the game repository.
