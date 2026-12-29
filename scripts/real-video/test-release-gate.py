"""Contract tests for the numeric release gate; no synthetic accuracy claims."""
from score import release_gate, UPPER_ACTIONS, FULL_ACTIONS
def row(profile,actions):
    return {'split':'validation','profile':profile,'scope':'all','groups':5,'negative_clips':20,
            'negative_pass_rate':.95,'negative_ready_pass_rate':.95,'clips':60,'raw_video_clips':60,
            'micro':{'precision':.95,'recall':.95,'f1':.95},'macro_f1':.95,
            'by_action':{a:{'tp':95,'fn':5,'groups_with_expected':5,'precision':.95,'recall':.95,'f1':.95} for a in actions}}
assert not release_gate([])['event_gate_passed']
rows=[row('full',FULL_ACTIONS),row('upper',UPPER_ACTIONS)]
assert release_gate(rows)['event_gate_passed']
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
