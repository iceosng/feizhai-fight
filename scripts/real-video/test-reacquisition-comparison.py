import unittest,runpy
from pathlib import Path
compare=runpy.run_path(str(Path(__file__).with_name('compare-reacquisition.py')))['compare']
def fixture(states):
    return {'source_sha256':'s','model_sha256':'m','frame_timing':'source-pts','records':[
        {'t':i*20,'upperDiagnostic':{'arms':{'left':{'returnRequired':v},'right':{'returnRequired':False}}}} for i,v in enumerate(states)]}
class ReacquireTest(unittest.TestCase):
 def test_earlier(self):
  actual=compare(fixture([False,True,True,True,False]),fixture([False,True,True,False,False]))
  self.assertEqual(actual[0]['earlier_ms'],20)
 def test_unresolved(self):
  self.assertIsNone(compare(fixture([False,True,True]),fixture([False,True,False]))[0]['earlier_ms'])
 def test_reject_wrong_source_or_time(self):
  a,b=fixture([True,False]),fixture([True,False]);b['source_sha256']='other'
  with self.assertRaises(ValueError):compare(a,b)
  b=fixture([True,False]);b['records'][1]['t']=21
  with self.assertRaises(ValueError):compare(a,b)
if __name__=='__main__':unittest.main()
