import runpy,unittest
module=runpy.run_path(str(__import__('pathlib').Path(__file__).with_name('score-positive-windows.py')))
compatible=module['compatible'];target_observed=module['target_observed'];target_frames=module['target_frames']
class SideWindows(unittest.TestCase):
 def test_side_families(self):
  for side,other in [('left','right'),('right','left')]:
   for kind in ('punch','hook','uppercut','slash'):
    self.assertTrue(compatible('arm_strike_'+side,{'name':kind+'_'+side}))
    self.assertFalse(compatible('arm_strike_'+side,{'name':kind+'_'+other}))
   for kind in ('stab','kick_'+side,'guard'):
    self.assertFalse(compatible('arm_strike_'+side,{'name':kind}))
 def test_knee_family_without_cross_credit(self):
  for side in ('left','right'):
   self.assertTrue(compatible('knee',{'name':'knee_'+side}))
   self.assertFalse(compatible('knee',{'name':'kick_'+side}))
   self.assertFalse(compatible('kick',{'name':'knee_'+side}))
   self.assertFalse(compatible('arm_strike',{'name':'knee_'+side}))
 def test_generic_backwards_compatible(self):
  self.assertTrue(compatible('arm_strike',{'name':'stab'}))
  self.assertTrue(compatible('arm_strike',{'name':'hook_right'}))
  self.assertFalse(compatible('arm_strike',{'name':'kick_right'}))
class SubjectAudit(unittest.TestCase):
 def test_identity_requires_observed_nose_and_both_shoulders(self):
  import copy
  box=[.60,.15,.84,.55]
  frame={'t':0,'joints':{n:{'raw':{'x':x,'y':y,'z':0},'confidence':.9} for n,x,y in [('nose',.71,.25),('left_shoulder',.74,.36),('right_shoulder',.68,.36)]}}
  self.assertTrue(target_observed(frame,box))
  for n in frame['joints']:
   for change in ('confidence','outside','missing','nan'):
    v=copy.deepcopy(frame)
    if change=='confidence':v['joints'][n]['confidence']=.2
    elif change=='outside':v['joints'][n]['raw']['x']=.35
    elif change=='nan':v['joints'][n]['raw']['x']=float('nan')
    else:del v['joints'][n]
    self.assertFalse(target_observed(v,box))
  with self.assertRaises(ValueError):target_observed(frame,[0,0,2,1])
  meta={'source_sha256':'source','model_sha256':'model','frame_timing':'source-pts'}
  trace={**meta,'records':[{'t':0}]}; raw={**meta,'frames':[frame]}
  self.assertEqual(target_frames(trace,raw,box),{0})
  for mut in ({'source_sha256':'other'},{'model_sha256':'other'},{'frame_timing':'explicit-cfr'},{'frames':[{**frame,'t':1}]},{'sampled_observations':{'step':2}}):
   with self.assertRaises(ValueError):target_frames(trace,{**raw,**mut},box)
if __name__=='__main__':unittest.main()
