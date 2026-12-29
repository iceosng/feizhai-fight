# Camera entry and seated upper-body footwork

Reported from a real Windows screenshot: the camera preview was live but wrists/elbows were outside the lower edge; the "准备好了，开打" button stayed disabled. The upper recognizer can also report face-only readiness for slips, so relying only on its ready flag after bypassing the dialog would allow a fight to start before either arm is available.

## Entry
- Once camera/model initialization succeeds, the primary button is always actionable: "准备好了，开打" for ready framing, otherwise "先进入擂台，识别后开打".
- The existing stream and camera inference lease survive dialog close. Entering the arena does not start the combat clock until recognizer and actual framing agree. For body modes the initial entry gate is latched only AFTER entering and obtaining valid framing. Readiness lost before pressing the button is not retained. One arm is enough in upper mode; no hips or feet needed.
- While pending, the existing paused Game branch keeps life, NPC update, contact and combat clock unchanged. The player can see the arena and a nonmodal explanation. Actual tracking recovery resumes automatically; no second confirmation. After initial readiness, existing recognition and loss/recovery semantics remain unchanged.
- Error/loading states do not offer premature camera entry. Cancel, retry and keyboard/touch fallback remain available. Full-mode advisory framing also permits protected entry; foot readiness stays independent.
- Framing hint instructs moving the camera slightly down or sitting farther back, positioning the face in the upper half and hands at chest height.

## Automatic movement
- Upper camera mode only: real avatar footwork moves within a small range around the current neutral fighting position; NPC lunges and recoil are transient animations, not chase targets. The existing physical ring bounds, attack range and authored foot animation remain unchanged.
- Target offsets +.12, +.24, +.02, -.12 switch every 1.8 combat seconds with max .92 world units/sec; no teleports. These offsets remain within the existing hit range (-.48 for arms).
- No auto-strike, auto-dodge, auto-block, damage, health, or timer modifications. Movement stops when striking, blocking, dodging, hurt, KO, paused for tracking/audio, or outside combat. Manual A/D or onscreen holds take precedence; auto movement resumes 1.2 combat seconds after release. Switch to keyboard/touch resets auto movement; full mode uses original manual/body footwork.
- No changes to recognition classifiers or personal calibration model.

## Verification
- Node suite: simulated face-only camera observations trigger initial protected entry, one visible arm resumes readiness, face-only slips work after initial calibration, tracking loss pauses again. Actual Game update path with a non-rendering stub held clock at zero over 300 updates and rejected attempted attack. 1,000 randomized gate sequences × 20 transitions passed.
- Actual PlayerFighter rig: forward/back movement, manual retreat, return to range, held block, punch contact exactly once, no automatic attacks, reset, and 1,000 variable-frame sequences × 30 checks passed.
- Build, pose-lab, motion, arm evidence and solo regression suites pass. Browser test updated for protected entry with unchanged health then recovery, but cloud's browser cannot connect to local preview; physical Windows camera/browser UI not claimed as tested.
- To run browser regression on a machine with Chrome, use existing test/body-fight.browser.mjs with UPPER_PREFLIGHT=1 or BODY_PREFLIGHT=1 and CHROME_BIN pointing at Chromium. See test script for other environment variables.
