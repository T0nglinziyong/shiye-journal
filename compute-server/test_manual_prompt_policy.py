"""Regression checks for choosing a SAM mask from a manual box prompt."""

import sys
import unittest
from concurrent.futures import Future
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from manual_prompt_policy import (select_manual_prompt_mask,
                                  select_manual_prompt_prediction)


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

    def test_expanded_prompt_recovers_whole_object_missing_from_original_masks(self):
        original = np.zeros((3, 100, 100), dtype=np.uint8)
        original[:, 65:80, 40:60] = 1
        expanded = original.copy()
        expanded[2] = 0
        expanded[2, 31:74, 26:69] = 1
        calls = []

        def predict(*, box, multimask_output, return_logits):
            self.assertTrue(multimask_output and return_logits)
            calls.append(box.tolist())
            self.assertEqual(box.shape, (2, 4))
            return np.stack((original, expanded)), np.array([[.9, .8, .5], [.9, .8, .5]]), None

        mask, _, score = select_manual_prompt_prediction(
            predict, [25, 30, 70, 75],
            np.zeros((100, 100, 3), dtype=np.uint8), connected)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], [25, 30, 70, 75])
        self.assertEqual(calls[0][1], [23, 28, 72, 77])
        self.assertEqual(score, .5)
        self.assertEqual(int(mask.sum()), int(expanded[2].sum()))

    def test_good_fit_does_not_repeat_sam_inference(self):
        masks = np.zeros((3, 100, 100), dtype=np.uint8)
        masks[0, 10:90, 10:90] = 1
        calls = []

        def predict(**kwargs):
            calls.append(kwargs)
            self.assertEqual(kwargs['box'].shape, (2, 4))
            return np.stack((masks, masks)), np.array([[.9, .8, .7]]*2), None

        select_manual_prompt_prediction(predict, [10, 10, 90, 90],
                                        np.zeros((100, 100, 3), dtype=np.uint8),
                                        connected)
        self.assertEqual(len(calls), 1)

    def test_white_background_mask_is_inverted_only_inside_user_box(self):
        image = np.full((100, 100, 3), 255, dtype=np.uint8)
        image[25:75, 25:75] = 120
        masks = np.zeros((2, 100, 100), dtype=np.int8)
        masks[0, 65:75, 65:75] = 1
        masks[1] = 1
        masks[1, 25:75, 25:75] = -1

        def predict(**_):
            return np.stack((masks, masks)), np.array([[.9, .6]]*2), None

        result, logits, score = select_manual_prompt_prediction(
            predict, [20, 20, 80, 80], image, connected)
        self.assertEqual(int(result.sum()), 50*50)
        self.assertTrue(result[30, 30])
        self.assertFalse(result[10, 10])
        self.assertEqual(score, .5)
        self.assertGreater(logits[30, 30], 0)

    def test_centered_whole_grabcut_beats_confident_partial_sam(self):
        partial = np.zeros((100, 100), dtype=np.uint8)
        partial[40:62, 39:61] = 1
        masks = np.stack([partial, np.zeros_like(partial), np.zeros_like(partial)])
        carrier = np.zeros((100, 100), dtype=bool)
        carrier[13:87, 14:86] = True
        future = Future()
        future.set_result(carrier)

        def predict(**kwargs):
            self.assertEqual(kwargs['box'].shape, (2, 4))
            return np.stack((masks, masks)), np.full((2, 3), .99), None

        chosen, logits, score = select_manual_prompt_prediction(
            predict, [10, 10, 90, 90], np.zeros((100, 100, 3), dtype=np.uint8),
            connected, carrier_future=future)
        self.assertTrue(np.array_equal(chosen, carrier))
        self.assertIsNone(logits)
        self.assertEqual(score, .5)


if __name__ == "__main__":
    unittest.main()
