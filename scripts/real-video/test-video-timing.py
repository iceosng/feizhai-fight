"""Dependency-free checks for frame timeline validation. Run directly."""
import unittest
import shutil
import subprocess
import tempfile
from pathlib import Path
from video_timing import normalize_pts,cadence_summary,probe_pts


class VideoTimingTest(unittest.TestCase):
    def test_nonzero_start_and_irregular_gaps(self):
        t=normalize_pts(['2.0000','2.0400','2.1230','2.1890','2.2730'])
        self.assertEqual(t,[0,40,123,189,273])
        self.assertEqual(cadence_summary(t,'source-pts'),{
            'frame_timing':'source-pts','frame_count':5,
            'median_interval_ms':74.5,'min_interval_ms':40,'max_interval_ms':84})
    def test_invalid_or_duplicate_pts(self):
        for bad in ([], ['0','0'],['0','nan'],['.2','.1'],['0','.0001']):
            with self.subTest(bad=bad),self.assertRaises(ValueError):
                normalize_pts(bad)
    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'FFmpeg tools unavailable')
    def test_real_vfr_container_preserves_each_observation(self):
        with tempfile.TemporaryDirectory() as work:
            clip=Path(work)/'vfr.mp4'
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','lavfi','-i',
                            'testsrc2=size=64x64:rate=25:duration=0.5',
                            '-vf',"select='eq(n,0)+eq(n,2)+eq(n,5)+eq(n,6)+eq(n,10)'",
                            '-fps_mode','passthrough','-c:v','libx264','-threads','1',str(clip)],
                           check=True,timeout=30)
            self.assertEqual(probe_pts(clip),[0,80,200,240,400])

    def test_one_frame_is_distinct_not_a_fabricated_sequence(self):
        self.assertEqual(normalize_pts(['8.0']),[0])
        self.assertIsNone(cadence_summary([0],'source-pts')['median_interval_ms'])


if __name__=='__main__':
    unittest.main()
