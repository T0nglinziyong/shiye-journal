"""FastSAM selection must choose observed materials, never invent paper pixels."""

import unittest
from types import SimpleNamespace
from unittest.mock import patch
from pathlib import Path
import os
import sys

import numpy as np
import cv2
from carrier_policy import page_edge_artifact

sam_root = Path(os.environ.get("SHIYE_SAM_ROOT", Path(__file__).resolve().parents[2] / "sam2.1-local"))
if sam_root.exists():
    sys.path.insert(0, str(sam_root))
try:
    from fastsam_hybrid import (_clean_isolated_noise, _prefer_regular_overlaps,
                                _proposals, _extract_fast_masks, _refinement_choice,
                                _select_fast_proposals,_retain_original_proposals,
                                _sam_auto_candidates, _combine_sam_fast_candidates,
                                _dedupe_materials, _unbounded_page_backing)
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
    def test_cropped_component_cleanup_keeps_the_exact_full_frame_mask(self):
        mask=np.zeros((150, 200),dtype=bool)
        mask[45:75,90:145]=True
        mask[12:14,10:12]=True
        result=SimpleNamespace(masks=SimpleNamespace(data=FakeTensor(mask[None])),
                               boxes=SimpleNamespace(conf=FakeTensor(np.array([.9]))))
        items=_extract_fast_masks(result,np.zeros((150,200,3),dtype=np.uint8))
        expected=_clean_isolated_noise(mask)
        self.assertEqual(len(items),1)
        self.assertTrue(np.array_equal(items[0]['segmentation'],expected))
        self.assertEqual(items[0]['bbox_xyxy'],[90,45,145,75])

    def test_sam_auto_keeps_material_and_filters_page_backing(self):
        shape=(100,100)
        material=np.zeros(shape,dtype=bool);material[20:70,20:70]=True
        side_sheet=np.zeros(shape,dtype=bool);side_sheet[20:80,68:]=True
        edge=np.zeros(shape,dtype=bool);edge[:65,:65]=True
        loose=np.zeros(shape,dtype=bool)
        loose[12:72,12:32]=True;loose[52:72,12:72]=True
        proposals=[{"segmentation":mask,"predicted_iou":.95}
                   for mask in (edge,loose,material,side_sheet)]
        image=np.full((*shape,3),245,dtype=np.uint8)
        image[material]=150
        image[side_sheet]=130
        with patch('fastsam_hybrid.SAM2AutomaticMaskGenerator') as generator:
            generator.return_value.generate.return_value=proposals
            selected=_sam_auto_candidates(object(),image)
        self.assertEqual(len(selected),2)
        self.assertTrue(any(np.array_equal(item['segmentation'],material) for item in selected))
        self.assertTrue(any(np.array_equal(item['segmentation'],side_sheet) for item in selected))

    def test_sam_auto_position_precedes_duplicate_fastsam(self):
        shape=(100,100)
        sam=np.zeros(shape,dtype=bool);sam[20:50,20:50]=True
        fast=sam.copy();fast[20:23,20:50]=False
        extra=np.zeros(shape,dtype=bool);extra[60:75,60:75]=True
        items,children=_combine_sam_fast_candidates(
            [candidate(sam)],[candidate(fast),candidate(extra)],[[candidate(extra)],[]])
        self.assertEqual(len(items),2)
        self.assertTrue(np.array_equal(items[0]['segmentation'],sam))
        self.assertEqual(len(children[0]),1)

    def test_preprocessing_cannot_remove_an_original_small_object(self):
        shape = (100, 100)
        bell = np.zeros(shape, dtype=bool);bell[45:52, 12:32] = True
        room = np.zeros(shape, dtype=bool);room[15:70, 50:90] = True
        extra = np.zeros(shape, dtype=bool);extra[72:83, 55:70] = True
        original = [candidate(bell), candidate(room)]
        enhanced = [candidate(room), candidate(extra)]
        items, backgrounds, children = _retain_original_proposals(
            original, [], [[], []], enhanced, [], [[], []])
        self.assertEqual(len(items), 3)
        self.assertIs(items[0], original[0])
        self.assertIs(items[1], original[1])
        self.assertIs(items[2], enhanced[1])
        self.assertEqual(backgrounds, [])
        self.assertEqual(len(children), 3)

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
        image[card] = (190, 175, 150)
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

    def test_primary_selection_keeps_separate_pieces_and_nested_split_options(self):
        left = np.zeros((100, 120), dtype=bool)
        left[10:70, 10:55] = True
        nested = np.zeros_like(left)
        nested[22:48, 20:40] = True
        right = np.zeros_like(left)
        right[25:80, 70:110] = True
        selected = _select_fast_proposals([
            candidate(nested), candidate(left), candidate(right)])
        self.assertEqual(len(selected), 2)
        self.assertTrue(any(np.array_equal(item['segmentation'], left) for item in selected))
        self.assertTrue(any(np.array_equal(item['segmentation'], right) for item in selected))

    def test_sam_hole_does_not_block_better_outer_boundary(self):
        original = np.zeros((100, 100), dtype=bool)
        original[20:60, 20:60] = True
        refined = original.copy()
        refined[31:45, 31:45] = False
        choice = _refinement_choice(original, [(refined.astype(np.float32) * 2 - 1, .96)])
        self.assertIsNotNone(choice)
        self.assertTrue(np.array_equal(choice[0], refined))

    def test_sam_bleed_into_neighbor_is_rejected(self):
        original = np.zeros((100, 100), dtype=bool)
        original[20:60, 20:60] = True
        leaked = original.copy()
        leaked[60:70, 20:60] = True
        self.assertIsNone(_refinement_choice(
            original, [(leaked.astype(np.float32) * 2 - 1, .98)]))

    def test_sam_can_complete_a_partial_narrow_label(self):
        original = np.zeros((120, 100), dtype=bool)
        original[20:100, 44:51] = True
        original[20:100:3, 44:49] = False
        complete = np.zeros_like(original)
        complete[19:101, 43:52] = True
        choice = _refinement_choice(
            original, [(complete.astype(np.float32) * 2 - 1, .95)])
        self.assertIsNotNone(choice)
        self.assertTrue(np.array_equal(choice[0], complete))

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
        image[left] = (210, 190, 225)
        image[right] = (195, 225, 210)
        selected, backgrounds, _ = _proposals(result, image)
        self.assertEqual(len(backgrounds), 0)
        self.assertEqual(len(selected), 2)
        self.assertTrue(any(np.array_equal(item["segmentation"], left) for item in selected))
        self.assertTrue(any(np.array_equal(item["segmentation"], right) for item in selected))

    def test_blank_page_patch_is_not_an_importable_material(self):
        shape = (200, 300)
        image = np.full((*shape, 3), 245, dtype=np.uint8)
        backing = np.zeros(shape, dtype=bool)
        backing[25:145, 25:240] = True
        self.assertTrue(_unbounded_page_backing(candidate(backing), image))
        image[25:145, 25:240] = (212, 186, 172)
        self.assertFalse(_unbounded_page_backing(candidate(backing), image))

    def test_tilted_sheet_uses_actual_mask_contour_not_blank_box_corners(self):
        image = np.full((220, 300, 3), 245, dtype=np.uint8)
        sheet = np.zeros((220, 300), dtype=np.uint8)
        cv2.fillConvexPoly(sheet, np.array([[65, 28], [252, 48],
                                            [237, 188], [49, 169]], dtype=np.int32), 1)
        image[sheet.astype(bool)] = (90, 94, 104)
        self.assertFalse(_unbounded_page_backing(candidate(sheet.astype(bool)), image))

    def test_shifted_near_duplicate_is_one_piece_but_neighbours_remain(self):
        shape = (120, 150)
        first = np.zeros(shape, dtype=bool);first[20:75, 15:65] = True
        repeated = np.zeros(shape, dtype=bool);repeated[23:78, 17:67] = True
        neighbour = np.zeros(shape, dtype=bool);neighbour[22:75, 90:135] = True
        items, children = _dedupe_materials(
            [candidate(first), candidate(repeated), candidate(neighbour)], [[], [], []])
        self.assertEqual(len(items), 2)
        self.assertEqual(len(children), 2)
        self.assertTrue(any(np.array_equal(item['segmentation'], neighbour) for item in items))


if __name__ == "__main__":
    unittest.main()
