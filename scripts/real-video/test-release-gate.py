"""Contract tests for the numeric release gate; no synthetic accuracy claims."""
from score import release_gate, release_lineage_evidence, raw_video_evidence, validate_independence, UPPER_ACTIONS, FULL_ACTIONS
from video_timing import cadence_summary
from copy import deepcopy
def row(profile,actions):
    return {'split':'validation','profile':profile,'scope':'all','groups':5,'negative_clips':20,'negative_participants':20,'negative_participant_pass_rate':.95,
            'negative_pass_rate':.95,'negative_ready_pass_rate':.95,'clips':60,'raw_video_clips':60,'verified_pts_clips':60,'verified_lineage_clips':60,'model_hashes':['a'*64],
            'micro':{'precision':.95,'recall':.95,'f1':.95},'macro_f1':.95,
            'by_action':{a:{'tp':95,'fn':5,'groups_with_expected':5,'precision':.95,'recall':.95,'f1':.95} for a in actions}}
assert not release_gate([])['event_gate_passed']
rows=[row('full',FULL_ACTIONS),row('upper',UPPER_ACTIONS)]
assert release_gate(rows)['event_gate_passed']
# Clip count and clip average cannot substitute for independent people.
rows[0]['negative_clips']=1000
rows[0]['negative_ready_pass_rate']=.999
rows[0]['negative_participants']=1
assert not release_gate(rows)['event_gate_passed']
rows[0]['negative_participants']=20
rows[0]['negative_participant_pass_rate']=.9
assert not release_gate(rows)['event_gate_passed']
rows[0]['negative_participant_pass_rate']=.95
assert release_gate(rows)['event_gate_passed']
del rows[0]['negative_participants']
assert not release_gate(rows)['event_gate_passed']
rows[0]['negative_participants']=20
rows[0]['model_hashes']=['a'*64,'b'*64]
assert not release_gate(rows)['event_gate_passed']
rows[0]['model_hashes']=['a'*64]
rows[0]['raw_video_clips']=59
assert not release_gate(rows)['event_gate_passed']
rows[0]['raw_video_clips']=60
rows[0]['negative_ready_pass_rate']=.8
assert not release_gate(rows)['event_gate_passed']
rows[0]['negative_ready_pass_rate']=.95
rows[1]['by_action']['hook_left']['recall']=.69
assert not release_gate(rows)['event_gate_passed']
del rows[1]['by_action']['hook_left']
assert not release_gate(rows)['event_gate_passed']
print('Release gate contract: absence, missing classes, low recall and landmark-only inputs cannot pass.')

# A verified encoded/input identity and an actual, intact source timeline
# are mandatory in addition to correct numeric event scores.
rows=[row('full',FULL_ACTIONS),row('upper',UPPER_ACTIONS)]
rows[0]['verified_pts_clips']=59
assert not release_gate(rows)['event_gate_passed']
trace={'source_sha256':'a'*64,'model_sha256':'b'*64,'variant':'original',
        **cadence_summary([0,33,66,150],'source-pts'),
        'records':[{'t':t} for t in [0,33,66,150]]}
assert raw_video_evidence(trace)
assert not raw_video_evidence({**trace,'variant':'display-aspect'})
# A freshly inferred pixel substream still changes physical sampling
# cadence. A valid child/model hash and source-PTS metadata do not make it
# an independent native-camera test.
assert not raw_video_evidence({**trace,'sampled_observations':{
    'kind':'actual-pixel-selection-before-fresh-model-inference','step':2,'offset':1,
    'parent_frame_count':8,'parent_video_sha256':'c'*64}})
for change in ({'source_sha256':None},{'model_sha256':'fake'},
               {'frame_timing':'explicit-cfr'},{'frame_count':5},
               {'sampled_observations':{'rate':10}},{'max_interval_ms':33}):
    assert not raw_video_evidence({**trace,**change}),change
bad=deepcopy(trace);bad['records'].pop(1)
assert not raw_video_evidence(bad)
bad=deepcopy(trace);bad['records'][1]['t']=0
assert not raw_video_evidence(bad)
c={'split':'validation','profile':'upper','group':'P1','trace':'clip.json'}
alias={**c,'group':'P2','trace':'alias.json'}
def must_reject(cases,traces):
    try:validate_independence(cases,traces)
    except ValueError:return
    raise AssertionError('accepted duplicate or leaked validation source')
must_reject([c,alias],[trace,{**trace,'model_sha256':'c'*64,'variant':'upper-crop'}])
must_reject([{**c,'split':'development'},{**alias,'profile':'full'}],[trace,trace])
must_reject([c,{**alias,'profile':'full'}],[trace,trace])
validate_independence([c,{**alias,'profile':'full','group':'P1'}],[trace,trace])
validate_independence([{**c,'split':'development'},{**alias,'split':'development'}],[trace,trace])
print('Release provenance: actual timeline, exact clip identity, no duplicate validation or cross-split source leakage.')

# Cropped/trimmed aliases with differing child hashes may not enlarge a holdout.
parent='d'*64
base={**c,'participant_id':'P1','source_recording_sha256':parent,'source_window_ms':[0,300],
      'subject_reviewed':True,'labels_reviewed':True}
child={**trace,'source_parent_sha256':parent}
assert release_lineage_evidence(base,child)
assert not release_lineage_evidence({**base,'subject_reviewed':False},child)
assert not release_lineage_evidence({**base,'source_recording_sha256':'e'*64},child)
assert not release_lineage_evidence({**base,'source_window_ms':[0,100]},child)
other={**base,'trace':'other.json','source_window_ms':[200,500]}
child2={**child,'source_sha256':'c'*64}
must_reject([base,other],[child,child2])
must_reject([{**base,'split':'development'},other],[child,child2])
validate_independence([base,{**other,'source_window_ms':[300,600]}],[child,child2])
validate_independence([base,{**other,'profile':'full'}],[child,child2])
rows=[row('full',FULL_ACTIONS),row('upper',UPPER_ACTIONS)]
rows[0]['verified_lineage_clips']=59
assert not release_gate(rows)['event_gate_passed']
print('Release lineage: reviewed subject, verified original recording, no cross-split or overlapping same-mode clip aliases.')
