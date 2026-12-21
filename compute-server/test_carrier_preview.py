import base64
import copy
import unittest
import zlib
import numpy as np
from carrier_preview import contrast_prompts, crop_parent, select_children, _alpha


def encoded(a):
    return base64.b64encode(zlib.compress(a.tobytes())).decode()


class CarrierTest(unittest.TestCase):
    def test_selection_is_local_immutable_and_clips_holes_and_soft_edges(self):
        im = np.zeros((96, 128, 3), np.uint8)
        original = np.full((64, 100), 255, np.uint8)
        original[16:30, 20:26] = 0
        original[:, 5:7] = 132
        delta = np.zeros_like(original)
        delta[35:40, 80:95] = 255
        item = dict(bbox_xyxy=[10, 15, 110, 79], maskAlphaZlib=encoded(original), contourDelta=encoded(delta))
        doc = dict(version=2, width=128, height=96, objects=[{}, item, {}])
        frozen = copy.deepcopy(doc)
        frame, alpha, offset = crop_parent(im, doc, 1)
        self.assertTrue((frame[alpha < 128] == 230).all())
        self.assertTrue((crop_parent(im, doc, 1, False)[1] == original).all())
        masks = np.zeros((4, 64, 100), np.uint8)
        masks[0, 5:60, :52] = 1
        masks[1, 5:60, 50:] = 1
        masks[2, 8:17, 9:20] = 1
        masks[3] = 1
        out = select_children(masks, [.85, .94, .98, .4], alpha, offset)
        self.assertEqual(len(out), 2)
        seen = np.zeros_like(original, dtype=bool)
        for obj in out:
            x, y, r, b = obj['bbox_xyxy']
            roi = np.s_[y-15:b-15, x-10:r-10]
            child = _alpha(obj['maskAlphaZlib'], (b-y, r-x))
            self.assertTrue((child <= alpha[roi]).all())
            self.assertFalse(np.any(seen[roi] & (child > 0)))
            seen[roi] |= child > 0
        self.assertEqual(doc, frozen)
        self.assertFalse(im.any())

    def test_ink_proposals_survive_enclosing_decoration(self):
        image = np.full((100, 100, 3), 240, np.uint8)
        image[[1, 98], :] = 0
        image[:, [1, 98]] = 0
        image[20:40, 20:40] = 20
        image[60:80, 60:80] = 20
        boxes = contrast_prompts(image, np.full((100, 100), 255, np.uint8))
        self.assertEqual(len(boxes), 2)

    def test_no_parent_or_inconclusive_does_not_replace_page(self):
        a = np.full((60, 50), 255, np.uint8)
        self.assertEqual(select_children([a], [1.], a, (0, 0)), [])
        self.assertEqual(select_children([np.tri(*a.shape)], [.91], a, (0, 0)), [])
        with self.assertRaises(ValueError):
            crop_parent(a, dict(parentIndex=1, children=[]), 0)
        with self.assertRaises(ValueError):
            _alpha(encoded(a), (10, 20))


if __name__ == '__main__':
    unittest.main()
