# Phase 48 — verified re-arming of repeated boxing strokes

## What failed and changed

In the Phase47 MKAB 50fps pad clip, the full-body recognizer flashed a hit early
in the arm's opening, then kept that arm locked forever if the boxer returned to
a different compact guard rather than matching the exact original wrist position.
Full-body diagnostics show the left arm locked from 300ms through >5s and the
right arm from 460ms through 2200ms. The upper-body close-path already recovered
more often. We retained independent full/upper strategies and shared only physical
arm evidence.

The non-close path now remembers an actual accepted single-arm punch/hook's
measured peak. It can refine this peak only within 160ms of that accepted strike,
from uninterrupted real same-arm observations; vetoed movements and bilateral
pushes cannot seed it. It never emits an attack from a return. It re-arms only
after a confirmed measured open peak and sustained folded, shortened arm in both
image and world coordinates, stable scale and compact spatial geometry:

* High cadence: >=4 observations, 100–160ms, 10–45ms inter-observation gaps,
  metric/projected peak >=120°/100°, compact <=98°/48°, measured angle,
  reach and shoulder-radius contraction, and stable 2D/world hand position.
* Medium cadence: 4–14 observations, 145–235ms, 10–75ms mixed gaps (with an observed medium gap), stronger peak
  >=130°/120° and reach>=1.24; compact <=95°/50° and reach<=1.05,
  substantial contraction (>=35°/65°, reach>=.18, image radius>=.60).
* When actual browser source PTS exists, require consistent valid clocks,
  source gaps<=85ms and no mismatched clock jumps. A high-cadence
  rest suffix must itself have source gaps<=55ms; mixed medium cadence has
  a stronger peak and a longer genuine rest. Validate source span as well
  as wall span. A newly rearmed slot also requires subsequent image elbow
  >=60° or metric elbow>=105° for its first straight/hook; a folded
  adjustment does not consume the slot. Missing wrist/world geometry, invalid/mixed source
  time, leg reservation, discontinuity or an out-of-bounds gap clears peak
  evidence. Existing cooldown, guard vetoes, combat time and damage unchanged.
  The close-camera return branch keeps its previous 155ms history handling.

## Measured results (not overall accuracy)

* Native 345-frame MKAB selected, visually reviewed target windows: full
  2/5 -> 5/5; upper 5/5 unchanged. Cold full arm events 3 -> 8; 2660ms hook
  moved to 2680ms. Because this same actor informed the rule, every MKAB-woman
  trace is now development in phase48-mkab-development-windows.json; same
  frozen windows and identity box. Feet often cropped, not formal full-body
  release footage. Actual browser game with same native observed PTS, frame5
  held preflight (setup excluded), old 3 contacts =36 damage (55->19);
  candidate 6 contacts =55 damage (55->0, actual round end). Native actual
  accepted attack timestamps/damage: 300/8,460/14,1460/8,1600/14,2520/8,
  2680/3 (remaining HP). Win ends the round clock earlier; not equal-duration
  HP comparison or physical camera test. All exact contact assertions passed.
* Exact reconstructed silent source SHA256
  8b9d9e4d2b79df901f714a391ec7c2cd8313a3c6d7e4079dee538be35af6a70c.
  Four actual browser pixel runs, 134/135/135/136 delivered of 345 each,
  roughly 19–20Hz, not artificial landmark thinning. On identical delivered
  observations the cold full run0 added right hooks at source1580/2680;
  run2 at 1540/3820. Both added real punching windows, same target; upper
  unchanged. Actual warm game replay run0 contacts source1580 (14),2520 (8)
  -> plus 2680 (14), NPC33->19; same clock7004.4. Run2 source900 and1700
  (8 each) -> plus 2500 (8), NPC39->31; same clock7020.4. Visually verify
  2500 actual left jab and 2680 right hook; source900 is a guard adjustment
  false strike still present, source1700 side/classification not credited.
  These are actual delivered-subset controlled game runs, not fresh camera
  or independent samples. Exact source contact assertions retain all old
  contacts for regression, not endorsement of the remaining false one.
* Prior 289 trajectories/43,990 frames: 287 identical, two reviewed differences.
  Besides target MKAB, 15fps Doris workout original-wide trace added right
  punch at3067ms in both modes. Visual audit of same reconstructed source
  confirms a genuine opening left-in-image woman's right jab at3000–3267,
  not the originally named right-front man (pose nose x=.264, shoulders
  x=.330/.245, confidence 1). This is a correct motion of the tracked person,
  **not a target-identity success**; do not credit the previous male labels.
  Existing ROI unchanged; see phase48-doris-target-audit.json. Formal old
  group-video window scores require identity auditing. 144 historical
  landmark-thinned sequences/9,898 frames remain identical. Prior actual
  browser-delivered histories (48 phase46 CPU + 8 MKAB + 8 Redmon) retain
  identical events and readiness. Four synthetic metadata stress cases
  (invalid peak/rest, missing clock, clock jump) on run0 preserve old events,
  not counted as real data.
* New public-domain sports footage: 18 clips (16 visual excerpts + 2 ROI
  views), 6,780 actual decoded PTS frames, 5,904 pose observations.
  DVIDS Bavaria boxing championship (Staff Sgt. Jamie Robinson, 2026),
  Minot athletes training (SrA Vincent Padilla, 2026), both public-domain
  visual sources; no endorsement or likeness distribution. 119.88/59.94fps
  edited sources, original capture/slow-motion timing unknown. All athletes
  in each source conservatively grouped, no independent-actor claim.
  18/18 exact event timeline unchanged base vs candidate. Frozen selected
  target windows: upper 2/6, full 0/6 (crowded, cropped, partial; not release
  accuracy). Arm-negative windows 2,596 observations across modes, 1,174
  ready, zero new forbidden events, 2/6 >=95% ready and attack-free both
  revisions. More real data reveals large remaining gap.

## Tests and worker experiment

400 perturbed re-arm proofs, 200 mixed-cadence fixture groups and 4,600 adversarial compact/peak/gap/scale
counterexamples passed. 7,700 strict random scenarios, full 3900/3900 and
upper3800/3800 recognition; report SHA256 exactly the prior revision
(full 1b46f8c9d811cf44fe1f8449f85ed12cd96003a1c43195c1ddf4af6197de40c1,
upper 318d1802bee653b9ef6ad728b207481da8f279aaffa26b2eeee3374cc414d5c5).
Motion, solo, arm evidence, pose lab, Python verifier and build passed.

Standalone actual-pixel classic-worker experiment (not game default or actual
game rendering) uses installed MediaPipe CPU, transferable ImageBitmap or
VideoFrame. With only one in-flight and no waiting frame, inference delivery
~24–26Hz versus direct main ~37–39Hz, but RAF p95 improves from 33.4ms to
16.7–16.8ms. One in-flight plus one *latest* queued VideoFrame, closing any
superseded frame and rejecting queued age>45ms, gives 37.08–39.13Hz at RAF p95
16.7ms, response p95 43.4–46.6ms vs main40.2–41.7ms, zero failures/stale
results in this experiment. Worker project not integrated; next validate
actual 3D game, lifecycle, hidden/frozen/profile switch, mobile support and
latency. No default model change, no synthetic accuracy claims.


## Capture scheduling and irregular actual cadence

An additional controlled A/B kept the same model and app code and moved the
next requestVideoFrameCallback registration before synchronous inference, rather
than after it. Exactly one future callback remains registered; the observer
may stop immediately and cancel it. No parallel inference or queued phantom
poses. 200 stop-inside-observer tests plus the prior 1,000 interruption cases
pass.

Two paired source repeats per mode on the exact reconstructed 345-frame clip:
late-registration 133/139/136/133 observed frames (541/1,380, 19.27–20.15Hz)
vs early 255/255/234/260 (1,004/1,380, 33.37–37.81Hz), all matched actual
source frames. One early full run had a 216.7ms stall and correctly issued a
stale interruption. The other three had no interruptions. No model or source
change and no guessed frames. In the real software-rendered 3D game,
both scheduling versions entered combat in two full-profile repeats each; late 11.10/12.16Hz vs
early 11.76/11.38Hz, so the **whole game performance did not meaningfully
improve yet**. Standalone capture delivery did. The repeated real game
video starts at different source phases; do not treat unmatched runs as
accuracy comparisons.

The early actual 255-frame full delivery exposed another gap: mixed 16.7,
33.3 and 50ms intervals can occur even at ~37Hz. The original regular-cadence
return proof locked the right arm; allowing genuinely observed mixed rest
initially exposed a false folded right glove at source1300ms. The final
compact-restart departure rule rejects that (elbow ~93°, projected ~24°),
keeps the slot available, and accepts the actual subsequent hook at1560ms.
Same 255 observed frames: cold full 3->7 attack events, all 5 frozen
broad windows 2/5->5/5, no new event at1300. Native full remains 5/5 and
the two low-rate actual game contacts remain improved. Actual warm browser
game against 55HP NPC on this exact early delivery, using the same held actual frame3
preflight: before mixed re-arm three contacts (36HP, NPC19); final five
contacts source420/14,1560/14,2520/8,2660/14,3800/5 (55HP, NPC0,
roundEnd; after KO attack events can remain recognized without dealing HP).
These same-source, same-observation results are not independent and are not
physical Windows camera verification. The warm source trace differs from
cold startup; game assertions use the delivered observation timestamps.

This round did not reach the formal independent per-action 95% release gate.
The remaining work includes real 3D-game scheduling/inference offload,
low-frame-rate false punches from guard, target identity, genuine clear
front/side full-body and seated sources, and physical camera/device tests.
