"""Synthetic timestamp-only tests; no claim about real pose accuracy."""
import importlib.util
import pathlib
import unittest

p=pathlib.Path(__file__).with_name('audit-browser-pts.py')
spec=importlib.util.spec_from_file_location('audit_browser_pts',p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


class PresentPts(unittest.TestCase):
    def test_edit_list_origin(self):
        rows=m.match_presented_pts([27,60,94,127,160],[60,94,160])
        self.assertEqual([x['native_index'] for x in rows],[1,2,4])
        self.assertEqual([x['native_t_ms'] for x in rows],[33,67,133])
    def test_rounding_of_actual_samples(self):
        rows=m.match_presented_pts([33,100,166,233],[99,167,235])
        self.assertEqual([x['error_ms'] for x in rows],[-1,1,2])
        self.assertEqual([x['native_t_ms'] for x in rows],[67,133,200])
    def test_unmatched_is_not_invented(self):
        rows=m.match_presented_pts([27,60,94,127],[61,63,93,110,127])
        self.assertEqual([x['native_index'] for x in rows],[1,None,2,None,3])
        self.assertIsNone(rows[1]['native_t_ms'])
    def test_not_reusing_source_frame(self):
        rows=m.match_presented_pts([0,33,67],[32,34,67])
        self.assertEqual([x['native_index'] for x in rows],[1,None,2])
    def test_monotonic(self):
        for native,delivered in [([0,0,33],[0]),([0,33],[33,0]),([0,33],[33,33]),([],[])]:
            with self.assertRaises(ValueError):m.match_presented_pts(native,delivered)


if __name__=='__main__':unittest.main()
