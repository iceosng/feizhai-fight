import { rolldown } from 'rolldown';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const suites = {
  smoke: ['smoke'],
  fighter: ['fatfighter.smoke'],
  motion: ['hand-landmarks.motion', 'recognition.motion', 'animation.motion', 'boxer-bones.motion', 'avatar-rig.motion', 'fight-effects.motion', 'extended.motion', 'body-combat.motion', 'body-diverse.motion', 'live-retarget.motion','opponent-facing.motion','camera-to-arena.motion','camera-arena-local.motion','camera-arena-heading.motion','arena-heading-reserve.motion'],
  'hero-pose': ['hero-pose.motion'],
  'arm-evidence': ['arm-evidence.motion','metric-leg.motion','low-arm-rhythm.motion','opening-step-jump.motion','hanging-arm-translation.motion','close-low-reciprocal-transport.motion','one-gap-arm-translation.motion','supported-horizontal.motion','low-paired-hook-retreat.motion','low-settled-hook-exchange.motion','supported-forearm.motion','distant-pinned-wrist.motion','upper-rising-transport.motion','close-hook-endpoint-correction.motion','close-sparse-low-sway.motion','guard-launch-crescent.motion','cadence-stages.motion','bilateral-tuck.motion','rearward-pair.motion','upper-rearward.motion','split-step.motion','split-landing-arm.motion','full-geometry-admission.motion','abrupt-planted-scale.motion','close-horizontal-admission.motion','upper-pinned-hand-transport.motion','upper-static-palm.motion','prone-arm-transport.motion','supine-knee.motion','reclined-still-arm.motion','low-angle-prone-arm.motion','fast-prone-arm.motion','reacquired-outward-punch.motion','prone-release-arm.motion','close-short-visible-pulse.motion','full-tracking-return-pulse.motion','close-low-guard-lift-hook.motion','pinned-scale-association.motion','retracting-reacquisition.motion','paired-return.motion','ordinary-sparse.motion','trajectory-episodes.motion','return-trajectory-v95.motion','mid-cadence-side-v95.motion','row-balance-v96.motion','row-handle-v97.motion','ordinary-support.motion','supported-arm-transition.motion','elevated-support-knee.motion','far-guard-static-knee-v104.motion','short-knee-drive-v105.motion','hanging-overhead-v106.motion','frontal-straights-v106.motion','outward-circle-v107.motion','leg-balance-arm-v108.motion','long-leg-cardio-v109.motion','ordinary-arm-proto.motion','band-opening-proto.motion','reciprocal-balance-v112.motion','oblique-kick-v113.motion','ordinary-v114-proto','side-straight-v115.motion','profile-contact-v116.motion','band-press-v117.motion','trx-press-v118.motion','sparse-return-v119.motion','suspension-v120.motion','near-cadence-v121.motion','near-cadence-provenance-v122.motion','round-sweep-v122.motion','ordinary-v123.motion','close-full-crop-v124.motion','very-sparse-round-v125.motion','far-oblique-compact-v126.motion','rope-lunge-v127.motion','rope-cadence-v128.motion','phase-rope-uppercut-v129.motion','grid-rope-knee-v130.motion','lateral-lead-v131.motion','shuffle-sparse-lead-v132.motion','cross-shuffle-native-v133.motion','cross-crop-v134.motion','cross-crop-v135.motion','balance-v136.motion','close-subtype-v137.motion','skip-guard-v138.motion','reciprocal-cadence-v139.motion','first-visible-guard-v140.motion','reciprocal-low-arm-15hz-v140.motion','sparse-low-guard-v141.motion','close-wrap-v141.motion','low-angle-first-rise-v141.motion','rearward-hanging-cross-v141.motion','pinned-gap-v142.motion','prior-gap-border-v142.motion','lowres-downward-scale-v142.motion','elevated-transport-v142.motion','extended-rearward-lift-v142.motion','high-profile-pivot-v142.motion','grey-oblique-pad-v143.motion','green-compact-pad-v144.motion','uwiom-inverted-weak-v144.motion','low-placement-cross-v145.motion','uwiom-shelf-v146.motion','uwiom-ordinary-v146.motion','close-high-diagonal-v147.motion','close-depth-reacquire-v148.motion','inward-guard-cross-v149.motion','front-toe-drive-v150.motion','ordinary-gesture-v151.motion','seated-vertical-fold-v152.motion','sparse-side-lean-v153.motion','upper-pair-v154.motion','face-chest-v155.motion','early-side-balance-v156.motion','rear-turn-kick-v157.motion','monica-folded-gestures-v161.motion','kizami-turn-v162.motion','brompton-low-handle-v164.motion','alex-hinged-leg-v165.motion','wetsuit-cropped-turn-v166.motion'],
  'pose-lab': ['upper-capture-recovery.motion','pose-lab.motion','pose-calibration.motion','pose-frame-pump.motion','latest-pose-queue.motion','personal-motion.motion','projected-motion.motion','validation-collection.motion','pose-continuity.motion','primary-target.motion','pose-input-crop.motion'],
  'pose-continuous': ['pose-continuous.motion'],
  'pose-continuity': ['pose-continuity.motion','primary-target.motion'],
  'npc-pose': ['npc-pose.motion'],
  'beta-save': ['beta-save.motion', 'daily-habit.motion'],
  'body-random': ['body-random100.motion'],
  solo: ['adaptive-boss.motion', 'battle-journal.motion', 'reaction-drill.motion', 'battle-review.motion', 'reaction-focus.motion', 'camera-session.motion', 'camera-entry.motion','camera-entry-presentation.motion'],
  campaign: ['campaign.motion', 'health-campaign.motion', 'signatures.motion', 'combat-defense-clock.motion']
};
const suite = suites[process.argv[2]];
if (!suite) throw new Error('Unknown test suite');
await mkdir('node_modules/.cache/gie', { recursive: true });
for (const entry of suite) {
  const bundle = await rolldown({ input: `test/${entry}.ts`, platform: 'node', external: ['three'], plugins:[{name:'ignore-css-in-node-tests',load(id){if(id.endsWith('.css'))return {code:'export default {}',moduleType:'js'};}}] });
  const file = `node_modules/.cache/gie/${entry}.mjs`;
  await bundle.write({ file, format: 'esm' });
  await bundle.close();
  await import(pathToFileURL(resolve(file)).href);
}
