# Phase 140 / V131: reject lateral transport; resolve proven straight subtype

## Targeted actual game changes
| Actual replay | Observations | V130 | V131 |
|---|---:|---|---|
| 558560 lateral high-knee conditioning, upper | 119 | false left punch, 2269ms, 8HP | no recognition/contact/damage |
| 756778 frontal lead straight, upper | 30 | left uppercut, 417ms, 16HP | left straight, 417ms, 8HP |

Same actual browser-delivered observations and independent preflight, no new frames or altered source. The original 30-observation broad-protection entry for 756778 was explicitly replaced by precise source-time/side/subtype/damage; the other 517 historical cases run unchanged. Both strict target tests pass.

## Mechanism
- Lateral exercise: four consecutive true ~67ms observations, both projected elbows already extended outward, measured wrist offsets remain stable relative to independently translating shoulders, candidate metric depth withdraws, not forward. Reuse the existing non-strike reserve/return lifecycle only when an existing arm candidate has been produced; do not charge cooldown or disable legitimate forward drives.
- Straight subtype: six actual ~42ms observations of an already compact guard with no low preparation. One projected forearm opens from foreshortening, the opposite hand remains folded. The metric arm classifier already accepts a punch; only when this proof is present does upper-mode arbitration prioritize the existing metric subtype instead of the 2D uppercut. No general uppercut suppression or new recognition. Full-mode unchanged.
- Two measured windows, 600 mirrored/scaled matches, 7,800 adverse counterexamples (clock, visibility, actual extension, low preparation, opposing guard and independent wrist movement). These are non-independent derived tests.

## Regression
1,538 historical recorded-source reports, 7,122 valid runs; 7,120 exact, the two expected differences only (2269ms false left punch removed, 417ms uppercut changed to punch, readiness unchanged). 1,372 native traces (133,062 observations) and 144 subsets (9,898 observations) byte-identical, 7,700 random scenarios same reports. Unit/Python/build passed. Full actual-game validation and newly measured source results follow.

## Final actual/browser/video evidence
All 517 historical unchanged-protection cases (46,698 observations) passed with identical full actual-game outcomes; intentionally changed previous subtype entry separately verified. All 10 browser suites passed under low contention. Main target and build subsequently verified.
11 sources screened (5 new eligible adult sources, 4 earlier sources used on new intervals/cadence, 2 excluded as unsuitable); 10 frozen intervals, 20 mode clips (3,384 native source entries and 1,716 selected source entries). Initial stale interruption excluded, same source re-captured independent of recognition score. 21 attempts, 20 complete modes and 1,691 actual delivered observations. Both old/new actual outcomes are identical in all 20; 3 raw reports/20 valid runs exact.
Ten ordinary/upper-leg-only cases, eight majority-ready clean. Two lateral shuffle modes have one real false left punch each at 5005ms, 16HP total; they are not majority ready, but the false contact should be fixed. Of four broad positive windows, side and round kick full mode each produce exact right kick with 16HP; center-crop 12Hz lead hand punch misses in both modes. Six exploratory modes (very distant or masked instructor mixed movements) not scored.
Cumulative 529 behavior-protection cases and 47,713 actual delivered observations, 1,541 raw reports / 7,142 valid runs. Iterative development/repeated people are not independent validation. Independent population >=95% and physical Windows camera tests remain open.
