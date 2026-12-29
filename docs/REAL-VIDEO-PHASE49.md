# Phase 49 — low-cadence guard correction and experimental worker in the 3D game

## Goal and scope

Single-player, one camera, independent seated upper and full-body recognition,
shared character animation. This phase improves two observed false-damage
paths and tests a bounded asynchronous CPU inference path in the actual 3D
game. Default main-thread / hardware behavior does not change. Neither replay,
same-athlete clips nor fixture stress counts are independent release accuracy.

## Actual low-frame-rate guard errors

Two historical *actual browser-delivered* observation streams exposed errors
only after the real menu preflight and watchdog reset. Replaying cold native
landmarks alone did not reproduce the same state.

- MKAB pad woman, Phase48 actual-pixel report run2, 135 delivered observations,
  same real frame3 held for preflight (synthetic setup excluded). At source
  900ms both gloves return upwards and inwards to protective guard. The old
  emitted right straight with observed metric elbow ~93° and projected ~29°,
  negligible reach increase, contracting image radius and lateral world
  position. `bilateralGuardReturnVeto` suppresses only a non-close straight
  candidate supported by these dual-space and independently observed opposite
  glove return conditions. It does not consume the arm strike reservation.
  Same exact delivered observations/clock/preflight: old contacts source
  900/8, 1700/8, 2500/8 (24HP, NPC55→31); candidate 1540 right hook/14,
  1700 left straight/8, 2500 left straight/8, 2720 right hook/14, 3820
  right hook/11 (55HP, NPC55→0, actual KO). Actual source visual review
  supports the three right hook windows and left straight at 2500ms; the
  1700ms label is not verified and is not counted as a correct target.
  Round ends earlier (3925.8ms vs 7020.4ms), not equal-duration HP.
- MKAB hand wrap, Phase47 actual-pixel report run2, same 56 delivered
  observations/frame5 warm preflight. Source420ms was false right straight:
  elbow opens as both hands remain low and physically retract rather than
  strike. `bilateralLowInwardRetractionVeto` requires both observed low
  gloves, full excursion world depth retreat, limited reach opening, image
  inward travel and opposite retreat. It uses the existing rejected
  non-strike path. Actual game old 8HP damage, new no attacks or contacts
  and full NPC55, same active combat clock2937.2ms. Cold replay also removes
  exactly this false event; readiness count retained. No invented frames,
  damage changes or cooldown changes.

Both exact warm real-game assertions pass. Old 307 native/substream histories
(50,770 frames) and 144 controlled thinned histories (9,898 frames) event
and readiness timelines unchanged. In 71 historical actual browser-delivered
histories the only cold change is the hand wrap run2 false event deletion.
400 perturbed guard/wrap geometries and 3,000 adversarial counterexamples.

## Actual worker + production game integration

Enable only with `?poseWorker=1` when the existing delegate is CPU. Shared
MediaPipe mapping and portrait padding; Vite module worker uses the vendor
module-specific local WASM loader. VideoFrame is transferred once, one in
flight plus one replacing latest pending input; close superseded and discarded
frames. Queue epochs invalidate on resize/profile/recovery/source/hidden/stale
and stop, never deliver old replies. Observation timeline uses capture wall and
actual video PTS, not arrival; reject queue age >45ms, delivery age >=180ms;
watchdog uses last delivered **capture** timestamp. Worker failure/timeout
returns to main once, with explicit interruption, no late UI event. At most
one future camera callback. 1,000 queue ownership/epoch tests plus actual
Chrome lifecycle fixture verify timeout/runtime failure, late replies and
visibility/stop/profile boundaries.

Initial actual 3D software-rendered worker experiment without render budget
starved too often (about 4Hz or fallback), so rejected. Software-worker
only 3D paints limited to 20Hz, game simulation/input watch continues each
RAF, paint effects receive accumulated dt. Two starvations in three
seconds or 2.5s of flowing video without timely observations reduce paint
budget to 15Hz; continued prolonged/frequent starvation at 15Hz falls back.
Hardware and default synchronous path keep their prior rendering policy.
This is deliberately experimental; smoother simulation does NOT mean smoother
paint or a proven increase in accuracy.

Same actual MKAB 50fps silent sports clip + CPU pose model + 3D production
software renderer. Serial six sessions, measured actual delivered observation
rate, simulation updates, actual renders, p95 capture-to-delivery latency.
User clicked Go when real framing ready (harness observed actual menu),
no page errors. Source playback/loop phases differ across runs so not same
event timing or statistically controlled recognition accuracy.

| Profile/path | Delivered Hz | Simulation Hz | Actual paint Hz | p95 delivery ms | Clock ms |
|---|---:|---:|---:|---:|---:|
| full main | 11.62 | 23.05 | 23.05 | 102.9 | 4368 |
| full worker A | 21.95 | 57.75 | 15.68 | 93.1 | 6560 |
| full worker B | 20.50 | 56.76 | 16.88 | 90.4 | 6863 |
| upper main | 13.59 | 27.34 | 27.35 | 81.9 | 5171 |
| upper worker A | 22.60 | 57.70 | 18.00 | 88.1 | 6434 (KO) |
| upper worker B | 24.00 | 57.55 | 14.18 | 88.0 | 3878 (KO) |

All four adaptive worker sessions retained actual worker backend. Stale
interruptions still 3–6 per worker session, main 3–4, and lower actual paint
rate is a real visual tradeoff. Neither default enablement nor Windows
physical camera recommendation yet. Earlier fixed-budget real game experiments
include a runtime fallback and a menu click race, kept in raw logs.
Actual decoded-pixel parity (same 69 selected images from 345-frame source,
same timestamp, actual main vs module worker model) yielded zero difference
across 1,449 image and 1,449 world landmark vectors, zero pose or full/upper
event mismatches. That is controlled model identity, not gameplay accuracy.

Production build under `/feizhai-fight/` also loaded the hashed module worker,
reached camera-ready and actual fight with real video captureStream, zero page
errors or failed worker assets. Static mock server has expected optional
account endpoint 404; guest/local game remains playable. Browser performance
uses Linux software-rendered Chrome, not user's Windows physical camera.

## Newly reviewed real footage

15 native PTS clips, 2,121 decoded frames, 2,117 pose frames. Ten distinct
segments from two public-domain DVIDS sports/fitness sources (Humphreys
885677 and San Diego 1029473), plus five same-source ROI views; group by
source conservatively; edited footage may have multiple people, occlusions,
unknown original capture timing. Exact provenance and checksums in
`scripts/real-video/phase49-source-manifest.json`. No original media/audio
shipped. The appearance of U.S. Department of Defense visual information
does not imply endorsement.

Before inference we froze 18 partial arm-negative mode/windows across actual
knee lifts, lunges, dance, presses and defensive glove movement; legitimate
leg attacks allowed. Base/candidate both 1,794 reviewed observations, 1,142
ready, 12 prohibited arm events and only 3/18 windows with >=95% readiness
and no forbidden hits. New evidence exposes remaining false hooks on lunges,
uppercuts on cardio, dance false punches and defensive pad parries. Do not
count low readiness as correct or duplicate actor/ROI as independent. Next
phase diagnose each actual offending window with geometry and source identity,
preserve true strikes in all historical tests. This is not 95% target attainment.

## Verifications

Build / strict TypeScript, arm evidence, movement, solo, continuity, lab,
worker lifecycle, real PTS exact combat checks, calibration, actual Chrome
frame pump, camera session, reaction drill, pose lab, Python verifier tests.
Numeric-only checkpoints and cumulative fast-forward Git bundle are available
for later sync; no GitHub push. Windows camera, independent people and per-action
precision/recall/F1 still outstanding.

Pinned strict random seed 5361728: full 3900/3900 and upper 3800/3800
recognition, full report SHA256 exactly
`1b46f8c9d811cf44fe1f8449f85ed12cd96003a1c43195c1ddf4af6197de40c1`,
upper exactly
`318d1802bee653b9ef6ad728b207481da8f279aaffa26b2eeee3374cc414d5c5`
as Phase48. Additional default-seed 5351728 full and upper strict suites
also pass 7700 scenarios. The queue test is inside the passing pose-lab
suite, not a standalone test/run suite. All 15 new native timelines exactly
match base/candidate, including the 12 remaining false arm events. These
are regression and controlled stress results, not real-world accuracy.
