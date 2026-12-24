import base64
from concurrent.futures import ThreadPoolExecutor
import unittest
import zlib

import cv2
import numpy as np

from mask_alpha import pack_whole_mask
from smart_contour import adjust_sides, fill_enclosed, finish_page, restore_apertures


class SmartContourTest(unittest.TestCase):
    def test_fill_enclosed_preserves_open_and_diagonal_cuts(self):
        alpha = np.full((20, 20), 255, np.uint8)
        np.fill_diagonal(alpha, 0)
        alpha[3:8, 12:16] = 0
        out = fill_enclosed(alpha)
        self.assertEqual(out[4, 13], 255)
        self.assertEqual(alpha[4, 13], 0)
        self.assertTrue((np.diag(out) == 0).all())

    def test_soft_single_pixel_rim_seals_hole(self):
        mask = np.zeros((180, 180), bool)
        mask[15:165, 15:165] = True
        mask[16:164, 16:164] = False
        item = pack_whole_mask(mask)
        with ThreadPoolExecutor(1) as pool:
            finish_page(np.full((180, 180, 3), 240, np.uint8), [item], pool)
        self.assertEqual(item['contourArea'], 150 * 150)

    def test_torn_side_is_preserved_and_opposite_side_can_move(self):
        image = np.full((180, 240, 3), 255, np.uint8)
        mask = np.zeros(image.shape[:2], np.uint8)
        for y in range(140):
            left = round(4+4*np.sin(y/7))
            image[y+20, 20+left:220] = 64
            mask[y+20, 20+left:220] = 1
        mask[71:105, 91:122] = 0
        mask[75:85, 214:220] = 0
        out = adjust_sides(image, mask)
        self.assertEqual(out[82, 105], 0)
        self.assertEqual(out[80, 214], 1)
        self.assertEqual(out[80, 219], 0)
        np.testing.assert_array_equal(out[21:159, :32], mask[21:159, :32])
        self.assertLessEqual(np.count_nonzero(mask[:, :32] != out[:, :32]), 2)

    def test_binder_holes_need_a_supported_pattern_near_an_edge(self):
        mask = np.zeros((320, 260), np.uint8)
        mask[30:290, 30:230] = 1
        for x, expected in [(42, 5), (130, 0)]:
            image = np.full((*mask.shape, 3), 242, np.uint8)
            image[mask > 0] = [220, 150, 184]
            for y in range(65, 266, 50):
                cv2.circle(image, (x, y), 7, (60, 60, 60), -1)
                cv2.circle(image, (x, y), 6, (242, 242, 242), -1)
            out, count = restore_apertures(image, mask, 2.)
            self.assertEqual(count, expected)
            self.assertEqual(out[65, x], int(not expected))

    def test_aperture_sampling_is_clipped_to_bottom_and_right(self):
        from unittest.mock import patch
        for r, y in [(12, 201), (13, 200)]:
            mask = np.zeros((220, 320), np.uint8)
            mask[22:218, 28:292] = 1
            image = np.full((220, 320, 3), 242, np.uint8)
            image[mask > 0] = [220, 150, 184]
            for x in [70, 130, 190, 250]:
                cv2.circle(image, (x, y), r, (40, 40, 40), -1)
                cv2.circle(image, (x, y), r-1, (242, 242, 242), -1)
            for transposed in [False, True]:
                point = [y, 70, r] if transposed else [70, y, r]
                with patch.object(cv2, "HoughCircles", return_value=np.array([[point]])):
                    out, count = restore_apertures(image.transpose(1, 0, 2) if transposed else image,
                                                   mask.T if transposed else mask, 3.5)
                self.assertEqual(count, 0)
                np.testing.assert_array_equal(out, mask.T if transposed else mask)

    def test_raw_deskew_for_oblong_card_only(self):
        mask = np.zeros((230, 300), np.uint8)
        cv2.fillConvexPoly(mask, cv2.boxPoints(((150, 115), (180, 80), 12)).astype(np.int32), 1)
        card = pack_whole_mask(mask > 0)
        cv2.circle(mask, (150, 115), 106, 1, -1)
        circle = pack_whole_mask(mask > 0)
        with ThreadPoolExecutor(1) as pool:
            finish_page(np.zeros((230, 300, 3), np.uint8), [card, circle], pool, digital=True)
        self.assertAlmostEqual(card['rawDeskew'], -12, delta=1)
        self.assertNotIn('rawDeskew', circle)

    def test_variants_are_reversible_and_keep_order(self):
        image = np.full((320, 480, 3), 240, np.uint8)
        mask = np.zeros(image.shape[:2], bool)
        mask[20:180, 40:210] = True
        mask[52:120, 114:149] = False
        items = [pack_whole_mask(mask), pack_whole_mask(np.roll(mask, 200, axis=1))]
        originals = [dict(item) for item in items]
        with ThreadPoolExecutor(2) as pool:
            finish_page(image, items, pool)
        for item, raw in zip(items, originals):
            self.assertEqual({k:item[k] for k in raw}, raw)
            self.assertEqual(len(item['contourBox']), 6)
            def decode(key):
                return np.frombuffer(zlib.decompress(base64.b64decode(item[key])), np.uint8)
            original = decode('maskAlphaZlib')
            optimized = original ^ decode('contourDelta')
            self.assertEqual((optimized >= 128).sum(), item['contourArea'])
            self.assertTrue((optimized >= 128).all())
            self.assertTrue((original < 128).any())
        with ThreadPoolExecutor(1) as pool:
            finish_page(image, originals, pool, digital=True)
        self.assertTrue(all('contourDelta' not in v for v in originals))
