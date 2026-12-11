import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mask_refinement_policy import refine_from_rough_mask


class MaskRefinementPolicyTest(unittest.TestCase):
    def test_dense_mask_prompt_and_closest_candidate(self):
        rough = np.zeros((100, 100), dtype=np.uint8)
        rough[20:80, 20:80] = 255
        masks = np.full((2, 100, 100), -3, dtype=np.float32)
        masks[0, 30:60, 30:60] = 3
        masks[1, 19:81, 19:81] = 3
        called = []

        def predict(**options):
            called.append(options)
            return masks, np.array([.99, .65]), None

        chosen, _, score = refine_from_rough_mask(predict, rough, [15, 15, 85, 85])
        self.assertEqual(len(called), 1)
        self.assertEqual(called[0]['mask_input'].shape, (1, 256, 256))
        self.assertEqual(called[0]['mask_input'].dtype, np.float32)
        self.assertEqual(int(chosen.sum()), 62 * 62)
        self.assertEqual(score, .65)

    def test_unrelated_prediction_is_rejected(self):
        rough = np.zeros((100, 100), dtype=np.uint8)
        rough[10:40, 10:40] = 255
        masks = np.full((1, 100, 100), -3, dtype=np.float32)
        masks[0, 60:90, 60:90] = 3
        with self.assertRaisesRegex(ValueError, 'close to the painted mask'):
            refine_from_rough_mask(lambda **_: (masks, np.array([.99]), None),
                                   rough, [5, 5, 95, 95])

    def test_full_rectangular_material_is_valid(self):
        rough = np.full((64, 64), 255, dtype=np.uint8)
        logits = np.full((1, 64, 64), 4, dtype=np.float32)
        chosen, _, _ = refine_from_rough_mask(
            lambda **_: (logits, np.array([.8]), None), rough, [0, 0, 64, 64])
        self.assertEqual(int(chosen.sum()), 64 * 64)


if __name__ == '__main__':
    unittest.main()
