# 可重复的真实游戏回归（Recorded actual-game regression）

真实视频像素采集与游戏回放是两项不同的验证。前者运行摄像头姿态推理，记录实际交付的源时间、墙钟及关键点；后者把完全同一份已捕获数据送入浏览器游戏，核对识别、接触、伤害、格挡、闪避与角色状态。后者不等于实时摄像头识别准确率，更不等于不同真人的独立准确率。

## 用固定输入重跑所有已保护用例

准备一个旧版本实战汇总 JSON（rows: file, log, observations, sha256，sha256 是完整旧日志的哈希），一个报告 SHA256 到工作区相对路径的索引，以及原始已捕获数字报告。不要放入生成的关键点或变更原始交付时序。

    python scripts/real-video/replay-actual-protection.py \
      --workspace /path/to/evidence-workspace \
      --checkout /path/to/current-game \
      --baseline-root /path/to/prior-evidence \
      --summary /path/to/prior-evidence/comparisons/final-summary.json \
      --report-index /path/to/report-sha-index.json \
      --output /path/to/new-evidence \
      --prepare-only

先检查输出 spec.json 与 compare.json。该工具验证完整旧日志SHA、输入报告SHA、实际采集报告格式、捕获是否中断、模型SHA、来源SHA、前检数据、观察数量；重名及越界路径拒绝。不会根据模型输出选择报告。

运行时去掉 --prepare-only，提供 --chrome /path/to/chrome-headless-shell。默认四个隔离端口，有需要可调 --lanes 和 --port-base。启动超时可使用 --retry-infrastructure，保留原失败日志，不自动掩盖产生完整证据的真实断言错误。最终 comparison.json 必须完全一致，且所有实际游戏断言通过，才能作为既有用例的无回归证据。对有意修复的用例另建精确前后比较，而不是偷偷改旧预期。

## Release accuracy gate
每个识别模式/动作，招募至少5位独立、同意测试的人，冻结至少100条有精确左右、动作类别及时间的事件。训练/调参和验证按人隔离；精确率、召回率、F1均达到95%以上。另有至少20位独立就绪普通运动/静止/遮挡的负例，并通过实际 Windows 摄像头测试。镜像、尺寸变化、同一人的不同片段、降帧及合成压力用例都是回归证据，不增加独立样本人数。

首次探索性视频尚未形成正确的攻击预期时，PTS_OBSERVE_ONLY=1 可在实际浏览器交付模式记录完整识别、接触、伤害与时间轴，保留所有输入/接触/时钟/健康一致性断言，只不假定必定有攻击或必定无攻击。日志明确标记 observation only。随后必须使用捕捉前冻结的真实标签独立评分；不能把完整证据日志 PASS 当正确识别。已审核的回归用例不启用此模式。

Phase139 V130: 505 previous cases/45217 actual observations complete, identical. Three strict targets (two false contacts removed, one true short knee restored) and ten new ordinary clean behavior cases added to the protection set, total 518/46728. Of ten new ordinary cases nine were majority ready; one was unready and not part of independent negative precision. The capture integrity gate excludes actual stale interruptions and incompatible display-size preflight before looking at outcome; never choose a sampling variant based on damage.

Phase140 V131 explicitly replaces one earlier broad arm case (756778 lead straight upper at 417ms was incorrectly an uppercut16HP; now punch8HP). 517 unchanged historical cases/46698 observations passed exactly, two targeted strict cases and ten fresh clean behavior cases added, total 529/47713. Independent ready negative/positive gate is separate.

Phase141 V132: all 529 historical actual-game cases/47713 delivered observations exact. Four strict changes (same physical shuffle/punch in both profiles, remove two false contacts and restore two true straights) plus five newly protected ordinary modes, cumulative 538/48376. New mode variants remain explicitly non-independent; unresolved fresh contacts and misses recorded in Phase141.

Phase142 V133: final 538 historical actual-game cases/48376 observations unchanged; 9 targets (five false recognitions removed, full native and 8Hz true contacts restored, two upper partial recognition cases with safety-preserved no damage) and 7 fresh clean behavior cases; cumulative 554/49815. A first historical raw replay detected an extra right punch after the actual left; exact guarded-scale-rebound check removed it, and all raw/native/actual regressions were repeated on the final candidate. Partial recognition and no-damage safety cases are not positive-hit accuracy.

Phase143 V134: all 554 historical actual-game cases/49815 observations unchanged, 9 strict targets (six false recognitions over five ordinary modes removed, three true contacts restored, one upper recognition-only safety case) plus six clean new behavior cases; cumulative 569/51308. Fresh ordinary mistakes and missed broad windows remain in the next-forensics manifest, not counted as independent accuracy.

Phase144 V135: 569 prior cases / 51,308 delivered observations exact; eight strict target cases (six ordinary false attacks removed, four true straight contacts restored in distinct modes/cadences) and six new ordinary behavior protections (four not majority ready). Cumulative 583 / 53,245. Same physical person's crop and cadence changes must not be counted as independent success. Historical raw audit initially detected an extra opposite-side punch, then verified removal using actual raw wrist/shoulder descent and depth retraction before full regression.

Phase145 V136: 583 previous cases / 53,245 actual observations exact; three strict cases (two ordinary errors, one close repeated punch sequence with improved four-of-six broad windows) and six unchanged new behaviors (four clean balance modes, two partial positive). Cumulative 592 / 54,520. A wider framing of the same close positive sequence still has two wrong subtypes and three missed windows; we intentionally exclude that partially improved trace from the protected set. Report raw recognition before game readiness separately.

Phase146 V137: 591 prior cases / 54,483 observations identical, one 37-observation partial case deliberately improved and replaced, 2 strict targets / 123 observations plus 10 new unchanged behaviors / 2,197 observations. Cumulative 603 / 56,803. Fresh 20 complete modes / 3,029 delivered observations, including six exploratory; 6/7 ready negative modes clear, four insufficiently ready, 6/13 broad positive windows matched; 24 false HP from lateral skip remain. Do not count incomplete or repeated people as independent accuracy.

Phase147 V138: all 603 prior actual behaviors / 56,803 observations exact, three strict corrected ordinary/guard cases / 362 observations, three fresh unchanged safety or partial positive cases / 213 observations; cumulative 609 / 57,378. Eighteen complete fresh modes / 1,298 delivered observations, five sufficiently ready negatives two clear, 56 residual false HP, two of ten broad positive windows matched. Distinguish a separate unmerged experimental candidate (48HP removed in two phase variants, no full actual historical test).

## Phase 148 V139 — final combined


Final combined V139: 609/609 prior actual cases exactly preserved; three explicitly corrected ordinary negatives, 289 observations, five false recognitions and four false contacts (56 HP) removed. Fresh: 18 modes, 1265 actual delivered observations, 9 exploratory; 2/4 majority-ready ordinary negatives clear, 8 residual wrong HP, 9/22 broad positive windows matched (not independent accuracy). Added 6 unchanged protection cases, cumulative 618 cases/58067 observations. Raw historical 7259, 7256 unchanged, three intended changed; 18 fresh raw all exact. Native and thinned replay exact; 7,700 synthetic randomized inputs identical, 10 browser suites passed. Twenty diverse browser synthetic landmark gesture/occlusion checks passed; these are not physical webcam data.

## Phase 149 V140 — final


Final V140: 615/615 retained historical actual cases exactly preserved. Three prior protected partial cases deliberately replaced: 3 same-actor crops, each 86 observations, five correct punches (including the new first hit at 467ms; +24 HP total across those repeated crops), all four former hits unchanged. One ordinary 15Hz strict case (64 observations) clears 2 false recognitions and 8HP. Four strict cases /322 observations. Fresh 18 complete, 793 actual observations, 5 exploratory; 1/5 majority-ready ordinary negatives clear, 46 residual false HP, 3/24 broad positive windows matched. Added 4 unchanged protection cases, cumulative 623 cases/58320 observations. Old raw 7277, 7276 unchanged, one intended delta, 18 new raw exact. Native and thinned replay SHA exact; 7700 randomized inputs exact; ordinary unit/build/10 browser + 20 diverse synthetic landmark checks pass. Independent precision/recall/F1 and Windows physical camera still not established.

## Phase 150 V141 — final

Final V141: 623/623 retained historical actual cases exactly preserved. Strict four correct 178 observations (10Hz 43, wrapping 60 with 14HP removed, low-angle 38 full and 37 upper with first real right uppercut 16HP each). Fifth shifted 15Hz ordinary case 58 observations removes two false recognitions including one 8HP contact, but two known incorrect contacts (24HP) remain, not protected as correct. Old 7295 raw 7292 exact, three intended deltas only, readiness unchanged. Native/thin 1516 exact, 7700 random exact, unit/Python/build/10 browser+20 diverse synthetic pass. New 20 complete /1044 obs, 12 exploratory; majority-ready ordinary 1/2 clear, residual 14HP, 9/14 broad windows matched; new adult Carole wide high kicks 3/3, crop 2/3 and unmatched 2 arm contacts; two adult pad actors broad 1/3 and 3/5. Added 6 unchanged new protection cases, cumulative 633/58774. New raw20 all exact. No independent 95% or physical Windows camera claim. V142 separate two measured vetoes remain experimental.

## Phase 151 V142 — final

Final V142: 633/633 retained historical actual cases exactly preserved. Three strict target fixes /162 actual observations: 24+14+32 false HP removed and one real left high kick recovered; Carole three contacts each 16 HP. Old 7315 raw 7312 exact, only the 3 intended deltas (five false attacks removed, one true kick restored, ready unchanged). Native/thin 1516 exact, 7700 random exact, unit/Python/build/10 browser+20 diverse synthetic pass. Added camera local-to-arena geometry test in both profiles. The fast regression harness reuses only browser/server process, new isolated context and same observed frames/clock/assertions; tested 12/12 exact against the original harness. Fresh 10 complete mode deliveries of 12 planned, 35 attempts, 4 source variants omitted due invalid delivery; 450 obs, 9 exploratory; majority-ready ordinary 1/1 clear, residual 0HP, 0/0 broad windows matched. Added 1 unchanged new protection cases, cumulative 637/58991. New raw 10 unchanged. V143 isolated; no independent 95% or physical Windows camera claim.

## Phase 152 V143 — final

Final V143: 636/636 retained historical actual cases exact. One explicitly replaced grey pad partial case passed strict four hits /56 actual obs, 8HP restored. Old 7325 raw 7324 exact, only one intended extra punch, readiness unchanged. Native/thin 1516 exact, 7700 random exact, 100 arm-evidence fixture entries, unit/Python/build/10 browser+20 diverse synthetic pass. Fresh UW IOM 3 distinct coded adult subjects, 18/18 modes, 20 capture attempts, 728 delivered observations; majority-ready ordinary 7/9 clear, 8 residual false damage; distinct ready/clear adult subjects full 2/3, upper 2/3. Added 16 unchanged protection cases, cumulative 653/59635. New raw 18 unchanged. Standing ordinary development set, not independent seated certification or global 95% accuracy. Subsequent isolated green V144 same actor recovers two true hits, not merged.

## Phase 153 V144 — final
Final V144: 652/652 retained historical actual cases exact. One explicitly replaced green partial case passed strict three right straights over 54 actual observations, 16HP true restored; prior 03 full ordinary false uppercut cleared (42 observations, no recognition/contact/damage). Old 7343 raw 7341 exact, two intended changed runs (two genuine new punches, one false uppercut removed, readiness unchanged). Native/thin 1516 exact, 7700 random exact, 102 arm fixtures, units, Python, build, 10 browser and 20 diverse synthetic pass. Fresh UW IOM three coded adult development subjects 04–06, 18/18 modes, 23 capture attempts, 1058 delivered observations; majority-ready 7/11 clear, 52 residual false HP; per distinct ready/clear subjects full 0/3, upper 2/2. Added 12 new unchanged cases; cumulative 666/60390. Raw fresh 18 exact. Standing ordinary development set, not independent seated certification or >=95% release accuracy. V145 isolated upper box-placement false 8HP cleared, not formal. No physical Windows webcam verified.

## Phase 154 V145 — final
Final V145: 666/666 retained historical actual cases exact. Seven strict corrected ordinary cases (387 actual observations) now zero recognitions, contacts and damage, 60HP removed. No protected old case removed. 7361 old raw, 7354 exact only seven intended erroneous attacks removed; no added attack or readiness changes. KARD previous 12 actual and 12 raw exact, all six seated transitions cleared (628 actual, 610 ready) newly protected. 1516 native/thin exact, 7700 random exact,104 arm fixtures, units, Python, build, 10 browser and 20 diverse synthetic pass. Fresh development UW07–10, KARD04–05 and one adult sports source, 36 valid modes, 44 capture attempts, 2513 actual observations; majority-ready ordinary 17/20 clear, 32 false HP. New unchanged protection 22; cumulative 701/62940. Fresh raw 56 exact. Broad leg/sport source windows are exploratory, not exact per-action combat labels or independent >=95% release accuracy. No physical Windows webcam verified.

## Phase 155 V146 — final
Final V146: 701/701 retained prior actual game cases exact; seven separately corrected real ordinary cases (438 actual observations), all zero recognitions, contacts and damage, eight false events/32 HP eliminated. No previously protected case removed. 7429 historical raw runs: 7422 exact, seven changed runs only the eight expected attack deletions, readiness identical. 1516 native/thinned traces exact; 7700 random cases exact; 105 arm fixture entries (1600 matching and 19200 adverse extra), motion/solo/continuity/pose-lab, Python, build, ten browser scenarios and twenty synthetic diversity scenarios. New RGB-NHG partial-framing wave stress: 8 valid modes, 211 actual observations, 3/3 majority-ready ordinary modes clear, 0 false HP; 8 new protections. Only selected adult development participants, no heldout accuracy. Cumulative protection 716/63589. Independent per-action >=95% and actual Windows physical webcam remain unverified.

## Phase 156 V147 — final
Formal V147: 715/715 retained old cases exact, one named partial case 935618 ring frontal five wide upper replaced by verified stronger five-hit sequence, restored one visually reviewed rising-arm strike (uppercut_right 1210, +16HP, 32→48HP), the original four contacts unchanged time/damage. 7437 historical raw runs,7436 exact, one solely expected addition, readiness identical. No previously protected case silently removed. 1516 native/thin exact,7700 random exact,106 arm entries incl 240 matching/3360 adverse, motion/solo/continuity/pose-lab, Python/build,10 browser/20 synthetic. Cold setup 2 actual crop clips/41 observations,35 ready frames in base and candidate; explicit arm-only CTA and leg-unavailable status, zero contacts/damage/clock, 2 actual full/upper positive controls. New ordinary actual samples 13 valid modes, 502 observations, 3/3 majority-ready clear, 0 false HP, 13 new protections. Seated adult coach and RGB-NHG partial-framing ordinary gestures; not independent release metric. Cumulative 729/64091. Independent >=95% and physical Windows camera unverified.
