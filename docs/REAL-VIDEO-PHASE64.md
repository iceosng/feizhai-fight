# Phase 64 — measured low-cadence frontal action and cross-person development

Base: `07b5685`. Single-player, single camera, two recognition entry modes and one shared set of avatar actions remain unchanged.

## Data and evaluation

Official [UTD-MHAD](https://personal.utdallas.edu/~kehtar/UTD-MHAD.html) RGB only, Chen, Jafari and Kehtarnavaz, 2015. The [authors' paper](https://ieeexplore.ieee.org/abstract/document/7350781) identifies the public-domain dataset and IRB-approved consent. The official ZIP's CRC and exact hashes were checked; this round re-retrieved only the predeclared developer subjects s1–s3, 48 source clips (12 each for frontal boxing, two-hand push, right-hand wave, crossed arms). All 48 verified against Phase 63's exact AVI hashes. No depth, IMU, skeleton modality or original imagery is included in the game or evidence archive.

The released AVI clips are 640×480 at 15 FPS; the 30 FPS Kinect hardware specification is not the delivered source cadence. The official right-hand wave class consistently appears screen-right and wrist sensor is visibly on that side in the development samples. A single documented horizontal flip restores the ordinary frontal camera orientation before inference. Both framing variants preserve the actual 15 FPS presentation timestamps: normalized full frames and fixed upper-body crop (standing proxy, not genuine seated recordings). This produces 96 model inputs/4,582 frames, all returned pose; only 48 physical clips from **three people**, never 96 new trials or people. The 80 trials of subjects s4–s8 remain held out with no viewing or inference this round. Actual ages not stated by authors.

Manual visual windows were frozen before any pose inference, including 45 individual boxing events (43 exact-side straight labels and two broad arm-strike-only windows) and 12 two-hand pushes per framing. Wave/cross-arm clips are nonattack; gestures and block are allowed. Correct exact subtype/side and actual timestamp count at most once per observed event, with extra attacks reported. The 24 nonattack clips are reused for the two framings. Native readiness includes initial warmup; no fabricated ready interval. These are development measurements and not an independent release result.

## Fixes

- **Short frontal jab/cross with wrist foreshortening.** A compact guard in a 15 FPS sequence often has no legacy quiet anchor and the wrist is actually extending toward the camera while the projected elbow angle remains tiny. New three/four genuinely observed contiguous source-clock windows check independent actual shoulder-relative wrist travel, estimated opening elbow/reach/depth, stable body and absence of simultaneous opposite extension. Restrict to ordinary camera distances and compact guard; never synthesize missing observations. A reciprocal glove return provides independent evidence for short alternating punches where depth saturates, and an opening with the other arm demonstrably contracting from a hanging pose can recover a first strike. These measured proofs supply their own observed rest and canonical straight kind. Existing used-hand, close opposition lockout, cover, leg and exercise protections remain.
- **Return before next punch.** Only an accepted observed frontal pulse may rearm from two genuine folded-return observations when the wrist moves away from the target, not a held extension; existing per-hand cooldown remains. No global sensitivity change.
- **Bilateral push.** Distinct source-clock evidence proves both palms' independent measured opening despite severe projected foreshortening, with similar world reach/depth gains, actual physical wrist travel and stable shoulders. The strong event can override a generic face-cover/guard classification but cannot bypass a used arm or missing observation. A weaker simultaneous-opening preparation only reserves individual cues, never independently awards damage. This prevents the game assigning a real two-palm push as two separate strikes. Full-body canonical arbitration now honors explicitly proved sparse kind, as upper-body already did.
- **Wave and cross-arm cover/release.** A one-hand side wave with the other arm hanging, or independent actual outward/downward return away from the face, has no combat intent despite model depth changes. Cross cover requires actual wrists nearing one another through bilateral inward movement, and crossed release requires initial two-wrist crossing followed by observed downward/outward retraction. Specific measured vetoes reserve the arm's non-strike excursion; they do not create hits.

## Native development results

| Input/motion | Previous matched | New matched | Expected events |
|---|---:|---:|---:|
| Full-body frontal boxing | 10 (9 exact) | 21 (20 exact) | 45, including 43 exact |
| Upper-body cropped frontal boxing | 0 | 30 (29 exact) | 45, including 43 exact |
| Full-body two-hand push | 5 | 10 | 12 |
| Upper-body two-hand push | 0 | 10 | 12 |

Full-body nonattack wave/cross false attacks: **16 → 0** in the 24 reviewed original-class motion clips. Upper-frame native false attacks remain zero in the same clips; initial readiness was unchanged and still includes warmup. False extras on the positive boxing clips full 14→7 and upper 0→1; push full 5→2 and upper 0→0. Not 95%: many correctly labeled punches still fail to match or are misassigned; actual browser delivery is a separate test.

## History protection

557 prior native traces / 82,130 frames and 144 thinned traces / 9,898 frames: zero event, readiness or visibility changes. 763 previously valid browser-delivered runs: zero event or readiness changes in final identical-observation replay. Intermediate broad trials caused false strength-step / extreme-angle and altered cross-motion results; candidate proof was narrowed by actual cadence, projected distance, measured folded rest and independently valid opposite geometry until these changes disappeared. No sacrifice of previously verified actions.

## Initial actual-browser delivery replay

93 of 96 valid (3 excluded due interruptions or invalid delivery), 4,335 exact delivered source frames of 4,438 native source frames. The remaining 103 frames were not supplied, never invented. Full frontal punches in valid cases 10→15 of 41 broad windows (9→14 of 39 precise), full push 6→10 of 12, full nonattack errors 17→4. Upper proxy frontal punches 2→26 of 45 broad windows (2→25 of 43 precise), upper push 0→8 of 11, upper nonattack errors 5→5. These compare previous and current code on identical browser-delivered observations from baseline captures, not direct final successes on all runs. The unchanged upper errors demonstrate a remaining problem in framing or incomplete delivery that must be corrected without treating missing landmarks as real fists.

26 measured proof windows, 13,000 mirror/clock perturbations and 91,000 counterexamples passed, including prior accepted compact return proof. These represent actual development geometry and synthetic robustness checks, not additional persons.

## Fresh final direct browser runs

On all 48 new full-body direct runs, all 48 final outputs replay exactly at actual delivered source/recorded clocks. On those identical delivered observations, previous vs final code: **13→20/45** broad boxing events (12→19/43 exact), **6→11/12** pushes, **18→6** false attacks during the reviewed wave/cross motions. Eight extra events in the boxing clips and one extra in push clips remain. This complements the 0→30/45 upper-proxy native improvement; neither is a formal release result.

On all 48 fresh upper proxy runs, all 48 final direct outputs replay exactly. Same-delivered comparison: **2→26/45** broad boxing matches (2→25/43 precise), **0→10/12** two-hand pushes, three false ordinary-wave/cross-arm events remain unchanged. Thus 96 fresh final browser runs passed their exact delivered-clock audit; 93 earlier initial runs were valid and three excluded. The final direct results are meaningful, but missed rapid and/or foreshortened punches, subtype/side errors and upper nonattack errors are still a clear gap to 95%.

A further 72 developer source clips were acquired from the same UTD subjects s1–s3 (arm curl, knock, walking, sit-to-stand, stand-to-sit, squat); CRC/SHA verified, no inference yet. They will widen nonattack, track framing and movement coverage in the following phase, without consuming heldout people.

## Actual delivered game observation contact checks

Ten selected actual-delivery clips were replayed through the running game with both baseline and candidate (20 trials, same source observations and held observed preflight; this is not a new physical camera test). On this comparison, baseline made five contacts all of wrong subtype/timing. Candidate produced **11 exactly matching contacts** against the frozen visual windows (eight correctly typed straights, each 8 HP; three bilateral pushes, each 15 HP, totaling 109 HP). An old full-body right hook at 1200ms becomes the correct right straight, 14→8 damage; two different upper-body participant combinations produce four and three correct straights instead of incorrect uppercuts. Three upper-body two-hand push cases cause the correct 15 HP contact. Three selected ordinary-motion full-body warm candidate cases remain zero recognition/contact/damage; their warm baselines were also clear, so the cold direct false-trigger removal must not be presented as warm game HP savings. One full-body warm true push still produces no recognition/contact despite cold direct success; retain this failure and address the warm/return path next round.
