# Phase 113 — V101: distinguish ordinary support and whole-body descent from strikes

## Targeted actual game failures

DVIDS 707984, source 19.82–22.47s, identical silent clip SHA-256
`63605a82747dd1567bc1b16d4bce6a214ea75d978768a4f75e1e610a60e7d625`.
Two adults perform burpees, not strikes. The two independent recognition
profiles are tested separately on their actual delivered landmark records
and source clocks (not two independent subjects). V100 game admitted
right kick at 868ms (full, 78 observations, 16HP) and left punch at 2035ms
(upper, 72 observations, 8HP). V101 actual game replay on the same exact
delivered records and respective preflight frames 20/4: zero recognized
attacks, zero contact and zero damage in both profiles. Readiness and
non-attack events stay unchanged in raw recorded-clock replay.

* Full: three distinct source observations show both low wrists near
  the same screen location, nose below both-hip midpoint and shoulders
  below hips. This is affirmative evidence of hand-supported inverted
  exercise, not simply a low stance or high foot. Only reject an actual
  leg contact candidate, clear its stale chamber, preserve balance
  reservation and the global cooldown. Do not suppress genuine jump or
  ordinary dodge merely because floor support is present. The preliminary
  broader early-return design shifted an old dodge by one source frame;
  the narrowed contact-only rule restores that event.
* Upper: actual top-edge nose clipping followed by three in-frame
  observations with both shoulders and low wrists moving downward
  together. Require small independent wrist-to-shoulder change and no
  substantial metric reach/elbow opening. Only cancel the candidate arm
  and its stale association; require observed return, do not set a
  combat cooldown. No hip/leg evidence required by this upper rule.
* Source timestamps must be finite, monotonic and consistent with
  delivery time. Joint confidence and geometry must be finite and
  measured. Loss/invalidity resets evidence. Neither rule creates a hit
  or changes a character animation asset, camera count, target selector,
  crop or model.

Unit fixture stores only the numeric measured joint entries from the
two short actual windows. Test 1,000 matched scale/mirror/translation
cases and 11,000 adverse cases including camera interruption, nonfinite
confidence, independent arm movement and missing measured pose.
These transformations are not independent positive/negative accuracy
samples. Legitimate high kicks, rapid combinations and seated play
remain separate regression targets. Single-player, single camera, same
avatar animation, independent upper/full recognition retained.

## Release gate

Do not infer 95% accuracy from a selected corrected failure, repeated
actor, replay, low-cadence delivered subset or synthetic transformation.
Release requires per-mode, per-action independently labeled >=5 people
and >=100 exact events with precision, recall and F1 >=95%; >=20
independent ready ordinary-motion negatives and >=95% with no false
attacks; separate Windows physical-camera tests. Still unmet.

## Final V101 regression and fresh real data

- Historical 1,370 raw browser reports, 6,599 valid deliveries: 6,597
  identical recorded-clock results, exactly 2 removed false attacks,
  no added attacks or changed ready counts. Checked 27,240,488 numeric
  confidence values, none nonfinite; the final finite-only validation
  is equivalent on these archived inputs.
- Native old 1,372 traces / 133,062 observations plus 144 thinned traces /
  9,898 observations, both profiles: all classified output bytes
  unchanged. 7,700 randomized scenarios with fixed seed 5361728
  produce the identical V100 report hashes. Type/build, motion, solo,
  continuity, pose lab, arm evidence and Python suites passed; ten
  browser suites passed.
- Actual game replay: all 158 previous exact cases / 17,736 delivered
  observations passed. Added eight cases / 1,022 observations: two
  corrected 707984 cases, four 753244 front/side 30Hz-subset negatives,
  two 939240 front negatives. Total 166 actual exact protections /
  18,758 delivered observations. Some negative clips are not ready
  throughout; these are regression cases, not independent ready
  negative accuracy. Four startup attempts preserved/retried. Full and
  upper target final finite-guard builds independently reconfirmed.
- Four publicly identified adult exercise/sport source videos
  [753244](https://www.dvidshub.net/video/753244),
  [939240](https://www.dvidshub.net/video/939240),
  [920698](https://www.dvidshub.net/video/920698),
  [940611](https://www.dvidshub.net/video/940611); 11 reviewed intervals,
  22 mode files / 4,350 native frame entries, plus four explicitly
  decimated 30Hz mode files / 592 frame entries (same source, no
  interpolation). 43 recorded attempts, 23 valid actual deliveries,
  2,065 matched source PTS, zero unmatched. 20 excluded interruptions
  and three planned clip attempts without an output retained in logs.
  28 new raw reports, cumulative 1,398 reports / 6,622 valid deliveries.
  New V100/V101 recorded replays produce identical results on these
  23 valid inputs. Broad arm family windows full 0/9 (ready 0/2), upper
  2/9 (ready 1/4), not exact subtype or side truth. Actual bag-side92
  upper replay one broad family contact at751/8HP; mitt-front108 upper
  no contact, expected-positive test fails. No claim of global gains.
- **New unresolved real ordinary exercise failures:** same 939240 adult,
  four distinct actual deliveries: full rise right punch533/8HP;
  upper side uppercut3967/16HP; upper rise right punch1967/8HP
  (earlier 467 recognition did not land); full side right punches
  3000 and4233/8HP each. Total 48HP across these four deliveries,
  diagnostic reruns confirmed, NOT four independent people. Next
  focus measured single-hand support/varying shoulder movement and
  association, not global suppression. Prior multi-person 716349
  residual 32HP also remains. No Windows physical camera test.
