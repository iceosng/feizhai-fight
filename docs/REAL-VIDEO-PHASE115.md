# Phase 115 / V103: elevated-foot knee false strike

The actual source clip from [DVIDS 550429](https://www.dvidshub.net/video/550429), 25.6–33.2s, shows an adult stepping backward from an elevated box. This is an ordinary movement, not a strike. Five full-body phantom knee recognitions across original, 15Hz and 10Hz exact source pixel deliveries caused 70HP actual damage. Repeated delivery variants are not independent people.

The projected ankle, heel and toe of the higher foot remain nearly fixed while the pelvis and other foot descend; the model's relative world-coordinate knee height is not a physical knee drive. At 10Hz the anatomical labels swap on the final observation; both actual shoes must match their preceding physical positions rather than relying on the label alone. V103 adds `ElevatedSupportKnee`, with finite trusted points and consecutive measured source/wall timestamps, and rejects only an already-produced metric knee cue with the contradictory measured trajectory. Clear its invalid chamber without adding a global cooldown. Do not veto kicks, jump, dodge or upper-body actions.

| Delivery | Exact observations | Previous actual damage | V103 |
|---|---:|---:|---:|
| original | 223 | 28 | 0 |
| 15Hz native pixel subset | 111 | 28 | 0 |
| 10Hz native pixel subset | 75 | 14 | 0 |
| same person total | 409 | 70 | 0 |

Original source SHA b60a47d1a9cdae6b19b0738735c43a48d2921dc688fc56432c1cf5c7b4fb0250, 15Hz 777a67726e7813cb886447d4b246cb718a1f58183216be5cb5aa5d2f169b5b35, 10Hz 8a6ef3448ba20954a719afc02dc9cae976debc2adfd2bb86fe651791958de651. All three actual production game replays matched source hash, raw browser observation sequence and preflight exactly, zero recognized attacks, contacts or damage. Previously wrong damage diagnostics are retained separately and never count as correct negatives.

- 1407 archived reports / 6642 valid historical deliveries: 6639 exactly same, only five false attack events removed in three target runs; no addition, identical readiness.
- Native 1372 traces /133062 observations plus thinned 144/9898 match previous both-mode classification SHA.
- Measured windows: five, 1500 scale/mirror perturbations, 22500 adverse controls. These are not independent participants.
- 180 prior exact browser game protections /20323 observations all retained (two startup timeouts retried under unchanged assertions); +3/409 targeted, total 183/20732. True metric knee controls, jumps, kicks and arm events preserved.
- 7700 random trials seed 5361728 (3900 full, 3800 upper), byte-identical reports; type/build, motion, solo, continuity, pose lab, arm evidence and Python suites pass. Ten browser production-function tests pass, including calibration after two startup timeouts retained and third unchanged retry. Physical Windows camera remains a separate requirement.

## New real video evaluation

New DVIDS public domain sources: [551038](https://www.dvidshub.net/video/551038) weighted step-down; [1003262](https://www.dvidshub.net/video/1003262) step-up demonstration; [756616](https://www.dvidshub.net/video/756616) horizontal solo knee; [756822](https://www.dvidshub.net/video/756822) vertical solo knee; [756778](https://www.dvidshub.net/video/756778) solo lead punch; [756805](https://www.dvidshub.net/video/756805) solo rear punch. Only silent video streams; no raw media archived. Eight distinct intervals, both profiles, 16 native pixel deliveries/2223 matched observations, zero unmatched, 2268 source-frame entries. Labels frozen before capture, broad family/time only. Same demonstrator across similar sources is not independent. Cumulative 1419 raw reports /6658 valid deliveries.

Same-input raw V102 vs V103: two changed runs in new 551038 step-down footage, the false knee at 3103 shifts to3904, 934 shifts to1301, 5239 unchanged. False count not improved; the existing metric chamber can re-arm while a support foot remains elevated. Actual game 3 unready false recognitions, no contact/HP. This is a limitation not a fix. In 1003262 step-up source, a held static elevated shoe at beginning results in knee_right367/14HP, and tiny downward wrist movement in the front view results in hook_right7674/14HP. Actual wrong-damage diagnostic replays explicitly confirm, not negative passes. Front upper recognized punch_right8342 while unready but no contact. Next distinguish observed stationary raised shoe from independently active knee drive; require a sustained measured physical episode rather than global cooldown.

Positive windows: raw full arm 2/2, upper arm 1/2 broad family, full knee 0/2. All six positive-mode actual game replays produced no recognized attacks/contact, despite three raw arm candidates eligible and canHit in actual game with returnRequired true. Need independently observed guard/reacquisition transition; don't conflate model recall with game admission. Upper rear raw is uppercut not clearly correct straight subtype. Actual true-knee misses need explicit active lifting evidence (both streams) and protect ordinary support.

Fresh actual game 5 passes /11 fails across 16 runs (2223 observations). Five negative/upper-leg-only controls have no attack, 719 observations; some not ready, not formal release negatives. Total 188 exact replay protections /21451 observations. No overall release accuracy or physical camera claim. Strict release target remains unachieved: per mode/action at least five independently verified people, >=100 exact events with precision/recall/F1 >=95%, >=20 independent ready negatives with >=95% no false attacks, separate physical Windows camera tests.
