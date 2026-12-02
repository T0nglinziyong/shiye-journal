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
    from fastsam_hybrid import (_possible_composite_carrier, _proposals,
                                reconcile_sam_candidates, collapse_complete_sheets)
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


class FakeBoxes:
    def __init__(self, boxes):
        self.xyxy = FakeTensor(np.asarray(boxes))

    def __len__(self):
        return len(self.xyxy.array)


def result(*masks):
    return SimpleNamespace(
        masks=SimpleNamespace(data=FakeTensor(np.stack(masks))),
        boxes=SimpleNamespace(conf=FakeTensor(np.full(len(masks), .9))),
    )


class FastSamPolicyTests(unittest.TestCase):
    @staticmethod
    def item(shape, x0, y0, x1, y1, confidence=.9):
        mask = np.zeros(shape, dtype=bool)
        mask[y0:y1, x0:x1] = True
        return {"segmentation": mask, "bbox_xyxy": [x0, y0, x1, y1],
                "area": int(mask.sum()), "predicted_iou": confidence}

    def test_sam_replaces_only_matching_fast_mask_and_keeps_neighbour(self):
        shape = (160, 240)
        first = self.item(shape, 20, 20, 80, 80)
        neighbour = self.item(shape, 120, 20, 145, 45)
        refined = self.item(shape, 21, 21, 79, 79)
        items, children, replaced, added, large = reconcile_sam_candidates(
            [first, neighbour], [["first"], ["neighbour"]], [refined], 240, 160)
        self.assertEqual((replaced, added, large), (1, 0, 0))
        self.assertIs(items[0], refined)
        self.assertIs(items[1], neighbour)
        self.assertEqual(children, [["first"], ["neighbour"]])

    def test_box_precheck_covers_interior_carrier_with_eight_children(self):
        parent = [15, 15, 120, 120]
        children = [[20+(index%4)*22, 20+(index//4)*40,
                     35+(index%4)*22, 35+(index//4)*40]
                    for index in range(8)]
        prediction = SimpleNamespace(masks=object(), boxes=FakeBoxes([parent, *children]))
        self.assertTrue(_possible_composite_carrier(prediction, 240, 160))
        self.assertFalse(_possible_composite_carrier(
            SimpleNamespace(masks=object(), boxes=FakeBoxes([parent, *children[:7]])),
            240, 160))

    def test_large_sam_carrier_cannot_evict_contained_small_pieces(self):
        shape = (160, 240)
        left = self.item(shape, 20, 20, 65, 65)
        right = self.item(shape, 70, 20, 115, 65)
        lower = self.item(shape, 20, 70, 65, 115)
        carrier = self.item(shape, 15, 15, 120, 120, .99)
        items, _, replaced, added, large = reconcile_sam_candidates(
            [left, right, lower], [[], [], []], [carrier], 240, 160)
        self.assertEqual((replaced, added, large), (0, 0, 0))
        self.assertEqual(items, [left, right, lower])

    def test_sparse_fragments_become_one_large_card_with_split_sources(self):
        shape = (160, 240)
        top = self.item(shape, 20, 20, 100, 34)
        bottom = self.item(shape, 20, 100, 100, 114)
        card = self.item(shape, 15, 15, 110, 120, .99)
        items, children, replaced, added, large = reconcile_sam_candidates(
            [top, bottom], [[], []], [card], 240, 160)
        self.assertEqual((replaced, added, large), (0, 1, 1))
        self.assertEqual(items, [card])
        self.assertTrue(card["defer_split_sources"])
        self.assertEqual(len(children[0]), 2)

    def test_two_large_cards_remove_only_gap_bridge_and_clipped_edge(self):
        shape = (160, 240)
        bridge = self.item(shape, 90, 5, 140, 155)
        edge = self.item(shape, 110, 157, 140, 160)
        left = self.item(shape, 20, 20, 90, 145, .99)
        right = self.item(shape, 140, 20, 220, 145, .98)
        items, _, _, added, large = reconcile_sam_candidates(
            [bridge, edge], [[], []], [left, right], 240, 160)
        self.assertEqual((added, large), (2, 2))
        self.assertEqual(items, [left, right])

    def test_duplicate_large_sam_mask_preserves_split_sources(self):
        shape = (160, 240)
        fragment = self.item(shape, 20, 20, 85, 35)
        card = self.item(shape, 15, 15, 110, 120, .99)
        duplicate = self.item(shape, 16, 16, 109, 119, .95)
        items, children, replaced, added, large = reconcile_sam_candidates(
            [fragment], [[]], [card, duplicate], 240, 160)
        self.assertEqual((replaced, added, large), (0, 1, 1))
        self.assertEqual(items, [card])
        self.assertTrue(items[0]["defer_split_sources"])
        self.assertEqual(len(children[0]), 1)

    def test_sam_adds_spatially_new_piece(self):
        shape = (160, 240)
        first = self.item(shape, 20, 20, 70, 70)
        new = self.item(shape, 130, 80, 155, 105)
        items, children, replaced, added, large = reconcile_sam_candidates(
            [first], [["first"]], [new], 240, 160)
        self.assertEqual((replaced, added, large), (0, 1, 0))
        self.assertEqual(items, [first, new])
        self.assertEqual(children, [["first"], []])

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

    def test_two_complete_collage_sheets_keep_nested_pieces_as_split_sources(self):
        shape = (160, 240)
        left = self.item(shape, 20, 20, 90, 125)
        right = self.item(shape, 145, 20, 215, 125)
        pieces = [self.item(shape, start, y, start+18, y+24)
                  for start in (25, 150) for y in (27, 59, 91)]
        items, children, backgrounds = collapse_complete_sheets(
            pieces, [[] for _ in pieces],
            [left['segmentation'], right['segmentation']], [], 240, 160)
        self.assertEqual([item['bbox_xyxy'] for item in items],
                         [left['bbox_xyxy'], right['bbox_xyxy']])
        self.assertEqual([len(group) for group in children], [3, 3])
        self.assertTrue(all(item['defer_split_sources'] for item in items))
        self.assertEqual(backgrounds, [])

    def test_shared_backing_does_not_collapse_individual_pieces(self):
        shape = (160, 240)
        backing = self.item(shape, 20, 20, 215, 125)
        pieces = [self.item(shape, start, y, start+18, y+24)
                  for start in (25, 75, 150) for y in (27, 59, 91)]
        backgrounds = [backing['segmentation']]
        items, _, kept = collapse_complete_sheets(
            pieces, [[] for _ in pieces], backgrounds, [], 240, 160)
        self.assertIs(items, pieces)
        self.assertIs(kept, backgrounds)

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
