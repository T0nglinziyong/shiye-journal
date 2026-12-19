"""Hand-drawn matching uses the supplied box and scaled local search windows."""
import base64
import importlib.util
import json
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest.mock import MagicMock, patch

import cv2
import numpy as np

spec = importlib.util.spec_from_file_location(
    'journal_match_manual', Path(__file__).with_name('match-journal-materials.py'))
matcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(matcher)


class ManualMatchTest(unittest.TestCase):
    def test_parallel_proposals_keep_order_and_ignore_tiny_holes(self):
        mask = np.ones((32, 32), np.uint8)
        mask[12, 12] = 0
        bits = base64.b64encode(np.packbits(mask, bitorder='little')).decode()
        boxes = [[i*40, 0, i*40+32, 32] for i in range(8)]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'segments.json'
            path.write_text(json.dumps(dict(version=2, width=320, height=100,
                objects=[dict(bbox_xyxy=b, area=1023, maskBits=bits) for b in boxes])))
            rows = matcher.segmented_regions(path, None, (320, 100),
                                             np.zeros((100, 320, 3), np.uint8))
            self.assertEqual([r['bbox'] for r in rows], boxes)
            self.assertTrue(all(len(r['maskContours']) == 1 for r in rows))

    def test_full_ranking_stays_internal_while_review_result_has_five(self):
        regions = [{'bbox': [0, 0, 100, 100], 'labMedian': [120, 130, 140],
                    'ratio': 1, 'maskContours': [[[0, 0], [100, 0], [100, 100]]]}]
        candidates = [{'assetId': f'asset-{index}', 'feature': {
            'width': 100, 'height': 100,
            'summary': {'labMedian': [120 + index, 130, 140]}}}
                      for index in range(12)]
        ranked = matcher.rank_segment_candidates(regions, candidates)
        self.assertEqual(len(ranked[0]['candidates']), 12)
        self.assertEqual(len(ranked[0]['_candidateScores']), 12)
        published = matcher.public_match_regions(ranked)
        self.assertEqual(len(published[0]['candidates']), 5)
        self.assertEqual(published[0]['candidates'], ranked[0]['candidates'][:5])
        self.assertNotIn('_candidateScores', published[0])
        self.assertNotIn('maskContours', published[0])
        self.assertEqual(len(ranked[0]['candidates']), 12)

    def test_manual_only_prepares_box_without_full_page_sift(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            image = np.full((300, 400, 3), 235, np.uint8)
            cv2.rectangle(image, (100, 70), (180, 130), (30, 60, 150), -1)
            cv2.imwrite(str(root/'page.png'), image)
            manifest = {'version': 2, 'width': 400, 'height': 300,
                        'objects': [{'bbox_xyxy': [100, 70, 180, 130],
                                     'area': 4800, 'manualIndex': 0,
                                     'manualBox': True}]}
            (root/'segments.json').write_text(json.dumps(manifest))
            argv = ['match-journal-materials.py', '--page', str(root/'page.png'),
                    '--segments', str(root/'segments.json'), '--manual-only',
                    '--page-cache', str(root/'cache.npz'), '--page-words',
                    '--output', str(root/'words.json')]
            with patch.object(sys, 'argv', argv):
                matcher.main()
            result = json.loads((root/'words.json').read_text())
            self.assertEqual(result['words'], [])
            self.assertEqual(result['regions'], [])
            self.assertEqual(len(result['manualRegions']), 1)
            self.assertEqual(result['manualRegions'][0]['bbox'], [100, 70, 180, 130])
            with np.load(root/'cache.npz') as cache:
                self.assertEqual(cache['descriptors'].shape, (0, 128))

    def test_search_regions_keep_middle_sized_stickers_and_manual_boxes(self):
        regions = [{'bbox': [index*1000, 0, index*1000+600-index*8, 400-index*4]}
                   for index in range(40)]
        manual = {'bbox': [20, 20, 90, 100], 'manualIndex': 0}
        chosen = matcher.shortlist_search_regions([manual]+regions)
        self.assertEqual(len(chosen), 20)
        self.assertIs(chosen[0], manual)
        self.assertTrue(any(region in regions[15:25] for region in chosen),
                        'medium-sized proposals must not be discarded')
        self.assertTrue(any(region is regions[0] for region in chosen))
        self.assertTrue(any(region is regions[-1] for region in chosen))

    def test_dense_sheet_keeps_whole_stickers_before_inner_fragments(self):
        regions = [{'bbox': [index*20, 0, index*20+18, 30]} for index in range(18)]
        regions += [{'bbox': [index*20, 2, index*20+8, 12]}
                    for index in range(18, 64)]
        chosen = matcher.shortlist_search_regions(regions)
        self.assertEqual(len(chosen), 20)
        self.assertTrue(all(region in chosen for region in regions[:18]))

    def test_duplicate_fastsam_masks_do_not_consume_the_search_budget(self):
        regions = [{'bbox': [index*100, 0, index*100+80, 80]}
                   for index in range(19)]
        duplicates = [{'bbox': [0, 0, 80, 80]} for _ in range(30)]
        chosen = matcher.shortlist_search_regions(regions+duplicates)
        self.assertEqual(len(chosen), 19)
        self.assertEqual(len({tuple(item['bbox']) for item in chosen}), 19)

    def test_texture_words_include_regions_outside_colour_shortlist(self):
        regions = [{'words': [index+100], 'bbox': [index, 0, index+1, 1]}
                   for index in range(40)]
        words = matcher.merge_region_words([1], regions, limit=100)
        self.assertIn(120, words)
        self.assertIn(139, words)
        self.assertEqual(len(words), 41)

    def test_sam_alpha_mask_is_used_as_region_and_keeps_its_contour(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            image = np.full((300, 400, 3), (145, 170, 190), np.uint8)
            cv2.imwrite(str(root/'page.png'), image)
            alpha = np.full((60, 80), 255, np.uint8)
            alpha[18:42, 25:55] = 0
            manifest = {'version': 2, 'width': 400, 'height': 300,
                        'objects': [{'bbox_xyxy': [100, 70, 180, 130],
                                     'area': int((alpha >= 128).sum()),
                                     'manualIndex': 0,
                                     'maskAlphaZlib': base64.b64encode(
                                         zlib.compress(alpha.tobytes())).decode()}]}
            (root/'segments.json').write_text(json.dumps(manifest))
            regions = matcher.segmented_regions(root/'segments.json', root/'page.png',
                                                (400, 300))
            self.assertEqual(len(regions), 1)
            self.assertEqual(regions[0]['manualIndex'], 0)
            self.assertGreaterEqual(len(regions[0]['maskContours']), 2)
            self.assertEqual(regions[0]['bbox'], [100, 70, 180, 130])

    def test_local_sift_converts_original_box_to_downscaled_page(self):
        page = np.zeros((500, 500), np.uint8)
        region = {'bbox': [400, 200, 600, 400], 'candidates': [],
                  'manualIndex': 0}
        outcome = {'score': 9, 'polygon': [[1, 2], [3, 2], [3, 4], [1, 4]]}
        points = np.zeros((4, 2), np.float32)
        descriptors = np.zeros((4, 128), np.float32)
        detector = MagicMock()
        detector.detectAndCompute.return_value = ([], descriptors)
        with patch.object(matcher, 'unpack_feature', return_value=(points, descriptors)), \
                patch.object(matcher.cv2, 'SIFT_create', return_value=detector), \
                patch.object(matcher, 'match_one', return_value=outcome) as local:
            found = matcher.match_in_regions({}, page, [region], 'asset', MagicMock(),
                                              scale=.5, force=True)
        self.assertIsNotNone(found)
        self.assertEqual(local.call_args.args[1].shape, (136, 136))
        self.assertEqual(found['polygon'][0], [183, 84])

    def test_one_indexed_material_can_be_located_twice(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            rng = np.random.default_rng(39)
            material = rng.integers(30, 220, (120, 120, 3), dtype=np.uint8)
            cv2.putText(material, 'ABC', (10, 70), cv2.FONT_HERSHEY_SIMPLEX,
                        1, (0, 0, 0), 3)
            cv2.imwrite(str(root/'material.png'), material)
            feature = matcher.extract_feature(root/'material.png')
            page = np.full((420, 580, 3), 255, np.uint8)
            page[55:175, 45:165] = material
            page[230:350, 360:480] = material
            gray = cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)
            regions = [{'bbox': box, 'candidates': [{'assetId': 'same', 'score': .9}]}
                       for box in ([40, 50, 170, 180], [355, 225, 485, 355])]
            found = matcher.match_instances_in_regions(feature, gray, regions,
                        'same', cv2.BFMatcher(cv2.NORM_L2))
            self.assertEqual(len(found), 2)
            starts = sorted(item['polygon'][0][0] for item in found)
            self.assertLess(starts[0], 200)
            self.assertGreater(starts[1], 300)


if __name__ == '__main__':
    unittest.main()
