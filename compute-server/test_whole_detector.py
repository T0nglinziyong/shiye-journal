import unittest
import numpy as np
from whole_detector import segment_prompts, select


class Predictor:
    def __init__(self):
        self.images = 0
        self.prompts = []
        self.reset = False

    def set_image(self, page):
        self.images += 1

    def predict(self, box, **options):
        self.prompts.append(box.copy())
        logits = np.full((len(box), 1, 100, 100), -5., dtype=np.float32)
        logits[:, :, 20:70, 20:70] = 5
        logits[:, :, 41:45, 41:45] = -5
        quality = .1 if len(self.prompts) == 1 else .95
        return logits, np.full(len(box), quality), np.full((len(box), 256, 256), 3.)

    def reset_predictor(self):
        self.reset = True


class WholeTest(unittest.TestCase):
    def test_retry_reuses_encoding_preserves_holes_and_skips_low_confidence(self):
        page = np.zeros((100, 100, 3), np.uint8)
        predictor = Predictor()
        prompts = np.array([[20, 20, 70, 70, .8], [0, 0, 40, 40, .2]])
        masks = segment_prompts(predictor, page, prompts)
        self.assertEqual(len(masks), 1)
        self.assertEqual(int(masks[0].sum()), 2500 - 16)
        self.assertEqual(predictor.images, 1)
        self.assertTrue(predictor.reset)
        np.testing.assert_allclose(predictor.prompts[1], [[18, 18, 72, 72]])

    def test_optional_child_decode_keeps_page_embedding_until_split_worker_finishes(self):
        predictor = Predictor()
        page = np.zeros((100, 100, 3), np.uint8)
        masks = segment_prompts(predictor, page, np.array([[20, 20, 70, 70, .8]]), retain=True)
        self.assertEqual(len(masks), 1)
        self.assertEqual(predictor.images, 1)
        self.assertFalse(predictor.reset)

    def test_independent_and_duplicate_masks(self):
        a = np.zeros((100, 100), np.uint8)
        a[5:45, 5:45] = 1
        b = np.roll(a, 40, axis=0)
        masks = [a, a.copy(), b, np.ones_like(a)]
        self.assertEqual(select(masks, np.array([.8, .75, .7, .2]), a.shape), [0, 2])

    def test_empty_and_failure_never_return_rectangles(self):
        p = Predictor()
        page = np.zeros((100, 100, 3), np.uint8)
        self.assertEqual(segment_prompts(p, page, []), [])
        self.assertEqual(p.images, 0)
        p.predict = lambda **kwargs: 1 / 0
        with self.assertRaises(ZeroDivisionError):
            segment_prompts(p, page, np.array([[0, 0, 42, 42, .95]]))
        self.assertTrue(p.reset)
