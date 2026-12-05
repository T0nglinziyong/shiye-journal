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
                                reconcile_sam_candidates, collapse_complete_sheets,
                                _carrier_prompt_boxes, _complete_sheet_candidate,
                                inverted_sam_carriers, physical_split_sources)
    from mask_alpha import remove_isolated_noise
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
            [left['segmentation'], right['segmentation']],
            [left, right], 240, 160)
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

    def test_single_complete_sheet_preserves_unrelated_material(self):
        shape = (160, 240)
        sheet = self.item(shape, 20, 20, 90, 125)
        pieces = [self.item(shape, 25, y, 43, y+24)
                  for y in (27, 59, 91)]
        outside = self.item(shape, 160, 35, 195, 90)
        items, children, backgrounds = collapse_complete_sheets(
            [*pieces, outside], [[] for _ in range(4)],
            [sheet['segmentation']], [sheet], 240, 160)
        self.assertEqual([item['bbox_xyxy'] for item in items],
                         [sheet['bbox_xyxy'], outside['bbox_xyxy']])
        self.assertEqual([len(group) for group in children], [3, 0])
        self.assertEqual(backgrounds, [])

    def test_complete_sheet_near_paper_edge_absorbs_printed_detail(self):
        shape = (160, 240)
        sheet = self.item(shape, 120, 20, 237, 135)
        detail = self.item(shape, 145, 40, 175, 67)
        self.assertTrue(_complete_sheet_candidate(sheet, 240, 160))
        items, children, _ = collapse_complete_sheets(
            [sheet, detail], [[detail['segmentation']], []], [],
            [sheet], 240, 160)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['bbox_xyxy'], sheet['bbox_xyxy'])
        self.assertEqual(len(children[0]), 2)

    def test_sam_sheet_with_one_contained_material_is_not_a_carrier(self):
        shape = (160, 240)
        sheet = self.item(shape, 120, 20, 237, 135)
        part = self.item(shape, 145, 40, 175, 67)
        items, children, _ = collapse_complete_sheets(
            [part], [[]], [], [sheet], 240, 160)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['bbox_xyxy'], part['bbox_xyxy'])
        self.assertEqual(children, [[]])

    def test_sam_sheet_with_nested_materials_is_a_carrier(self):
        shape = (160, 240)
        sheet = self.item(shape, 120, 20, 237, 135)
        pieces = [self.item(shape, 135 + 12 * i, 40, 143 + 12 * i, 60)
                  for i in range(2)]
        items, children, _ = collapse_complete_sheets(
            [sheet], [[piece['segmentation'] for piece in pieces]], [],
            [sheet], 240, 160)
        self.assertEqual(items[0]['bbox_xyxy'], sheet['bbox_xyxy'])
        self.assertEqual(len(children[0][0]['subregions']), 2)

    def test_three_complete_sheets_are_not_limited_to_two(self):
        shape = (160, 360)
        sheets = [self.item(shape, x, 20, x+80, 140)
                  for x in (20, 140, 260)]
        pieces = [self.item(shape, x+5, y, x+25, y+25)
                  for x in (20, 140, 260) for y in (28, 62, 96)]
        items, children, backgrounds = collapse_complete_sheets(
            pieces, [[] for _ in pieces],
            [sheet['segmentation'] for sheet in sheets], sheets, 360, 160)
        self.assertEqual([item['bbox_xyxy'] for item in items],
                         [sheet['bbox_xyxy'] for sheet in sheets])
        self.assertEqual([len(group) for group in children], [3, 3, 3])
        self.assertEqual(backgrounds, [])

    def test_background_inverse_recovers_each_sheet_with_multiple_children(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[20:125, 20:90] = False
        background[20:125, 145:215] = False
        pieces = [self.item(shape, x, y, x+18, y+24)
                  for x in (25, 150) for y in (27, 59)]
        sam = {"segmentation": background, "area": int(background.sum())}
        carriers = inverted_sam_carriers([sam], pieces, 240, 160)
        self.assertEqual(len(carriers), 2)
        self.assertEqual([int(mask.sum()) for mask in carriers], [7350, 7350])

    def test_background_inverse_tolerates_one_unmasked_page_edge(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[-3:] = False
        background[20:125, 20:90] = False
        background[20:125, 145:215] = False
        pieces = [self.item(shape, x, y, x+18, y+24)
                  for x in (25, 150) for y in (27, 59)]
        sam = {"segmentation": background, "area": int(background.sum())}
        groups = inverted_sam_carriers([sam], pieces, 240, 160)
        self.assertEqual(len(groups), 2)
        self.assertEqual([int(mask.sum()) for mask in groups], [7350, 7350])
        direct = self.item(shape, 145, 20, 215, 125)
        direct["complete_sheet"] = True
        remaining = inverted_sam_carriers([sam], [*pieces, direct], 240, 160)
        self.assertEqual(len(remaining), 1)
        self.assertTrue(remaining[0][30, 30])

    def test_background_inverse_tolerates_both_short_edges_unmasked(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[:3] = False
        background[-3:] = False
        background[20:125, 20:200] = False
        sam = {"segmentation": background, "area": int(background.sum())}
        pieces = [self.item(shape, 40, 40, 65, 65),
                  self.item(shape, 130, 70, 165, 95)]
        carriers = inverted_sam_carriers([sam], pieces, 240, 160)
        self.assertEqual(len(carriers), 1)
        self.assertEqual(int(carriers[0].sum()), 105 * 180)

    def test_incomplete_child_coverage_still_recovers_whole_sheet(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[20:125, 20:105] = False
        pieces = [self.item(shape, 27, 29, 43, 48),
                  self.item(shape, 71, 88, 89, 107)]
        sam = {"segmentation": background, "area": int(background.sum())}
        carriers = inverted_sam_carriers([sam], pieces, 240, 160)
        self.assertEqual(len(carriers), 1)
        self.assertTrue(carriers[0][60, 60])
        self.assertLess(sum(item["area"] for item in pieces),
                        int(carriers[0].sum()) * .1)

    def test_inverse_rejects_one_child_and_existing_complete_sheet(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[20:125, 20:105] = False
        child = self.item(shape, 27, 29, 43, 48)
        sam = {"segmentation": background, "area": int(background.sum())}
        self.assertEqual(inverted_sam_carriers([sam], [child], 240, 160), [])
        sheet = self.item(shape, 20, 20, 105, 125)
        sheet["complete_sheet"] = True
        self.assertEqual(inverted_sam_carriers([sam], [child, sheet], 240, 160), [])
        other = self.item(shape, 71, 88, 89, 107)
        self.assertEqual(inverted_sam_carriers([sam], [child, other, sheet], 240, 160), [])

    def test_inverse_keeps_outer_group_when_a_smaller_complete_sheet_is_inside(self):
        shape = (160, 240)
        background = np.ones(shape, dtype=bool)
        background[20:125, 20:200] = False
        sam = {"segmentation": background, "area": int(background.sum())}
        inner = self.item(shape, 20, 20, 100, 125)
        inner["complete_sheet"] = True
        pieces = [self.item(shape, 125, 30, 145, 55),
                  self.item(shape, 160, 70, 185, 100)]
        groups = inverted_sam_carriers([sam], [inner, *pieces], 240, 160)
        self.assertEqual(len(groups), 1)
        self.assertEqual(int(groups[0].sum()), 105 * 180)

    def test_output_mask_drops_tiny_island_but_keeps_substantial_component(self):
        mask = np.zeros((160, 240), dtype=bool)
        mask[20:120, 20:100] = True
        mask[130:150, 140:180] = True
        mask[5:8, 200:204] = True
        clean = remove_isolated_noise(mask)
        self.assertTrue(clean[50, 50])
        self.assertTrue(clean[135, 150])
        self.assertFalse(clean[6, 202])
        self.assertFalse(np.any(clean & ~mask))

    def test_fast_carrier_is_only_a_prompt_until_sam_confirms_it(self):
        shape = (160, 240)
        sheet = self.item(shape, 20, 20, 90, 125)
        pieces = [self.item(shape, 25, y, 43, y+24)
                  for y in (27, 59, 91)]
        backgrounds = [sheet['segmentation']]
        self.assertEqual(_carrier_prompt_boxes(backgrounds, [], 240, 160),
                         [sheet['bbox_xyxy']])
        items, _, kept = collapse_complete_sheets(
            pieces, [[] for _ in pieces], backgrounds, [], 240, 160)
        self.assertIs(items, pieces)
        self.assertIs(kept, backgrounds)
        self.assertEqual(_carrier_prompt_boxes(backgrounds, [sheet], 240, 160), [])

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

    def test_complete_touching_cards_replace_union(self):
        left = np.zeros((100, 100), dtype=bool)
        right = np.zeros_like(left)
        left[20:80, 20:50] = True
        right[20:80, 50:80] = True
        children = [{"segmentation": left}, {"segmentation": right}]
        self.assertEqual(physical_split_sources(left | right, children), children)

    def test_printed_details_do_not_replace_card(self):
        card = np.zeros((100, 100), dtype=bool)
        card[20:80, 20:80] = True
        first = np.zeros_like(card)
        second = np.zeros_like(card)
        first[30:40, 30:40] = True
        second[50:60, 50:60] = True
        self.assertEqual(physical_split_sources(card,
            [{"segmentation": first}, {"segmentation": second}]), [])


if __name__ == "__main__":
    unittest.main()
