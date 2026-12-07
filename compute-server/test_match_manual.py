"""Hand-drawn matching uses real SAM masks and scaled local search windows."""
import base64
import importlib.util
import json
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np

spec = importlib.util.spec_from_file_location(
    'journal_match_manual', Path(__file__).with_name('match-journal-materials.py'))
matcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(matcher)


class ManualMatchTest(unittest.TestCase):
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
        with patch.object(matcher, 'match_one', return_value=outcome) as local:
            found = matcher.match_in_regions({}, page, [region], 'asset', object(),
                                              scale=.5, force=True)
        self.assertIsNotNone(found)
        self.assertEqual(local.call_args.args[1].shape, (120, 120))
        self.assertEqual(found['polygon'][0], [191, 92])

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
