# Phase 12: camera interruption, safe resume, and reconnect

## Bugs found and fixed

- Background tabs can throttle both RAF and video callbacks; an ordinary
  short tracking gap also deliberately preserves full-body readiness. A
  visibility event now immediately interrupts capture, invalidates actions,
  clears guard/walk/pose, and pauses the fight. Hidden presentations are ignored.
- A frozen camera or a long main-thread stall could let the game loop run
  ahead of the capture watchdog. Both video-driven and legacy capture now
  signal a hard discontinuity after 180 ms for body or 145 ms for hands,
  including when the next callback is already fresh. The game checks this
  watchdog **before** advancing combat, not after. Normal short missing-joint
  occlusions retain their established recognizer behavior.
- Recovery keeps the same camera session on tab switches, rejects stale
  samples, and rebuilds recognition history before enabling battle. A queued
  attack animation is canceled, and held pinches/guards cannot carry through
  the pause. The ordinary recognizer rewarm time still applies.
- On a physical stream-ended event the old behavior automatically selected
  keyboard mode and resumed the enemy. Now the fight pauses and offers
  reconnect or an explicit keyboard/touch choice. Reconnect preserves the
  current fight and does not reopen the entry modal.
- Real Chrome regression testing found that the upper-mode leg-disabled
  hint could disappear after entering the first fight from training. The
  readiness handler was clearing a label owned by the body pipeline even
  though the leg state had not changed. Keep the body label; the existing
  camera observer owns updates. Re-ran all nine upper attacks and four
  defenses and the training-to-fight flow successfully.

## Tests executed (2026-12-29)

- Actual Chrome for Testing 159 headless: native presented-frame callbacks
  with a canvas stream, frozen and resumed video, injected document visibility
  events (not a real OS tab switch), duplicate suppression and disposal.
- Actual browser game entry with fake camera and injected landmarks: both
  upper/full, hidden pause (no HP/time loss), held wrist, fresh attack,
  long render stall, disconnect, same-fight reconnect, explicit keyboard
  fallback. The upper training-to-fight test passed all 9 attack and 4
  defense lessons and correct no-leg-damage behavior; upper preflight and
  old camera lease/audio-pause browser tests passed.
- Deterministic capture: 1,000 visibility/stall/recovery scenarios across
  native-style and legacy callback paths; 200 full/upper pipeline rewarm
  runs; 100 hand pinch/guard interruption cycles; pending real rig attack
  cancellation and exactly one subsequent contact.
- Build/typecheck, pose-lab, solo, motion, arm-evidence, and 3,900 seeded
  full-body recognition scenarios passed. Rig follow quality in two
  held-slip-return categories was 97/100 and 98/100 respectively; not all
  visual follow checks are perfect.

## Outstanding

These are synthetic landmark and browser integration tests, not additional
independent real-player accuracy data. Windows webcam hardware, native
tab switching on Windows, slow cameras and the formal 95% gate from Phase 11
still require real-world measurement. The image-based hand-camera browser
suite needs external fixtures (right_hands.jpg, fist.jpg, pose.jpg), not
available in this workspace; its deterministic hand-control tests passed.

Manual Windows acceptance: enter half-body and full-body separately; while
guarding or extending a punch switch tabs for 5 seconds, then return to a
stable stance. Check health and fight timer do not advance during interruption,
no old punch lands, and a fresh punch hits. Disconnect the camera, then
reconnect it or explicitly choose keyboard/touch mode; check fight progress
and health remain intact. Repeat with a slow camera and mobile browser.
