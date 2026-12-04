"""Run with the compute server's Python environment: python -m unittest discover."""

import unittest

import numpy as np

from carrier_policy import (find_composite_carriers, has_complete_carrier_boundary,
                            overlap_count,
                            page_edge_artifact, proposal_area_cap,
                            merge_aligned_tiled_masks)


def candidate(mask):
    ys, xs = np.nonzero(mask)
    return {"segmentation": mask,
            "bbox_xyxy": [int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)],
            "area": int(mask.sum())}


class CarrierPolicyTests(unittest.TestCase):
    def test_aligned_fragments_merge_without_filling_unobserved_gap(self):
        shape = (160, 240)
        left = np.zeros(shape, dtype=bool)
        right = np.zeros(shape, dtype=bool)
        left[20:140, 50:65] = True
        right[20:140, 66:81] = True
        merged = merge_aligned_tiled_masks([candidate(left), candidate(right)], 240, 160)
        self.assertEqual(len(merged), 1)
        self.assertTrue(np.array_equal(merged[0]["segmentation"], left | right))
        self.assertFalse(np.any(merged[0]["segmentation"][20:140, 65]))

    def test_overlap_count_matches_full_page_mask_intersection(self):
        shape = (1000, 700)
        for first_box, second_box in (
            ((20, 30, 90, 110), (400, 500, 500, 600)),
            ((20, 30, 90, 110), (60, 80, 120, 130)),
            ((20, 30, 90, 110), (20, 30, 90, 110)),
        ):
            masks = []
            for x0, y0, x1, y1 in (first_box, second_box):
                mask = np.zeros(shape, dtype=bool)
                mask[y0:y1, x0:x1] = True
                masks.append(candidate(mask))
            self.assertEqual(overlap_count(*masks),
                             np.count_nonzero(masks[0]["segmentation"] & masks[1]["segmentation"]))

    def test_carrier_does_not_shrink_unrelated_material_limit(self):
        carrier = {"bbox_xyxy": [80, 40, 710, 580]}
        outside_card = {"bbox_xyxy": [275, 690, 705, 978]}
        inside_print = {"bbox_xyxy": [410, 90, 680, 550]}
        self.assertEqual(proposal_area_cap(outside_card, [(carrier, 8)]), .20)
        self.assertEqual(proposal_area_cap(inside_print, [(carrier, 8)]), .12)

    def test_clipped_narrow_page_edge_is_not_a_material(self):
        shape = (1024, 724)
        strip = np.zeros(shape, dtype=bool)
        strip[412:655, 1:51] = True
        self.assertTrue(page_edge_artifact(candidate(strip), 724, 1024))
        interior = np.zeros(shape, dtype=bool)
        interior[412:655, 100:150] = True
        self.assertFalse(page_edge_artifact(candidate(interior), 724, 1024))

    def test_color_does_not_change_carrier_detection(self):
        backing = np.zeros((100, 100), dtype=bool)
        backing[10:55, 10:55] = True
        children = []
        for index in range(8):
            mask = np.zeros_like(backing)
            x, y = 12 + index % 4 * 10, 12 + index // 4 * 10
            mask[y:y + 5, x:x + 5] = True
            children.append(candidate(mask))
        proposals = [candidate(backing), *children]
        for brightness in (20, 235):
            page = np.full((100, 100, 3), brightness, dtype=np.uint8)
            self.assertEqual(len(find_composite_carriers(proposals, page)), 1)

    def test_page_background_is_not_a_carrier(self):
        page_mask = np.zeros((200, 200), dtype=bool)
        page_mask[1:140, 1:140] = True
        card_mask = np.zeros_like(page_mask)
        card_mask[20:140, 20:140] = True
        children = []
        for index in range(8):
            mask = np.zeros_like(page_mask)
            x, y = 24 + index % 4 * 24, 24 + index // 4 * 24
            mask[y:y + 10, x:x + 10] = True
            children.append(candidate(mask))
        page, card = candidate(page_mask), candidate(card_mask)
        page["predicted_iou"], card["predicted_iou"] = .95, .5
        proposals = [page, card, *children]
        carriers = find_composite_carriers(proposals, np.zeros((200, 200, 3), dtype=np.uint8))
        self.assertEqual(len(carriers), 1)
        self.assertEqual(carriers[0][0]["bbox_xyxy"], [20, 20, 140, 140])

    def test_large_near_edge_background_cannot_merge_unrelated_pieces(self):
        # A live corrected page produced these two FastSAM background boxes;
        # each included independent stamps without a complete outer edge.
        self.assertFalse(has_complete_carrier_boundary(
            [382, 100, 1009, 683], 1024, 724))
        self.assertFalse(has_complete_carrier_boundary(
            [148, 93, 710, 714], 1024, 724))
        self.assertTrue(has_complete_carrier_boundary(
            [148, 93, 710, 680], 1024, 724))

        shape = (200, 200)
        backing = np.zeros(shape, dtype=bool)
        backing[20:180, 20:197] = True
        children = []
        for index in range(8):
            mask = np.zeros(shape, dtype=bool)
            x, y = 30 + index % 4 * 35, 30 + index // 4 * 60
            mask[y:y + 12, x:x + 12] = True
            children.append(candidate(mask))
        proposals = [candidate(backing), *children]
        # This rough mask still triggers the enhanced proposal pass; the
        # stricter publication gate must reject it later without losing pieces.
        self.assertEqual(len(find_composite_carriers(
            proposals, np.zeros((200, 200, 3), dtype=np.uint8))), 1)

if __name__ == "__main__":
    unittest.main()
