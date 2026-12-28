import unittest
import cv2
import numpy as np

from fast_split import _alpha, finish_children
from mask_alpha import pack_whole_mask
from paper_panels import sheet_layout, manual_panel, fine_panels


def sheet():
    page = np.zeros((724, 1024, 3), np.uint8)
    for y in range(2):
        for x in range(4):
            page[y * 362 : y * 362 + 362, x * 256 : x * 256 + 256] = 135 + 22 * ((x + y) % 2)
    return page


class PaperTests(unittest.TestCase):
    def test_fine_masks_do_not_overlap_or_depend_on_image_orientation(self):
        for page in [sheet(), sheet().transpose(1, 0, 2)]:
            parts = fine_panels(page, [])
            self.assertEqual(len(parts), 8)
            used = np.zeros(page.shape[:2], bool)
            for p in parts:
                x, y, r, b = p["bbox_xyxy"]
                crop = used[y:b, x:r]
                binary = _alpha(p) >= 128
                self.assertFalse(np.any(crop & binary))
                crop |= binary
            self.assertGreater(used.mean(), 0.98)

    def test_an_ink_detail_can_be_kept_without_expanding_to_whole_cell(self):
        layout = sheet_layout(sheet())
        self.assertIsNotNone(layout)
        mask = np.zeros((724, 1024), bool)
        mask[80:210, 60:140] = True
        self.assertIs(manual_panel(layout, [28, 40, 200, 305], mask), mask)
        cell = manual_panel(layout, [2, 0, 258, 360], mask)
        self.assertGreater(cell[:360, :256].mean(), 0.95)
        self.assertFalse(cell[:, 270:].any())

    def test_blank_and_striped_inputs_do_not_trigger(self):
        page = sheet()
        page[362:] = page[:362]
        self.assertIsNone(sheet_layout(page))
        self.assertIsNone(sheet_layout(np.full_like(page, 150)))
        self.assertIsNone(sheet_layout(sheet(), [{}] * 15))

    def test_page_parent_is_not_a_cut_barrier_and_its_alpha_is_respected(self):
        image = sheet()
        allowed = np.ones(image.shape[:2], bool)
        allowed[:12, :] = False
        allowed[70:95, 480:510] = False
        parent = pack_whole_mask(allowed)
        parts = fine_panels(image, [parent])
        self.assertEqual(len(parts), 8)
        finish_children(image, parent, parts)
        for part in parts:
            x, y, r, b = part["bbox_xyxy"]
            mask = _alpha(part) >= 128
            self.assertFalse((mask & ~allowed[y:b, x:r]).any())

    def test_cached_ink_details_are_not_stretched_on_non_grid_paper(self):
        image = np.full((724, 1024, 3), 190, np.uint8)
        cv2.circle(image, (280, 350), 160, (130, 75, 60), -1)
        ink = image[:, :, 0] < 180
        self.assertIs(manual_panel(sheet_layout(image), [80, 190, 440, 510], ink), ink)
        self.assertEqual(fine_panels(image, [pack_whole_mask(ink)]), [])

    def test_compression_and_exposure_preserve_panel_count(self):
        for exposure in (0.9, 1.0, 1.1):
            image = np.rint(sheet() * exposure).astype(np.uint8)
            for quality in (75, 95):
                _, encoded = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, quality])
                page = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
                self.assertEqual(len(fine_panels(page, [])), 8)
