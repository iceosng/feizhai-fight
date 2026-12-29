# Phase 50 — actual guard, fitness and defensive-motion false strikes

## Scope

Single-player single camera, full and seated upper-body pipelines remain
independent, shared character animations. The asynchronous CPU worker remains
opt-in, not default. No change to hit damage, combat clock, general attack
cooldown or camera readiness. The changes reject evidenced non-strike
excursions; no new strike threshold is blindly increased, no missing frames
are synthesized. A blocked non-strike candidate may occupy only its own
physical arm's existing observed-return slot, not produce a contact or a global
game cooldown. A separately valid best candidate can still win.

## Reviewed real sources and corrections

Phase49 froze 18 partial arm-negative windows across real Humphreys group
exercise and San Diego sports defensive practice. Reconstructed all 15 exact
silent source clips, SHA256 matched every previous source. Visually reviewed
actual source frames around all 12 incorrect attack events, with actual
landmark overlays to verify which person and wrist were tracked. Source
group/ROI/mode repeats are not independent samples.

New narrowly scoped non-close rules:

- **Profile guard scale:** a folded near-profile guard stays near the face
  while the shoulder projection shrinks; compare actual unnormalized projected
  wrist offset and head distance, require little world depth motion and both
  elbows folded. The extreme collapse branch uses even narrower folded
  angles and stronger scale reduction. Native pink guard source1201 and
  actual-delivered source801/834 are not punches.
- **Low extended sweep:** actual downward and inward swing accompanied by
  backward depth, both arms low, current and previous nearly extended
  geometry. The lunge clip at source968 has a briefly mistracked far wrist
  overlapping the person behind; it cannot prove a straight/hook from that
  non-strike excursion. No reconstruction of the missing accurate wrist.
- **Bilateral conditioning rise:** long rising wrists observed independently
  in both actual image and world streams from low positions; at least three
  contiguous recent observations, real raw projected upward displacement
  and bounded intervals, narrow projected scale, actual bilateral elevation.
  Only individual straight/uppercut candidates. This disambiguates knee-lift
  aerobics from boxing while retaining independently driven strokes.
- **Compact non-close parry/face cover:** old compact guard, little forward
  reach or depth, other arm remains folded and measured. Near-face cover
  rising onto the face does not prove an upward attack. A single 10–25ms
  abrupt projected elbow opening during a held compact guard is insufficient.
- **Folded diagonal return:** real raised glove retracts tightly toward the
  face rather than producing a slash. Both elbow streams fold, reach
  contracts substantially, depth retreats, other arm remains observed and
  folded. Actual yellow-shirt defensive practice source1385 warm delivered
  replay proved this is a return from an open-hand parry.
- **Distant dangling arm / bilateral low final-stance spread:** real arms
  hang low without forward drive, including at narrow shoulder projection.
  New kata ending source1520, both low arms opening outward while retreating
  in estimated world depth; real opposite arm confirms same low retreat,
  raw image lateral spread, stable scale and negligible reach/height change.
  No isolated low body punch veto without this geometry.
- **Close-camera bilateral lowering:** both actual folded glove peaks descend
  from high rest, weak depth and reach in both arms. Existing independent
  opening proof remains. Zumba source2803 lowers open hands together, not
  a straight punch.

### Phase49 frozen native partial windows

| Source | Mode | Old forbidden arm events | Candidate |
|---|---|---|---|
| group lunge | full + upper | 968 hook_left (each) | 0 |
| pink guard ROI | full + upper | 1201 hook_right (each) | 0 |
| conditioning knees | full | 267 uppercut_left | 0 |
| conditioning knees | upper | 1902,3570 uppercut_left | 0 |
| Zumba | full | 3737 punch_left | 0 |
| Zumba | upper | 2803 punch_right | 0 |
| yellow defense ROI | upper | 1151,1818 punch_right; 2169 uppercut_left | 0 |

Total **12 → 0** forbidden arm events in 1,794 reviewed mode/window
observations; same 1,142 ready observations; >=95%-ready and attack-free
windows 3/18 → 7/18. Remaining windows fail readiness, not counted as correct.
This is a targeted development regression, not independent accuracy. No additional
event or readiness differences in these 15 source traces. Initial iterations
merely moved some false attacks to the next observation or another arm, so
those candidates were rejected rather than claimed as successful.

### Actual game checks of native source observations

Same actual source PTS, same real held preflight (held setup synthetic and
excluded) and same watchdog, separate prior/candidate runs through the
actual 3D game. Lunge full and upper both 14HP false damage → 0, pink guard
full 14HP → 0, Zumba upper 8HP → 0. Each separate NPC55 → previous 41/41/41/47,
new stays55. Active combat clocks respectively 2778,2745,1654,2145ms unchanged.
Cardio upper two false recognized events → zero (no damage reached either
version); Zumba full one false event → zero (no damage either). Cardio full
and yellow parry warm preflight suppress cold false events in both versions,
not a claimed warm improvement. Pink upper camera entry was not ready from
that source; deliberately not scored as physical-game success. Zumba full
used separate actual same-model, same-resolution MKAB preflight; upper used
actual frame39. Candidate exact no-attack/source oracle checks passed.

## New actual browser-delivered pixel checks

Two repeats per profile of five exact silent source clips from Phase49,
actual Chromium video pixel inference CPU Lite: 2,276 actual delivered frames
out of 2,508 source opportunities, 20 completed sessions, zero source/
watchdog interruptions or errors in the benchmark. Replayed identical wall
and recorded validated source clocks across old and final rules.
Frozen negative windows **14 → 9** arm false events across the 20 actual
delivered histories; five removed, no additions and identical readiness
counts. The initial candidate fixed only four, and the final strongly folded
turning-guard branch removes the fifth. Not new independent people and
not a complete accuracy measurement.

Actual game warm replay of four real delivered histories, with same exact
raw source hash, recorded time, and actual warm preflight:

| Report run | Profile | False action, source time | Old damage | Final damage | Active clock |
|---|---|---|---:|---:|---:|
| 4, pink guard | full | hook_right 801ms | 14 | 0 | 1570.5ms |
| 9, defensive parry | upper | slash_right 1385ms | 18 | 0 | 4019.8ms |
| 11, conditioning knees | upper | uppercut_left 1101ms | 16 | 0 | 2861.3ms |
| 14, pink guard | full | hook_right 834ms | 14 | 0 | 1587.2ms |

Each old event visually reviewed on the exact frame source; all four final
game sessions report no recognitions, contacts or damage and NPC55. Run9's
warm slash is distinct from the cold uppercut variants, so do not double-count
it as another cold history success. Still nine cold prohibited events:
run3 lunge upper1001 uppercut_left; run10 conditioning full1101 uppercut_left;
run12/13 lunge full/upper1034 hook_left; run9 yellow upper1134 uppercut_right
and2186 uppercut_left; run19 yellow upper1285 uppercut_right,1735 punch_left,
2352 uppercut_right. Next investigate actual joint association/trajectory
quality under occlusion and held guard, not just relax or increase thresholds.

## Newly acquired real footage and remaining limitations

20 new actual native presented-PTS clips / 2,572 frames / 2,480 pose frames.
Four source groups; 4 same-source ring ROI, two earlier-author conservative
development groups. Public-domain DVIDS St Patrick sporting event and Wikimedia
Commons CC0 sports excerpt, CC BY-SA 3.0 and 4.0 adult activity clips. Exact
source, credit, license, processing and hashes in
`scripts/real-video/phase50-source-manifest.json`. Only video tracks
decoded; no original video, audio or identifying imagery distributed.
Numeric derivatives of the two share-alike sources retain their respective
CC BY-SA licenses; game code is not an adaptation of the media. No DoD
endorsement implied. Source original capture (e.g. edited footage) unknown.

Frozen selected positive windows in crowded St Patrick ring: 0/8 full and
0/8 upper in both old and final. Several wide target boxes have zero observed
nose + both shoulders, so no wrong-athlete events counted. These are hard
multi-person/occlusion stress, not clean independent positive examples; real
full-body front-facing kicks remain underrepresented. Other intervals unscored.
12 new partial arm-negative windows, 626 reviewed observations / 453 ready:
two kata final stance false arm hits (source1520 in both modes) → 0,
>=95%-ready attack-free windows 2/12 → 4/12. This same-source kata was
explicitly development; all 19 other new trace timelines unchanged.
The Evworo crop initial default encoder timebase produced duplicate PTS and
was rejected before model inference. The final 4.8s adult-only crop used
1/90000 encoder and track time base, all 146 normalized presented timestamps
exactly match its real local parent prefix. No fabricated timestamps.

## Regression and deliverable

322 historical actual/legacy numerical trajectories 52,891 frames, only five
expected Phase49 source traces change (12 prohibited arm events removed);
317 identical. 144 exact historical controlled observation subsets
9,898 frames identical (66 are legacy PTS provenance, never formal accuracy).
71 earlier real browser-delivered histories unchanged. All 20 new native
traces replayed; 19 identical, one kata development trace corrected.
Phase49 actual-browser warm guard and wrap exact game assertions retained.

2,200 perturbed geometry proof variants plus 9,200 adversarial counterexamples,
pinned strict random full3900/3900 and upper3800/3800. Full pinned SHA256
`1b46f8c9d811cf44fe1f8449f85ed12cd96003a1c43195c1ddf4af6197de40c1`,
upper
`318d1802bee653b9ef6ad728b207481da8f279aaffa26b2eeee3374cc414d5c5`
unchanged from Phase49. Motion, arm, solo, pose-continuity, pose-lab,
Python verification, strict TypeScript and production build; actual Chromium
frame pump, calibration, camera session, reaction drill, worker lifecycle and
pose lab. No Windows physical camera tests. A pose-lab preview initially
failed when only a non-default build output directory existed; regular
production build to dist and the existing test passed (no unnecessary UI
test modification).

## Next

Continue collecting clean distinct adult front/side full-body and actual seated
boxing/kicking sessions, validating robust identity and physical camera entry.
Do not train away readiness rules to boost the numerator. Independent per-mode
every-action 95% precision/recall/F1 and real negative readiness criteria have
not been met. This phase fixes specific objectively reviewed false events,
not a claim of overall accuracy. Keep the current CPU worker opt-in until
hardware-specific latency and visual effects are verified.
