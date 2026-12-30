# Phase 84 — independent split-stance takeoff proof

Previous code armed a jump latch that required both image-space ankles to return to the original, level baseline. Real alternating split-stance landings can place one shoe in a different projected row. The first jump was recognized but later genuine takeoffs stayed locked.

V72 introduces `SplitStepJumpEvidence` for metric full-body poses only. It requires a newly observed deep, staggered stance, the low support shoe remaining measured and stationary through the plant, then strong bilateral knee opening and torso ascent, and two measured observations clearing the lower pre-takeoff shoe band while the feet converge. This path can prove a genuinely new jump without relying on the old symmetrical landing latch; it does not loosen other jump, attack, game-ready, or cooldown gates. Invalid timestamps, missing world joints, low confidence and delivery gaps clear the proof. No intermediate frames are invented. The existing shared cooldown and jump event pipeline are retained. A new proof is reset after a jump or crescent kick. Upper-body mode is unchanged.

Proof-window tests use measured numeric observations from public-domain fitness video, not synthetic accuracy. Four windows, 2,000 seeded mirrored/scaled/translated perturbations and 24,000 counterexamples. The exact historical replay comparison includes 362 reports, 3,012 input runs, and 1,516 native/thinned clips (142,960 observations); 358 reports and all native/thinned outputs remain byte-identical, with 19 changed runs all in the four targeted split-jump reports and no readiness changes. At fixed source inputs, the old V71 capture's broad jump windows improve 5/18 to 14/18 at native cadence and 2/12 to 6/12 in 10/15 Hz captures; the previous V70 capture improves 5/18 to 12/18 and 2/12 to 6/12. These are repeated development inputs from one actor, not independent accuracy.

Actual game replay of the same source input confirms jump callbacks 701 -> 701, 1768, 2936 ms, all ready and zero contacts/damage. A recorded 10 Hz input improves from zero callbacks to a ready jump at source 1902 ms without generating damage. A true upper punch (8 HP), 15 Hz full-body kick (16 HP) and true tuck jump without attack remain intact.

See phase84 numeric observation archive for fresh camera-model captures, exact delivered input comparisons, source manifests and complete test outputs. Strict release gate (independent subjects/action/mode, precision/recall/F1 ≥95%) is NOT met; physical Windows camera validation remains separate.

## Sources

- CPT Matthew Holfinger, Split Squat Jump Combo, US government public domain: https://www.dvidshub.net/video/549955/split-squat-jump-combo
- CPT Matthew Holfinger, Split Squat Drops, US government public domain: https://www.dvidshub.net/video/558599/split-squat-drops
- SSgt Mikayla Cardona, ordinary group fitness B-roll, US government public domain: https://www.dvidshub.net/video/1019056/air-university-takes-heritage-workout-1-birth-air-force-b-roll
- CRiles23, Squats Wikipedia.webm, CC BY-SA 3.0: https://commons.wikimedia.org/wiki/File:Squats_Wikipedia.webm

No original media or audio is redistributed; the measured split-step fixture uses only numeric poses from the first public-domain source.

The original third split clip is a deliberate retained failure: actual replay still generates a balancing-arm false hook for 14 HP at 1335 ms; the new jump proof restores an additional later jump at 3003 ms without fixing that separate arm fault. New captures expose additional crouch/landing false arm events; none is concealed as successful action recognition. Next iteration must address those faults without suppressing real crouched punches.

## Final fresh capture outcomes

56/56 actual browser pixel-inference runs passed source-timestamp/producer validity, with 4,842 matched delivered observations out of 7,104 nominal source frames and zero unmatched delivered observations. Separate V71/V72 captures of the same actor's split exercise improved native broad windows 6/18 → 15/18 and sparse windows 2/12 → 5/12. Because inference/delivery can vary, causal comparison replays the exact delivered numeric inputs from both versions: native 12/36 → 29/36; 10 Hz 0/12 → 4/12; 15 Hz 3/12 → 7/12. Across all 56, exactly 18 input timelines changed, with zero attack-event or readiness changes. The old and new fresh split capture attack counts differ (5 vs 8) but their respective exact inputs have identical attack results under both code versions; the false arms remain a known issue. These are broad development windows, never a release-accuracy estimate.

The newly covered side-view split-squat-drops exercise and panning crowd warm-up comprise 28 valid actual runs. All 36 ordinary negative runs (including the protected previous squat talk/hold) were ready at least once and had zero attacks. Subject identity is not established in crowd footage, so these are not independent-release counts.

7,700 seeded random scenarios produce the same exact full/upper report hashes as V71. TypeScript/Vite build, existing motion/solo/pose continuity/pose lab and Python contract checks passed. The actual 10 Hz game replay regained a ready jump without any attack or damage, and the third split source retained its 14 HP false-arm failure transparently. Release goal remains unmet.
