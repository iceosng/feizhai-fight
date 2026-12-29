import runpy,unittest
compatible=runpy.run_path(str(__import__('pathlib').Path(__file__).with_name('score-positive-windows.py')))['compatible']
class SideWindows(unittest.TestCase):
 def test_side_families(self):
  for side,other in [('left','right'),('right','left')]:
   for kind in ('punch','hook','uppercut','slash'):
    self.assertTrue(compatible('arm_strike_'+side,{'name':kind+'_'+side}))
    self.assertFalse(compatible('arm_strike_'+side,{'name':kind+'_'+other}))
   for kind in ('stab','kick_'+side,'guard'):
    self.assertFalse(compatible('arm_strike_'+side,{'name':kind}))
 def test_generic_backwards_compatible(self):
  self.assertTrue(compatible('arm_strike',{'name':'stab'}))
  self.assertTrue(compatible('arm_strike',{'name':'hook_right'}))
  self.assertFalse(compatible('arm_strike',{'name':'kick_right'}))
if __name__=='__main__':unittest.main()
