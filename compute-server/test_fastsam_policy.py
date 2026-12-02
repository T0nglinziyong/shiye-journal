"""FastSAM selection must choose observed materials, never invent paper pixels."""

import unittest
from types import SimpleNamespace
from pathlib import Path
import os
import sys

import numpy as np
from carrier_policy import page_edge_artifact

sam_root = Path(os.environ.get("SHIYE_SAM_ROOT", Path(__file__).resolve().parents[2] / "sam2.1-local"))
if sam_root.exists():
    sys.path.insert(0, str(sam_root))
try:
    from fastsam_hybrid import (_clean_isolated_noise, _prefer_regular_overlaps,
                                _proposals)
except ModuleNotFoundError as error:
    if error.name in ("proposal_policy", "ultralytics", "torch", "cv2"):
        raise unittest.SkipTest(f"FastSAM runtime unavailable: {error.name}") from error
    raise


def candidate(mask, confidence=.8):
    ys, xs = np.nonzero(mask)
    box = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
    return {"segmentation": mask, "bbox_xyxy": box, "bbox": [box[0], box[1],
            box[2]-box[0], box[3]-box[1]], "area": int(mask.sum()),
            "predicted_iou": confidence}


class FakeTensor:
    def __init__(self, array):
        self.array = array

    def cpu(self):
        return self

    def numpy(self):
        return self.array


class FastSamPolicyTests(unittest.TestCase):
    def test_large_page_corner_leak_does_not_hide_nested_material(self):
        shape = (200, 300)
        backing = np.zeros(shape, dtype=bool)
        backing[:175, :185] = True
        card = np.zeros(shape, dtype=bool)
        card[35:160, 40:165] = True
        masks = np.stack([backing, card])
        result = SimpleNamespace(masks=SimpleNamespace(data=FakeTensor(masks)),
                                 boxes=SimpleNamespace(conf=FakeTensor(np.array([.95, .7]))))
        image = np.full((*shape, 3), 245, dtype=np.uint8)
        selected, backgrounds, _ = _proposals(result, image)
        self.assertEqual(len(backgrounds), 0)
        self.assertEqual(len(selected), 1)
        self.assertTrue(np.array_equal(selected[0]["segmentation"], card))

    def test_right_corner_leak_is_rejected_but_interior_sheet_remains(self):
        shape = (200, 300)
        backing = np.zeros(shape, dtype=bool)
        backing[:190, 115:] = True
        sheet = np.zeros(shape, dtype=bool)
        sheet[35:145, 50:245] = True
        self.assertTrue(page_edge_artifact(candidate(backing), 300, 200))
        self.assertFalse(page_edge_artifact(candidate(sheet), 300, 200))

    def test_only_tiny_islands_are_removed(self):
        mask = np.zeros((100, 100), dtype=bool)
        mask[20:60, 20:60] = True
        mask[2:4, 2:4] = True
        cleaned = _clean_isolated_noise(mask)
        self.assertEqual(int(cleaned.sum()), 1600)
        self.assertFalse(np.any(cleaned & ~mask))
        mask[70:90, 70:90] = True
        self.assertIsNone(_clean_isolated_noise(mask))

    def test_near_duplicate_keeps_complete_regular_model_mask(self):
        full = np.zeros((100, 100), dtype=bool)
        full[20:60, 20:60] = True
        ragged = full.copy()
        ragged[20:27, 20:60] = False
        kept = _prefer_regular_overlaps([candidate(ragged, .95), candidate(full, .65)])
        self.assertEqual(len(kept), 1)
        self.assertTrue(np.array_equal(kept[0]["segmentation"], full))

    def test_two_large_sheets_survive_and_inverse_background_does_not(self):
        shape = (140, 200)
        left = np.zeros(shape, dtype=bool)
        left[18:125, 16:72] = True
        right = np.zeros(shape, dtype=bool)
        right[9:129, 94:193] = True
        inverse = np.zeros(shape, dtype=bool)
        inverse[1:135, 1:199] = True
        inverse[left | right] = False
        tiny = np.zeros(shape, dtype=bool)
        tiny[2:5, 2:5] = True
        masks = np.stack([inverse, left, right, tiny])
        result = SimpleNamespace(masks=SimpleNamespace(data=FakeTensor(masks)),
                                 boxes=SimpleNamespace(conf=FakeTensor(np.array([.9, .7, .6, .95]))))
        image = np.full((*shape, 3), 245, dtype=np.uint8)
        selected, backgrounds, _ = _proposals(result, image)
        self.assertEqual(len(backgrounds), 0)
        self.assertEqual(len(selected), 2)
        self.assertTrue(any(np.array_equal(item["segmentation"], left) for item in selected))
        self.assertTrue(any(np.array_equal(item["segmentation"], right) for item in selected))


if __name__ == "__main__":
    unittest.main()
