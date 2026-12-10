"""Regression tests for user-drawn whole-carrier boxes."""

import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sam_root = Path(__file__).resolve().parents[2] / "sam2.1-local"
if sam_root.exists():
    sys.path.insert(0, str(sam_root))

from manual_carrier import prefer_whole_carrier, whole_carrier_in_manual_box


class ManualCarrierTests(unittest.TestCase):
    def test_printed_sheet_beats_inner_sam_proposal(self):
        image = np.full((240, 300, 3), (183, 185, 190), np.uint8)
        image[40:195, 43:253] = (184, 163, 117)
        for y in range(55, 190, 32):
            for x in range(55, 245, 38):
                cv2.circle(image, (x, y), 9, (45, 42, 35), -1)
        sam_mask = np.zeros((240, 300), dtype=bool)
        sam_mask[65:180, 80:205] = True
        mask, recovered = prefer_whole_carrier(
            image, (39, 36, 257, 199), sam_mask)
        self.assertTrue(recovered)
        self.assertTrue(mask[45, 50])
        self.assertTrue(mask[188, 245])
        self.assertFalse(mask[15, 15])

    def test_irregular_material_keeps_sam_selection(self):
        image = np.full((240, 300, 3), 205, np.uint8)
        cv2.circle(image, (150, 120), 65, (40, 70, 220), -1)
        sam_mask = np.zeros((240, 300), dtype=np.uint8)
        cv2.circle(sam_mask, (150, 120), 65, 1, -1)
        mask, recovered = prefer_whole_carrier(
            image, (75, 45, 225, 195), sam_mask.astype(bool))
        self.assertFalse(recovered)
        self.assertTrue(mask[150, 150])
        self.assertFalse(mask[50, 75])

    def test_loose_box_around_rectangular_group_recovers_carrier(self):
        image = np.full((240, 300, 3), (210, 211, 212), np.uint8)
        image[40:195, 43:253] = (175, 152, 112)
        sam_mask = np.zeros((240, 300), dtype=bool)
        sam_mask[70:165, 100:195] = True
        mask, recovered = prefer_whole_carrier(
            image, (20, 25, 275, 210), sam_mask)
        self.assertTrue(recovered)
        self.assertTrue(mask[45, 50])
        self.assertTrue(mask[188, 245])

    def test_blank_and_edge_boxes_have_no_carrier(self):
        image = np.full((240, 300, 3), 200, np.uint8)
        self.assertIsNone(whole_carrier_in_manual_box(image, (40, 40, 260, 200)))
        image[40:195, 43:253] = (184, 163, 117)
        self.assertIsNone(whole_carrier_in_manual_box(image, (0, 0, 270, 220)))


if __name__ == "__main__":
    unittest.main()
