"""Color evidence must distinguish grayscale-identical materials."""
import importlib.util
import unittest
from pathlib import Path

import cv2
import numpy as np


spec = importlib.util.spec_from_file_location(
    'journal_match', Path(__file__).with_name('match-journal-materials.py'))
matcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(matcher)


class LocatedColorTest(unittest.TestCase):
    def test_chroma_separates_same_luminance_and_ignores_lighting(self):
        quad = [[0, 0], [127, 0], [127, 127], [0, 127]]
        feature = {'summary': {'labMedian': [150, 180, 150],
                               'alphaOccupancy': [1] * 64}}
        for lightness in (150, 175):
            lab = np.full((128, 128, 3), [lightness, 180, 150], np.uint8)
            page = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
            self.assertLess(matcher.located_color_distance(feature, page, quad), 8)
        different = cv2.cvtColor(
            np.full((128, 128, 3), [150, 100, 100], np.uint8),
            cv2.COLOR_LAB2BGR)
        self.assertGreater(matcher.located_color_distance(feature, different, quad), 45)


if __name__ == '__main__':
    unittest.main()
