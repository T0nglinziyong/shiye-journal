import unittest

import numpy as np

import base64

from mask_alpha import pack_whole_mask, remove_isolated_noise, soft_mask_alpha, encode_mask_alpha, decode_mask_binary


class MaskAlphaTest(unittest.TestCase):
    def test_whole_packing_matches_full_page(self):
        mask = np.zeros((250, 400), dtype=bool)
        self.assertIsNone(pack_whole_mask(mask))
        mask[50:89, 39:109] = True
        mask[55:68, 61:92] = False
        mask[2, 1] = mask[-1, -1] = True
        mask[190:209, 178:201] = True
        for page in (mask, np.roll(mask, (-50, -39), (0, 1)), ~mask):
            cleaned = remove_isolated_noise(page)
            y, x = np.nonzero(cleaned)
            crop = cleaned[y.min():y.max()+1, x.min():x.max()+1]
            self.assertEqual(pack_whole_mask(page), {
                "bbox_xyxy": [x.min(), y.min(), x.max()+1, y.max()+1],
                "area": int(cleaned.sum()), "maskAlphaZlib": encode_mask_alpha(crop)})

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
