import copy
import unittest
from unittest.mock import patch
import numpy as np

from fast_split import grouped_children, page_splits
from mask_alpha import pack_whole_mask, decode_mask_binary


def proposal(x, y, r, b, score=.9):
    return [x, y, r, b], score, np.ones((b-y, r-x), np.uint8)


class FastSplitTests(unittest.TestCase):
    def setUp(self):
        self.mask = np.zeros((100, 180), bool)
        self.mask[10:90, 10:85] = True
        self.mask[33:36, 24:26] = False
        self.parents = [pack_whole_mask(self.mask), pack_whole_mask(np.roll(self.mask, 80, axis=1))]

    def test_single_candidate_per_parent_duplicates_and_nested_detail_skip_cleanup(self):
        for boxes in [[proposal(20, 20, 50, 50), proposal(100, 20, 130, 50)],
                      [proposal(20, 20, 50, 50)]*2,
                      [proposal(20, 20, 50, 50), proposal(32, 26, 41, 42, .99)],
                      [proposal(20, 20, 50, 50), proposal(50, 40, 120, 55)],
                      [proposal(10, 10, 85, 90), proposal(20, 20, 50, 50)]]:
            with patch('fast_split._pack', side_effect=AssertionError('unnecessary cleanup')):
                self.assertEqual(grouped_children(self.parents, boxes), {})

    def test_one_pass_keeps_ownership_holes_and_page_coordinates(self):
        frozen = copy.deepcopy(self.parents)
        proposals = [proposal(20, 20, 50, 50), proposal(48, 24, 80, 62),
                     proposal(100, 20, 125, 50), proposal(128, 20, 152, 50),
                     proposal(2, 1, 14, 9)]
        with patch('fast_split._prompts', return_value=proposals) as infer:
            result = page_splits(np.zeros((100, 180, 3)), self.parents, None, 'cpu')
            infer.assert_called_once()
        self.assertEqual(frozen, self.parents)
        self.assertEqual(sorted(result), [0, 1])
        for i, children in result.items():
            self.assertEqual(len(children), 2)
            seen = np.zeros_like(self.mask)
            inside = np.roll(self.mask, 80*i, axis=1)
            for item in children:
                x, y, r, b = item['bbox_xyxy']
                m = decode_mask_binary(item, b-y, r-x)
                self.assertFalse((m & ~inside[y:b, x:r]).any())
                self.assertFalse((m & seen[y:b, x:r]).any())
                seen[y:b, x:r] |= m
                self.assertNotIn('subregions', item)

    def test_empty_or_oversized_pages_skip_model(self):
        with patch('fast_split._prompts') as infer:
            self.assertEqual(page_splits(np.empty((10, 10)), [], None, 'cpu'), {})
            self.assertEqual(page_splits(np.empty((1200, 900)), self.parents, None, 'cpu'), {})
            infer.assert_not_called()


if __name__ == '__main__':
    unittest.main()
