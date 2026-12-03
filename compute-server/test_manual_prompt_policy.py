"""Regression checks for choosing a SAM mask from a manual box prompt."""

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from manual_prompt_policy import select_manual_prompt_mask


def connected(mask):
    return mask, int(mask.sum()), 1.0


class ManualPromptPolicyTest(unittest.TestCase):
    def test_whole_material_beats_higher_confidence_small_detail(self):
        masks = np.zeros((3, 1024, 724), dtype=np.uint8)
        masks[0, 941:1003, 248:350] = 1
        masks[1, 928:1006, 156:352] = 1
        masks[2, 608:1024, 48:403] = 1
        chosen, index = select_manual_prompt_mask(
            masks, [.744, .770, .555], [64, 599, 397, 1024], connected)
        self.assertEqual(index, 2)
        self.assertEqual(int(chosen.sum()), int(masks[2].sum()))

    def test_confidence_breaks_equal_fit_tie(self):
        masks = np.zeros((2, 100, 100), dtype=np.uint8)
        masks[:, 10:90, 10:90] = 1
        _, index = select_manual_prompt_mask(
            masks, [.7, .8], [10, 10, 90, 90], connected)
        self.assertEqual(index, 1)

    def test_empty_masks_fail_instead_of_returning_an_unrelated_box(self):
        masks = np.zeros((2, 100, 100), dtype=np.uint8)
        with self.assertRaisesRegex(ValueError, "did not find"):
            select_manual_prompt_mask(masks, [.7, .8], [10, 10, 90, 90], connected)


if __name__ == "__main__":
    unittest.main()
