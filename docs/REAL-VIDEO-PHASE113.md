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
