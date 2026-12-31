# Phase 105 / V93: measured sparse guard settling and ordinary low-arm transport

## Four causal repairs, tested through the normal game path

Same previously delivered real landmarks, observed source/wall timestamps and matching preflights, not synthetic:

| V92 input | V92 actual game contact | V93 |
|---|---|---|
| 915901 bag-glove upper, 1420ms | wrong delayed punch_left 8HP | zero |
| 910856 belt bending full, 2569ms | false punch_left 8HP | zero |
| 910856 belt folding full, 1702ms | false punch_left 8HP | zero |
| 470895 table lift full, 467ms | false hook_left 14HP | zero |

Four cases, 155 actual delivered observations, 38 HP of spurious damage no longer applied; no substitute attack on these exact sequences. Other gesture output is unchanged. The code uses observed compact guard settling/opposite wrist tracking, low hand raising when the torso rises, a hanging hand slide with paired compact hand, and continuous downward placement. Preserve real measured source cadence; the rising-hand rule allows at most 75ms total actual wall/source skew for four monotonic samples, still requiring bounded individual gaps and valid geometry. No interpolated frames, no blanket low-hand veto, no damage multiplier change. Single-arm rejected straight candidates clear only their own association and recognizers. The full downward-placement hook is rejected on the observed endpoint without consuming or arming a fake cooldown.

Four measured target windows, 17,998 other measured side-kind windows, 800 mirrored/scale perturbations and 9,600 adverse controls passed. Historical 6,126 same-input runs over 1,212 reports, only four false events removed, 6,122 unchanged. Native 1,372 clips/133,062 frames plus sparse 144/9,898 frames, all 3,032 profile streams byte identical. 7,700 seeded random scenarios (3,900 full and 3,800 upper), both digests identical. Motion, solo, pose continuity, pose lab, Python, TypeScript and production build passed. 115 of 115 actual game protections, 14,887 observed frames. Initial startup timeouts and production-browser tests attempted before build were retained; targeted retry verified all 115 protections and ten actual browser flows. A timeout is not a recognition result.

## Fresh real footage

5 new footage sources, 23 reviewed windows, 46 mode files, 4,784 source-frame entries. 62 new-source attempts including targeted repeats, 47 valid, 46/46 distinct mode files with at least one valid capture; repeated mode files are not independent people.
- DVIDS [897190](https://www.dvidshub.net/video/897190), PO2 Tristan Labuguen: adult gym sport and interview/gesture clips.
- DVIDS [876002](https://www.dvidshub.net/video/876002/marine-corps-sleeve-rolling-competition), Sgt Alex Fairchild: adult clothing handling, seated interviews and standing up; partly cropped wrists.
- DVIDS [472248](https://www.dvidshub.net/video/472248), MSG Jose Ibarra: garment/hands-only and partial torso; no valid independent ready negative claim.
- DVIDS [1032764](https://www.dvidshub.net/video/1032764), SGT Kammen Taylor: adult regulated sport pre-match, entry and greeting; multi-person/occlusion.
- DVIDS [1032969](https://www.dvidshub.net/video/1032969), Sgt Rowdy Vanskike: low-light adult regulated sport arena; multi-person, not exact target score.

Public domain sources, video stream only; no raw footage, audio or stills included. Source manifests record original URLs, attribution, actual PTS, transform, checksums and frozen broad/ordinary labels. Restored 130 old mode files: 126 byte-identical, all 130 source PTS-identical. Fresh priority repro groups 331978,689914,910856,915901,470895,601314; other old footage regenerated but deferred from physical capture, never omitted from historical replay.

232 total fresh physical capture attempts, 165 valid, 67 interrupted/invalid retained separately, 9,033/13,605 source frames matched, 0 unmatched delivered. Cumulative 6,291 historical and accepted fresh delivered entries, 1250 main raw reports. Same-delivered V92/V93 fresh counterfactual: 0 changed results; targeted exact repairs are not a broad generalization claim. Frozen coarse family windows are exploratory only. Gray-bag review at 10Hz identified an early bag-occluded possible arm extension and a late ambiguous footwork/guard window; preserve the original exploratory labels but exclude both from exact accuracy. Initial full capture produced zero actual attack, repeat 667ms punch occurred while gloves returned to guard; no visually distinct new punch at that endpoint. Do not loosen recognition for occluded arms merely to improve score.

## New actual game findings

31 fresh exploration/confirmation attempts, 31 completed numeric game traces, 25 distinct actual delivered inputs. Explicit expected faulty contact confirmations are bug evidence, never correctness. Six new ordinary controls with actual game contact checks from 876002 (four different seated/rising adults plus two clothing handling clips) all zero damage. Fresh laundry table-lift full and upper, plus fixed-crop upper bag handling, are zero. Fresh 915901 glove upper right hook840/14 and gray bag full right straight580/8 reached game damage; the wide-pad upper trace had two raw hooks but zero actual recognition/contact after preflight, so preserve as unresolved. The two 897190 multi-person sports clips did produce actual right-punch contacts 601 and 1668ms (8 each), but target identity/side not established. New 1032764 red walk tests zero and blue greeting both modes no actual damage despite raw candidates.

New failures saved with actual game evidence:
- 689914 same female pad kicker upper new sparse delivery 1535 hook_left/14; full repeat actual1735 hook_left/14 (raw replay may differ because actual game preflight changes history). Keep older exact positives/negatives.
- 910856 different actual cadence, full belt bending 2536 punch_left/8; previously exact 2569 removed, not general.
- Independent adult 897190 explaining crossed hands, upper 701 hook_left/14; high-confidence active arm already compact/crossed and settles as other hand moves. Detailed trace and game logs retained.
- 897190 gray-bag repeat full 667 punch_left/8 after gloves return from an occluded earlier movement; delayed/uncertain source, no exact valid side claim.
- 1032764 pre-match briefing full1600 punch_left/8; multiple actors, no intended fight, target association ambiguous.
- Three candidate variants deliberately withheld: old female upper1568 removal retimed to1735; laundry blue-bag full2035 replacement at2069 or2569; garment upper2002 replacement at2235 or2736. Rejected diagnostic traces retained. The prior exact faults are unchanged, not called fixed.

## Next and release criterion

Do not stack more brittle endpoint rules in isolation. Prioritize complete observed trajectory provenance, arm identity and compact/extended/return state, using one negative mechanism and diverse exact positives across low/irregular cadence. No fake interpolation, no consumed attack or broad cooldown for a rejected candidate. Preserve full/upper separate recognizers and same game animation set. Focus on independently labeled clean frontal actors for positive recall; angled/occluded sports windows cannot certify exact events.

**Strict 95% not met.** Require per mode/action >=5 independent people and >=100 exact events with >=95% precision, recall, and F1, >=20 independent ready ordinary negatives with >=95% free of false attacks, and actual physical Windows webcam separately. No GitHub push; cumulative locally verified fast-forward checkpoint.
