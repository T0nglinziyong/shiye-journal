import base64
import copy
import sys
import unittest
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock, patch

import cv2
import numpy as np

from fast_split import _alpha

NATIVE = Path(__file__).with_name("_fine_edges.so").is_file()
if NATIVE:
    import fine_engine as fine
    import fine_paper
else:
    # Isolate the optional binding so this test cannot install a fake engine
    # in another test's import cache. Numerical kernel tests require the build.
    with patch.dict(sys.modules), patch("ctypes.CDLL", return_value=Mock()):
        import fine_engine as fine
        import fine_paper


def bounds(labels):
    """Reference implementation of the optional C++ label bounds table."""
    table = np.zeros((256, 5), np.int32)
    for label in np.unique(labels[labels > 0]):
        mask = (labels == label).astype(np.uint8)
        x, y, w, h = cv2.boundingRect(mask)
        table[label] = x, y, x + w, y + h, cv2.countNonZero(mask)
    return table


def region(x, y, width, height, hole=None):
    alpha = np.full((height, width), 255, np.uint8)
    if hole is not None:
        alpha[hole] = 0
    return {
        "bbox_xyxy": [x, y, x + width, y + height],
        "area": cv2.countNonZero(alpha),
        "maskAlphaZlib": base64.b64encode(zlib.compress(alpha.tobytes())).decode(),
    }


def coverage(shape, parts):
    # Count claims per pixel. A boolean union would hide double ownership.
    counts = np.zeros(shape[:2], np.uint16)
    for part in parts:
        x, y, r, b = part["bbox_xyxy"]
        counts[y:b, x:r] += _alpha(part) >= 128
    return counts


class FineEngineTests(unittest.TestCase):
    def setUp(self):
        # No checkpoint or model inference. Tests requiring scores supply them.
        self.engine = fine.Engine.__new__(fine.Engine)
        self.pool = ThreadPoolExecutor(max_workers=2)
        self.addCleanup(self.pool.shutdown)
        if not NATIVE:
            for module in (fine.edges, fine_paper):
                stub = patch.object(module, "boxes", bounds)
                stub.start()
                self.addCleanup(stub.stop)

    def test_transparent_middle_child_cannot_erase_an_earlier_claim(self):
        parent = region(5, 10, 64, 64)
        center = region(21, 26, 12, 12)
        ring = region(5, 10, 50, 50, np.s_[10:35, 10:35])
        fine.validate(parent, [center, ring])
        with self.assertRaises(ValueError):
            fine.validate(parent, [center, ring, center.copy()])

    def test_child_must_stay_inside_parent_box_and_visible_mask(self):
        parent = region(20, 30, 64, 64, np.s_[24:40, 24:40])
        first = region(20, 30, 12, 12)
        valid = region(72, 82, 12, 12)
        fine.validate(parent, [first, valid])
        for invalid in (
            region(19, 72, 12, 12),
            region(73, 82, 12, 12),
            region(46, 56, 12, 12),
            dict(valid, area=1),
        ):
            with self.subTest(box=invalid["bbox_xyxy"]), self.assertRaises(ValueError):
                fine.validate(parent, [first, invalid])

    def test_rejected_peer_remains_manual_when_group_has_no_reliable_layout(self):
        page = np.full((96, 320, 3), 230, np.uint8)
        parents = []
        for x in (0, 112, 224):
            parent = region(x, 0, 96, 96)
            parent.update(
                deferSplitSources=True,
                subregions=[region(x + 4, 8, 40, 64), region(x + 52, 8, 40, 64)],
            )
            parents.append(parent)
        before = copy.deepcopy(parents)
        with (
            patch.object(self.engine, "split_score", side_effect=[1.0, 1.0, -2.0]),
            patch("fine_peers.split_peers", return_value=None) as multi,
        ):
            result = self.engine.refine(page, parents, object(), {}, self.pool)
        multi.assert_called_once()
        self.assertEqual([len(result[i]) for i in range(3)], [2, 2, 0])
        self.assertEqual(parents, before)

    def test_missing_embeddings_preserve_existing_candidates(self):
        page = np.full((96, 96, 3), 230, np.uint8)
        parent = region(0, 0, 96, 96)
        parent["subregions"] = [region(0, 0, 40, 40), region(48, 48, 40, 40)]
        before = copy.deepcopy(parent)
        self.assertEqual(self.engine.refine(page, [parent], None, {}, self.pool), {})
        self.assertEqual(parent, before)

    def test_true_gutters_and_small_isolated_sticker_both_survive(self):
        page = np.full((724, 1024, 3), 255, np.uint8)
        parents = [region(x, 100, 300, 360) for x in (30, 360, 690)]
        parents.append(region(350, 590, 35, 35))
        for i, parent in enumerate(parents):
            x, y, r, b = parent["bbox_xyxy"]
            page[y:b, x:r] = [190 - i * 20, 125 + i * 10, 70]
        before = copy.deepcopy(parents)
        timing = {}
        parts = self.engine.panels(page, parents, timing, self.pool)
        self.assertEqual(timing["edges"], ["gutters"])
        self.assertCountEqual(fine.edges.seq(parts), fine.edges.seq(parents))
        np.testing.assert_array_equal(
            coverage(page.shape, parts), coverage(page.shape, parents)
        )
        self.assertEqual(parents, before)

    def test_transparent_sheet_preserves_holes_and_declines_incomplete_replacement(
        self,
    ):
        page = np.full((180, 360, 3), 245, np.uint8)
        parents = [region(8, 12, 120, 145), region(166, 35, 154, 108)]
        alpha = (coverage(page.shape, parents) * 255).astype(np.uint8)
        alpha[40:80, 44:63] = 0
        timing = {}
        parts = self.engine.panels(page, parents, timing, self.pool, source_alpha=alpha)
        self.assertEqual(timing["edges"], ["alpha"])
        np.testing.assert_array_equal(coverage(page.shape, parts), alpha >= 128)
        parents.append(region(332, 12, 16, 16))
        self.assertFalse(
            self.engine.panels(page, parents, {}, self.pool, source_alpha=alpha)
        )

    def test_snapping_to_black_white_edge_cannot_erase_one_pixel_strip(self):
        page = np.zeros((128, 128, 3), np.uint8)
        page[:, 41:] = 255
        labels = np.full((128, 128), 3, np.uint8)
        labels[:, :40] = 1
        labels[:, 40] = 2
        parent = region(0, 0, 128, 128)
        if NATIVE:
            parts = fine.edges.snap_grid(page, labels, parent)
        else:
            # Simulate the proposed seam movement, then exercise the real guard.
            erased = labels.copy()
            erased[:, 40] = 1
            with patch.object(fine.edges, "update", return_value=erased):
                parts = fine.edges.snap_grid(page, labels, parent)
        self.assertEqual(len(parts), 3)
        self.assertEqual(parts[1]["bbox_xyxy"], [40, 0, 41, 128])
        self.assertEqual(parts[1]["area"], 128)
        np.testing.assert_array_equal(
            coverage(page.shape, parts), np.ones(labels.shape)
        )

    @unittest.skipUnless(NATIVE, "Optional fine edge kernel has not been built")
    def test_touching_panels_assign_each_visible_pixel_once_in_both_orientations(self):
        row, col = np.ogrid[:724, :1024]
        grid = (135 + 22 * ((row // 362 + col // 256) % 2)).astype(np.uint8)
        for view in (grid, grid.T):
            page = cv2.cvtColor(view, cv2.COLOR_GRAY2RGB)
            h, w = page.shape[:2]
            parent = region(0, 0, w, h, np.s_[98:121, 243:264])
            before = copy.deepcopy(parent)
            with self.subTest(shape=page.shape):
                parts = self.engine.panels(page, [parent], {}, self.pool)
                self.assertEqual(len(parts), 8)
                np.testing.assert_array_equal(
                    coverage(page.shape, parts), _alpha(parent) >= 128
                )
                self.assertEqual(parent, before)


class DistributionTests(unittest.TestCase):
    def test_grid_keeps_true_gaps_and_refuses_empty_cells(self):
        from fine_distribution import tile_sheet

        page = np.full((280, 400, 3), 255, np.uint8)
        for y in range(0, 280, 28):
            for x in range(0, 400, 40):
                page[y : y + 22, x : x + 36] = [160, 170, 100]
        for source in [page, cv2.transpose(page)]:
            labels = tile_sheet(source)
            self.assertEqual(int(labels.max()), 100)
            np.testing.assert_array_equal(labels > 0, source[:, :, 0] < 255)
        page[:22, :36] = 255
        self.assertIsNone(tile_sheet(page))

    def test_contact_without_evidence_is_kept_as_one_band(self):
        from fine_distribution import tile_sheet

        page = np.full((280, 400, 3), 255, np.uint8)
        for y in range(0, 280, 28):
            for x in range(0, 400, 40):
                page[y : y + 22, x : x + 36] = [160, 170, 100]
            page[y : y + 22, 36:40] = [160, 170, 100]
        self.assertIsNone(tile_sheet(page))

    def test_separate_islands_cannot_be_print_details(self):
        from fine_distribution import disconnected

        children = [region(0, 0, 32, 32), region(48, 0, 32, 32)]
        parent = region(0, 0, 80, 32, np.s_[:, 32:48])
        self.assertTrue(disconnected(parent, children))
        self.assertFalse(disconnected(region(0, 0, 80, 32), children))
        self.assertFalse(disconnected(parent, [children[0]] * 2))

    def test_postponed_contours_finish_copied_manual_candidates_once(self):
        from fast_split import complete_pending

        self.pool = ThreadPoolExecutor(max_workers=2)
        self.addCleanup(self.pool.shutdown)

        page = np.full((110, 360, 3), 233, np.uint8)
        parent = region(0, 0, 360, 110)
        children = [region(4 + i * 44, 6, 34, 94) for i in range(8)]
        parent.update(subregions=copy.deepcopy(children), autoFine=False)
        complete_pending(page, [parent], [0], self.pool)
        self.assertTrue(all("contourBox" in q for q in parent["subregions"]))
        with patch("fast_split.finish_children") as again:
            complete_pending(page, [parent], [0], self.pool)
            again.assert_not_called()

    def test_peer_consensus_requires_mask_overlap_not_just_similar_boxes(self):
        parent = region(10, 10, 100, 60)
        items = [region(10, 10, 50, 60), region(60, 10, 50, 60)]
        frames = [region(x, 10, 50, 60, np.s_[3:57, 3:47]) for x in (10, 60)]
        self.assertTrue(fine.peer_agrees(parent, items, items))
        self.assertFalse(fine.peer_agrees(parent, frames, items))
        self.assertFalse(fine.peer_agrees(parent, items[:1], items))

    def test_tone_mapping_keeps_flat_paper_gaps_and_does_not_promote_black(self):
        from fine_distribution import tile_sheet

        y, x = np.ogrid[:320, :512]
        ink = (y % 40 < 36) & (x % 64 < 58)
        page = np.full((320, 512, 3), 213, np.uint8)
        page[ink] = (98, 127, 103)
        np.testing.assert_array_equal(tile_sheet(page) > 0, ink)
        self.assertIsNone(tile_sheet(page // 2))
        self.assertIsNone(tile_sheet(np.full_like(page, 205)))

    @unittest.skipUnless(NATIVE, "Optional fine edge kernel has not been built")
    def test_absent_dark_grooves_cannot_create_children_from_boxes(self):
        from fine_contact import _blank_run, recover

        page = np.full((400, 600, 3), 220, np.uint8)
        group = [region(x, y, 120, 150) for x in (10, 160, 310, 460) for y in (20, 210)]
        parent = region(0, 0, 600, 400)
        self.assertIsNone(recover(page, parent, group))
        self.assertIsNone(recover(page, parent, group[:2]))
        page[:] = (183, 140, 97)
        self.assertFalse(_blank_run(page, _alpha(parent)))
        page[20:380, 180:183] = 220
        self.assertTrue(_blank_run(page, _alpha(parent)))

    def test_black_gap_or_paper_grain_must_not_confirm_printed_boundaries(self):
        from fine_distribution import outline_support

        parents = [region(0, 0, 96, 96), region(112, 0, 96, 96)]
        old = [[region(x + i, 8, 24, 80) for i in (0, 32, 64)] for x in (0, 112)]
        image = np.full((96, 208, 3), 214, np.uint8)
        image[:, 96:112] = 0
        self.assertEqual(outline_support(image, parents, old), set())


class PageLayoutTests(unittest.TestCase):
    def test_partial_sheet_union_only_counts_as_corroboration(self):
        parent = region(0, 0, 200, 100)
        tiles = [region(i, 0, 50, 100) for i in range(0, 200, 50)]
        joined = [region(0, 0, 100, 100), region(140, 20, 10, 10)]
        self.assertFalse(fine.peer_agrees(parent, joined, tiles))
        self.assertTrue(fine.peer_agrees(parent, joined, tiles, allow_union=True))
        for dubious in (parent, region(18, 0, 100, 100)):
            self.assertFalse(
                fine.peer_agrees(parent, [dubious, joined[1]], tiles, allow_union=True)
            )

    def test_paper_margin_remains_protected_under_dim_light(self):
        from fine_peers import frame_margin

        for value in [60, 190]:
            image = np.full((180, 130, 3), value, np.float32)
            image[20:-20, 20:-20] = 130
            self.assertTrue(frame_margin(image))

    def print_page(self):
        image = np.full((600, 480, 3), 255, np.uint8)
        cards = [region(l, t, 200, 210) for l in (20, 260) for t in (20, 262)]
        for c in cards:
            x, y, r, b = c["bbox_xyxy"]
            image[y:b, x:r] = 140
        return image, cards

    def test_caption_requires_text_evidence_and_leaves_coarse_masks_intact(self):
        im, cards = self.print_page()
        footer = region(65, 481, 355, 34)
        manifest = dict(objects=cards + [footer])
        old = copy.deepcopy(manifest)
        im[487:508, 80:400] = 0
        fine.Engine.filter_page(im, manifest, {})
        self.assertEqual(manifest, old)
        im[475:] = 255
        cv2.putText(
            im,
            "sample sheet 123456789",
            (71, 505),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.78,
            (0, 0, 0),
            2,
        )
        fine.Engine.filter_page(im, manifest, {})
        self.assertEqual(manifest["paperPanels"], cards)
        self.assertEqual(manifest["objects"], old["objects"])

    def test_colored_stickers_below_caption_are_preserved(self):
        im, cards = self.print_page()
        cv2.putText(
            im,
            "sample sheet 123456789",
            (71, 505),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.78,
            (0, 0, 0),
            2,
        )
        im[526:568, 218:264] = (174, 22, 67)
        sticker = region(218, 526, 46, 42)
        self.assertEqual(
            fine_paper.without_imprint(im, cards + [region(65, 481, 355, 34), sticker]),
            cards + [sticker],
        )

    def test_different_sizes_do_not_vote_for_a_sheet_inside_a_card_grid(self):
        im, cards = self.print_page()
        self.assertEqual(fine_paper.printed_cards(im, cards), set(range(4)))
        mixed = [cards[0], cards[1], region(260, 20, 200, 450)]
        self.assertEqual(fine_paper.printed_cards(im, mixed), set())

    @unittest.skipUnless(NATIVE, "Native region packing")
    def test_framed_picture_replaces_only_enclosed_motifs(self):
        im = np.full((420, 290, 3), 40, np.uint8)
        p = region(0, 0, 290, 420)
        im[60:260, 40:240] = 195
        items = [
            region(55, 75, 35, 30),
            region(160, 175, 45, 40),
            region(70, 320, 65, 35),
        ]
        parts = fine.edges.framed_photos(im, p, items)
        self.assertEqual(len(parts), 2)
        self.assertIn([40, 60, 240, 260], [s["bbox_xyxy"] for s in parts])
        self.assertIn([70, 320, 135, 355], [s["bbox_xyxy"] for s in parts])
        fine.validate(p, parts)
        im[:] = 40
        self.assertIsNone(fine.edges.framed_photos(im, p, items))

    def test_optional_layer_does_not_hide_an_accepted_split(self):
        im, cards = self.print_page()
        cards[0]["subregions"] = [region(21, 21, 49, 49), region(80, 21, 49, 49)]
        cv2.putText(
            im,
            "sample sheet 123456789",
            (71, 505),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.78,
            (0, 0, 0),
            2,
        )
        manifest = dict(objects=cards + [region(65, 481, 355, 34)])
        fine.Engine.filter_page(im, manifest, {})
        self.assertNotIn("paperPanels", manifest)


if __name__ == "__main__":
    unittest.main()


class FullSheetTests(unittest.TestCase):
    def test_exact_partition_has_one_reversible_parent(self):
        image = np.full((120, 180, 3), 150, np.uint8)
        parts = [fine._pack(np.ones((120, 90), bool), np.full((120, 90), 255, np.uint8), x, 0)
                 for x in [0, 90]]
        for initial in ([], [parts[0]]):
            manifest = dict(objects=initial, paperPanels=parts)
            self.assertTrue(fine.promote_full_sheet(image, manifest))
            self.assertNotIn("paperPanels", manifest)
            parent, = initial
            self.assertEqual(parent["bbox_xyxy"], [0, 0, 180, 120])
            self.assertEqual(parent["area"], 21600)
            self.assertTrue(parent["deferSplitSources"])
            self.assertEqual(parent["subregions"], parts)

    def test_sparse_and_empty_are_not_full_sheets(self):
        image = np.zeros((120, 180, 3), np.uint8)
        for parts in ([], [{"area": 500}, {"area": 600}]):
            manifest = dict(objects=[], paperPanels=parts)
            self.assertFalse(fine.promote_full_sheet(image, manifest))
            self.assertEqual(manifest["objects"], [])
