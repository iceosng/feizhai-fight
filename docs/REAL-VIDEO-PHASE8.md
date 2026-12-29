# Phase 8: an independent projected trajectory candidate channel

Base: 19d9e2c (phase 7). This is an isolated diagnostic, not a new default combat recognizer. Inspired by the MIT [Keyboard Warrior](https://github.com/teddycitrus/shadow-box/tree/b5295a4) published projected-path method, but does not copy its classifier or its data into the app. No new model weights or participant recordings are shipped.

## Result on the same annotated camera landmark data

The original 12 clips, 39 labelled punches and one participant are from the same source used in phases 6–7. The first two repetitions per action clip are calibration; the remaining 23 and second halves of defense clips are evaluated by actual emission time (peak -350/+250 ms), one-to-one action/side matching. We examined this cohort while developing the new algorithm, so its results are a **development comparison**, not independent validation. No held-out repetitions enter the model's examples/normalization, but algorithm selection did use comparative outcomes.

| Method | TP | FP | FN | precision | recall | event F1 |
|---|---:|---:|---:|---:|---:|---:|
| Existing upper game, same 23 later reps | 14 | 8 | 9 | 63.6% | 60.9% | 62.2% |
| Phase 7 reference project personalized | 18 | 4 | 5 | 81.8% | 78.3% | 80.0% |
| Our new projected candidate + local personal model | 16 | 1 | 7 | 94.1% | 69.6% | 80.0% |
| Our same prototype, alternate source frames dropped | 14 | 3 | 9 | 82.4% | 60.9% | 70.0% |

- Existing candidate-based learning experiment found 12/16 labelled calibration candidates. This channel finds 14/16; it finds a same-hand candidate within the event window for 21/23 later repetitions (candidate coverage, **not** action recall).
- All four held-out defense halves have no attack prediction. 4:3 and 16:9 coordinate conversion, and removing the optional finger-index signal altogether, yield the same 16 TP/1 FP/7 FN in this specific recording cohort. This is a transformation of the same input, not separate actual cameras.
- Left uppercuts still fail (0/3); body-target right straight 1/3, right hook and uppercut each 2/3. Source reference learner has better recall; do not deploy our new channel as the default. Main game's recorded timelines for all 12 clips in both modes were checked and were identical to phase 7.
- Tested typecheck/build, pose-lab, existing arm/leg and motion suites, isolated candidate paths on both arms, one-arm visibility, repeated motions, bilateral raise, tracking loss/reacquisition, timestamps, invalid/out-of-distribution examples, and masked index-tip feature. Browser and physical Windows webcam not tested here.

## Design

An image-height-corrected shoulder frame follows body scale slowly; per-hand rest anchor and motion window use capture time, not animation frame count. An excursion is observed through its actual reversal or settle instead of accepting an arbitrary intermediate elbow angle. Each arm independently clears its window after tracking loss. A confirmed candidate carries spatial path shape, elbow displacement, apparent hand scale if observed, other-hand motion, and normalized timing. Bilateral raises and openings are excluded. The nearest-example classifier uses **only explicit positive and negative labels**, standardized on the calibration set; ambiguous/out-of-distribution samples abstain. The missing finger-tip signal is masked, not treated as reliable zero.

New action-lab checkbox “观察独立运动轨迹” is available in upper mode; it shows candidate count and confirmation delay, never damages an opponent or changes save data. It helps distinguish a missing candidate from a wrong class. The personal learner remains offline diagnostic-only.

## Reproduce

```sh
# Import source b5295a4 fixtures as in phase 7.
node scripts/real-video/run-ts.mjs projected-calibration ../phase7-real
node scripts/real-video/run-ts.mjs projected-calibration ../phase7-real --no-index
node scripts/real-video/run-ts.mjs projected-calibration ../phase7-real --skip-alternate
node test/run.mjs pose-lab
npm run test:arm-evidence
npm run test:motion
npm run build
```

The manual importer now supports `--all-events` (explicitly mark all actual actions, including defense, when using this option). Use `--reviewed-complete` only after reviewing the complete clip. Merge participant manifests without cross-split leakage or duplicate trace/profile/scope:

```sh
node scripts/real-video/run-ts.mjs import-manual-replay player01-upper.json ../review person01 development --reviewed-complete --all-events
python scripts/real-video/merge-manifests.py ../review/combined.json ../review/player01-upper-manifest.json ../review/player02-upper-manifest.json
node scripts/real-video/replay.mjs ../review
python scripts/real-video/score.py ../review/combined.json ../review --tolerance-ms 0
```

## What the 95% release gate still requires

The open [26-subject multiview fitness dataset](https://data.mendeley.com/datasets/kgbb3yn47p/3) (CC BY 4.0, DOI 10.17632/kgbb3yn47p.3) was identified as potential **negative** exercise data, not punch labels. Archives are ~3.1 GB and the public download URL returned HTTP 403 in the cloud; no data from it were processed. Other newly reviewed datasets are single-frame/IMU, not equivalent to actual camera punch timing. No new independent participants' near-camera labelled punches were obtained this phase.

Ask for a small consented set of new real recordings, ideally five adults not previously used. Start with 5 repetitions of each left/right straight, hook, uppercut, and guard/rest; capture both full and upper framing, plus full-mode kicks, knees, dodges, jumps and footwork. Light comfortable movements into empty space, no contact; clear space and stop if uncomfortable. Use participant pseudonyms. Raw clips allow actual MediaPipe re-inference; manually reviewed local pose-lab JSON is a privacy-preserving alternative to validate event classification, but cannot substitute for raw-video re-inference and real Windows camera latency. Then expand to >=100 events per major action across independent players and keep development and final validation subjects separate. See REAL-VIDEO-VALIDATION.md for the full ≥95% target. Do not claim that precision alone or same-person F1 reaches that threshold.
