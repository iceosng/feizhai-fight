# Phase 13 — prevent subject-switch and peripheral-body ghost attacks

## Diagnosis

The single-pose detector can change people, jump to a different skeleton
after a shot cut, or follow a small side-facing person at the frame edge.
The game previously interpreted those changes as motion of the same player.

A development fixture switches between two static posed bodies at different
locations and scales. Across 100 seeds in each of the two modes, the Phase 12
pipeline emitted **256 incorrect discrete actions** (attacks and dodges;
not all were attacks) and stayed ready on all 200 first switch frames.

## Implementation

- A shared, geometry-only continuity guard compares recent shoulder centers,
  coherent shoulder motion, independently visible head/hip anchors, image
  aspect, and simultaneous scale changes. It does not compare faces or
  identify people. Upper mode never consumes hips or legs. The thresholds
  relax for slower frames; an isolated head movement or shoulder turn is
  not a subject change.
- A discontinuity discards the sample and invalidates the pose, pending
  attack, guard, walk and recognition history. The existing Phase 12 battle
  pause path protects health and time. Fresh stable observations rewarm the
  detector; alternating distant tracks cannot rearm it.
- A narrow, small head-and-shoulder projection in the extreme image
  periphery is unreliable even when landmark confidence is high. This
  conservative guard applies to metric-capable captures only, requires
  both small projected measurements and edge location, and does not reject
  a centered distant silhouette or close player at an edge by itself.
  The player gets a clear Chinese prompt to return to the center and keep
  bystanders away. Geometric changes are not treated as a permanent lock
  to a particular identity.

## Actual video re-inference

Two public-domain CDC instructional sources, four CFR25 silent test
variants (one previously used chair crop, three new test variants, including
an overlapping wide version). The source clips include two people,
camera cuts, exercise instruction and a slide. Sources, exact crop/scale
filters, trim windows and attack-only cases are in
`scripts/real-video/continuity-negative-manifest.json`.

**2,625 decoded frames / 2,018 pose-detected frames**, actual MediaPipe Lite
CPU inference using the game's model. Same extracted samples replayed through
Phase 12 (e96da43) and the current pipeline.

| Clip | Frames | Full false attacks before → after | Upper false attacks before → after | Full visible & ready frames before → after | Upper visible & ready frames before → after |
|---|---:|---:|---:|---:|---:|
| Chair focused | 725 | 4 → 2 | 2 → 0 | 397 → 333 | 396 → 349 |
| Chair wide | 725 | 7 → 6 | 4 → 4 | 669 → 665 | 593 → 593 |
| Chair wide later | 725 | 0 → 0 | 0 → 0 | 54 → 54 | 340 → 339 |
| Curl wide | 450 | 0 → 0 | 0 → 0 | 440 → 440 | 406 → 406 |
| **Total** | **2,625** | **11 → 8** | **6 → 4** | **1,560 → 1,492** | **1,735 → 1,687** |

Five fewer false attacks across both profiles; this is partly protective
abstention, not improved accuracy from identifying all intentional actions.
The same-participant earlier Keyboard Warrior twelve real webcam landmark
replays (4,127 frames, raw video not distributed) had **exactly unchanged
discrete-event timelines in both profiles**, including attacks and defense
events. This is regression evidence, not independent validation.

## Automated verification

- The 200 abrupt subject-switch scenarios now emit **zero phantom actions**,
  all 200 pause immediately and all 200 accept a subsequent intentional
  punch after returning to a stable stance.
- Both profiles: alternating subjects never become ready; slow weight shift,
  isolated head movement, shoulder-only rotation and same-subject close edge
  views remain allowed; strong zoom and orientation change rewarm.
- Actual Chrome for Testing 159, real game UI with a fake webcam and injected
  landmarks: both modes pause on the first cut, show a meaningful prompt,
  ignore alternating bodies, resume on a stable subject and land a fresh
  punch. All nine upper training attacks and four defenses pass again.
- Build, existing motion/arm-evidence/solo/pose-lab and 3,900 seeded full
  recognition scenarios passed. Two independent rig follow checks for held
  side slips still scored 97/100 and 98/100, unchanged from Phase 12.
- Two more actual Thai Boxing Assistant front-kick videos (Apache-2 source,
  `DTW/test_videos/TEST_front_kick_left_7.MOV` and right counterpart at
  commit a368592; silent CFR30) were re-inferred with **1,528 frames /
  1,528 poses**. Both profiles' timelines were unchanged. Thirteen of fourteen
  labelled front kicks used the correct left/right label; the first right kick
  was interpreted as left in this rerun, both before and after the change.
  This is a known side-view failure to investigate, not a new success claim.
  No upper attacks were emitted on the two leg clips. These are previously
  used same-person development clips, not independent participants.

Combined 4,153 actual decoded video frames, plus the separate 4,127
recorded-landmark frames. The four negative variants are only two sources,
and the two kick clips are one test performer. No raw footage or keypoints
are committed. 95% per-class precision/recall/F1 for independent participants
remains unverified; the geometric guard cannot distinguish different people
with similar size and position. Future work: benchmark a bounded two-pose
association path for bystanders while measuring camera latency and missed
events, and investigate the side-view leg label issue. No change to default
MediaPipe number of poses or model size in this phase.

## Additional real browser bug found: live/replay parity

The full pose-lab Chrome mock-camera test was failing in this release.
Reproduced on the unmodified Phase 12 checkout: recorded 2D-only landmarks
replayed as a metric-capable source because `worldPoints:null` was present.
The actual recognition timeline changed from five expected events to only
the double-hand guard. This was a pre-existing recorder/replay capability
mismatch, not a new discontinuity-gate regression.

Record the provider's explicit metric capability and hard capture interruption
marker; preserve both through export/import, reviewed-batch conversion,
replay, and personal calibration. Missing metric joints from the real
metric-capable MediaPipe source still must NOT enable the legacy path.
Older recordings without these fields retain their previous interpretation.
The lab diagnostic now reports the reason for subject rejection, clears
visual queued actions and resets the optional trajectory tracker on a cut.

**Verified:** the actual Chrome pose-lab test now passes full and upper
mock-camera recording/replay, five synthetic actions, exact seek,
import/export, malformed JSON, mobile layout, and release of the camera.
Unit parity tests pass, and all six actual-video and twelve recorded
landmark event timelines are unchanged from the Phase 13 results above.
