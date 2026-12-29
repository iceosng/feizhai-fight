import unittest
from video_timing import display_geometry
class DisplayGeometryTests(unittest.TestCase):
    def test_pal_fixture(self):
        x=display_geometry(486,274,'548:729')
        self.assertEqual((x['display_width'],x['display_height']),(486,365))
    def test_square_and_wide(self):
        for w,h,sar,target in [(960,540,'1:1',(960,540)),(720,480,'8:9',(720,540)),(720,480,'4:3',(960,480))]:
            x=display_geometry(w,h,sar)
            self.assertEqual((x['display_width'],x['display_height']),target)
    def test_unknown_reject(self):
        for sar in ('N/A','0:1','1:0','10:1',None):
            with self.assertRaises(ValueError):display_geometry(486,274,sar)
        with self.assertRaises(ValueError):display_geometry(4000,4000,'2:1')
if __name__=='__main__':unittest.main()
