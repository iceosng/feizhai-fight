# Phase 114 / V102 — observed supporting-hand transition

This round repairs four actual browser game failures from phase 113, all
different deliveries of the **same** adult doing burpees (DVIDS 939240).
They are not four independent subjects. The original exact video-only source
hashes are 6613709b50dcc8ea1be113a72a9e7b4b43fe0583fe06beac52852ca01830d271
(rise) and 46e039a77ea8403d773e3b052e510095718d724082461e7c5aa7de628dc899f8
(side). The old real observations, recorded wall clock, source PTS and
lunge preflight (phase 90 corresponding mode, run 0 frame 10) were reused.

| Actual replay | Delivered observations | V101 recognized/contact damage | V102 |
|---|---:|---|---|
| Full rise |35|right punch 533 ms / 8 HP|0 attacks, 0 contacts, 0 HP|
| Upper rise |88|right punches 467,1967 ms; only second hit / 8 HP|0 attacks, 0 contacts, 0 HP|
| Upper side |109|right uppercut 3967 ms / 16 HP|0 attacks, 0 contacts, 0 HP|
| Full side |112|right punches 3000,4233 ms / 8+8 HP|0 attacks, 0 contacts, 0 HP|

Six actual recognition candidates, five damage resolutions; 48 HP to zero.
All four actual negative assertions passed. These are game replays of
previously measured real pixels, not a new physical camera recording.

## Mechanism

The new shared `SupportedArmTransition` class stores at most 14 source-timed
per-side observations over 400 ms, resets on missing or incoherent samples,
and requires finite measured world and image landmarks with a confident
visible wrist/elbow/shoulder/head and the existing fingertip. It does not
demand hips or legs for upper-body use. It distinguishes (1) the head and
shoulder moving vertically relative to an almost fixed low palm, (2) an arm
already extended downward moving with body transition, and (3) a low flexed
support arm sliding sideways near the bottom of the frame, with the head
below the shoulder. The third predicate is intentionally specific to observed
floor-side framing; it does not claim general floor detection. A single weak
opposite wrist or a stationary hand alone cannot veto a punch. All evidence
is from the measured observations, never an inferred extra frame.

Only a candidate punch/uppercut with positive evidence is rejected, not the
whole stance, unrelated side, dodge, jump, kick, guard, readiness, rendering,
or combat timer. It discards the rejected side's stale arm association and
resets arm cues; no hit or invented cooldown. A preliminary candidate which
only vetoed without discarding merely retimed the upper-rise punch to 2033 ms,
so it was rejected. The final version deletes exactly the six candidate
attacks without a new event or changing readiness.

Six measured end windows in `test/fixtures/measured-supported-arm-transition.json`
are checked with 3,600 small translations/scales/mirrors and 18,000 adverse
clock, confidence, visibility or palm controls. These are regression checks,
not independent video accuracy.

## Exact regression against V101

- 1,398 historical raw-browser report files / 6,622 valid deliveries:
  6,618 identical, four targeted changes, exactly six attack candidates
  removed, zero new events and readiness unchanged.
- Native replay: 1,372 traces / 133,062 observations; source-time thinning:
  144 traces / 9,898 observations; all candidate output hashes identical
  to V101 in both modes.
- Prior actual game protections: 166/166, 18,758 observations; all exact
  source digests, preflight, observation lists and contacts preserved.
  Two startup-timeout attempts retained, then both retried successfully.
  Four new ordinary-motion fixes add 344 observations, for 170 exact
  real-video game replays / 19,102 observations so far.
- 7,700 seeded randomized recognizer/game scenarios, byte-identical
  reports (seed 5361728; full 3900, upper 3800).
- Typecheck, build, motion, arm evidence, pose continuity, pose lab,
  solo game and Python audit suites passed. Actual browser tests below.
- All ten production browser suites passed (including upper preflight and
  primary-target capture). Fresh video tests ran after CPU-heavy suites,
  allowing more complete source delivery.

## Fresh real-video development

Video-only public domain materials: [box jump](https://www.dvidshub.net/video/550429),
[group conditioning](https://www.dvidshub.net/video/998255), and
[boxing](https://www.dvidshub.net/video/592265), the last a previously used
phase44 actor, not independent. The new source windows were frozen at
4Hz visual review before inference. Six segments, two separate modes,
12/12 valid native-playback captures / 1,655 matched observations
(1,700 source-frame entries). Exact 15/10Hz source pixel decimation of a
box-jump and bag segment added eight mode inputs, 530 source entries, with
one stale attempt excluded and one successful retry. Total 21 attempts,
20 valid / 2,175 exact matched PTS, zero unmatched. All 20 same-input V101
and V102 event/ready results identical; cumulative 1,407 reports / 6,642
valid deliveries. The fresh ordinary full mode has three raw attack
candidates (two knees and one tire-flip punch), upper zero. Original-rate
broad arm windows full 3/5, upper 1/5; only 3/4 and 1/3 respectively have
strict-ready windows and family match; these are coarse development labels,
not correct exact punch side/type. The subsets are separately reported,
never independent subjects or stronger accuracy evidence.

Actual game replay of all 20 valid fresh deliveries: 10 passed expected
negative/positive assertions and 10 failed, total 2,175 observations.
The eight negative successes have zero actual attacks and the two
positive development successes preserve exact delivered contacts:
592265 bag-wide full original uppercut_right567/16 and punch_left2870/8;
same source 10Hz upper punch_right601/8. These are broad family positives,
not exact accuracy. The ten successful fresh games (1,221 observations)
are new protection controls, for 180 actual replays / 20,323 observations.
Some negative controls were not continuously camera-ready and do not
count toward the independent release gate.

**New unresolved real failure:** 550429 stepping down from a box gives
right knee 3303/7174 (14+14 HP), exact 15Hz viable subset 3337/7207
(14+14 HP), exact 10Hz viable retry subset 7307 (14 HP); one adult
and underlying sequence, repeated cadence, 70 HP across three games.
The original-rate diagnostic assertion of the known wrong contacts
passed; that is NOT an expected-negative pass. Confident heel/toe/ankle
stay visibly planted on raised box while other foot reaches lower ground
and hips descend; relative knee-height rise is not an attacking drive.
Next fix measure support over real 33/67/100ms observations while retaining
genuine high knees, jumps and leg-return timing.

Separate 998255 tire flip full right punch1502 recognized but no contact
or HP; no claim of damage repair. 592265 bag-wide upper original raw
left hook400/right punch968/left punch2903 but no actual attacks;
at all three, actual arm tracking/face/warm/available/eligible/canHit
are true while returnRequired remains true. The 10Hz upper pulse reaches
actual contact but 15Hz misses; same actor/clip, not a causal frame-rate
claim. Preserve exact observations, annotate actual sides independently,
and isolate return gating vs missing/cropped pose before further loosening.
Pinned MediaPipe 0.10.35 upstream graph confirms stream single-pose
smoothing and detector skip depend on pose count; see technical reserve
for a planned identical-PTS IMAGE/VIDEO/fixed-crop/live-crop diagnostic.
No production crop or model changes this round.

Strict release 95% remains unmet (at least 5 independent people and 100
precisely side/type-annotated events per action/profile, all P/R/F1 ≥95%,
20 independent ready negatives with ≥95% no attacks, physical Windows test).
No protected or restricted audio retrieved; sources remain video-only
local test data, no source pixels archived.
