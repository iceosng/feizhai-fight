# Phase 85 — landing-arm false-strike suppression (V73)

## Finding and change

The previous split-step jump work retained a material defect: on the third real exercise clip, a balancing arm swing during the deep staggered landing was misinterpreted as a hook, producing 14 HP damage. Lowering the torso also makes a hand rise in shoulder-relative coordinates even when it stays approximately in place. Monocular depth alone therefore cannot distinguish this ordinary exercise from a strike.

`SplitLandingArmEvidence` is a full-camera metric-only final selected-arm veto. It requires an actual sequence of observed torso/shoulder descent, flexion of **both** knees into a deep staggered posture, at least one measured stable shoe (toe, heel, ankle), and a measured bilateral rise of wrists relative to the shoulders during the same lowering phase. Observation timestamps must be monotonic, no synthetic intermediate frames, invalid/lost measurement resets history. Maximum per-sample clock disagreement is 60 ms (a measured display-delivery variation was 50 ms), and the total window disagreement must be at most 70 ms. The proof is bounded to the current deep transition, not a static crouched guard. Upper-camera mode, ready/guard, jump/kick, damage values and attack cooldown are unchanged. A rejected balancing candidate is not credited as a strike.

An initially narrower clock tolerance fixed the 14-HP hook but allowed a subsequent 12-HP false punch on the same sequence. That experiment was rejected; full exact game replay with the retained version has both true jump callbacks, zero false recognition/contact/damage. A separate broader discarding experiment did not eliminate the residual shifted false event and was rejected.

## Measured development and replay

- Prior historical 378 browser reports, 3,068 recorded inputs: 372 reports byte-identical. Fifteen changed runs all in six split exercise reports, 21 false attacks removed, one shifted/new false punch at source 2636 ms remains on a different sparse delivery of the same exercise. No readiness, jump, kick or other gesture changes; no changes to true-strike source timelines.
- Fresh browser CPU/lite: 36/36 source-PTS and producer-verified inputs, 2,389 observed/presented matched source frames out of 2,430 nominal, zero unmatched. Exact delivered-input counterfactual across 20 repeated split exercise runs eliminates all 12 false arm events, with 39/60 broad true jump windows unchanged. Nine input timelines changed. Four ordinary squat inputs remain ready and free of attack. Twelve newly measured occlusion controls from a different boxing athlete's video have zero recognized attacks; several cropped/low-light inputs remain falsely ready, notably hand wrapping with no reliable torso; glove-only close-ups correctly stay unready. These are not independent release negatives. The source was unsuitable as a new reliable positive punching sample.
- Actual game fixed source from phase83 V71 run 2 with preflight frame 5: baseline 14 HP false hook at 1335 ms; final zero recognized attacks, contacts and damage, source jumps 801/3003 ms both ready. Same prior 3-jump native clip, 10 Hz jump 1902, true upper punch 5133 (8 HP), true full kick 801 (16 HP), and true full tuck 2035 (no damage) verified.
- Five measured numeric proof windows from the public-domain split-jump exercise; seeded mirror/translation and adverse timestamp, confidence, NaN, static support, aligned feet and single-arm counterexamples are checks of the proof, not recognition percentage.

## Not yet ready for release

The shifted false punch during a source gap (2636 ms) and the initial low-stance punch (300 ms) remain to investigate. The new dark/cropped hand-wrap recording also exposes false full-camera readiness and a dodge; safety of attack gating is not enough to call tracking accurate. Low-frame-rate side-leap kicks and sparse frontal consecutive punches still require improvement. Fresh split jump coverage 39/60 is not a formal estimate but also clearly insufficient. Formal gate is each mode/action >=5 independently verified people, >=100 distinct labeled events, P/R/F1 each >=95%; >=20 independent ordinary ready/no-attack cases, >=95%, plus actual Windows physical-camera validation. Not achieved.

### Source licenses

- CPT Matthew Holfinger, DVIDS 549955, Split Squat Jump Combo: US government public domain, https://www.dvidshub.net/video/549955/split-squat-jump-combo
- CRiles23, Squats Wikipedia, CC BY-SA 3.0: https://commons.wikimedia.org/wiki/File:Squats_Wikipedia.webm
- Senior Airman Violette Hosack, DVIDS 951945, Training for Rumble in the Deid: public-domain U.S. Air Force footage, https://commons.wikimedia.org/wiki/File:Training_for_Rumble_in_the_Deid_(951945).webm . Only local video-only numeric QA; no endorsement implied.

No original video, audio or music is redistributed. Numeric provenance, source PTS manifests, full reports and intermediate rejected trial are saved in the Phase 85 evidence package.

## Final regression gates
- 1,372 native traces / 133,062 frames and 144 thinned traces / 9,898 frames byte-identical to V72.
- 7,700 seeded body-random scenarios, 3,900 full and 3,800 upper. Exact SHA256 full `1b46f8c9d811cf44fe1f8449f85ed12cd96003a1c43195c1ddf4af6197de40c1`, upper `318d1802bee653b9ef6ad728b207481da8f279aaffa26b2eeee3374cc414d5c5`, unchanged.
- Five real numeric windows, 1,000 perturbations and 13,000 adverse examples; motion, solo, pose continuity, pose lab, arm evidence, Python checks and TypeScript/Vite build all pass. All ten browser suites pass: camera session, body fight, training, pose calibration, pose frame pump, worker lifecycle, pose lab, reaction drill, upper preflight and primary target.
- Seven actual presented game runs passed explicit expected events/contacts; one rejected earlier intermediate trial retained as failure evidence. No actual Windows camera testing claimed.
