# Phase 103 / V91 — measured low-arm retraction, opposite-wrist reassignment and model quality limits

## Two causal repairs in the actual upper camera game

The same actual presented observations, source/wall clocks, independent matching preflight and collision/damage path were replayed before and after.

| Source | V90 | V91 |
| --- | --- | --- |
| Phase102 601314 upper V89 run2, adult white-belt center recovering after kick | False left punch at 2469 ms, 8 HP, NPC 47 | No attack/contact/damage, NPC 55 |
| Phase102 915901 upper V89 run3, glove boxer, opposite glove tracking association error | False left punch at 1260 ms, 8 HP, NPC 47 | No attack/contact/damage, NPC 55 |

The first correction requires four genuinely delivered source observations, a distant active low extended arm moving inward with contracting reach/depth, nearly stable raw vertical position, correlated opposite-arm/shoulder motion and source/wall cadence. It is only in the existing distant upper straight-punch evidence path. The second uses four measured 50Hz-source observations, compact high-confidence active glove dropping nearly vertically as the opposite wrist is reacquired from an implausibly low association, and growing measured shoulder span. The final upper gate rejects that specific erroneous candidate, clears the bad hand history only, preserves the other side, creates no fake consumed event or cooldown. No inferred missing frames, future observations or general low-hand veto. Full recognition and damage scale unchanged.

Two measured target fixtures, 3,894 other actual side-kind windows, 400 perturbations and 5,600 adverse controls passed. Historical 5,594 delivered inputs/1,102 reports: only two erroneous events removed, 5,592 other results identical. Historical audit replays are compared to the prior version's results, not required to reproduce the older producer after deliberate corrections; old wall-only records are retained as historical coverage, not fresh independent validation. Native 1,372 clips/133,062 frames and sparse 144/9,898 frames: all 3,032 mode streams byte-identical. Both seeded strict-random reports match V90 SHA, 7,700 scenarios (3,900 full and 3,800 upper). Motion, solo, pose continuity, pose lab, arm evidence, Python, TypeScript/Vite build and ten browser flows passed. 92 exact actual game protections, 13,483 presented observations, all successful. No physical Windows camera claim.

## New real-pixel tests and findings

276 main fresh attempts, 274 valid after excluding 2 interrupted/invalid captures; 19,525/23,544 actual source frame matches, 0 unmatched delivered; 54 main reports. Cumulative 5,868 retained main historical/fresh delivered input runs / 1,156 reports. Same-delivered-counterfactual 0 changed among the valid fresh streams, not a claim of generalized accuracy.

Restored 109 previous mode files (107 exact byte SHA, all 109 exact source PTS; 48 taekwondo/boxing 46 exact SHA, 61 other files all exact SHA). New 28 mode files, 2,136 source frame entries from 14 original windows in five new adult DVIDS video-only films:
- [331978 Punching the clock](https://www.dvidshub.net/video/331978/punching-clock), David Greeson: dark adult single boxer in ring with side and front views, rope and punching bag occlusion; five original windows.
- [689914 Marine major masters self through martial arts](https://www.dvidshub.net/video/689914/marine-major-masters-self-through-martial-arts), Cpl Kaleb Dillard: adult woman performing repeated pad kicks, support foot cropped; two original windows.
- [777924 Chinhae Taekwondo class](https://www.dvidshub.net/video/777924/chinhae-taekwondo-class), SGT Giuseppe Terrasi: adult group with pad kicks, balances and forms; three windows, target ambiguity unscored.
- [910856 SGT 1st Class Campbell reflect B-roll](https://www.dvidshub.net/video/910856/sgt-1st-class-campbell-reflects-his-army-career-b-roll): adult handling belt, independent ordinary negative; three original windows, not sport.
- [756160 Learning Taekwondo](https://www.dvidshub.net/video/756160/learning-taekwondo): clearly adult instructor only, one unscored original window, no scores for other class members.

Source manifest records full provenance, parent and child SHA, actual PTS, original cadence, fixed transform and visual label windows; all clips video-only. Broad labels deliberately incomplete, some partial limbs and multi-person ambiguities, repetitions/crop/profile differences not independent. Do not infer exact side offscreen or count duplicates as unique players.

Fresh scores by coarse classification are in comparisons/fresh-score.json and broad-window-score.json. Same-input broad front arm full 3/78, upper 19/78; other sport arm full 10/78, upper 11/78; new kick 6/18, previous kick 7/10, jump 5/10, arm 4/4; ordinary 72 runs (60 ready) 11 raw attack events, upper leg-only 10 runs 15 raw attack events. These incomplete/repeated windows and raw candidates are not actual contact or formal release metrics. Actual game exploration: 36 attempts including retries/expectation failures, 34 emitted complete numeric traces; 25 distinct delivered inputs (16 lite + 9 full-model), 1,582 observations with confirmed explicit outcome. 25 harness passes, not all correct actions. Highlights:
- Fresh 601314 upper center/red/right all 0 contacts/0 damage, despite raw candidate events; independent matching portrait preflight. This is fresh capture evidence, not proof of generalized improvement.
- Fresh 915901 same glove adult has a different delayed wrong-side contact at 1440ms, 8HP, NPC47. Earlier 1260ms target fixed; later execution variant remains. Active glove stays compact (projected elbow approx 28–31deg at 1320–1440), no distinct measured extension, candidate timing/reacquisition may retain stale evidence; do not conflate the two delivered streams.
- New independent dark boxer 331978 upper guard 0 damage; true side shadowboxing also 0 contact, a real miss in this difficult lighting/partial body case.
- New female pad kicker 689914 upper high-kick window false hook_left1568/14HP. Both full-lite kick windows miss actual kick contacts. Upper repeat window 0. Full quality repeat produces two wrong uppercuts567/868 (16HP each) and no kick, not a gain.
- New ordinary belt-handling 910856: upper adjusting false hook_left1802/14HP NPC41 and full folding retry false punch_left300/8HP NPC47, explicitly first failed negative assertions then reproduced exact false outcomes with diagnostics. Four other profile/windows no attacks/damage. Important new independent ordinary failure.
- All numeric raw and error logs retained (including incorrect initial exploratory expected-positive assertions for negative/missed outcomes and targeted retry captures).

## Paired full model quality comparison, not a default switch

Across Godan, cadence variants, Baal and 689914, full model 13/14 valid captures, one interrupted. Same-source valid paired 13 streams: lite 8/16 broad windows, full 5/16; lite 0 raw by ordinary windows vs full 3. Delivered lite 666/716 vs full 531/716. All eligible per-quality measured inference CPU p50/p95 lite 27.1/49.2ms; full 40.8/71.9ms. This is cloud CPU/load-specific and incomplete broad windows, not independent accuracy or fixed-device hardware measurement.

Actual full-model replay: Godan crescent kick missed; jump turn no contact; ordinary kata guard false punch_right300/8HP; kata punch correct second arm at1401/8HP. Baal opening actual kick_right2336/16HP and extra hook1268/14HP, side leap kick1535/16HP. Female pad-kick high no contact, repeat two false uppercuts. The earlier center taekwondo full-model improvement is real but not generic. Retain lite real-time default; investigate model association/visibility/cadence and independent quality criteria, no global threshold relax or heavier default.

## Release gate

**Strict independent ≥95% remains unmet.** Fresh real-pixel and deterministic replay are separate from physical camera assessment. Require each action/mode precision/recall/F1 ≥95% with ≥5 independent actors and ≥100 exact events, ≥20 independent ready ordinary negatives ≥95% free of false attacks, and Windows physical camera test. Next: reproduce the two new ordinary belt false contacts, new independent female kick-versus-arm confusion, late wrong-side glove candidate and dark side boxing misses; retain previous exact positives and negatives, seek new clear adult single-person full body and upper real videos. No GitHub push; cumulative verified fast-forward checkpoint.
