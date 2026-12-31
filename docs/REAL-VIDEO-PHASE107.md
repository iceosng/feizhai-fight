# Phase 107 / V95: observed mid-cadence side-punch cycles and ordinary-motion returns
2026-12-31. Recognition commit `c5682b991aae365088fb38be9c717ef0c9c32575`; based on V94 `b5c31a152fb569aeeaca6929254ae9897f011131`. Single-camera standalone game; upper and full recognizers share avatar animations, not camera input policy.

## Real 15-FPS recovery
The new DVIDS 154376 visually isolated male side-view exercise clip contains four clear anatomical left straight extensions, separated by actual compact returns. The fifth original frozen broad label followed the adjacent lead athlete; the isolated male remained in guard. Preserve that coarse label and score, and separately record the detailed post-inference visual adjudication in `manifests/p107-manual-review.json`. This is one actor and development footage, not independent evaluation. V94 game after identical held observed preflight: five valid deliveries, zero attacks/contacts/damage. V95:
| Raw report / row | Mode | Correct actual source ms | Actual damage |
|---|---|---|---|
| 154376-full v94 row3 | full |1200,1667,3000,3467|4×8|
| 154376-upper v94 row3 | upper |1200,1667,3000,3467|4×8|
| repeat-full v94 row3 | full |1200,1667,3000|3×8|
| repeat-upper v94 row0 | upper |1200,1667,3000|3×8|
| repeat-upper v94 row3 | upper |1200,1667,3000,3467|4×8|
18 real game contacts from the same actor across five delivered subsets; 0→144HP across separate fights, not 18 independent punches or a single opponent. 361 actual observations (73+73+70+72+73). Same exact numeric source records, no resampled frames, identical preflight frame3. Raw baseline first two runs misclassified first preparation at1133 as uppercut, then produced punch3000; actual preflight withheld both. New mid-cadence preparation reserves the incomplete folded lateral transition, new straight proof requires three adjacent 60–75ms source observations, measured projected and metric opening, opposite compact glove and raw wrist displacement relative to shoulder. After an accepted single strike, observed three-frame compact return from the actual peak re-arms rather than counting a held hand. Both recognition policies use the same proof and existing independent return/cooldown/leg gates.

## Existing actual false contacts fixed (9 contacts, 8 sequences, 523 observations, 96HP→0)
| Raw source / actual preflight | Prior exact contact |
|---|---|
| phase105-targeted-retry-full-v93-mode0 row2, separate observed lunge preflight |1735 hook_left14|
| phase106-154403-upper-v94-mode0 row0 preflight3 |867 hook_right14|
| phase106-154452-upper-v94-mode0 row6 preflight3 |2533 punch_left8|
| phase106-154452-full-v94-mode0 row2 preflight3 |600 punch_right8|
| phase106-470895-full-v94-mode0 row3 preflight5 |634 and1935 punch_right8 each|
| phase106-470895-upper-v94-mode0 row3 preflight5 |2069 hook_right14|
| phase106-910856-upper-v94-mode0 row0 preflight5 |1835 hook_left14|
| phase106-689914-full-v94-mode0 row0 separate observed lunge preflight |767 punch_left8|
All exact zero actual recognitions, contacts, and damage; no replacement hit. Scalar raw-Z reacquisition cannot release an observed monotone crossed extension. Pending close guard and bilateral lowering are rejected with measured rest/peak provenance; weak paired object transport, overhead scale relocation, low balancing arm drop, settled low lowering and weak hook finish preserve individual observed-return state rather than consuming a strike. All negative checks use observed source cadence, no identity or missing-frame fabrication.

## Verification
- 6419 historical valid delivered entries / 1272 earlier reports, 6413 unchanged, 6 changed reports/entries (7 removed wrong raw attacks, zero added). Two remaining repaired contacts were actual-game-preflight-specific; raw pipeline alone would not expose them.
- Original/native 1372 traces/133062 observations; thinned 144/9898; 3032 mode streams byte exact against verified earlier baseline. 7700 seeded random scenarios, report SHAs identical. Motion, solo, pose continuity/lab, Python and TypeScript checks, build passed. Ten browser flows final pass; initial upper-preflight timeout retained, isolated retry passed.
- 123 historical exact real delivered protections plus 8 new negative sequences and 2 initial side-positive game deliveries: 133/133, 16002 observations. Three additional repeated genuine side proofs passed, 136/136 total exact protected deliveries, 16217 observations. 11 current/previous framing setup checks: zero actual fighting admissions, damage, and fight time, including old horizontal regression.
- 9 new numeric predicate targets +18170 other measured windows +6 related ordinary-motion windows, 1800 transforms and16200 adverse cases; 12 same-actor mid-cadence measured windows +9396 controls +2400 transforms +26400 adverse. Geometry unit counts are not real independent accuracy.

## Fresh real-pixel inputs
Six distinct publicly identified DVIDS video sources used: [154376](https://www.dvidshub.net/video/154376/fit-duty-kickboxing-workout), [940611](https://www.dvidshub.net/video/940611/b-roll-mig-marine-trains-boxing-match), [986928](https://www.dvidshub.net/video/986928/double-eagle-fitness-b-roll), [914704](https://www.dvidshub.net/video/914704/3rd-infantry-division-soldiers-compete-in-nato-boxing-event), [932509](https://www.dvidshub.net/video/932509/wcap-olympic-stories-2024-sfc-naomi-graham-3), [845107](https://www.dvidshub.net/video/845107/week-eagles-boxing-tournament-b-roll-package-2022). No audio retained; 914819 was screened but not used. Only ordinary exercise/interviews or regulated sports, no combat drill footage. Six sources are not six independent actor identities; some known repeated actors. 16 manually frozen clips × 2 modes, 4020 native source-frame entries; all 32 initial mode captures valid, 3296 mapped frames. Extra two zoom repeats, 12 repeated real-time deliveries (8 valid), two full-model repetitions. Total48 attempts,44 valid,4 interrupted;4032/4829 valid source-frame entries matched, zero unmatched, 18 raw reports. Cumulative6463 valid entries/1290 reports. Same-delivered base/candidate changes only five genuine same-actor side-punch deliveries (raw total10→18 arm attack events in the recorded classifier; actual game0→18 contacts).
Frozen broad arm windows original new sources: full2/14→4/14, upper3/14→5/14; >=2 truly strict-ready framing frames in-window: full2/5→4/5, upper3/7→5/7. Repeated source windows full2/5→3/5, upper4/10→7/10. These deliberately incomplete broad counts are not precision/recall or general population accuracy. New legitimate full-mode knee1467/14HP, upper same knee zero; woman full kicks333 &2133 each16HP. Ready interview/kettlebell controls zero attack.

## Residuals and experiments not shipped
- The same actor facing/firing toward the camera (154376 male-frontal-100) is too small in original framing; both modes correctly blocked. Fixed tighter crop preserves all native PTS, both modes then admitted, but lite real game both no attack. Full-model full profile still zero; full-model upper exact wrong-side punch_left867/8HP and hook_right1000/14HP on one held anatomical right straight, not two true attacks. Two subsequent right straights missed. Preserve lite default; do not confuse crop/model repeats with independent positives.
- New solo woman's kicks yielded incorrect upper-mode punch_left1467/8HP despite correct full kicks. Seated row exercise admitted wrong left punch1126 but no actual hit in first delivery; repeat upper row5 produced actual punch_left1126/8 and hook_right1335/14. True ordinary transport; three wrong default-model contacts total30HP remain. Preserve all logs including actual failure assertions, exact wrong-contact confirmation tests, and actual recognized-but-zero-contact distinction.
- Relaxed distant paired compact rest experiment on prior Doris isolated frontal recovered events but introduced wrong-side full punch and questionable uppercut; rejected, experimental patch and numeric evidence archived, absent from V95.
- Pad-holder occlusion, fast frontal projection, and other lower cadence misses remain. Real multi-person ring stress not counted as accuracy.
- Strict release gate NOT achieved: >=5 independent people and >=100 exact events for each action/profile, P/R/F1 all >=95%; >=20 independent ready ordinary subjects at >=95% no false attacks. Physical Windows camera separately. All browser video captures are real pixel processing on the cloud and actual game replay uses their exact delivered numeric observations, not a physical camera.

Cumulative Git bundle is fast-forward-only, no GitHub push. Numeric/technical evidence only in checkpoint; no video, audio, or source stills. Next: true frontal side association and observed depth trajectories without full-model substitution, upper-mode balancing/rowing false trigger removal while preserving the new real 15FPS side-punch cycle.
