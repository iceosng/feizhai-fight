# Phase 7: personalized trajectory experiment and reviewed camera data
## Reproducible comparison
Use the 12 real webcam landmark recordings from [Keyboard Warrior / ShadowBox](https://github.com/teddycitrus/shadow-box/tree/b5295a4), source code and fixtures MIT. The original camera images are not distributed. The same adult participant recorded all 39 manually time-labelled punches; no claim of independent testing. Train on the first two repetitions per action clip, then score the remaining **23** repetitions at the actual event emission frame in the published peak −350/+250 ms window, with no extra tolerance. Defense clips split in half; training uses only the first half. Every wrong action, extra trigger, or missed action counts.

| Method | TP | FP | FN | precision | recall | event F1 | held-out no-attack defense halves |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current Feizhai close upper rules | 14 | 8 | 9 | 63.6% | 60.9% | 62.2% | 4/4 |
| Existing gate + optional own few-shot nearest prototypes | 11 | 5 | 12 | 68.8% | 47.8% | 56.4% | 4/4 |
| Reference rules (no personal learner) | 6 | 9 | 17 | 40.0% | 26.1% | 31.6% | 4/4 |
| Reference full projected trajectory + personalized model | 18 | 4 | 5 | 81.8% | 78.3% | 80.0% | 4/4 |

Our first learner had only 12 usable positive candidates from 16 training labels; 4 missing at the segmentation gate and 4 negatives. Reference learner had 48 labelled gated segments total, including negatives, and can classify from projected path curvature and hand scale. It is **not** a production drop-in: original classifier does not provide our same per-arm visibility, reacquisition, movement/leg and bilateral push safeguards. Do not switch defaults or ship the experimental profile. This confirms the next improvement should be the candidate trajectory/segmentation layer, not just the classification threshold. The optional observer and model in this commit are diagnostics only; default BodyPosePipeline has no teacher, and the full profile ignores it.

## Collecting better data in the new action comparison lab
- Live capture includes optional per-hand image-space Pose index landmarks. These are not MediaPipe Hand Landmarker 21-point hand joints. Wrist-to-index apparent size is one useful additional projected signal. Older pose replays work without the new field.
- Record a camera keypoint clip (max 20 seconds). Select a mode, stand steadily, gently perform several actions, pause between each. After opening the captured replay, pause/seek, select the action, and manually mark each actual peak. Mark the whole recording as no-attack only after checking it. The labelled peaks and optional index points export in local JSON; no photos, video or sound, no upload, no score modification.
- A marker is a human annotation, not generated from the recognized event list. For attack-only accuracy it is necessary to review and mark every attack in the clip. The new importer rejects synthetic clips, invalid labels, and unreviewed empty clips. Use an anonymized participant group; validation and development must be disjoint across people.
- Suggested dataset next: at least five different consenting adult players, front and mild oblique views, varied light/framerate, all game actions including full-body legs and negatives. Independent raw video re-inference and a physical Windows webcam test remain required. This same-person 80% projected-trajectory finding is **not** the 95% release gate.

## Commands (from repository root)
```sh
git clone https://github.com/teddycitrus/shadow-box.git ../keyboard-warrior-ref
git -C ../keyboard-warrior-ref checkout b5295a4
python3 scripts/real-video/import-keyboard-fixtures.py ../keyboard-warrior-ref/tests/fixtures --output ../phase7-real
node scripts/real-video/replay.mjs ../phase7-real
python3 scripts/real-video/score.py scripts/real-video/keyboard-warrior-fixture-manifest.json ../phase7-real --tolerance-ms 0
node scripts/real-video/run-ts.mjs personal-calibration ../phase7-real
# Native Node 24 TypeScript import, reference source kept separate:
node --experimental-transform-types scripts/real-video/reference-calibration.mjs ../keyboard-warrior-ref
# After manually reviewing every attack in one's own camera keypoint export:
node scripts/real-video/run-ts.mjs import-manual-replay recording.json ../local-review participant-A development --reviewed-complete
node scripts/real-video/replay.mjs ../local-review
python3 scripts/real-video/score.py ../local-review/recording-manifest.json ../local-review --tolerance-ms 0
```

No reference source data, trained profile or original camera images is committed. Default 12 fixture event timelines in both modes were identical to 0d99881, including 26/39 correct upper punches, 11 extra attacks, 13 misses, and 4/4 clean defense clips. Synthetic regressions and build are separate from the real accuracy evidence.
