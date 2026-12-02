"""Regression checks for the FastSAM proposal and SAM2 refinement policy."""

import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sam_root = Path(os.environ.get("SHIYE_SAM_ROOT", Path(__file__).resolve().parents[2] / "sam2.1-local"))
if sam_root.exists():
    sys.path.insert(0, str(sam_root))
try:
    from fastsam_hybrid import _proposals
except ModuleNotFoundError as error:
    if error.name in ("proposal_policy", "ultralytics", "torch", "cv2", "sam2"):
        raise unittest.SkipTest(f"FastSAM runtime unavailable: {error.name}") from error
    raise


class FakeTensor:
    def __init__(self, array):
        self.array = array

    def cpu(self):
        return self

    def numpy(self):
        return self.array


def result(*masks):
    return SimpleNamespace(
        masks=SimpleNamespace(data=FakeTensor(np.stack(masks))),
        boxes=SimpleNamespace(conf=FakeTensor(np.full(len(masks), .9))),
    )


class FastSamPolicyTests(unittest.TestCase):
    def test_separate_cards_are_not_deduplicated(self):
        shape = (160, 240)
        left = np.zeros(shape, dtype=bool)
        right = np.zeros(shape, dtype=bool)
        left[25:125, 20:90] = True
        right[25:125, 145:215] = True
        selected, _, _ = _proposals(result(left, right),
                                    np.zeros((*shape, 3), dtype=np.uint8))
        self.assertEqual(len(selected), 2)
        self.assertTrue(any(np.array_equal(item["segmentation"], left) for item in selected))
        self.assertTrue(any(np.array_equal(item["segmentation"], right) for item in selected))

    def test_fast_proposals_never_add_pixels(self):
        shape = (160, 240)
        first = np.zeros(shape, dtype=bool)
        second = np.zeros(shape, dtype=bool)
        first[25:125, 20:90] = True
        second[25:125, 145:215] = True
        selected, _, _ = _proposals(result(first, second),
                                    np.zeros((*shape, 3), dtype=np.uint8))
        observed = first | second
        for item in selected:
            self.assertFalse(np.any(item["segmentation"] & ~observed))


if __name__ == "__main__":
    unittest.main()
