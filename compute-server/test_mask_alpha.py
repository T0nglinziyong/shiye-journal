import unittest

import numpy as np

import base64

from mask_alpha import soft_mask_alpha, encode_mask_alpha, decode_mask_binary


class MaskAlphaTest(unittest.TestCase):
    def test_compact_alpha_decodes_for_orientation(self):
        mask = np.zeros((9, 11), dtype=bool)
        mask[2:8, 1:9] = True
        mask[4:6, 4:7] = False
        encoded = {"maskAlphaZlib": encode_mask_alpha(mask)}
        self.assertTrue(np.array_equal(decode_mask_binary(encoded, 9, 11), mask))

    def test_legacy_bits_still_decode_for_orientation(self):
        mask = np.zeros((5, 7), dtype=bool)
        mask[1:4, 2:6] = True
        encoded = {"maskBits": base64.b64encode(
            np.packbits(mask.ravel(), bitorder="little").tobytes()).decode()}
        self.assertTrue(np.array_equal(decode_mask_binary(encoded, 5, 7), mask))

    def test_logits_only_change_the_boundary(self):
        mask = np.zeros((20, 20), dtype=bool)
        mask[3:17, 3:17] = True
        mask[8:12, 8:12] = False
        logits = np.where(mask, .2, -.2).astype(np.float32)
        alpha = soft_mask_alpha(mask, logits)
        self.assertEqual(alpha[5, 5], 255)
        self.assertEqual(alpha[9, 9], 0)
        self.assertTrue(np.any((alpha > 0) & (alpha < 255)))
        self.assertTrue(np.array_equal(alpha >= 128, mask))


if __name__ == '__main__':
    unittest.main()
