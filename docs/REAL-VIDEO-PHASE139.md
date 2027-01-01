# Phase 139 / V130: sparse-frame support and compact knee

## Verified target changes
The same actual browser delivered pose observations, independently preflighted, replayed in the game:
| Source case | Observations | V129 | V130 |
|---|---:|---|---|
| 549353 original pixel 10Hz no-gap grid | 60 | false right knee at 4905ms, 14HP | no attack |
| 549355 forward/rear rope lunge ~15Hz | 96 | false left punch at 5672ms, 8HP | no attack |
| 756822 vertical knee, center ROI ~12Hz | 26 | no contact (23/26 ready) | right knee 1335ms, 14HP |

All three target harnesses pass strict exact source-time damage assertions.
No synthetic inserted frames, no changed input or preflight.

## Mechanism and counterexamples
- Observe five true 10Hz frames, anchored foot/heel/toe coordinates on both sides including the pre-chamber stance, pelvis descending and one knee folding while the opposite leg stays extended. Only veto existing sustained knee candidate, not general kicks/short knee paths.
- Observe a mixed-cadence reciprocal exercise with four source intervals (three ~67ms and one ~133ms), corroborated wall timing, actual independent opposing wrists, one low-to-high and the other high-to-low (extended), maintaining the pre-existing observed-return path without an attack cooldown.
- Observe six true ~83ms frames with compact lift, anchored opposite shoe and first two lowering observations, independently measured active shoe rise. Only the already active same-side chamber and existing support/cooldown may register. No invented observations or inferred shoe acceptance.
- Three measured windows, 900 scale/mirror matches and 9,600 adverse variations. These are deterministic tests, not independent people, and the fixtures contain no raw media.

## Regression
1534 previous recorded-source reports, 7104 valid runs: 7101 exact; the three intentional changes above, no readiness changes. Native 1372 traces/133062 observed frames and 144 subsets/9898 observed frames byte-identical. Random 7700 scenarios byte-identical in both profiles. Full actual-game regression and fresh visual data results appended after completion.

**No independent 95% claim.** The actual-game regression replays observed poses, not a physical camera. Subject overlap, repeated source windows, sampling phases and synthetic perturbations are not independent population evidence; formal per-action/profile validation and Windows camera tests remain necessary.

### Final regression and new source evaluation
- All 505 protected historical actual game cases passed with identical full result; 45,217 actual delivered observations. Two browser start timeouts on initial heavily concurrent pass resolved unchanged on exact-input retry; first failures retained.
- All unit suites, Python tests, 10 browser suites after low-contention retry, production build passed.
- Seven newly screened official source videos; eight frozen intervals, 16 source/profile captures with 1,780 selected source-frame entries. Nineteen capture attempts: one stale watchdog rejection and two display-aspect/preflight mismatch captures excluded before recognition scoring, re-captured exact timestamp square-display source; 16 complete unique source-mode captures with 1,762 actual delivered observations.
- All 16 actual replays and 18 valid raw runs from four source reports identical V129/V130. Ten ordinary cases: nine majority-ready all clear; one unready zero attacks (behavioral protection only). Six exploratory modes (lateral high knee warm-up, palm and elbow movements) do not count toward accuracy; one upper warm-up false punch at source 2269ms; one full palm classified as left punch, ambiguous out-of-label. Further refine genuinely false ordinary movement, not unknown strike labels.
- Cumulative 518 verified actual-game protection cases and 46,728 actual delivered observations. Raw historical + fresh: 1538 reports, 7122 valid runs. No new independent participant claim.
